import {
  COMPLETED_CARDS_XL_MILESTONE,
  FREE_XL_DRINK_VALUE,
  formatPublicCode,
  ticketLabel,
  type CustomerVoucherView,
  type TillVoucher,
  type VoucherDiscountKind,
  type VoucherView,
} from '@kennko/core'
import type postgres from 'postgres'
import { NOT_JOINED, type Failure } from './cats.js'
import { lockCustomer } from './customers.js'
import { balance } from './points.js'

type Sql = postgres.Sql | postgres.TransactionSql
type Tx = postgres.TransactionSql

const fail = (status: 400 | 404 | 409, code: string, message: string): Failure => ({ ok: false, status, code, message })

// Excludes 0/O, 1/I/L, B/8, S/5, 2/Z, G/6 so codes read aloud cleanly at the counter.
const CODE_ALPHABET = 'ACDEFHJKLMNPRTUVWXY34679'

export function generateVoucherCode(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return `KV-${Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`
}

type VoucherRow = {
  id: string
  name: string
  description: string
  discount_kind: VoucherDiscountKind
  discount_value: number
  points_cost: number
  min_order_centavos: number
  is_active: boolean
  sort_order: number
}

const toVoucherView = (r: VoucherRow): VoucherView => ({
  id: r.id,
  name: r.name,
  description: r.description,
  discountKind: r.discount_kind,
  discountValue: r.discount_value,
  pointsCost: r.points_cost,
  minOrderCentavos: r.min_order_centavos,
  isActive: r.is_active,
  sortOrder: r.sort_order,
})

type CustomerVoucherRow = {
  id: string
  code: string
  voucher_id: string | null
  name: string
  discount_kind: VoucherDiscountKind
  discount_value: number
  min_order_centavos: number
  points_spent: number
  status: 'active' | 'used' | 'voided'
  redeemed_at: Date
  used_at: Date | null
  stamp_milestone?: number | null
  customer_id?: string | null
  customer_name?: string | null
  public_code?: string | null
  used_note?: string | null
  used_series?: 'C' | 'W' | null
  used_number?: number | null
}

const toCustomerVoucherView = (r: CustomerVoucherRow): CustomerVoucherView => ({
  id: r.id,
  code: r.code,
  voucherId: r.voucher_id,
  name: r.name,
  discountKind: r.discount_kind,
  discountValue: r.discount_value,
  minOrderCentavos: r.min_order_centavos,
  pointsSpent: r.points_spent,
  status: r.status,
  redeemedAt: r.redeemed_at.toISOString(),
  usedAt: r.used_at ? r.used_at.toISOString() : null,
  ...(r.stamp_milestone === 5 || r.stamp_milestone === 10 ? { stampMilestone: r.stamp_milestone } : {}),
  ...(r.customer_id ? { customerId: r.customer_id } : {}),
  ...(r.customer_name ? { customerName: r.customer_name } : {}),
  ...(r.public_code ? { customerCode: formatPublicCode(r.public_code) } : {}),
  ...(r.used_note !== undefined ? { usedNote: r.used_note } : {}),
  ...(r.used_series && r.used_number != null ? { usedTicket: ticketLabel(r.used_series, r.used_number) } : {}),
})

export async function activeVouchers(sql: Sql): Promise<VoucherView[]> {
  const rows = await sql<VoucherRow[]>`
    select id, name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order
    from vouchers where is_active
    order by sort_order, points_cost, name`
  return rows.map(toVoucherView)
}

export async function allVouchers(sql: Sql): Promise<VoucherView[]> {
  const rows = await sql<VoucherRow[]>`
    select id, name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order
    from vouchers
    order by sort_order, points_cost, name`
  return rows.map(toVoucherView)
}

export type CreateVoucherInput = {
  name: string
  description: string
  discountKind: 'amount' | 'percent'
  discountValue: number
  pointsCost: number
  minOrderCentavos: number
  isActive?: boolean
  sortOrder?: number
}

export async function createVoucher(sql: postgres.Sql, input: CreateVoucherInput, now: Date): Promise<VoucherView> {
  const [row] = await sql<VoucherRow[]>`
    insert into vouchers (
      name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order, created_at, updated_at
    ) values (
      ${input.name.trim()}, ${input.description.trim()}, ${input.discountKind}, ${input.discountValue},
      ${input.pointsCost}, ${input.minOrderCentavos}, ${input.isActive ?? true}, ${input.sortOrder ?? 10}, ${now}, ${now}
    )
    returning id, name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order`
  return toVoucherView(row!)
}

export type PatchVoucherInput = {
  name?: string
  description?: string
  discountKind?: 'amount' | 'percent'
  discountValue?: number
  pointsCost?: number
  minOrderCentavos?: number
  isActive?: boolean
  sortOrder?: number
}

export async function patchVoucher(sql: postgres.Sql, id: string, patch: PatchVoucherInput, now: Date): Promise<VoucherView | Failure> {
  return (await sql.begin(async (tx) => {
    const [item] = await tx<VoucherRow[]>`
      select id, name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order
      from vouchers where id = ${id} for update`
    if (!item) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    const kind = patch.discountKind ?? item.discount_kind
    const val = patch.discountValue ?? item.discount_value
    if (kind === 'percent' && (val < 1 || val > 100)) return fail(400, 'INVALID', 'Percent discount must be 1 to 100.')
    if (kind === 'amount' && val <= 0) return fail(400, 'INVALID', 'Amount discount must be greater than ₱0.')
    const [row] = await tx<VoucherRow[]>`
      update vouchers set
        name = ${patch.name !== undefined ? patch.name.trim() : item.name},
        description = ${patch.description !== undefined ? patch.description.trim() : item.description},
        discount_kind = ${kind},
        discount_value = ${val},
        points_cost = ${patch.pointsCost ?? item.points_cost},
        min_order_centavos = ${patch.minOrderCentavos ?? item.min_order_centavos},
        is_active = ${patch.isActive ?? item.is_active},
        sort_order = ${patch.sortOrder ?? item.sort_order},
        updated_at = ${now}
      where id = ${id}
      returning id, name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order`
    return toVoucherView(row!)
  })) as VoucherView | Failure
}

/** Owner deletes a voucher that no customer has redeemed yet. Redeemed vouchers must be switched off instead. */
export async function deleteVoucher(sql: postgres.Sql, id: string): Promise<{ ok: true } | Failure> {
  return (await sql.begin(async (tx) => {
    const [item] = await tx<{ id: string }[]>`select id from vouchers where id = ${id} for update`
    if (!item) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    const [used] = await tx`select 1 from customer_vouchers where voucher_id = ${id} limit 1`
    if (used) return fail(409, 'IN_USE', 'A customer already redeemed this voucher. Uncheck Active instead.')
    await tx`delete from vouchers where id = ${id}`
    return { ok: true as const }
  })) as { ok: true } | Failure
}

/** Customer redeems Order Points (`points_ledger`) into a single-use voucher code (`KV-XXXXXX`). */
export async function redeemVoucher(
  tx: Tx,
  customerId: string,
  voucherId: string,
  now: Date,
): Promise<{ ok: true; voucher: CustomerVoucherView } | Failure> {
  if (!(await lockCustomer(tx, customerId))) return NOT_JOINED

  const [v] = await tx<VoucherRow[]>`
    select id, name, description, discount_kind, discount_value, points_cost, min_order_centavos, is_active, sort_order
    from vouchers where id = ${voucherId}`
  if (!v || !v.is_active) return fail(404, 'UNKNOWN_VOUCHER', 'That voucher is no longer available.')

  const [existing] = await tx<{ id: string; status: string }[]>`
    select id, status from customer_vouchers
    where customer_id = ${customerId} and voucher_id = ${voucherId} and status <> 'voided'
    limit 1`
  if (existing) {
    return fail(
      409,
      'ALREADY_CLAIMED',
      existing.status === 'active'
        ? 'You have already claimed this voucher.'
        : 'You have already claimed and used this voucher.',
    )
  }

  const orderPts = await balance(tx, customerId)
  if (orderPts < v.points_cost) {
    return fail(409, 'NOT_ENOUGH_POINTS', `You need ${v.points_cost - orderPts} more order points to redeem this voucher.`)
  }

  let row: CustomerVoucherRow | undefined
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateVoucherCode()
    try {
      const [inserted] = await tx.savepoint((sp) => sp<CustomerVoucherRow[]>`
        insert into customer_vouchers (
          code, customer_id, voucher_id, name, discount_kind, discount_value, min_order_centavos, points_spent, status, redeemed_at
        ) values (
          ${code}, ${customerId}, ${v.id}, ${v.name}, ${v.discount_kind}, ${v.discount_value},
          ${v.min_order_centavos}, ${v.points_cost}, 'active', ${now}
        )
        returning id, code, voucher_id, name, discount_kind, discount_value, min_order_centavos, points_spent, status, redeemed_at, used_at`)
      row = inserted
      break
    } catch (err) {
      if ((err as { code?: string }).code === '23505' && attempt < 4) continue
      throw err
    }
  }
  if (!row) throw new Error('Could not generate a unique voucher code')

  await tx`
    insert into points_ledger (customer_id, delta, reason, customer_voucher_id, note, created_at)
    values (${customerId}, ${-v.points_cost}, 'voucher', ${row.id}, ${`Redeemed ${v.name} (${row.code})`}, ${now})`

  return { ok: true, voucher: toCustomerVoucherView(row) }
}

/** Active vouchers first, then recently used (up to 30), for a customer's `/account` page. */
export async function listCustomerVouchers(sql: Sql, customerId: string): Promise<CustomerVoucherView[]> {
  const rows = await sql<CustomerVoucherRow[]>`
    select id, code, voucher_id, name, discount_kind, discount_value, min_order_centavos, points_spent,
           status, redeemed_at, used_at, stamp_milestone
    from customer_vouchers
    where customer_id = ${customerId}
    order by (status <> 'active'), redeemed_at desc
    limit 30`
  return rows.map(toCustomerVoucherView)
}

/** Active vouchers for the POS till when a customer's Kennko card is looked up. */
export async function listActiveTillVouchers(sql: Sql, customerId: string): Promise<TillVoucher[]> {
  const rows = await sql<
    {
      id: string
      code: string
      name: string
      discount_kind: VoucherDiscountKind
      discount_value: number
      min_order_centavos: number
      stamp_milestone: number | null
    }[]
  >`
    select id, code, name, discount_kind, discount_value, min_order_centavos, stamp_milestone
    from customer_vouchers
    where customer_id = ${customerId} and status = 'active'
    order by redeemed_at desc
    limit 20`
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    discountKind: r.discount_kind,
    discountValue: r.discount_value,
    minOrderCentavos: r.min_order_centavos,
    ...(r.stamp_milestone === 5 || r.stamp_milestone === 10 ? { stampMilestone: r.stamp_milestone } : {}),
  }))
}

/**
 * Auto-grants a stamp milestone voucher (5 = 5th-drink Free Upsize after 4 stamps, 10 = 10th-drink Free Drink after 9 stamps).
 * Idempotent: if a non-voided or staff-disabled voucher already exists for `(stampCardId, milestone)`, does nothing.
 */
export async function issueStampMilestoneVoucher(
  tx: Tx,
  customerId: string,
  stampCardId: string,
  milestone: 5 | 10,
  now: Date,
): Promise<CustomerVoucherView | null> {
  const [existing] = await tx<{ id: string }[]>`
    select id from customer_vouchers
    where stamp_card_id = ${stampCardId} and stamp_milestone = ${milestone}
      and (status <> 'voided' or used_by_staff is not null)
    limit 1`
  if (existing) return null

  const name = milestone === 5 ? '5th Drink — Free Upsize' : '10th Drink — Free Drink'
  const discountKind: VoucherDiscountKind = milestone === 5 ? 'free_upsize' : 'free_drink'

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateVoucherCode()
    try {
      const [inserted] = await tx.savepoint((sp) => sp<CustomerVoucherRow[]>`
        insert into customer_vouchers (
          code, customer_id, voucher_id, name, discount_kind, discount_value,
          min_order_centavos, points_spent, status, redeemed_at, stamp_card_id, stamp_milestone
        ) values (
          ${code}, ${customerId}, null, ${name}, ${discountKind}, 1,
          0, 0, 'active', ${now}, ${stampCardId}, ${milestone}
        )
        returning id, code, voucher_id, name, discount_kind, discount_value, min_order_centavos,
                  points_spent, status, redeemed_at, used_at, stamp_milestone`)
      return inserted ? toCustomerVoucherView(inserted) : null
    } catch (err) {
      if ((err as { code?: string }).code === '23505' && attempt < 4) continue
      throw err
    }
  }
  throw new Error('Could not generate a unique stamp milestone voucher code')
}

/** Voids an unused stamp milestone voucher if stamps were removed/voided and the card dropped below the milestone. */
export async function voidUnusedStampMilestoneVoucher(tx: Tx, stampCardId: string, milestone: 5 | 10): Promise<void> {
  await tx`
    update customer_vouchers
    set status = 'voided'
    where stamp_card_id = ${stampCardId} and stamp_milestone = ${milestone} and status = 'active'`
}

/**
 * Auto-grants a bonus Free XL Drink voucher when a customer completes every 5th loyalty card (5, 10, 15, ...).
 * Idempotent per `stampCardId`: if a non-voided Free XL Drink voucher already exists for that card, does nothing.
 */
export async function issueCompletedCardsXlVoucher(
  tx: Tx,
  customerId: string,
  stampCardId: string,
  now: Date,
): Promise<CustomerVoucherView | null> {
  const [existing] = await tx<{ id: string }[]>`
    select id from customer_vouchers
    where stamp_card_id = ${stampCardId}
      and discount_kind = 'free_drink'
      and discount_value = ${FREE_XL_DRINK_VALUE}
      and (status <> 'voided' or used_by_staff is not null)
    limit 1`
  if (existing) return null

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateVoucherCode()
    try {
      const [inserted] = await tx.savepoint((sp) => sp<CustomerVoucherRow[]>`
        insert into customer_vouchers (
          code, customer_id, voucher_id, name, discount_kind, discount_value,
          min_order_centavos, points_spent, status, redeemed_at, stamp_card_id, stamp_milestone
        ) values (
          ${code}, ${customerId}, null, '5 Completed Cards — Free XL Drink', 'free_drink', ${FREE_XL_DRINK_VALUE},
          0, 0, 'active', ${now}, ${stampCardId}, null
        )
        returning id, code, voucher_id, name, discount_kind, discount_value, min_order_centavos,
                  points_spent, status, redeemed_at, used_at, stamp_milestone`)
      return inserted ? toCustomerVoucherView(inserted) : null
    } catch (err) {
      if ((err as { code?: string }).code === '23505' && attempt < 4) continue
      throw err
    }
  }
  throw new Error('Could not generate a unique Free XL Drink voucher code')
}

/** Voids an unused 5-completed-cards Free XL Drink voucher if a voided order un-filled that card. */
export async function voidUnusedCompletedCardsXlVoucher(tx: Tx, stampCardId: string): Promise<void> {
  await tx`
    update customer_vouchers
    set status = 'voided'
    where stamp_card_id = ${stampCardId}
      and discount_kind = 'free_drink'
      and discount_value = ${FREE_XL_DRINK_VALUE}
      and status = 'active'`
}

/**
 * Ensures every 5th completed loyalty card (5, 10, 15, ...) has a single-use Free XL Drink voucher.
 * Safe and idempotent to call from `repackCards`, `readMe`, or when a Free Drink voucher closes a card.
 */
export async function syncCompletedCardsXlVouchers(tx: Tx, customerId: string, now: Date): Promise<void> {
  const completed = await tx<{ id: string }[]>`
    select id from stamp_cards
    where customer_id = ${customerId} and filled_at is not null
    order by filled_at, started_at, id`
  for (let i = COMPLETED_CARDS_XL_MILESTONE - 1; i < completed.length; i += COMPLETED_CARDS_XL_MILESTONE) {
    await issueCompletedCardsXlVoucher(tx, customerId, completed[i]!.id, now)
  }
}

/**
 * Notes which counter sale used a voucher, on the voucher and on the stamp card it closed, so a void gives both back.
 * The till used the voucher up online just before saving the sale. It reads active here only when an earlier sale from
 * the same checkout was voided in between (that void gave it back), so this sale uses it up again.
 * The caller holds the order lock.
 */
export async function recordVoucherSale(tx: Tx, voucherId: string, orderId: string, now: Date): Promise<void> {
  const [owner] = await tx<{ customer_id: string }[]>`select customer_id from customer_vouchers where id = ${voucherId}`
  if (!owner) return
  await tx`select id from customers where id = ${owner.customer_id} for update`
  const [v] = await tx<{ stamp_card_id: string | null; stamp_milestone: number | null }[]>`
    update customer_vouchers
    set status = 'used', used_at = coalesce(used_at, ${now}), used_order_id = ${orderId}
    where id = ${voucherId} and status in ('active', 'used') and used_order_id is null
    returning stamp_card_id, stamp_milestone`
  if (v?.stamp_milestone !== 10 || !v.stamp_card_id) return
  await tx`
    update stamp_cards
    set filled_at = coalesce(filled_at, ${now}), claimed_at = coalesce(claimed_at, ${now}),
        claim_id = ${voucherId}, claimed_order_id = ${orderId}
    where id = ${v.stamp_card_id} and claimed_order_id is null and (claimed_at is null or claim_id = ${voucherId})`
  await syncCompletedCardsXlVouchers(tx, owner.customer_id, now)
}

/**
 * Restores the voucher an order used when that order is cancelled, voided or its payment rejected. Answers whose
 * stamp-milestone vouchers came back.
 */
export async function restoreOrderVoucher(tx: Tx, orderId: string): Promise<string[]> {
  const rows = await tx<{ customer_id: string; stamp_milestone: number | null }[]>`
    update customer_vouchers
    set status = 'active', used_at = null, used_order_id = null, used_note = null, used_by_staff = null, use_key = null
    where used_order_id = ${orderId} and status = 'used'
    returning customer_id, stamp_milestone`
  return [...new Set(rows.filter((r) => r.stamp_milestone !== null).map((r) => r.customer_id))]
}

/** Full list of customer vouchers across all users for Admin › Vouchers (active first, newest first). */
export async function recentRedeemedVouchers(sql: Sql, limit?: number): Promise<CustomerVoucherView[]> {
  const rows = await sql<CustomerVoucherRow[]>`
    select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
           cv.points_spent, cv.status, cv.redeemed_at, cv.used_at, cv.stamp_milestone, cv.used_note,
           cv.customer_id, c.display_name as customer_name, c.public_code,
           o.ticket_series as used_series, o.ticket_number as used_number
    from customer_vouchers cv
    join customers c on c.id = cv.customer_id
    left join orders o on o.id = cv.used_order_id
    order by (cv.status <> 'active'), cv.redeemed_at desc, cv.id desc
    ${limit !== undefined ? sql`limit ${limit}` : sql``}`
  return rows.map(toCustomerVoucherView)
}

/** Full list of vouchers held by a single customer for Admin › Customers detail. */
export async function listAllCustomerVouchers(sql: Sql, customerId: string): Promise<CustomerVoucherView[]> {
  const rows = await sql<CustomerVoucherRow[]>`
    select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
           cv.points_spent, cv.status, cv.redeemed_at, cv.used_at, cv.stamp_milestone, cv.used_note,
           cv.customer_id, o.ticket_series as used_series, o.ticket_number as used_number
    from customer_vouchers cv
    left join orders o on o.id = cv.used_order_id
    where cv.customer_id = ${customerId}
    order by (cv.status <> 'active'), cv.redeemed_at desc, cv.id desc`
  return rows.map(toCustomerVoucherView)
}

export async function lookupVoucherByCode(sql: Sql, rawCode: string): Promise<CustomerVoucherView | null> {
  const code = rawCode.trim().toUpperCase()
  if (!/^KV-[A-Z0-9]{6}$/.test(code)) return null
  const [row] = await sql<CustomerVoucherRow[]>`
    select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
           cv.points_spent, cv.status, cv.redeemed_at, cv.used_at, cv.stamp_milestone,
           c.display_name as customer_name, c.public_code
    from customer_vouchers cv
    join customers c on c.id = cv.customer_id
    where cv.code = ${code}`
  return row ? toCustomerVoucherView(row) : null
}

/** Marks an active redeemed voucher as `used` (from Admin or POS). Prevents double-use. */
export async function applyCustomerVoucher(
  sql: postgres.Sql,
  id: string,
  staffId: string | null,
  note: string | null,
  now: Date,
  orderId: string | null = null,
  /** The till's checkout. The same one asking again gets the same yes. */
  useKey: string | null = null,
): Promise<CustomerVoucherView | Failure> {
  return (await sql.begin(async (tx) => {
    const [existing] = await tx<(CustomerVoucherRow & { stamp_card_id: string | null; use_key: string | null })[]>`
      select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
             cv.points_spent, cv.status, cv.redeemed_at, cv.used_at, cv.stamp_milestone, cv.stamp_card_id, cv.use_key,
             c.display_name as customer_name, c.public_code
      from customer_vouchers cv
      join customers c on c.id = cv.customer_id
      where cv.id = ${id} for update of cv`
    if (!existing) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    if (existing.status === 'used' && useKey !== null && existing.use_key === useKey) return toCustomerVoucherView(existing)
    if (existing.status === 'used') return fail(409, 'ALREADY_USED', 'This voucher has already been applied.')
    if (existing.status === 'voided') return fail(409, 'VOIDED', 'This voucher was voided.')
    if (existing.stamp_milestone === 10 && existing.stamp_card_id) {
      const [claimedCard] = await tx<{ id: string; customer_id: string }[]>`
        update stamp_cards
        set filled_at = coalesce(filled_at, ${now}), claimed_at = ${now}, claim_id = ${existing.id},
            claimed_by_staff = ${staffId}, claimed_order_id = ${orderId}
        where id = ${existing.stamp_card_id} and claimed_at is null
        returning id, customer_id`
      if (!claimedCard) {
        await tx`
          update customer_vouchers
          set status = 'used', used_at = coalesce(used_at, ${now}), used_note = coalesce(used_note, 'Stamp card already claimed')
          where id = ${id} and status = 'active'`
        return fail(409, 'ALREADY_USED', 'This free drink reward has already been claimed.')
      }
      await syncCompletedCardsXlVouchers(tx, claimedCard.customer_id, now)
    }
    const updated = await tx<{ id: string }[]>`
      update customer_vouchers
      set status = 'used', used_at = ${now}, used_by_staff = ${staffId}, used_note = ${note}, used_order_id = ${orderId},
        use_key = ${useKey}
      where id = ${id} and status = 'active'
      returning id`
    if (updated.length === 0) return fail(409, 'ALREADY_USED', 'This voucher has already been applied.')
    return toCustomerVoucherView({ ...existing, status: 'used', used_at: now })
  })) as CustomerVoucherView | Failure
}

/** Manager/owner disables (voids) an active customer voucher so it cannot be redeemed. Stays disabled across stamp syncs. */
export async function disableCustomerVoucher(
  sql: postgres.Sql,
  id: string,
  staffId: string,
  note: string | null,
  now: Date,
): Promise<CustomerVoucherView | Failure> {
  return (await sql.begin(async (tx) => {
    const [existing] = await tx<CustomerVoucherRow[]>`
      select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
             cv.points_spent, cv.status, cv.redeemed_at, cv.used_at, cv.stamp_milestone, cv.used_note,
             cv.customer_id, c.display_name as customer_name, c.public_code,
             o.ticket_series as used_series, o.ticket_number as used_number
      from customer_vouchers cv
      join customers c on c.id = cv.customer_id
      left join orders o on o.id = cv.used_order_id
      where cv.id = ${id} for update of cv`
    if (!existing) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    if (existing.status === 'voided') return fail(409, 'ALREADY_VOIDED', 'This voucher is already disabled.')
    if (existing.status === 'used') return fail(409, 'ALREADY_USED', 'This voucher has already been used.')
    const reason = note?.trim() ? note.trim().slice(0, 200) : 'Disabled by admin'
    await tx`
      update customer_vouchers
      set status = 'voided', used_at = ${now}, used_by_staff = ${staffId}, used_note = ${reason}, use_key = null
      where id = ${id} and status = 'active'`
    return toCustomerVoucherView({ ...existing, status: 'voided', used_at: now, used_note: reason })
  })) as CustomerVoucherView | Failure
}

/** Manager/owner restores a disabled or used customer voucher back to active (and unclaims its stamp card if needed). */
export async function restoreCustomerVoucher(
  sql: postgres.Sql,
  id: string,
): Promise<{ ok: true; voucher: CustomerVoucherView; unclaimedCardCustomerId: string | null } | Failure> {
  return (await sql.begin(async (tx) => {
    const [existing] = await tx<(CustomerVoucherRow & { stamp_card_id: string | null; customer_id: string })[]>`
      select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
             cv.points_spent, cv.status, cv.redeemed_at, cv.used_at, cv.stamp_milestone, cv.used_note,
             cv.stamp_card_id, cv.customer_id, c.display_name as customer_name, c.public_code,
             o.ticket_series as used_series, o.ticket_number as used_number
      from customer_vouchers cv
      join customers c on c.id = cv.customer_id
      left join orders o on o.id = cv.used_order_id
      where cv.id = ${id} for update of cv`
    if (!existing) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    if (existing.status === 'active') return fail(409, 'ALREADY_ACTIVE', 'This voucher is already active.')
    if (existing.stamp_card_id && existing.stamp_milestone != null) {
      const [conflict] = await tx`
        select 1 from customer_vouchers
        where stamp_card_id = ${existing.stamp_card_id}
          and stamp_milestone = ${existing.stamp_milestone}
          and status <> 'voided'
          and id <> ${id}
        limit 1`
      if (conflict) {
        return fail(409, 'DUPLICATE_MILESTONE', 'Another voucher for this stamp card milestone is already active or used.')
      }
    }
    let unclaimedCardCustomerId: string | null = null
    if (existing.stamp_milestone === 10 && existing.stamp_card_id) {
      const [unclaimed] = await tx<{ id: string }[]>`
        update stamp_cards
        set claimed_at = null, claim_id = null, claimed_order_id = null, claimed_by_staff = null, claimed_device_id = null
        where id = ${existing.stamp_card_id} and claim_id = ${existing.id}
        returning id`
      if (unclaimed) unclaimedCardCustomerId = existing.customer_id
    }
    await tx`
      update customer_vouchers
      set status = 'active', used_at = null, used_by_staff = null, used_note = null, used_order_id = null, use_key = null
      where id = ${id}`
    return {
      ok: true as const,
      unclaimedCardCustomerId,
      voucher: toCustomerVoucherView({
        ...existing,
        status: 'active',
        used_at: null,
        used_note: null,
        used_series: null,
        used_number: null,
      }),
    }
  })) as { ok: true; voucher: CustomerVoucherView; unclaimedCardCustomerId: string | null } | Failure
}

/** Owner permanently deletes a customer voucher record. */
export async function deleteCustomerVoucher(sql: postgres.Sql, id: string): Promise<{ ok: true } | Failure> {
  return (await sql.begin(async (tx) => {
    const [existing] = await tx<{ id: string }[]>`select id from customer_vouchers where id = ${id} for update`
    if (!existing) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    await tx`delete from customer_vouchers where id = ${id}`
    return { ok: true as const }
  })) as { ok: true } | Failure
}
