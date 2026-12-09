import { formatPublicCode, parseLook, type StampMode, type TillCustomer } from '@kennko/core'
import type postgres from 'postgres'
import { listActiveTillVouchers } from './vouchers.js'

type Tx = postgres.TransactionSql

export type LockedCustomer = { id: string; stamp_mode: StampMode }

/**
 * Locks the customer row for the rest of the transaction. Every card, stamp and ledger write holds this lock.
 * Lock order: the order row first (when there is one), then the customer.
 */
export async function lockCustomer(tx: Tx, id: string): Promise<LockedCustomer | null> {
  const [c] = await tx<LockedCustomer[]>`select id, stamp_mode from customers where id = ${id} for update`
  return c ?? null
}

/** The customer for a bare 9-symbol code (already normalised and checked), without a lock. */
export async function customerByCode(tx: Tx, bare: string): Promise<LockedCustomer | null> {
  const [c] = await tx<LockedCustomer[]>`select id, stamp_mode from customers where public_code = ${bare}`
  return c ?? null
}

/** The stamps on the open card, oldest first, and how many full cards wait for a claim. */
export async function cardSummary(tx: Tx, id: string): Promise<{ stamps: { stampedAt: string }[]; fullCards: number }> {
  const stamps = await tx<{ stamped_at: Date }[]>`
    select s.stamped_at from stamps s join stamp_cards c on c.id = s.card_id
    where c.customer_id = ${id} and c.filled_at is null and not ('forgiven' = any(s.flags))
    order by s.stamped_at, s.received_at, s.id`
  const [full] = await tx<{ n: number }[]>`
    select count(*)::int as n from stamp_cards
    where customer_id = ${id} and filled_at is not null and claimed_at is null`
  return { stamps: stamps.map((s) => ({ stampedAt: s.stamped_at.toISOString() })), fullCards: full!.n }
}

/**
 * The till's view of a customer. The only function that builds it: no name, email, phone or point balance. The cat's
 * name is withheld (null) while Kennko has hidden the cat, or when there is no cat yet.
 */
export async function tillCustomer(tx: Tx, id: string): Promise<TillCustomer> {
  const [c] = await tx<{ public_code: string; stamp_mode: StampMode; cat_name: string | null; cat_equipped: unknown }[]>`
    select cu.public_code, cu.stamp_mode,
      case when ca.hidden_by_admin then null else ca.name end as cat_name,
      case when ca.hidden_by_admin then null else ca.equipped end as cat_equipped
    from customers cu left join cats ca on ca.customer_id = cu.id
    where cu.id = ${id}`
  if (!c) throw new Error(`customer ${id} not found`)
  const [summary, vouchers] = await Promise.all([cardSummary(tx, id), listActiveTillVouchers(tx, id)])
  const catLook = c.cat_equipped ? parseLook(c.cat_equipped) : null
  return {
    code: formatPublicCode(c.public_code),
    catName: c.cat_name,
    ...(catLook ? { catLook } : {}),
    stampMode: c.stamp_mode,
    stamps: summary.stamps.length,
    fullCards: summary.fullCards,
    ...(vouchers.length > 0 ? { vouchers } : {}),
  }
}
