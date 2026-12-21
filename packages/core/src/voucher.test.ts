import { describe, expect, it } from 'vitest'
import { computeVoucherDiscount, formatVoucherBenefit, type VoucherCartLine } from './voucher.ts'

const latteM: VoucherCartLine = {
  size: 'M',
  basePriceCentavos: 12000,
  quantity: 1,
  isFood: false,
  mediumPriceCentavos: 12000,
  largePriceCentavos: 14000,
}

const latteL: VoucherCartLine = {
  size: 'L',
  basePriceCentavos: 14000,
  quantity: 1,
  isFood: false,
  mediumPriceCentavos: 12000,
  largePriceCentavos: 14000,
}

const pastry: VoucherCartLine = {
  size: 'REG',
  basePriceCentavos: 9500,
  quantity: 1,
  isFood: true,
  mediumPriceCentavos: null,
  largePriceCentavos: null,
}

describe('voucher discount calculation', () => {
  it('formats voucher benefits clearly', () => {
    expect(formatVoucherBenefit('amount', 2000)).toBe('₱20 off')
    expect(formatVoucherBenefit('percent', 15)).toBe('15% off')
    expect(formatVoucherBenefit('free_upsize', 1)).toBe('Free upsize')
    expect(formatVoucherBenefit('free_drink', 1)).toBe('Free drink')
    expect(formatVoucherBenefit('free_drink', 2)).toBe('Free XL drink')
  })

  it('computes Free XL drink (discountValue = 2) on XL drinks only', () => {
    const latteXL: VoucherCartLine = {
      size: 'XL',
      basePriceCentavos: 16500,
      quantity: 1,
      isFood: false,
      mediumPriceCentavos: 12000,
      largePriceCentavos: 14000,
    }
    expect(
      computeVoucherDiscount({ discountKind: 'free_drink', discountValue: 2, minOrderCentavos: 0 }, 28500, [latteM, latteXL]),
    ).toEqual({ ok: true, discountCentavos: 16500 })

    const noXl = computeVoucherDiscount(
      { discountKind: 'free_drink', discountValue: 2, minOrderCentavos: 0 },
      14000,
      [latteL],
    )
    expect(noXl.ok).toBe(false)
  })

  it('computes free upsize as L - M delta on a Large drink', () => {
    expect(
      computeVoucherDiscount({ discountKind: 'free_upsize', discountValue: 1, minOrderCentavos: 0 }, 14000, [latteL]),
    ).toEqual({ ok: true, discountCentavos: 2000 })

    const noLarge = computeVoucherDiscount(
      { discountKind: 'free_upsize', discountValue: 1, minOrderCentavos: 0 },
      12000,
      [latteM],
    )
    expect(noLarge.ok).toBe(false)
  })

  it('computes free drink as the cheapest drink base price, ignoring food', () => {
    expect(
      computeVoucherDiscount(
        { discountKind: 'free_drink', discountValue: 1, minOrderCentavos: 0 },
        23500,
        [latteL, pastry],
      ),
    ).toEqual({ ok: true, discountCentavos: 14000 })

    expect(
      computeVoucherDiscount(
        { discountKind: 'free_drink', discountValue: 1, minOrderCentavos: 0 },
        26000,
        [latteM, latteL],
      ),
    ).toEqual({ ok: true, discountCentavos: 12000 })

    const foodOnly = computeVoucherDiscount(
      { discountKind: 'free_drink', discountValue: 1, minOrderCentavos: 0 },
      9500,
      [pastry],
    )
    expect(foodOnly.ok).toBe(false)
  })

  it('enforces minimum order for amount and percent vouchers', () => {
    const low = computeVoucherDiscount(
      { discountKind: 'amount', discountValue: 2000, minOrderCentavos: 15000 },
      12000,
      [latteM],
    )
    expect(low.ok).toBe(false)

    expect(
      computeVoucherDiscount({ discountKind: 'percent', discountValue: 10, minOrderCentavos: 10000 }, 14000, [latteL]),
    ).toEqual({ ok: true, discountCentavos: 1400 })
  })
})
