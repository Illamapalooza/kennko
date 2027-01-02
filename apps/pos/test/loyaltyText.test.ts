import { describe, expect, it } from 'vitest'
import type { Order, TillCustomer } from '@kennko/core'
import { boardStampLabel, canTakeVoucher, customerLine, isFifthDrink, maskCode, onlineCardLabel, splitReward, stampButtonLabel, typedCode, voucherLabel, voucherNews, voucherOutcome, voucherRecordOutcome } from '../src/loyaltyText.ts'

const cust = (over: Partial<TillCustomer> = {}): TillCustomer => ({ code: 'KC-7F3-K9Q-XAM', catName: null, stampMode: 'digital', stamps: 5, fullCards: 0, ...over })

describe('maskCode', () => {
  it('keeps the first and last group', () => {
    expect(maskCode('KC-7F3-K9Q-XAM')).toBe('KC-7F3-…-XAM')
    expect(maskCode('7F3K9QXAM')).toBe('KC-7F3-…-XAM')
  })
  it('shows nothing for something that is not a code', () => expect(maskCode('nope')).toBe(''))
})

describe('customerLine', () => {
  it('shows the stamps', () => expect(customerLine(cust())).toBe('Card KC-7F3-…-XAM · 5 of 10 stamps'))
  it('leads with the cat name when there is one', () => {
    expect(customerLine(cust({ catName: 'Mochi' }))).toBe('Mochi · KC-7F3-…-XAM · 5 of 10 stamps')
    expect(customerLine(cust({ catName: null }))).toBe('Card KC-7F3-…-XAM · 5 of 10 stamps')
  })
  it('says when a free drink is ready', () => expect(customerLine(cust({ stamps: 0, fullCards: 1 }))).toBe('Card KC-7F3-…-XAM · 0 of 10 stamps · Free drink ready'))
  it('counts several free drinks', () => expect(customerLine(cust({ fullCards: 2 }))).toMatch(/· 2 free drinks ready$/))
  it('says paper cards are stamped by hand', () => expect(customerLine(cust({ stampMode: 'paper' }))).toBe('Paper card: stamp their paper card'))
  it('waits for the internet when the till could not look them up', () => {
    expect(customerLine(null)).toBe('Will confirm when back online')
    expect(customerLine(null, 'Too many lookups. Try again soon.')).toBe('Too many lookups. Try again soon.')
  })
})

describe('typedCode while typing', () => {
  // The input is controlled: each keystroke feeds the previous formatted value plus one character back in.
  const type = (chars: string) => [...chars].reduce((shown, ch) => typedCode(shown + ch), '')
  const backspace = (shown: string, n: number) => {
    for (let i = 0; i < n; i++) shown = typedCode(shown.slice(0, -1))
    return shown
  }

  it('adds the KC- prefix once, not on every keystroke', () => {
    expect(type('j')).toBe('KC-J')
    expect(type('jy')).toBe('KC-JY')
    expect(type('jyecy98ua')).toBe('KC-JYE-CY9-8UA')
  })

  it('keeps a code that itself starts with K and C', () => {
    expect(type('kc7f3k9qx')).toBe('KC-KC7-F3K-9QX')
  })

  it('stops at 9 symbols and backspaces cleanly', () => {
    expect(type('jyecy98uazz')).toBe('KC-JYE-CY9-8UA')
    expect(backspace(type('jy'), 1)).toBe('KC-J')
    expect(backspace(type('jy'), 2)).toBe('')
  })
})

describe('typedCode', () => {
  it('adds KC- and groups in threes while typing', () => {
    expect(typedCode('')).toBe('')
    expect(typedCode('7f')).toBe('KC-7F')
    expect(typedCode('7f3k')).toBe('KC-7F3-K')
    expect(typedCode('kc-7f3-k9q-xam')).toBe('KC-7F3-K9Q-XAM')
    expect(typedCode('7F3K9QXAMZZZ')).toBe('KC-7F3-K9Q-XAM')
  })
  it('drops characters that are not in codes', () => expect(typedCode('7-0 1!f')).toBe('KC-7F'))
})

const order = (over: Partial<Order> = {}): Pick<Order, 'customerCode' | 'stamped' | 'status' | 'lines'> => ({
  customerCode: 'KC-7F3-K9Q-XAM', stamped: false, status: 'queued', lines: [{ reward: undefined } as never], ...over,
})

describe('stampButtonLabel', () => {
  it('offers a stamp for a linked sale', () => expect(stampButtonLabel(order())).toBe('Stamp card'))
  it('shows it is done', () => expect(stampButtonLabel(order({ stamped: true }))).toBe('Stamped'))
  it('offers nothing without a customer or on a voided sale', () => {
    expect(stampButtonLabel(order({ customerCode: null }))).toBeNull()
    expect(stampButtonLabel(order({ status: 'voided' }))).toBeNull()
  })
  it('offers nothing when the only drink was the free one', () => expect(stampButtonLabel(order({ lines: [{ reward: true } as never] }))).toBeNull())
})

describe('onlineCardLabel', () => {
  it('maps each card state', () => {
    expect(onlineCardLabel('stamp')).toBe('Stamp at pickup')
    expect(onlineCardLabel('stamped')).toBe('Stamped')
    expect(onlineCardLabel('paper')).toBe('Paper card')
    expect(onlineCardLabel(null)).toBeNull()
    expect(onlineCardLabel(undefined)).toBeNull()
  })
})

describe('splitReward', () => {
  const line = (quantity: number, key = 'a') => ({ key, quantity }) as { key: string; quantity: number; reward?: boolean }
  it('marks a single drink', () => {
    expect(splitReward([line(1)], 'a', () => 'n')).toEqual([{ key: 'a', quantity: 1, reward: true }])
  })
  it('splits a bigger line into one free drink and the rest', () => {
    expect(splitReward([line(3), line(1, 'b')], 'a', () => 'n')).toEqual([
      { key: 'a', quantity: 1, reward: true }, { key: 'n', quantity: 2 }, { key: 'b', quantity: 1 },
    ])
  })
  it('moves the free drink off any earlier line', () => {
    expect(splitReward([{ ...line(1), reward: true }, line(1, 'b')], 'b', () => 'n')).toEqual([{ key: 'a', quantity: 1 }, { key: 'b', quantity: 1, reward: true }])
  })
})

describe('stamps and vouchers on the board', () => {
  const line = { reward: undefined } as unknown as Order['lines'][number]
  const order = (over: object = {}) => ({ customerCode: null, stamped: false, status: 'preparing', lines: [line], discountCentavos: 0, totalCentavos: 12000, ...over }) as Order

  it('offers the stamp with no card on the order yet', () => {
    expect(stampButtonLabel(order())).toBeNull()
    expect(boardStampLabel(order())).toBe('Stamp card')
    expect(boardStampLabel(order({ customerCode: 'KC-7F3-K9Q-XAM', stamped: true }))).toBe('Stamped')
    expect(boardStampLabel(order({ status: 'voided' }))).toBeNull()
    expect(boardStampLabel(order({ lines: [{ ...line, reward: true }] }))).toBeNull()
  })
  it('takes one discount only', () => {
    expect(canTakeVoucher(order())).toBe(true)
    expect(canTakeVoucher(order({ status: 'done' }))).toBe(true)
    for (const over of [{ discountCentavos: 1 }, { status: 'voided' }, { totalCentavos: 0 }]) expect(canTakeVoucher(order(over))).toBe(false)
  })
  it('knows the 5th drink', () => {
    expect(isFifthDrink(cust({ stamps: 4 }))).toBe(true)
    expect(isFifthDrink(cust({ stamps: 5 }))).toBe(false)
    expect(isFifthDrink(cust({ stamps: 4, stampMode: 'paper' }))).toBe(false)
    expect(isFifthDrink(null)).toBe(false)
  })
  it('says what a voucher does to the money', () => {
    const plan = (over: object) => ({ totalCentavos: 12000, giveBackCentavos: 0, upsize: null, ...over }) as any
    expect(voucherOutcome(plan({ upsize: { from: { name: 'Latte' } } }), 'cash')).toBe('One Latte becomes Large. The total stays ₱120.')
    expect(voucherOutcome(plan({ giveBackCentavos: 2000 }), 'gcash')).toBe('The new total is ₱120. Give back ₱20 by GCash.')
    expect(voucherOutcome(plan({ giveBackCentavos: 2000 }), null)).toBe('The new total is ₱120.')
    expect(voucherRecordOutcome(12000)).toBe('Marks this voucher used without changing the ₱120 total.')
  })
  it('does not say the same thing twice in a voucher label', () => {
    expect(voucherLabel({ name: '5th Stamp — Free Upsize', discountKind: 'free_upsize', discountValue: 1 })).toBe('5th Stamp — Free Upsize')
    expect(voucherLabel({ name: 'Birthday', discountKind: 'percent', discountValue: 10 })).toMatch(/^Birthday \(.*10%.*\)$/)
  })
  it('tells staff about a voucher after a stamp', () => {
    expect(voucherNews([])).toBeNull()
    expect(voucherNews([{ name: 'Free Upsize' } as any])).toBe('Stamped. They can use: Free Upsize. Tap Voucher.')
  })
})
