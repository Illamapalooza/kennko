import { formatPesos } from './money.ts'

export type VoucherDiscountKind = 'amount' | 'percent' | 'free_upsize' | 'free_drink'

/** `discountValue` sentinel on `free_drink` vouchers that denotes a Free XL Drink (22oz). */
export const FREE_XL_DRINK_VALUE = 2

export type VoucherRule = {
  discountKind: VoucherDiscountKind
  discountValue: number
  minOrderCentavos: number
}

export type VoucherCartLine = {
  size: string
  basePriceCentavos: number
  quantity: number
  isFood?: boolean
  /** Menu Medium price for this drink (for calculating Free Upsize delta on Large drinks). */
  mediumPriceCentavos?: number | null
  /** Menu Large price for this drink (for calculating Free Upsize delta on Large drinks). */
  largePriceCentavos?: number | null
}

export type VoucherDiscountResult =
  | { ok: true; discountCentavos: number }
  | { ok: false; message: string }

export function formatVoucherBenefit(kind: VoucherDiscountKind, value: number): string {
  switch (kind) {
    case 'amount':
      return `${formatPesos(value)} off`
    case 'percent':
      return `${value}% off`
    case 'free_upsize':
      return 'Free upsize'
    case 'free_drink':
      return value >= FREE_XL_DRINK_VALUE ? 'Free XL drink' : 'Free drink'
  }
}

/**
 * Computes the exact integer-centavo discount a voucher gives on a cart.
 * Shared across POS, Web online checkout, and API order creation so totals always match.
 */
export function computeVoucherDiscount(
  voucher: VoucherRule,
  subtotalCentavos: number,
  lines: VoucherCartLine[],
): VoucherDiscountResult {
  if (subtotalCentavos <= 0 || lines.length === 0) {
    return { ok: false, message: 'Add items to your order before applying a voucher.' }
  }
  if (voucher.minOrderCentavos > 0 && subtotalCentavos < voucher.minOrderCentavos) {
    return {
      ok: false,
      message: `This voucher needs a minimum order of ${formatPesos(voucher.minOrderCentavos)}.`,
    }
  }

  switch (voucher.discountKind) {
    case 'amount': {
      const discountCentavos = Math.max(0, Math.min(subtotalCentavos, voucher.discountValue))
      return { ok: true, discountCentavos }
    }
    case 'percent': {
      const discountCentavos = Math.max(0, Math.min(subtotalCentavos, Math.round((subtotalCentavos * voucher.discountValue) / 100)))
      return { ok: true, discountCentavos }
    }
    case 'free_upsize': {
      const deltas: number[] = []
      for (const l of lines) {
        if (l.isFood || l.quantity < 1) continue
        if (l.size !== 'L') continue
        const mPrice = l.mediumPriceCentavos
        const lPrice = l.largePriceCentavos ?? l.basePriceCentavos
        if (typeof mPrice === 'number' && mPrice > 0 && lPrice > mPrice) {
          deltas.push(lPrice - mPrice)
        }
      }
      if (deltas.length === 0) {
        return { ok: false, message: 'Add a Large drink to apply Free Upsize.' }
      }
      const best = Math.max(...deltas)
      return { ok: true, discountCentavos: Math.min(subtotalCentavos, best) }
    }
    case 'free_drink': {
      const xlOnly = voucher.discountValue >= FREE_XL_DRINK_VALUE
      const drinkPrices = lines
        .filter((l) => !l.isFood && l.quantity >= 1 && l.basePriceCentavos > 0 && (!xlOnly || l.size === 'XL'))
        .map((l) => l.basePriceCentavos)
      if (drinkPrices.length === 0) {
        return {
          ok: false,
          message: xlOnly ? 'Add an XL drink to apply Free XL Drink.' : 'Add a drink to apply Free Drink.',
        }
      }
      const chosen = Math.min(...drinkPrices)
      return { ok: true, discountCentavos: Math.min(subtotalCentavos, chosen) }
    }
  }
}
