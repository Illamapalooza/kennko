import { catCare, type CatCare } from '@kennko/core'
import type postgres from 'postgres'

type Sql = postgres.Sql | postgres.TransactionSql

/** Fewer taps than this is a game nobody really played. It earns no Arcade points either. */
export const PLAYED_TAPS = 5

export type CareRow = { cared_at: Date; ordered: number[]; played: number[] }

/**
 * What `careOf` needs, for a query where `cats` is `c`: when the cat was last surely clean, and its owner's paid orders
 * (online, or at the counter with the card linked) and finished Arcade games since then. Read from the orders each time,
 * so a refund takes its clean back.
 */
export const careColumns = (sql: Sql) => sql`
  c.cared_at,
  (select coalesce(json_agg((extract(epoch from o.created_at) * 1000)::bigint), '[]') from orders o
    where o.payment_status = 'paid' and o.created_at > c.cared_at
      and (o.customer_id = c.customer_id or o.customer_user_id = c.customer_id)) as ordered,
  (select coalesce(json_agg((extract(epoch from e.created_at) * 1000)::bigint), '[]') from derby_entries e
    where e.customer_id = c.customer_id and e.created_at > c.cared_at and e.tap_count >= ${PLAYED_TAPS}) as played`

export const careOf = (r: CareRow, now: Date): CatCare => catCare(r.cared_at, r.ordered, r.played, now)
