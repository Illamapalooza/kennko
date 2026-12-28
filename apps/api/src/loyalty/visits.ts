import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { MAX_VISITORS, parseLook, staticWallCode, VISIT_OPEN_UNTIL, wallCode, wallMinute, WALL_CODE_LENGTH, type CatLook, type CatMess, type WallVisitor } from '@kennko/core'
import type postgres from 'postgres'
import { careColumns, careOf, type CareRow } from './care.js'

type Tx = postgres.TransactionSql
type Sql = postgres.Sql | postgres.TransactionSql

const VISIT_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const WALL_CODE = new RegExp(`^[a-z2-7]{${WALL_CODE_LENGTH}}$`)

/**
 * The wall check-in secret (Ruling 5): row 1, created on first use as 32 random bytes in base64url. Two first pulls at
 * once both insert with `on conflict do nothing` and then read the same row. `now` stamps `rotated_at`.
 */
export async function checkinSecret(sql: Sql, now: Date): Promise<string> {
  const read = async () =>
    (await sql<{ checkin_secret: string }[]>`select checkin_secret from shop_secrets where id = 1`)[0]?.checkin_secret
  const found = await read()
  if (found !== undefined) return found
  await sql`
    insert into shop_secrets (id, checkin_secret, rotated_at)
    values (1, ${randomBytes(32).toString('base64url')}, ${now})
    on conflict do nothing`
  const made = await read()
  if (made === undefined) throw new Error('shop_secrets row 1 missing after insert')
  return made
}

/**
 * Whether `code` is the static shop check-in code, or the wall's code for the minute holding `now` or the minute
 * before it (never a later minute). Anything that is not 8 lower-case base32 characters is refused before any hashing;
 * the comparison itself is constant-time on equal-length buffers.
 */
export async function codeMatches(secret: string, code: string, now: Date): Promise<boolean> {
  if (!WALL_CODE.test(code)) return false
  const given = Buffer.from(code, 'utf8')
  const m = wallMinute(now.getTime())
  const candidates = [await staticWallCode(secret), await wallCode(secret, m), await wallCode(secret, m - 1)]
  let match = false
  for (const candidate of candidates) {
    const want = Buffer.from(candidate, 'utf8')
    // Both sides are 8 ASCII characters; check anyway, as timingSafeEqual throws on a length mismatch.
    if (want.length === given.length && timingSafeEqual(want, given)) match = true
  }
  return match
}

/**
 * A check-in: the cat is in until its owner takes it out (`endVisit`) or the till or admin does (`endVisitByKey`); no clock ends
 * it. A visit that has ended (or none) starts over with a new key; an active one keeps its key. `started_at` is always
 * the latest check-in, so a cat whose owner has just scanned counts as the newest on a full wall. The caller holds the
 * customer lock. Answers the end that phones, tills and walls are given.
 */
export async function startVisit(tx: Tx, customerId: string, now: Date): Promise<Date> {
  const end = new Date(VISIT_OPEN_UNTIL)
  await tx`
    insert into visits as v (customer_id, visit_key, source, started_at, ends_at)
    values (${customerId}, ${randomUUID()}, 'checkin', ${now}, ${end})
    on conflict (customer_id) do update set
      visit_key  = case when v.ends_at <= ${now}::timestamptz then excluded.visit_key else v.visit_key end,
      started_at = excluded.started_at,
      ends_at    = excluded.ends_at,
      source     = 'checkin'`
  return end
}

/**
 * The cats on the wall at `now` (Ruling 9): visits still on, cats shown and not hidden by Kennko, the most recent
 * arrivals first, at most `MAX_VISITORS`. Only the per-visit key, the cat name, the look, the end time and how messy the
 * cat is leave here; a row whose stored look does not parse is skipped.
 */
export async function readVisitors(sql: Sql, now: Date): Promise<{ visitor: WallVisitor; mess: CatMess }[]> {
  const rows = await sql<({ visit_key: string; name: string; equipped: unknown; ends_at: Date } & CareRow)[]>`
    select v.visit_key, c.name, c.equipped, v.ends_at, ${careColumns(sql)}
    from visits v join cats c on c.customer_id = v.customer_id
    where v.ends_at > ${now} and c.show_on_wall and not c.hidden_by_admin
    order by v.started_at desc, v.customer_id
    limit ${MAX_VISITORS}`
  const out: { visitor: WallVisitor; mess: CatMess }[] = []
  for (const r of rows) {
    const look = parseLook(r.equipped)
    if (look) out.push({ visitor: { key: r.visit_key, name: r.name, look, endsAt: r.ends_at.toISOString() }, mess: careOf(r, now).mess })
  }
  return out
}

/** One cat that is in, for the staff's list in admin. Nothing about its owner. */
export type CatIn = { key: string; name: string; look: CatLook | null; since: string; onWall: boolean; mess: CatMess }

/** Every cat that is in at `now`, newest first: no limit, and those kept off the wall are listed too (`onWall` false). */
export async function readCatsIn(sql: Sql, now: Date): Promise<CatIn[]> {
  const rows = await sql<({ visit_key: string; name: string; equipped: unknown; started_at: Date; on_wall: boolean } & CareRow)[]>`
    select v.visit_key, c.name, c.equipped, v.started_at, ${careColumns(sql)}, (c.show_on_wall and not c.hidden_by_admin) as on_wall
    from visits v join cats c on c.customer_id = v.customer_id
    where v.ends_at > ${now}
    order by v.started_at desc, v.customer_id`
  return rows.map((r) => ({ key: r.visit_key, name: r.name, look: parseLook(r.equipped), since: r.started_at.toISOString(), onWall: r.on_wall, mess: careOf(r, now).mess }))
}

/** Staff clean a cat that is in, for a customer who ordered at the counter without their card. */
export async function cleanCatByKey(sql: Sql, visitKey: string, now: Date): Promise<boolean> {
  if (!VISIT_KEY.test(visitKey)) return false
  const rows = await sql`
    update cats c set cared_at = ${now} from visits v
    where v.customer_id = c.customer_id and v.visit_key = ${visitKey} and v.ends_at > ${now}
    returning c.customer_id`
  return rows.length > 0
}

/** Ends a customer's active visit early so their cat walks off the wall right away. */
export async function endVisit(sql: Sql, customerId: string, now: Date): Promise<boolean> {
  const rows = await sql<{ visit_key: string }[]>`
    update visits
    set started_at = least(started_at, ${now}::timestamptz - interval '1 millisecond'),
        ends_at = ${now}
    where customer_id = ${customerId} and ends_at > ${now}
    returning visit_key`
  return rows.length > 0
}

/** Ends an active visit by its public `visit_key` (the till or admin takes a cat out). Anything that is not a key ends nothing. */
export async function endVisitByKey(sql: Sql, visitKey: string, now: Date): Promise<boolean> {
  if (!VISIT_KEY.test(visitKey)) return false
  const rows = await sql<{ visit_key: string }[]>`
    update visits
    set started_at = least(started_at, ${now}::timestamptz - interval '1 millisecond'),
        ends_at = ${now}
    where visit_key = ${visitKey} and ends_at > ${now}
    returning visit_key`
  return rows.length > 0
}

/** Ends every active visit ("Take all cats out" on the till or in admin). Answers how many ended. */
export async function endAllVisits(sql: Sql, now: Date): Promise<number> {
  const rows = await sql`
    update visits
    set started_at = least(started_at, ${now}::timestamptz - interval '1 millisecond'),
        ends_at = ${now}
    where ends_at > ${now}
    returning visit_key`
  return rows.length
}
