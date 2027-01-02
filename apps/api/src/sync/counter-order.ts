import {
  manilaDay,
  onlinePrepDecision,
  repriceCounterOrder,
  SIZE_LABELS,
  type CounterOrderPayload,
  type Fulfilment,
  type MenuSnapshot,
  type PaymentStatus,
  type PricedLine,
  type PrepStatus,
  type SyncEvent,
} from '@kennko/core'
import type postgres from 'postgres'
import { creditOrderPoints, dropOrderPoints } from '../loyalty/points.js'
import { recordVoucherSale } from '../loyalty/vouchers.js'
import { readMenuVersion } from '../menu/read.js'
import { PREP_PUSH_EVENTS } from '../push/notify.js'
import type { Applied } from './apply.js'
import { onOrderCancelled } from './loyalty-events.js'

type Tx = postgres.TransactionSql
type EventOf<K extends SyncEvent['kind']> = Extract<SyncEvent, { kind: K }>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_MS = 86_400_000

const applied = (reason: string | null = null): Applied => ({ result: 'applied', reason, flags: [] })
const held = (reason: string): Applied => ({ result: 'held', reason, flags: [] })
const flagged = (reason: string, flags: string[] = []): Applied => ({ result: 'flagged', reason, flags })

/**
 * The arithmetic every stored order must satisfy (Ruling 4). The table checks cover the order
 * totals and the cash payment; the line check keeps a line from contradicting its own prices.
 */
export function totalsAreConsistent(p: CounterOrderPayload): boolean {
  if (p.discountCentavos > p.subtotalCentavos) return false
  if (p.totalCentavos !== p.subtotalCentavos - p.discountCentavos) return false
  const { method, tenderedCentavos, changeCentavos } = p.payment
  if (method === 'cash' && tenderedCentavos !== null && changeCentavos !== null && tenderedCentavos - changeCentavos !== p.totalCentavos) {
    return false
  }
  return p.lines.every(
    (l) => l.lineTotalCentavos === (l.basePriceCentavos + l.modifiers.reduce((sum, m) => sum + m.priceCentavos, 0)) * l.quantity,
  )
}

/** The ids among `ids` that are uuids present in `table`. */
async function existing(tx: Tx, table: 'menu_items' | 'menu_variants' | 'options', ids: (string | undefined)[]): Promise<Set<string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== undefined && UUID.test(id)))]
  if (wanted.length === 0) return new Set()
  const rows = await tx<{ id: string }[]>`select id from ${tx(table)} where id = any(${wanted}::uuid[])`
  return new Set(rows.map((r) => r.id))
}

/**
 * A sale rung at the till. Stored as sent whenever the arithmetic holds; anything that needs a
 * human's eye is flagged, never refused. Flags: `unknown_version` (version null or not published;
 * stored null), `reprice_mismatch`, `ticket_duplicate`, `clock_skew`.
 */
export async function applyOrderCreated(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.created'>,
  staffId: string | null,
  now: Date,
): Promise<Applied> {
  const p = event.payload
  const [shift] = await tx<{ opened_by_staff: string | null }[]>`select opened_by_staff from shifts where id = ${p.shiftId}`
  if (!shift) return held('shift_unknown')
  if (!totalsAreConsistent(p)) return held('invalid: totals')
  // An order id already stored (sent again under a new event id) is not written twice.
  const [already] = await tx<{ subtotal_centavos: number; discount_centavos: number; total_centavos: number }[]>`
    select subtotal_centavos, discount_centavos, total_centavos from orders where id = ${p.orderId}`
  if (already) {
    const same =
      already.subtotal_centavos === p.subtotalCentavos &&
      already.discount_centavos === p.discountCentavos &&
      already.total_centavos === p.totalCentavos
    return same ? applied('already_recorded') : flagged('already_recorded_differs')
  }
  // A payment id is the till's; one already on another order would fail the insert on every retry.
  const [payTaken] = await tx`select 1 from payments where id = ${p.payment.id}`
  if (payTaken) return held('invalid: payment_id_taken')

  const flags: string[] = []
  const snapshot: MenuSnapshot | null = p.menuVersion === null ? null : await readMenuVersion(tx, p.menuVersion)
  // With nothing to re-price against, at least the subtotal must be the sum of the lines.
  if (!snapshot && p.subtotalCentavos !== p.lines.reduce((sum, l) => sum + l.lineTotalCentavos, 0)) return held('invalid: totals')
  if (!snapshot) flags.push('unknown_version')
  else if (!repriceCounterOrder(snapshot, p).matches) flags.push('reprice_mismatch')
  const [dup] = await tx`
    select 1 from orders
    where device_id = ${deviceId} and business_day = ${p.businessDay} and ticket_series = 'C' and ticket_number = ${p.ticketNumber}
    limit 1`
  if (dup) flags.push('ticket_duplicate')
  if (Math.abs(Date.parse(p.businessDay) - Date.parse(manilaDay(now.getTime()))) > DAY_MS) flags.push('clock_skew')

  const items = new Map((snapshot?.categories ?? []).flatMap((c) => c.items).map((i) => [i.id, i]))
  const groups = snapshot?.optionGroups ?? []
  const variantOf = (line: CounterOrderPayload['lines'][number]) =>
    items.get(line.menuItemId)?.variants.find((v) => v.code === line.size)
  const groupNameOf = (itemId: string, optionId: string) => {
    const item = items.get(itemId)
    const group = groups.find((g) => (item ? item.optionGroupIds.includes(g.id) : true) && g.options.some((o) => o.id === optionId))
    return group?.name ?? ''
  }
  const knownItems = await existing(tx, 'menu_items', p.lines.map((l) => l.menuItemId))
  const knownVariants = await existing(tx, 'menu_variants', p.lines.map((l) => variantOf(l)?.id))
  const knownOptions = await existing(tx, 'options', p.lines.flatMap((l) => l.modifiers.map((m) => m.id)))
  // Without a snapshot, a known item's variant is found by its size code.
  const variantsBySize = new Map<string, string>()
  if (!snapshot && knownItems.size > 0) {
    const rows = await tx<{ id: string; item_id: string; code: string }[]>`
      select id, item_id, code from menu_variants where item_id = any(${[...knownItems]}::uuid[])`
    for (const r of rows) variantsBySize.set(`${r.item_id}|${r.code}`, r.id)
  }

  const discount = p.discount
  await tx`
    insert into orders (
      id, channel, fulfilment, prep_status, payment_status, business_day, ticket_series, ticket_number,
      menu_version, customer_name, subtotal_centavos, discount_centavos, total_centavos,
      discount_label, discount_kind, discount_value, flags, device_id, shift_id, opened_by_staff,
      created_at, received_at, updated_at
    ) values (
      ${p.orderId}, 'counter', ${p.fulfilment}, 'placed', 'paid', ${p.businessDay}, 'C', ${p.ticketNumber},
      ${snapshot ? snapshot.version : null}, ${p.customerName}, ${p.subtotalCentavos}, ${p.discountCentavos}, ${p.totalCentavos},
      ${discount?.label ?? null}, ${discount?.kind ?? null}, ${discount?.value ?? null}, ${flags}::text[],
      ${deviceId}, ${p.shiftId}, ${shift.opened_by_staff},
      ${event.occurredAt}, ${now}, ${now}
    )`

  for (const line of p.lines) {
    const itemId = knownItems.has(line.menuItemId) ? line.menuItemId : null
    const variant = variantOf(line)
    const variantId =
      variant && knownVariants.has(variant.id) ? variant.id : itemId ? (variantsBySize.get(`${itemId}|${line.size}`) ?? null) : null
    const [row] = await tx<{ id: string }[]>`
      insert into order_lines (
        order_id, item_id, variant_id, item_name, variant_code, variant_label, unit_price_centavos,
        quantity, line_total_centavos, ice_level, ice_serve, note, is_reward, created_at
      ) values (
        ${p.orderId}, ${itemId}, ${variantId}, ${line.name}, ${line.size}, ${variant?.label ?? SIZE_LABELS[line.size]},
        ${line.basePriceCentavos}, ${line.quantity}, ${line.lineTotalCentavos}, ${line.iceLevel}, ${line.iceServe},
        ${line.note}, ${line.reward === true}, ${event.occurredAt}
      ) returning id`
    for (const m of line.modifiers) {
      await tx`
        insert into order_line_options (line_id, option_id, group_name, option_name, price_centavos)
        values (${row!.id}, ${knownOptions.has(m.id) ? m.id : null}, ${groupNameOf(line.menuItemId, m.id)}, ${m.name},
                ${m.priceCentavos})`
    }
  }

  const pay = p.payment
  await tx`
    insert into payments (id, order_id, method, amount_centavos, tendered_centavos, change_centavos, reference,
      status, device_id, recorded_at)
    values (${pay.id}, ${p.orderId}, ${pay.method}, ${p.totalCentavos}, ${pay.tenderedCentavos}, ${pay.changeCentavos},
      ${pay.reference}, 'recorded', ${deviceId}, ${event.occurredAt})`
  if (p.voucherId) await recordVoucherSale(tx, p.voucherId, p.orderId, now)

  const reason = flags.length > 0 ? flags.join(',') : null
  await tx`
    insert into order_events (id, device_id, order_id, kind, to_value, staff_id, occurred_at, received_at, result, reason)
    values (${event.id}, ${deviceId}, ${p.orderId}, 'created', 'placed', ${staffId}, ${event.occurredAt}, ${now},
      ${reason ? 'flagged' : 'applied'}, ${reason})`

  return reason ? flagged(reason, flags) : applied()
}

type OrderState = { channel: string; prep_status: PrepStatus; fulfilment: Fulfilment; payment_status: PaymentStatus }

/**
 * An order event already stored under this id. The receipt is keyed (device_id, id), but a re-paired
 * till resends its outbox under a new device id; order_events is keyed by id alone, so the second
 * insert would fail on every retry and block the order. Such an event is answered as recorded.
 */
async function eventRecorded(tx: Tx, eventId: string): Promise<boolean> {
  const [row] = await tx`select 1 from order_events where id = ${eventId}`
  return row !== undefined
}

async function loadOrder(tx: Tx, orderId: string): Promise<OrderState | undefined> {
  // Locked so a prep change and a cancel for the same order (or an admin action) cannot interleave.
  const [row] = await tx<OrderState[]>`select channel, prep_status, fulfilment, payment_status from orders where id = ${orderId} for update`
  return row
}

/**
 * Counter prep changes apply in the order received (Plan 4 Ruling 7); a cancelled order stays cancelled.
 * Online prep (Plan 5 Rulings 3, 5, 6) moves forward only, checked against the order as the server
 * finds it, so whichever of admin and the till the server hears first wins. Only a real move owes
 * the customer a push, which the caller sends after commit.
 */
export async function applyPrepStatus(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.prep_status'>,
  staffId: string | null,
  now: Date,
): Promise<Applied> {
  const { orderId, to } = event.payload
  if (await eventRecorded(tx, event.id)) return applied('already_recorded')
  const order = await loadOrder(tx, orderId)
  if (!order) return held('order_unknown')
  if (order.channel !== 'counter') return applyOnlinePrep(tx, deviceId, event, staffId, now, order)
  if (order.prep_status === 'cancelled') return applied('already_cancelled')
  // Voids come through order.cancelled; a counter order is never out for delivery.
  if (to === 'cancelled' || to === 'out_for_delivery') return flagged('not_for_counter')
  await tx`update orders set prep_status = ${to}, updated_at = ${now} where id = ${orderId}`
  await tx`
    insert into order_events (id, device_id, order_id, kind, from_value, to_value, staff_id, occurred_at, received_at)
    values (${event.id}, ${deviceId}, ${orderId}, 'prep_status', ${order.prep_status}, ${to}, ${staffId},
      ${event.occurredAt}, ${now})`
  return applied()
}

async function applyOnlinePrep(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.prep_status'>,
  staffId: string | null,
  now: Date,
  order: OrderState,
): Promise<Applied> {
  const { orderId, to } = event.payload
  const isCashPickup = order.payment_status === 'unpaid' && order.fulfilment === 'pickup'
  switch (onlinePrepDecision(order.prep_status, to, order.fulfilment, order.payment_status, isCashPickup)) {
    case 'cancelled':
      return applied('already_cancelled')
    case 'not_paid':
      return flagged('not_paid')
    case 'refused':
      return flagged('not_from_till')
    case 'same':
      return applied('already_there')
    case 'conflict':
      return applied('prep_conflict')
    case 'move':
      break
  }
  const nextPaymentStatus = isCashPickup && to === 'completed' ? 'paid' : order.payment_status
  // The row is locked, so this always matches; the condition keeps it a forward step even so.
  const [row] = await tx`
    update orders set prep_status = ${to}, payment_status = ${nextPaymentStatus}, updated_at = ${now}
    where id = ${orderId} and prep_status = ${order.prep_status}
    returning id`
  if (!row) return applied('prep_conflict')
  if (isCashPickup && to === 'completed') {
    await tx`
      update payments
      set status = 'verified', verified_by = ${staffId}, verified_at = ${now},
          tendered_centavos = case when method = 'cash' then amount_centavos else tendered_centavos end,
          change_centavos = case when method = 'cash' then 0 else change_centavos end
      where order_id = ${orderId} and status = 'unpaid'`
    await creditOrderPoints(tx, orderId, now)
  }
  await tx`
    insert into order_events (id, device_id, order_id, kind, from_value, to_value, staff_id, occurred_at, received_at)
    values (${event.id}, ${deviceId}, ${orderId}, 'prep_status', ${order.prep_status}, ${to}, ${staffId},
      ${event.occurredAt}, ${now})`
  const push = PREP_PUSH_EVENTS[to]
  return push ? { ...applied(), notify: { orderId, event: push } } : applied()
}

/**
 * A void at the till: works for both counter orders and online orders. The order is cancelled and its live payment
 * refunded (or rejected if unpaid/pending); its points are reversed, its stamp removed and any free-drink claim released.
 */
export async function applyCancelled(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.cancelled'>,
  staffId: string | null,
  now: Date,
): Promise<Applied> {
  const { orderId, reason } = event.payload
  if (await eventRecorded(tx, event.id)) return applied('already_recorded')
  const order = await loadOrder(tx, orderId)
  if (!order) return held('order_unknown')
  if (order.prep_status === 'cancelled') return applied('already_cancelled')

  const nextPaymentStatus =
    order.payment_status === 'paid' ? 'refunded' : order.payment_status === 'unpaid' || order.payment_status === 'pending_verification' ? 'rejected' : order.payment_status
  const nextPaymentRowStatus = order.payment_status === 'paid' ? 'refunded' : 'rejected'

  await tx`
    update orders set prep_status = 'cancelled', payment_status = ${nextPaymentStatus}, cancelled_at = ${event.occurredAt},
      cancelled_by_staff = ${staffId}, cancel_reason = ${reason}, updated_at = ${now}
    where id = ${orderId}`
  await tx`update payments set status = ${nextPaymentRowStatus} where order_id = ${orderId} and status <> 'rejected'`
  await tx`
    insert into order_events (id, device_id, order_id, kind, from_value, to_value, staff_id, occurred_at, received_at, reason)
    values (${event.id}, ${deviceId}, ${orderId}, 'cancelled', ${order.prep_status}, 'cancelled', ${staffId},
      ${event.occurredAt}, ${now}, ${reason})`
  await onOrderCancelled(tx, orderId, now)
  if (order.channel === 'online') {
    return { ...applied(), notify: { orderId, event: 'problem' } }
  }
  return applied()
}

/**
 * Manual staff note edited on the POS, regardless of the order's status (counter or online).
 */
export async function applyOrderNote(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.note'>,
  staffId: string | null,
  now: Date,
): Promise<Applied> {
  const { orderId, note } = event.payload
  if (await eventRecorded(tx, event.id)) return applied('already_recorded')
  const order = await loadOrder(tx, orderId)
  if (!order) return held('order_unknown')
  const stored = note.trim() ? note.trim() : null
  await tx`update orders set staff_note = ${stored}, updated_at = ${now} where id = ${orderId}`
  await tx`
    insert into order_events (id, device_id, order_id, kind, to_value, staff_id, occurred_at, received_at)
    values (${event.id}, ${deviceId}, ${orderId}, 'note', ${note}, ${staffId}, ${event.occurredAt}, ${now})`
  return applied()
}

/**
 * Payment method changed on the POS, regardless of the order's status (counter or online).
 */
export async function applyPaymentMethod(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.payment_method'>,
  staffId: string | null,
  now: Date,
): Promise<Applied> {
  const { orderId, method, tenderedCentavos, changeCentavos, reference } = event.payload
  if (await eventRecorded(tx, event.id)) return applied('already_recorded')
  const order = await loadOrder(tx, orderId)
  if (!order) return held('order_unknown')
  const [pay] = await tx<{ id: string; method: string; amount_centavos: number }[]>`
    select id, method, amount_centavos from payments
    where order_id = ${orderId}
    order by (status = 'rejected'), recorded_at desc
    limit 1`
  if (!pay) return flagged('payment_missing')
  const tendered = method === 'cash' ? (tenderedCentavos ?? pay.amount_centavos) : null
  const change = method === 'cash' ? (changeCentavos ?? Math.max(0, tendered! - pay.amount_centavos)) : null
  const ref = method === 'cash' ? null : reference
  await tx`
    update payments
    set method = ${method}, tendered_centavos = ${tendered}, change_centavos = ${change}, reference = ${ref}
    where id = ${pay.id}`
  await tx`update orders set updated_at = ${now} where id = ${orderId}`
  await tx`
    insert into order_events (id, device_id, order_id, kind, from_value, to_value, staff_id, occurred_at, received_at)
    values (${event.id}, ${deviceId}, ${orderId}, 'payment', ${pay.method}, ${method}, ${staffId},
      ${event.occurredAt}, ${now})`
  return applied()
}

const optionNames = (names: string[]) => [...names].sort().join('\n')

/**
 * Makes one drink of a stored sale Large. The till says which line it was, as sold; a line of 2 or more keeps the rest
 * and the Large one becomes a line of its own. False when no stored line matches.
 */
async function upsizeLine(tx: Tx, orderId: string, from: PricedLine, to: PricedLine): Promise<boolean> {
  const rows = await tx<{ id: string; item_id: string | null; options: string[] }[]>`
    select l.id, l.item_id, coalesce((select array_agg(o.option_name) from order_line_options o where o.line_id = l.id), '{}') as options
    from order_lines l
    where l.order_id = ${orderId} and not l.is_reward and l.item_name = ${from.name} and l.variant_code = ${from.size}
      and l.unit_price_centavos = ${from.basePriceCentavos} and l.quantity = ${from.quantity}
      and l.line_total_centavos = ${from.lineTotalCentavos} and l.note = ${from.note}
      and l.ice_level is not distinct from ${from.iceLevel} and l.ice_serve is not distinct from ${from.iceServe}
    order by l.id`
  const wanted = optionNames(from.modifiers.map((m) => m.name))
  const row = rows.find((r) => optionNames(r.options) === wanted)
  if (!row) return false
  const [variant] = row.item_id
    ? await tx<{ id: string; label: string }[]>`select id, label from menu_variants where item_id = ${row.item_id} and code = ${to.size}`
    : []
  const label = variant?.label ?? SIZE_LABELS[to.size]
  if (from.quantity === 1) {
    await tx`
      update order_lines set variant_id = ${variant?.id ?? null}, variant_code = ${to.size}, variant_label = ${label},
        unit_price_centavos = ${to.basePriceCentavos}, line_total_centavos = ${to.lineTotalCentavos}
      where id = ${row.id}`
    return true
  }
  await tx`
    update order_lines set quantity = quantity - 1, line_total_centavos = line_total_centavos / quantity * (quantity - 1)
    where id = ${row.id}`
  const [added] = await tx<{ id: string }[]>`
    insert into order_lines (
      order_id, item_id, variant_id, item_name, variant_code, variant_label, unit_price_centavos,
      quantity, line_total_centavos, ice_level, ice_serve, note, is_reward, created_at
    )
    select order_id, item_id, ${variant?.id ?? null}, item_name, ${to.size}, ${label}, ${to.basePriceCentavos},
      1, ${to.lineTotalCentavos}, ice_level, ice_serve, note, false, created_at
    from order_lines where id = ${row.id}
    returning id`
  await tx`
    insert into order_line_options (line_id, option_id, group_name, option_name, price_centavos)
    select ${added!.id}, option_id, group_name, option_name, price_centavos from order_line_options where line_id = ${row.id}`
  return true
}

/**
 * A voucher put on a counter sale after it was rung up. The till used the voucher up online first; this records which
 * sale it went on (so a void gives it back), the new totals and the points they earn.
 */
export async function applyOrderVoucher(
  tx: Tx,
  deviceId: string,
  event: EventOf<'order.voucher'>,
  staffId: string | null,
  now: Date,
): Promise<Applied> {
  const p = event.payload
  if (await eventRecorded(tx, event.id)) return applied('already_recorded')
  const order = await loadOrder(tx, p.orderId)
  if (!order) return held('order_unknown')
  if (order.channel !== 'counter') return flagged('not_for_online')
  if (order.prep_status === 'cancelled') {
    // Cancelled in admin before this arrived: the customer keeps their voucher.
    await recordVoucherSale(tx, p.voucherId, p.orderId, now)
    await onOrderCancelled(tx, p.orderId, now)
    return applied('already_cancelled')
  }
  const [was] = await tx<{ customer_id: string | null; subtotal_centavos: number; discount_centavos: number }[]>`
    select customer_id, subtotal_centavos, discount_centavos from orders where id = ${p.orderId}`
  // Noted first: whatever happens to the totals, voiding this sale has to give the voucher back.
  await recordVoucherSale(tx, p.voucherId, p.orderId, now)
  if (p.recordOnly) {
    const [spent] = await tx`select 1 from customer_vouchers where id = ${p.voucherId} and used_order_id = ${p.orderId}`
    if (!spent) return flagged('voucher_unknown')
    await tx`
      insert into order_events (id, device_id, order_id, kind, to_value, staff_id, occurred_at, received_at, result, reason)
      values (${event.id}, ${deviceId}, ${p.orderId}, 'voucher', ${p.discount.label}, ${staffId}, ${event.occurredAt}, ${now},
        'applied', null)`
    return applied()
  }
  if (was!.discount_centavos > 0) return flagged('already_discounted')
  const [spent] = await tx`select 1 from customer_vouchers where id = ${p.voucherId} and used_order_id = ${p.orderId}`
  if (!spent) return flagged('voucher_unknown')
  const { from, to } = p.upsize ?? { from: null, to: null }
  const lineOk = (l: PricedLine) =>
    l.lineTotalCentavos === (l.basePriceCentavos + l.modifiers.reduce((sum, m) => sum + m.priceCentavos, 0)) * l.quantity
  const grew = from && to ? to.basePriceCentavos - from.basePriceCentavos : 0
  if (
    p.discountCentavos > p.subtotalCentavos ||
    p.totalCentavos !== p.subtotalCentavos - p.discountCentavos ||
    p.subtotalCentavos !== was!.subtotal_centavos + grew ||
    (from && to && (!lineOk(from) || !lineOk(to) || to.quantity !== 1)) ||
    (p.tenderedCentavos !== null && p.tenderedCentavos - (p.changeCentavos ?? 0) !== p.totalCentavos)
  ) return flagged('totals_differ')

  const found = from && to ? await upsizeLine(tx, p.orderId, from, to) : true
  await tx`
    update orders set subtotal_centavos = ${p.subtotalCentavos}, discount_centavos = ${p.discountCentavos},
      total_centavos = ${p.totalCentavos}, discount_label = ${p.discount.label}, discount_kind = ${p.discount.kind},
      discount_value = ${p.discount.value}, updated_at = ${now}
    where id = ${p.orderId}`
  await tx`
    update payments set amount_centavos = ${p.totalCentavos},
      tendered_centavos = case when method = 'cash' then ${p.tenderedCentavos}::int else tendered_centavos end,
      change_centavos = case when method = 'cash' then ${p.changeCentavos}::int else change_centavos end
    where order_id = ${p.orderId} and status <> 'rejected'`
  if (was!.customer_id !== null) {
    await dropOrderPoints(tx, p.orderId, was!.customer_id)
    await creditOrderPoints(tx, p.orderId, now)
  }
  const reason = found ? null : 'line_unknown'
  await tx`
    insert into order_events (id, device_id, order_id, kind, to_value, staff_id, occurred_at, received_at, result, reason)
    values (${event.id}, ${deviceId}, ${p.orderId}, 'voucher', ${p.discount.label}, ${staffId}, ${event.occurredAt}, ${now},
      ${found ? 'applied' : 'flagged'}, ${reason})`
  return found ? applied() : flagged('line_unknown')
}
