import { CODE_ALPHABET, STAMPS_PER_CARD, STAMP_VOUCHER_5TH, formatPesos, formatVoucherBenefit, type Order, type OrderVoucherPlan, type PaymentMethod, type TillCustomer, type TillVoucher } from '@kennko/core'

/** `KC-7F3-…-XAM`: the middle group stays off the screen everywhere but the add-customer window. */
export function maskCode(code: string): string {
  const bare = code.toUpperCase().replace(/[\s-]+/g, '').replace(/^KC(?=.{9}$)/, '')
  if (bare.length !== 9) return ''
  return `KC-${bare.slice(0, 3)}-…-${bare.slice(6)}`
}

/** What the till shows once a code has been looked up (or could not be). It leads with the cat's name when there is one. */
export function customerLine(c: TillCustomer | null, note?: string): string {
  if (!c) return note || 'Will confirm when back online'
  if (c.stampMode === 'paper') return 'Paper card: stamp their paper card'
  const ready = c.fullCards > 0 ? ` · ${c.fullCards === 1 ? 'Free drink ready' : `${c.fullCards} free drinks ready`}` : ''
  const lead = c.catName ? `${c.catName} ·` : 'Card'
  return `${lead} ${maskCode(c.code)} · ${c.stamps} of ${STAMPS_PER_CARD} stamps${ready}`
}

/** The code field as it is typed: upper case, `KC-` in front, grouped in threes, at most nine symbols. */
export function typedCode(input: string): string {
  // The box shows its own value back with "KC-" in front; drop that first, or every keystroke would add another KC.
  // A bare code may itself start with K and C, so without the dash KC is only a prefix on an 11-symbol input.
  let s = input.toUpperCase().trimStart().replace(/^KC\s*-/, '').replace(/[\s-]+/g, '')
  if (s.startsWith('KC') && s.length > 9) s = s.slice(2)
  const symbols = [...s].filter((ch) => CODE_ALPHABET.includes(ch)).slice(0, 9).join('')
  if (!symbols) return ''
  return `KC-${symbols.match(/.{1,3}/g)!.join('-')}`
}

/** The counter ticket's stamp button: null when there is nothing to stamp. A sale of only the free drink earns no stamp. */
export function stampButtonLabel(order: Pick<Order, 'customerCode' | 'stamped' | 'status' | 'lines'>): string | null {
  if (!order.customerCode || order.status === 'voided') return null
  if (order.stamped) return 'Stamped'
  if (order.lines.every((l) => l.reward)) return null
  return 'Stamp card'
}

/** The same button on the Orders board, where a sale without a card can still be stamped: the card is scanned first. */
export function boardStampLabel(order: Pick<Order, 'customerCode' | 'stamped' | 'status' | 'lines'>): string | null {
  return stampButtonLabel({ ...order, customerCode: order.customerCode ?? 'none' })
}

/** Whether a voucher can still go on a counter sale. It takes one discount, and its till must be open. */
export function canTakeVoucher(order: Pick<Order, 'status' | 'discountCentavos' | 'totalCentavos'>): boolean {
  return order.status !== 'voided' && order.discountCentavos === 0 && order.totalCentavos > 0
}

/** True when the customer has reached the 4th stamp and their 5th drink has a free upsize ready. */
export function isFifthDrink(c: TillCustomer | null | undefined): boolean {
  return Boolean(c) && c!.stampMode !== 'paper' && c!.stamps === STAMP_VOUCHER_5TH
}

/** A voucher's name, with what it gives when the name does not already say so. */
export function voucherLabel(v: Pick<TillVoucher, 'name' | 'discountKind' | 'discountValue'>): string {
  const benefit = formatVoucherBenefit(v.discountKind, v.discountValue)
  return v.name.toLowerCase().includes(benefit.toLowerCase()) ? v.name : `${v.name} (${benefit})`
}

/** What staff are told after a stamp when the card has something to use, or null. */
export function voucherNews(vouchers: TillVoucher[]): string | null {
  if (vouchers.length === 0) return null
  return `Stamped. They can use: ${vouchers.map((v) => v.name).join(', ')}. Tap Voucher.`
}

const GIVE_BACK: Record<PaymentMethod, string> = { cash: 'in cash', gcash: 'by GCash', bank: 'by bank transfer' }

/** What applying the voucher does, in words. `paid` is how the order was paid, or null when it is not paid yet. */
export function voucherOutcome(plan: OrderVoucherPlan, paid: PaymentMethod | null): string {
  const large = plan.upsize ? `One ${plan.upsize.from.name} becomes Large. ` : ''
  const total = formatPesos(plan.totalCentavos)
  if (plan.giveBackCentavos === 0) return `${large}The total stays ${total}.`
  if (paid === null) return `${large}The new total is ${total}.`
  return `${large}The new total is ${total}. Give back ${formatPesos(plan.giveBackCentavos)} ${GIVE_BACK[paid]}.`
}

/** What recording a voucher without changing the price does, in words. */
export function voucherRecordOutcome(totalCentavos: number): string {
  return `Marks this voucher used without changing the ${formatPesos(totalCentavos)} total.`
}

/** The online ticket's card button, from the `card` the pull carries. */
export function onlineCardLabel(card: 'stamp' | 'stamped' | 'paper' | null | undefined): string | null {
  if (card === 'stamp') return 'Stamp at pickup'
  if (card === 'stamped') return 'Stamped'
  if (card === 'paper') return 'Paper card'
  return null
}

/**
 * Makes one drink the free one. A line of 2 or more becomes 1 free + the rest; any earlier free mark moves here
 * (a cart holds at most one free drink).
 */
export function splitReward<T extends { key: string; quantity: number; reward?: boolean }>(lines: T[], key: string, newKey: () => string): T[] {
  const plain = (l: T): T => { const { reward: _reward, ...rest } = l; return rest as T }
  return lines.flatMap((l): T[] => {
    if (l.key !== key) return [plain(l)]
    if (l.quantity <= 1) return [{ ...l, reward: true }]
    return [{ ...l, quantity: 1, reward: true }, { ...plain(l), key: newKey(), quantity: l.quantity - 1 }]
  })
}
