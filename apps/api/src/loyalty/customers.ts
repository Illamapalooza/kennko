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

/**
 * Heals any stamp card whose 10th-drink Free Drink voucher was already used (whether at 9 or 10 stamps, or before
 * voucher redemption started setting `claimed_at`), so the stamp card resets to 0/10 immediately.
 */
export async function syncUsedFreeDrinkCards(tx: Tx, customerId: string): Promise<void> {
  await tx`
    update stamp_cards sc
    set filled_at = coalesce(sc.filled_at, cv.used_at, now()),
        claimed_at = coalesce(cv.used_at, now()),
        claim_id = cv.id,
        claimed_order_id = cv.used_order_id,
        claimed_by_staff = cv.used_by_staff
    from customer_vouchers cv
    where sc.customer_id = ${customerId}
      and sc.claimed_at is null
      and cv.stamp_card_id = sc.id
      and cv.stamp_milestone = 10
      and cv.status = 'used'`
}

/**
 * The stamps on the open card, oldest first, whether its 5th-stamp upsize was used (the stamps stay), how many full cards
 * wait for a claim, and total completed cards. Read-only safe.
 */
export async function cardSummary(
  tx: Tx,
  id: string,
): Promise<{ stamps: { stampedAt: string }[]; fullCards: number; completedCards: number; upsizeUsed: boolean }> {
  const stamps = await tx<{ stamped_at: Date }[]>`
    select s.stamped_at from stamps s join stamp_cards c on c.id = s.card_id
    where c.customer_id = ${id} and c.filled_at is null and not ('forgiven' = any(s.flags))
    order by s.stamped_at, s.received_at, s.id`
  const [counts] = await tx<{ full_cards: number; completed_cards: number }[]>`
    select
      count(*) filter (
        where sc.claimed_at is null
          and not exists (
            select 1 from customer_vouchers cv
            where cv.stamp_card_id = sc.id and cv.stamp_milestone = 10 and cv.status = 'used'
          )
      )::int as full_cards,
      count(*)::int as completed_cards
    from stamp_cards sc
    where sc.customer_id = ${id} and sc.filled_at is not null`
  const [upsize] = await tx`
    select 1 from customer_vouchers cv join stamp_cards sc on sc.id = cv.stamp_card_id
    where sc.customer_id = ${id} and sc.filled_at is null and cv.stamp_milestone = 5 and cv.status = 'used'
    limit 1`
  return {
    stamps: stamps.map((s) => ({ stampedAt: s.stamped_at.toISOString() })),
    fullCards: counts!.full_cards,
    completedCards: counts!.completed_cards,
    upsizeUsed: upsize !== undefined,
  }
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
