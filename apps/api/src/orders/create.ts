import {
  computeVoucherDiscount,
  courierBookingFeeCentavos,
  formatPesos,
  iceSummary,
  KENNKO_DELIVERY_RATE,
  kennkoDeliveryEstimateCentavos,
  manilaDay,
  parseManilaDateTime,
  priceOnlineOrder,
  ridingDistanceKm,
  ticketLabel,
  validateCheckout,
  verifyPin,
  type CheckoutInput,
  type CheckoutLine,
  type CourierBookedBy,
  type MenuSnapshot,
  type PricedOnlineOrder,
  type VoucherCartLine,
  type VoucherDiscountKind,
} from '@kennko/core'
import type postgres from 'postgres'
import type { AppDeps } from '../create-app.js'
import { syncCompletedCardsXlVouchers } from '../loyalty/vouchers.js'
import { readLatestMenu } from '../menu/read.js'
import { readShopStatus } from '../shop/status.js'
import { validateImage } from './image.js'
import { afterCommit } from '../push/defer.js'
import { notifyStaffNewOrder, watchForAccount } from '../push/notify.js'
import { nextTicket } from './tickets.js'

/** What the website posts as the `order` field (today's `SubmittedOrder`). */
export type SubmittedOrder = CheckoutInput & {
  lines: CheckoutLine[]
  note: string
  claimedTotalCentavos: number
  voucherCode?: string | null
  pin?: { lat: number; lng: number; accuracyM: number | null } | null
}

export type CreateOrderInput = {
  order: SubmittedOrder
  proof: { bytes: Uint8Array; contentType: string } | null
  /** From a verified bearer token, never from the body. */
  userId: string | null
}

export type OrderSummaryItem = {
  name: string
  variantLabel: string
  quantity: number
  ice: string | null
  note: string | null
}

export type CreateOrderResult =
  | {
      ok: true
      orderId: string
      orderCode: string
      ticket: string
      items: OrderSummaryItem[]
      subtotalCentavos: number
      deliveryFeeCentavos: number
      totalCentavos: number
    }
  | { ok: false; status: 400 | 409 | 500 | 503; code: string; errors: string[] }

type Failure = Extract<CreateOrderResult, { ok: false }>

export type CreateOrderDeps = Pick<AppDeps, 'sql' | 'proofs' | 'now' | 'orderCode' | 'push' | 'defer'>

// Excludes 0/O, 1/I/L, B/8, S/5, 2/Z, G/6 -- customers read these aloud.
const CODE_ALPHABET = 'ACDEFHJKLMNPRTUVWXY34679'
const MAX_CODE_ATTEMPTS = 3

/** `KNK-` + 6 characters (Ruling 5). Existing 4-character codes stay valid. */
export function generateOrderCode(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return `KNK-${Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`
}

const fail = (status: Failure['status'], code: string, error: string): Failure => ({
  ok: false,
  status,
  code,
  errors: [error],
})

type Delivery = {
  feeCentavos: number
  estimateCentavos: number | null
  bookedBy: CourierBookedBy | null
  zoneId: string | null
  distanceKm: number | null
  pin: { lat: number; lng: number; accuracyM: number | null } | null
}

/**
 * Online orders carry no zone/distance delivery fee. For delivery orders, the customer chooses who books the courier:
 *   - 'customer' (default): ₱0
 *   - 'kennko': ₱15 Maxim booking fee (1500 centavos)
 *   - 'kennko_delivery': ₱0 added to total yet; computes a 60%-of-Maxim estimate recorded on the order for staff verification
 * The zone row still validates the barangay and records the pin/distance for dispatch.
 */
async function resolveDelivery(sql: postgres.Sql, order: SubmittedOrder): Promise<Delivery | Failure> {
  if (order.fulfilment !== 'delivery') {
    return { feeCentavos: 0, estimateCentavos: null, bookedBy: null, zoneId: null, distanceKm: null, pin: null }
  }

  const bookedBy: CourierBookedBy =
    order.courierBookedBy === 'kennko'
      ? 'kennko'
      : order.courierBookedBy === 'kennko_delivery'
        ? 'kennko_delivery'
        : 'customer'

  if (bookedBy === 'kennko_delivery') {
    const shopStatus = await readShopStatus(sql)
    if (!shopStatus.kennkoDeliveryEnabled) {
      return fail(
        409,
        'KENNKO_DELIVERY_UNAVAILABLE',
        'Kennko Delivery is not available right now. Please choose Maxim or your own courier.',
      )
    }
  }

  const feeCentavos = courierBookingFeeCentavos(bookedBy)

  const [zone] = await sql<
    {
      id: string
      is_active: boolean
      latitude: string | null
      longitude: string | null
      fee_override_centavos: number | null
    }[]
  >`select id, is_active, latitude, longitude, fee_override_centavos
    from delivery_zones where barangay = ${order.barangay.trim()}`

  if (!zone || !zone.is_active) {
    return fail(409, 'OUTSIDE_SERVICE_AREA', `Sorry, Kennko does not deliver to ${order.barangay} yet.`)
  }

  if (zone.latitude === null || zone.longitude === null) {
    const estimateCentavos =
      bookedBy === 'kennko_delivery' && zone.fee_override_centavos !== null
        ? Math.round((zone.fee_override_centavos * KENNKO_DELIVERY_RATE) / 100) * 100
        : null
    return { feeCentavos, estimateCentavos, bookedBy, zoneId: zone.id, distanceKm: null, pin: null }
  }

  const centre = { lat: Number(zone.latitude), lng: Number(zone.longitude) }
  const check = verifyPin(order.pin ?? null, centre)
  if (!check.ok && check.reason === 'inconsistent') return fail(409, 'PIN_MISMATCH', check.message)

  const target = check.ok ? check.pin : centre
  const distanceKm = ridingDistanceKm(target)
  const estimateCentavos =
    bookedBy === 'kennko_delivery'
      ? zone.fee_override_centavos !== null && !check.ok
        ? Math.round((zone.fee_override_centavos * KENNKO_DELIVERY_RATE) / 100) * 100
        : kennkoDeliveryEstimateCentavos(distanceKm)
      : null
  return {
    feeCentavos,
    estimateCentavos,
    bookedBy,
    zoneId: zone.id,
    distanceKm,
    pin: check.ok ? { ...check.pin, accuracyM: order.pin?.accuracyM ?? null } : null,
  }
}

// Bounds at the API boundary, measured on the submitted text.
const LIMITS: [label: string, max: number, pick: (o: SubmittedOrder) => string][] = [
  ['Name', 100, (o) => o.name],
  ['Email', 200, (o) => o.email],
  ['Mobile number', 30, (o) => o.phone],
  ['Delivery address', 300, (o) => o.address],
  ['Barangay', 100, (o) => o.barangay],
  ['Order note', 500, (o) => o.note],
  ['GCash reference', 40, (o) => o.gcashReference],
]
const LINE_NOTE_MAX = 200

function lengthProblems(order: SubmittedOrder): string[] {
  const problems = LIMITS.filter(([, max, pick]) => pick(order).length > max).map(
    ([label, max]) => `${label} must be ${max} characters or fewer.`,
  )
  if (order.lines.some((l) => (l.note ?? '').length > LINE_NOTE_MAX)) {
    problems.push(`Drink note must be ${LINE_NOTE_MAX} characters or fewer.`)
  }
  return problems
}

function isOrderCodeCollision(err: unknown): boolean {
  const e = err as { code?: string; constraint_name?: string }
  return e?.code === '23505' && e.constraint_name === 'orders_order_code_key'
}

async function removeQuietly(deps: CreateOrderDeps, path: string): Promise<void> {
  try {
    await deps.proofs.remove(path)
  } catch (err) {
    console.error(`could not remove payment proof ${path}`, err)
  }
}

export async function createOnlineOrder(deps: CreateOrderDeps, input: CreateOrderInput): Promise<CreateOrderResult> {
  const { order, proof, userId } = input
  const now = deps.now()

  const problems = [...lengthProblems(order), ...validateCheckout(order, now)]
  if (problems.length > 0) return { ok: false, status: 400, code: 'INVALID', errors: problems }

  if (order.lines.length === 0) return fail(400, 'EMPTY_CART', 'Your cart is empty.')

  const isCashOnPickup = order.paymentMethod === 'cash' && order.fulfilment === 'pickup'
  let image: { ok: true; extension: string; contentType: string } | null = null
  if (!isCashOnPickup) {
    if (!proof) return fail(400, 'BAD_PROOF', 'Upload your GCash receipt screenshot.')
    const validated = validateImage(proof.bytes, proof.bytes.length)
    if (!validated.ok) return fail(400, 'BAD_PROOF', validated.error)
    image = validated
  }

  // ---- Reprice from the published menu with live sold-out marks (Ruling P1). ----
  let snapshot: MenuSnapshot | null
  try {
    snapshot = (await readLatestMenu(deps.sql))?.snapshot ?? null
  } catch (err) {
    console.error('menu read failed', err)
    snapshot = null
  }
  if (!snapshot) {
    return fail(503, 'MENU_UNAVAILABLE', "The menu can't load right now. Please try again in a minute.")
  }

  let priced: PricedOnlineOrder
  try {
    priced = priceOnlineOrder(snapshot, order.lines)
  } catch (err) {
    const code = (err as { code?: string }).code
    const message = err instanceof Error ? err.message : 'Invalid order'
    if (code === 'ITEM_UNAVAILABLE' || code === 'SIZE_UNAVAILABLE' || code === 'MODIFIER_UNAVAILABLE') {
      return fail(409, code, message)
    }
    if (code === 'BAD_QUANTITY' || code === 'EMPTY_CART') return fail(400, code, message)
    console.error('order pricing failed unexpectedly', err)
    return fail(500, 'ORDER_FAILED', 'Could not save the order')
  }

  let delivery: Delivery | Failure
  try {
    delivery = await resolveDelivery(deps.sql, order)
  } catch (err) {
    console.error('delivery zone lookup failed', err)
    return fail(503, 'ORDERING_UNAVAILABLE', 'Ordering is unavailable right now. Please try again in a few minutes.')
  }
  if ('ok' in delivery) return delivery

  const subtotal = priced.subtotalCentavos
  let discountCentavos = 0
  let appliedVoucher: { id: string; code: string; name: string } | null = null
  const rawVoucherCode = typeof order.voucherCode === 'string' ? order.voucherCode.trim().toUpperCase() : ''

  if (rawVoucherCode) {
    if (!/^KV-[A-Z0-9]{6}$/.test(rawVoucherCode)) {
      return fail(400, 'BAD_VOUCHER', 'That voucher code is not valid.')
    }
    const [vRow] = await deps.sql<
      {
        id: string
        code: string
        name: string
        discount_kind: VoucherDiscountKind
        discount_value: number
        min_order_centavos: number
        status: string
      }[]
    >`select id, code, name, discount_kind, discount_value, min_order_centavos, status
      from customer_vouchers where code = ${rawVoucherCode}`
    if (!vRow) return fail(400, 'BAD_VOUCHER', 'No voucher with that code.')
    if (vRow.status === 'used') return fail(409, 'VOUCHER_USED', 'This voucher has already been used.')
    if (vRow.status !== 'active') return fail(409, 'VOUCHER_VOIDED', 'This voucher is no longer valid.')

    // Build VoucherCartLine[] from priced lines + menu snapshot so Free Upsize / Free Drink match POS & web.
    const itemMeta = new Map<string, { isFood: boolean; mPrice: number | null; lPrice: number | null }>()
    for (const cat of snapshot.categories) {
      const isFood = cat.kind === 'food'
      for (const item of cat.items) {
        const mPrice = item.variants.find((v) => v.code === 'M')?.priceCentavos ?? null
        const lPrice = item.variants.find((v) => v.code === 'L')?.priceCentavos ?? null
        itemMeta.set(item.id, { isFood, mPrice, lPrice })
      }
    }
    const voucherLines: VoucherCartLine[] = priced.lines.map((l) => {
      const meta = itemMeta.get(l.itemId)
      return {
        size: l.variantCode,
        basePriceCentavos: l.unitPriceCentavos,
        quantity: l.quantity,
        isFood: meta?.isFood ?? false,
        mediumPriceCentavos: meta?.mPrice ?? null,
        largePriceCentavos: meta?.lPrice ?? null,
      }
    })
    const calc = computeVoucherDiscount(
      {
        discountKind: vRow.discount_kind,
        discountValue: vRow.discount_value,
        minOrderCentavos: vRow.min_order_centavos,
      },
      subtotal,
      voucherLines,
    )
    if (!calc.ok) return fail(400, 'VOUCHER_INELIGIBLE', calc.message)
    discountCentavos = calc.discountCentavos
    appliedVoucher = { id: vRow.id, code: vRow.code, name: vRow.name }
  }

  const total = Math.max(0, subtotal - discountCentavos) + delivery.feeCentavos
  if (total !== order.claimedTotalCentavos) {
    return fail(409, 'PRICE_CHANGED', 'Prices changed while you were ordering. Please review your cart.')
  }

  // ---- Store the proof, then the order in one transaction. ----
  const businessDay = manilaDay(now.getTime())
  // validateCheckout already refused an unparseable time; a datetime-local value has no offset and is Manila time.
  const fulfilAt = parseManilaDateTime(order.fulfilAt)!.toISOString()
  const makeCode = deps.orderCode ?? generateOrderCode
  const isDelivery = order.fulfilment === 'delivery'
  const courierTag = isDelivery
    ? delivery.bookedBy === 'kennko'
      ? '[Courier: Kennko books Maxim (+₱15)]'
      : delivery.bookedBy === 'kennko_delivery'
        ? delivery.estimateCentavos !== null
          ? `[Courier: Kennko Delivery · Est. ${formatPesos(delivery.estimateCentavos)} (60% of Maxim — to verify, not added to total)]`
          : '[Courier: Kennko Delivery · Est. to verify (60% of Maxim — not added to total)]'
        : '[Courier: Customer books own rider]'
    : ''
  const rawNote = order.note.trim()
  const finalNote = courierTag ? (rawNote ? `${courierTag} ${rawNote}` : courierTag) : (rawNote || null)

  for (let attempt = 1; ; attempt++) {
    const orderCode = makeCode()
    const proofPath = isCashOnPickup ? null : `proofs/${orderCode}/${crypto.randomUUID()}.${image!.extension}`

    if (proofPath && proof && image) {
      try {
        await deps.proofs.upload(proofPath, proof.bytes, image.contentType)
      } catch (err) {
        console.error('payment proof upload failed', err)
        // The object may have landed even though the call failed.
        await removeQuietly(deps, proofPath)
        return fail(500, 'UPLOAD_FAILED', 'We could not save your payment screenshot. Please try again.')
      }
    }

    try {
      const saved = (await deps.sql.begin(async (tx) => {
        let lockedVoucher: { id: string; status: string; stamp_card_id: string | null; stamp_milestone: number | null } | undefined
        if (appliedVoucher) {
          const [locked] = await tx<{ id: string; status: string; stamp_card_id: string | null; stamp_milestone: number | null }[]>`
            select id, status, stamp_card_id, stamp_milestone from customer_vouchers where id = ${appliedVoucher.id} for update`
          if (!locked || locked.status !== 'active') {
            throw Object.assign(new Error('This voucher has already been used.'), { code: 'VOUCHER_USED' })
          }
          lockedVoucher = locked
        }
        const ticketNumber = await nextTicket(tx, businessDay, 'W')
        const [row] = await tx<{ id: string }[]>`
          insert into orders (
            channel, order_code, fulfilment, prep_status, payment_status,
            business_day, ticket_series, ticket_number, menu_version,
            customer_name, customer_phone, customer_email, customer_user_id, customer_id, customer_note,
            delivery_address, delivery_barangay, delivery_zone_id,
            delivery_lat, delivery_lng, delivery_accuracy_m, delivery_distance_km,
            fulfil_at, subtotal_centavos, discount_centavos, delivery_fee_centavos, total_centavos
          ) values (
            'online', ${orderCode}, ${order.fulfilment}, 'placed', ${isCashOnPickup ? 'unpaid' : 'pending_verification'},
            ${businessDay}, 'W', ${ticketNumber}, ${snapshot.version},
            ${order.name.trim()}, ${order.phone.replace(/[\s-]/g, '')}, ${order.email.trim().toLowerCase()},
            -- The signed-in customer's Kennko card, when they have one (Plan 7 Ruling 9); a guest has none.
            ${userId}, (select id from customers where id = ${userId}), ${finalNote},
            ${isDelivery ? order.address.trim() : null}, ${isDelivery ? order.barangay.trim() : null},
            ${delivery.zoneId},
            ${delivery.pin?.lat ?? null}, ${delivery.pin?.lng ?? null}, ${delivery.pin?.accuracyM ?? null},
            ${delivery.distanceKm !== null ? Number(delivery.distanceKm.toFixed(2)) : null},
            ${fulfilAt}, ${subtotal}, ${discountCentavos}, ${delivery.feeCentavos}, ${total}
          ) returning id`
        const orderId = row!.id

        if (appliedVoucher) {
          if (lockedVoucher?.stamp_milestone === 10 && lockedVoucher.stamp_card_id) {
            const [claimedCard] = await tx<{ id: string; customer_id: string }[]>`
              update stamp_cards
              set filled_at = coalesce(filled_at, ${now}), claimed_at = ${now}, claim_id = ${appliedVoucher.id}, claimed_order_id = ${orderId}
              where id = ${lockedVoucher.stamp_card_id} and claimed_at is null
              returning id, customer_id`
            if (!claimedCard) {
              throw Object.assign(new Error('This voucher has already been used.'), { code: 'VOUCHER_USED' })
            }
            await syncCompletedCardsXlVouchers(tx, claimedCard.customer_id, now)
          }
          const updatedVoucher = await tx<{ id: string }[]>`
            update customer_vouchers
            set status = 'used', used_at = ${now}, used_order_id = ${orderId}, used_note = ${`Online order ${orderCode}`}
            where id = ${appliedVoucher.id} and status = 'active'
            returning id`
          if (updatedVoucher.length === 0) {
            throw Object.assign(new Error('This voucher has already been used.'), { code: 'VOUCHER_USED' })
          }
        }

        for (const line of priced.lines) {
          const [lineRow] = await tx<{ id: string }[]>`
            insert into order_lines (
              order_id, item_id, variant_id, item_name, variant_code, variant_label,
              unit_price_centavos, quantity, line_total_centavos, ice_level, ice_serve, note
            ) values (
              ${orderId}, ${line.itemId}, ${line.variantId}, ${line.itemName}, ${line.variantCode},
              ${line.variantLabel}, ${line.unitPriceCentavos}, ${line.quantity}, ${line.lineTotalCentavos},
              ${line.iceLevel}, ${line.iceServe}, ${line.note}
            ) returning id`
          for (const opt of line.options) {
            await tx`
              insert into order_line_options (line_id, option_id, group_name, option_name, price_centavos)
              values (${lineRow!.id}, ${opt.optionId}, ${opt.groupName}, ${opt.optionName}, ${opt.priceCentavos})`
          }
        }

        if (isCashOnPickup) {
          await tx`
            insert into payments (order_id, method, amount_centavos, status)
            values (${orderId}, 'cash', ${total}, 'unpaid')`
        } else {
          await tx`
            insert into payments (order_id, method, amount_centavos, reference, proof_path, status)
            values (${orderId}, 'gcash', ${total}, ${order.gcashReference.trim().toUpperCase()}, ${proofPath},
                    'pending_verification')`
        }
        await tx`insert into order_events (order_id, kind, to_value) values (${orderId}, 'created', 'placed')`

        return { orderId, ticketNumber }
      })) as { orderId: string; ticketNumber: number }

      // After commit, off the response path; a push problem can never fail the order.
      await afterCommit(deps, async () => {
        if (userId) await watchForAccount(deps.sql, saved.orderId, userId)
        await notifyStaffNewOrder(deps, saved.orderId)
      })

      return {
        ok: true,
        orderId: saved.orderId,
        orderCode,
        ticket: ticketLabel('W', saved.ticketNumber),
        items: priced.lines.map((l) => ({
          name: l.itemName,
          variantLabel: l.variantLabel,
          quantity: l.quantity,
          ice: iceSummary(l.iceLevel, l.iceServe),
          note: l.note,
        })),
        subtotalCentavos: subtotal,
        deliveryFeeCentavos: delivery.feeCentavos,
        totalCentavos: total,
      }
    } catch (err) {
      // Do not leave a billed orphan behind a failed insert.
      if (proofPath) await removeQuietly(deps, proofPath)
      if ((err as { code?: string }).code === 'VOUCHER_USED') {
        return fail(409, 'VOUCHER_USED', 'This voucher has already been used.')
      }
      if (isOrderCodeCollision(err) && attempt < MAX_CODE_ATTEMPTS) continue
      console.error('order insert failed', err)
      return fail(500, 'ORDER_FAILED', 'Could not save the order')
    }
  }
}
