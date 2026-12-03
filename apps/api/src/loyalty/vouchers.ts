import { formatPublicCode, type CustomerVoucherView, type VoucherView } from '@kennko/core'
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
  discount_kind: 'amount' | 'percent'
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
  voucher_id: string
  name: string
  discount_kind: 'amount' | 'percent'
  discount_value: number
  min_order_centavos: number
  points_spent: number
  status: 'active' | 'used' | 'voided'
  redeemed_at: Date
  used_at: Date | null
  customer_name?: string | null
  public_code?: string | null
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
  ...(r.customer_name ? { customerName: r.customer_name } : {}),
  ...(r.public_code ? { customerCode: formatPublicCode(r.public_code) } : {}),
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
    select id, code, voucher_id, name, discount_kind, discount_value, min_order_centavos, points_spent, status, redeemed_at, used_at
    from customer_vouchers
    where customer_id = ${customerId}
    order by (status <> 'active'), redeemed_at desc
    limit 30`
  return rows.map(toCustomerVoucherView)
}

/** Recent redeemed vouchers across customers for Admin › Vouchers. */
export async function recentRedeemedVouchers(sql: Sql, limit = 30): Promise<CustomerVoucherView[]> {
  const rows = await sql<CustomerVoucherRow[]>`
    select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
           cv.points_spent, cv.status, cv.redeemed_at, cv.used_at,
           c.display_name as customer_name, c.public_code
    from customer_vouchers cv
    join customers c on c.id = cv.customer_id
    order by (cv.status <> 'active'), cv.redeemed_at desc
    limit ${limit}`
  return rows.map(toCustomerVoucherView)
}

export async function lookupVoucherByCode(sql: Sql, rawCode: string): Promise<CustomerVoucherView | null> {
  const code = rawCode.trim().toUpperCase()
  if (!/^KV-[A-Z0-9]{6}$/.test(code)) return null
  const [row] = await sql<CustomerVoucherRow[]>`
    select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
           cv.points_spent, cv.status, cv.redeemed_at, cv.used_at,
           c.display_name as customer_name, c.public_code
    from customer_vouchers cv
    join customers c on c.id = cv.customer_id
    where cv.code = ${code}`
  return row ? toCustomerVoucherView(row) : null
}

/** Marks an active redeemed voucher as `used` in Admin. Prevents double-use. */
export async function applyCustomerVoucher(
  sql: postgres.Sql,
  id: string,
  staffId: string,
  note: string | null,
  now: Date,
): Promise<CustomerVoucherView | Failure> {
  return (await sql.begin(async (tx) => {
    const [existing] = await tx<CustomerVoucherRow[]>`
      select cv.id, cv.code, cv.voucher_id, cv.name, cv.discount_kind, cv.discount_value, cv.min_order_centavos,
             cv.points_spent, cv.status, cv.redeemed_at, cv.used_at,
             c.display_name as customer_name, c.public_code
      from customer_vouchers cv
      join customers c on c.id = cv.customer_id
      where cv.id = ${id} for update of cv`
    if (!existing) return fail(404, 'NOT_FOUND', 'Voucher not found.')
    if (existing.status === 'used') return fail(409, 'ALREADY_USED', 'This voucher has already been applied.')
    if (existing.status === 'voided') return fail(409, 'VOIDED', 'This voucher was voided.')
    await tx`
      update customer_vouchers
      set status = 'used', used_at = ${now}, used_by_staff = ${staffId}, used_note = ${note}
      where id = ${id}`
    return toCustomerVoucherView({ ...existing, status: 'used', used_at: now })
  })) as CustomerVoucherView | Failure
}
