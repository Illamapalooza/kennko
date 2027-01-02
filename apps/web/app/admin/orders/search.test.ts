import { describe, expect, it } from 'vitest'
import { buildOrderSearchOrFilter, parseOrderSearch } from './search'

describe('parseOrderSearch', () => {
  it('returns null on blank input', () => {
    expect(parseOrderSearch(undefined)).toBeNull()
    expect(parseOrderSearch('   ')).toBeNull()
  })

  it('recognizes W/C ticket labels and plain ticket numbers', () => {
    expect(parseOrderSearch('W12')).toMatchObject({ ticket: { series: 'W', number: 12 }, safeText: 'W12' })
    expect(parseOrderSearch('c 5')).toMatchObject({ ticket: { series: 'C', number: 5 }, safeText: 'c 5' })
    expect(parseOrderSearch('#42')).toMatchObject({ ticket: { series: null, number: 42 } })
    expect(parseOrderSearch('7')).toMatchObject({ ticket: { series: null, number: 7 } })
  })

  it('sanitizes PostgREST metacharacters from text queries', () => {
    const parsed = parseOrderSearch('Ana, (latte)%_*')!
    expect(parsed.ticket).toBeNull()
    expect(parsed.safeText).toBe('Ana latte')
  })
})

describe('buildOrderSearchOrFilter', () => {
  it('includes both exact ticket filter and text ilike clauses', () => {
    const filter = buildOrderSearchOrFilter(parseOrderSearch('W12')!)!
    expect(filter).toContain('and(ticket_series.eq.W,ticket_number.eq.12)')
    expect(filter).toContain('order_code.ilike.*W12*')
    expect(filter).toContain('customer_name.ilike.*W12*')
  })

  it('matches plain single-digit ticket numbers without broad 1-char ilike', () => {
    const filter = buildOrderSearchOrFilter(parseOrderSearch('7')!)!
    expect(filter).toBe('ticket_number.eq.7')
  })

  it('searches across order code, customer info, delivery, notes, and discount label', () => {
    const filter = buildOrderSearchOrFilter(parseOrderSearch('KNK-ABC123')!)!
    expect(filter).toContain('order_code.ilike.*KNK-ABC123*')
    expect(filter).toContain('customer_phone.ilike.*KNK-ABC123*')
    expect(filter).toContain('discount_label.ilike.*KNK-ABC123*')
  })
})
