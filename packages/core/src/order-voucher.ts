import { cleanDiscount, lineTotal, totals, type Discount, type PricedLine, type Totals } from './cart.ts'
import { findItem, isFoodItem, type Menu } from './menu.ts'
import { formatPesos } from './money.ts'
import type { TillVoucher } from './sync.ts'
import { computeVoucherDiscount } from './voucher.ts'

/** One drink of an order made Large: which line, the line as it was, and that one drink as it is now. */
export type VoucherUpsize = { index: number; from: PricedLine; to: PricedLine }

export type OrderVoucherPlan = Totals & {
  lines: PricedLine[]
  discount: Discount
  upsize: VoucherUpsize | null
  /** What the customer paid too much, now that the voucher is on. 0 for a Medium made Large. */
  giveBackCentavos: number
}

export type OrderVoucherResult = { ok: true; plan: OrderVoucherPlan } | { ok: false; message: string }

const priceOf = (menu: Menu, line: PricedLine, size: 'M' | 'L') =>
  findItem(menu, line.menuItemId)?.prices.find((p) => p.size === size)?.priceCentavos ?? null

/** What a free upsize is worth on this line, or null when it cannot take one. */
function upsizeWorth(menu: Menu, line: PricedLine): number | null {
  if (line.reward || isFoodItem(menu, line.menuItemId)) return null
  const other = line.size === 'M' ? priceOf(menu, line, 'L') : line.size === 'L' ? priceOf(menu, line, 'M') : null
  if (other === null) return null
  const worth = line.size === 'M' ? other - line.basePriceCentavos : line.basePriceCentavos - other
  return worth > 0 ? worth : null
}

/** The lines a free upsize can go on: a Medium that comes in Large, or a drink already rung up as Large. */
export function upsizableLines(menu: Menu, lines: PricedLine[]): number[] {
  return lines.flatMap((line, i) => (upsizeWorth(menu, line) === null ? [] : [i]))
}

/** Makes one drink of the line at `index` Large. A line of 2 or more keeps the rest as they were, just before it. */
export function makeOneLarge<T extends { size: string; quantity: number }>(lines: T[], index: number): T[] {
  return lines.flatMap((line, i): T[] => {
    if (i !== index) return [line]
    const large = { ...line, size: 'L', quantity: 1 }
    return line.quantity > 1 ? [{ ...line, quantity: line.quantity - 1 }, large] : [large]
  })
}

/**
 * What an order becomes when a voucher goes on after it was rung up. A free upsize turns one Medium into a Large and
 * takes the difference off, so the total stays; on a drink already Large, and for every other voucher, the total drops
 * and `giveBackCentavos` says by how much. `lineIndex` picks the drink to upsize; it may be left out when only one can be.
 */
export function planOrderVoucher(
  menu: Menu,
  order: { lines: PricedLine[]; discountCentavos: number; totalCentavos: number },
  voucher: TillVoucher,
  lineIndex: number | null = null,
): OrderVoucherResult {
  if (order.discountCentavos > 0) return { ok: false, message: 'This order already has a discount.' }
  const before = totals(order.lines, null).subtotalCentavos
  if (voucher.minOrderCentavos > before) {
    return { ok: false, message: `This voucher needs a minimum order of ${formatPesos(voucher.minOrderCentavos)}.` }
  }

  let lines = order.lines
  let upsize: VoucherUpsize | null = null
  let value: number
  if (voucher.discountKind === 'free_upsize') {
    const can = upsizableLines(menu, lines)
    if (can.length === 0) return { ok: false, message: 'No drink on this order can be upsized.' }
    const index = lineIndex ?? (can.length === 1 ? can[0]! : null)
    if (index === null || !can.includes(index)) return { ok: false, message: 'Choose the drink to upsize.' }
    const from = lines[index]!
    value = upsizeWorth(menu, from)!
    if (from.size === 'M') {
      const basePriceCentavos = from.basePriceCentavos + value
      const to: PricedLine = { ...from, size: 'L', quantity: 1, basePriceCentavos, lineTotalCentavos: lineTotal({ ...from, basePriceCentavos, quantity: 1 }) }
      upsize = { index, from, to }
      const rest = from.quantity - 1
      lines = lines.flatMap((line, i) => (i !== index ? [line]
        : rest > 0 ? [{ ...from, quantity: rest, lineTotalCentavos: lineTotal({ ...from, quantity: rest }) }, to] : [to]))
    }
  } else {
    const found = computeVoucherDiscount(voucher, before, lines.map((l) => ({
      size: l.size, basePriceCentavos: l.basePriceCentavos, quantity: l.quantity, isFood: isFoodItem(menu, l.menuItemId),
    })))
    if (!found.ok) return found
    value = found.discountCentavos
  }
  if (value <= 0) return { ok: false, message: 'This voucher takes nothing off this order.' }

  const discount = cleanDiscount({ label: `${voucher.name} (${voucher.code})`, kind: 'amount', value })!
  const sums = totals(lines, discount)
  return { ok: true, plan: { ...sums, lines, discount, upsize, giveBackCentavos: order.totalCentavos - sums.totalCentavos } }
}
