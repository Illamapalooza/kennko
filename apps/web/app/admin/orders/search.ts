export type ParsedTicketQuery = {
  series: 'C' | 'W' | null
  number: number
}

export type ParsedOrderSearch = {
  query: string
  /** Safe text for PostgREST `.or()` / `ilike` filters (commas, parens, quotes stripped). */
  safeText: string
  ticket: ParsedTicketQuery | null
}

const MAX_QUERY_LEN = 60

/**
 * Parses an Admin › Orders search query.
 * Recognizes ticket labels like `W12`, `C12`, `#12`, or `12`, while also keeping a
 * PostgREST-safe substring for matching order codes, customer details, notes, payment refs, and items.
 */
export function parseOrderSearch(raw: string | undefined): ParsedOrderSearch | null {
  const query = (raw ?? '').trim().slice(0, MAX_QUERY_LEN)
  if (!query) return null

  let ticket: ParsedTicketQuery | null = null
  const prefixed = /^([cwCW])\s*#?\s*(\d{1,7})$/.exec(query)
  if (prefixed) {
    const n = Number(prefixed[2])
    if (Number.isInteger(n) && n >= 1) {
      ticket = { series: prefixed[1]!.toUpperCase() as 'C' | 'W', number: n }
    }
  } else {
    const plain = /^#?\s*(\d{1,7})$/.exec(query)
    if (plain) {
      const n = Number(plain[1])
      if (Number.isInteger(n) && n >= 1) {
        ticket = { series: null, number: n }
      }
    }
  }

  // Strip PostgREST logic-tree metacharacters and SQL LIKE wildcards.
  const safeText = query.replace(/[(),.'"\\*%_]/g, ' ').replace(/\s+/g, ' ').trim()
  return { query, safeText, ticket }
}

/** Builds a PostgREST `.or(...)` filter for the `orders` table from a parsed search query. */
export function buildOrderSearchOrFilter(parsed: ParsedOrderSearch): string | null {
  const clauses: string[] = []
  if (parsed.ticket) {
    if (parsed.ticket.series) {
      clauses.push(`and(ticket_series.eq.${parsed.ticket.series},ticket_number.eq.${parsed.ticket.number})`)
    } else {
      clauses.push(`ticket_number.eq.${parsed.ticket.number}`)
    }
  }
  if (parsed.safeText.length >= 2) {
    const pat = `*${parsed.safeText}*`
    for (const col of [
      'order_code',
      'customer_name',
      'customer_phone',
      'customer_email',
      'delivery_address',
      'delivery_barangay',
      'customer_note',
      'staff_note',
      'discount_label',
    ]) {
      clauses.push(`${col}.ilike.${pat}`)
    }
  }
  return clauses.length > 0 ? clauses.join(',') : null
}
