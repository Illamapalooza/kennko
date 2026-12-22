import {
  applyStockTap,
  estimatePacks,
  manilaDay,
  sizeWeight,
  stockDaysLeft,
  stockStatus,
  type StockEventKind,
  type StockItem,
  type StockSetup,
} from '@kennko/core'
import type postgres from 'postgres'
import { apiError } from '../http.js'

type Db = postgres.Sql | postgres.TransactionSql

type Row = {
  id: string
  name: string
  unit: string
  drinks_per_pack: number
  usual_packs: number
  low_packs: number
  anchor_at: Date
  anchor_packs: number
  last_event_id: string | null
}

export type StockTap = { eventId: string; kind: StockEventKind; packs: number | null }
export type StockForm = {
  name: string
  unit: string
  /** Null on an edit when the owner did not touch it, so an old page cannot undo what the taps taught it since. */
  drinksPerPack: number | null
  usualPacks: number
  lowPacks: number
  /** What is there now. Needed for a new ingredient; on an edit, null leaves the estimate alone. */
  onHandPacks: number | null
  itemIds: string[]
  useOptionIds: string[]
  skipOptionIds: string[]
}

/** How far back "drinks a day" looks. */
const RATE_DAYS = 14
const DAY_MS = 86_400_000
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places
/** What the owner sees and edits; the learned value keeps its decimals in the database. */
const shownDrinks = (n: number) => round(n, 1)

/** An order whose drinks were, or are being, made. A cancelled one is not counted: too small to matter here. */
const made = (sql: Db) =>
  sql`(o.prep_status <> 'cancelled' and (o.payment_status = 'paid' or o.prep_status <> 'placed'))`

/** When its drinks are made: at the counter right away, online when the customer wants it (paid, then made later). */
const madeAt = (sql: Db) => sql`(case when o.channel = 'online' then greatest(o.created_at, o.fulfil_at) else o.created_at end)`
/** Online orders come in at most this long before they are made; it keeps old orders out of the search. */
const AHEAD = '7 days'

type Usage = { sinceAnchor: number; perDay: number }

/** Drinks (in mediums) each ingredient went into: since its last known point, and on an average recent day. */
async function usage(sql: Db, ids: string[], now: Date): Promise<Map<string, Usage>> {
  const out = new Map<string, Usage>(ids.map((id) => [id, { sinceAnchor: 0, perDay: 0 }]))
  if (ids.length === 0) return out
  // Whole days only: today is still going, so it would make every day look quiet.
  const today = manilaDay(now.getTime())
  const from = manilaDay(now.getTime() - RATE_DAYS * DAY_MS)
  const recent = sql`(o.business_day >= ${from}::date and o.business_day < ${today}::date)`

  const rows = await sql<{ id: string; variant_code: string; since: number; recent: number }[]>`
    select u.id, u.variant_code,
      coalesce(sum(u.quantity) filter (where u.after_anchor), 0)::float8 as since,
      coalesce(sum(u.quantity) filter (where u.is_recent), 0)::float8 as recent
    from (
      select i.id, l.variant_code, l.quantity, ${madeAt(sql)} > i.anchor_at as after_anchor, ${recent} as is_recent
      from ingredients i
      join ingredient_items ii on ii.ingredient_id = i.id
      join order_lines l on l.item_id = ii.item_id
      join orders o on o.id = l.order_id
      where i.id = any(${ids}::uuid[]) and ${made(sql)} and (o.created_at > i.anchor_at - ${AHEAD}::interval or ${recent})
        and not exists (
          select 1 from order_line_options lo
          join ingredient_options io on io.option_id = lo.option_id
          where lo.line_id = l.id and io.ingredient_id = i.id and io.effect = 'skips'
        )
      union all
      select i.id, l.variant_code, l.quantity, ${madeAt(sql)} > i.anchor_at, ${recent}
      from ingredients i
      join ingredient_options io on io.ingredient_id = i.id and io.effect = 'uses'
      join order_line_options lo on lo.option_id = io.option_id
      join order_lines l on l.id = lo.line_id
      join orders o on o.id = l.order_id
      where i.id = any(${ids}::uuid[]) and ${made(sql)} and (o.created_at > i.anchor_at - ${AHEAD}::interval or ${recent})
    ) u
    group by u.id, u.variant_code`

  const [open] = await sql<{ days: number }[]>`
    select count(distinct o.business_day)::int as days from orders o where ${recent} and ${made(sql)}`
  const days = open?.days ?? 0
  for (const r of rows) {
    const u = out.get(r.id)!
    const weight = sizeWeight(r.variant_code)
    u.sinceAnchor += r.since * weight
    if (days > 0) u.perDay += (r.recent * weight) / days
  }
  return out
}

const COLUMNS = (sql: Db) =>
  sql`id, name, unit, drinks_per_pack, usual_packs, low_packs, anchor_at, anchor_packs, last_event_id`

async function views(sql: Db, rows: Row[], now: Date): Promise<StockItem[]> {
  const used = await usage(sql, rows.map((r) => r.id), now)
  const tapIds = rows.flatMap((r) => (r.last_event_id ? [r.last_event_id] : []))
  const taps = tapIds.length
    ? await sql<{ id: string; kind: StockEventKind; packs: number | null; at: Date; by_name: string | null }[]>`
        select e.id, e.kind, e.packs, e.at, s.full_name as by_name
        from ingredient_events e left join staff s on s.id = e.staff_id where e.id = any(${tapIds}::uuid[])`
    : []
  const links = await sql<{ id: string }[]>`
    select ingredient_id as id from ingredient_items
    union select ingredient_id from ingredient_options where effect = 'uses'`
  const linked = new Set(links.map((l) => l.id))
  const tapById = new Map(taps.map((t) => [t.id, t]))
  return rows.map((r) => {
    const u = used.get(r.id)!
    const packs = round(estimatePacks({ packs: r.anchor_packs, drinksPerPack: r.drinks_per_pack }, u.sinceAnchor), 2)
    const daysLeft = stockDaysLeft(packs, r.drinks_per_pack, u.perDay)
    const tap = r.last_event_id ? tapById.get(r.last_event_id) : undefined
    return {
      id: r.id,
      name: r.name,
      unit: r.unit,
      drinksPerPack: shownDrinks(r.drinks_per_pack),
      usualPacks: r.usual_packs,
      lowPacks: r.low_packs,
      packs,
      daysLeft: daysLeft === null ? null : round(daysLeft, 1),
      status: stockStatus(packs, r.low_packs, daysLeft),
      saidOut: r.anchor_packs === 0,
      linked: linked.has(r.id),
      lastTap: tap ? { eventId: tap.id, kind: tap.kind, packs: tap.packs, at: tap.at.toISOString(), byName: tap.by_name } : null,
    }
  })
}

export async function listStock(sql: Db, now: Date): Promise<StockItem[]> {
  const rows = await sql<Row[]>`select ${COLUMNS(sql)} from ingredients where not is_archived order by lower(name)`
  return views(sql, rows, now)
}

/** Locks one ingredient, so two tills tapping at once are taken one after the other. */
async function locked(tx: Db, id: string): Promise<Row> {
  const [row] = await tx<Row[]>`select ${COLUMNS(tx)} from ingredients where id = ${id} and not is_archived for update`
  if (!row) throw apiError(404, 'NOT_FOUND', 'That is no longer on the stock list.')
  return row
}

async function one(tx: Db, id: string, now: Date): Promise<StockItem> {
  const rows = await tx<Row[]>`select ${COLUMNS(tx)} from ingredients where id = ${id}`
  return (await views(tx, rows, now))[0]!
}

/** Bought, low, out or a count. Safe to repeat with the same `eventId`. */
export async function recordTap(
  sql: postgres.Sql,
  id: string,
  tap: StockTap,
  who: { staffId: string | null; deviceId: string | null },
  now: Date,
): Promise<StockItem> {
  return sql.begin(async (tx) => {
    const row = await locked(tx, id)
    const [seen] = await tx<{ undone_at: Date | null }[]>`select undone_at from ingredient_events where id = ${tap.eventId}`
    if (seen?.undone_at) throw apiError(409, 'UNDONE', 'That was undone. Tap it again if it is right.')
    if (seen) return one(tx, id, now)

    const used = (await usage(tx, [id], now)).get(id)!.sinceAnchor
    const state = { packs: row.anchor_packs, drinksPerPack: row.drinks_per_pack }
    const next = applyStockTap(
      state,
      used,
      tap.kind === 'out' ? { kind: 'out' } : tap.kind === 'low' ? { kind: 'low', lowPacks: row.low_packs } : { kind: tap.kind, packs: tap.packs! },
    )
    // A till may still hold the id of someone since removed; the tap matters more than the name on it.
    await tx`
      insert into ingredient_events (id, ingredient_id, kind, packs, at, staff_id, device_id, estimate_packs,
        prev_anchor_at, prev_anchor_packs, prev_drinks_per_pack)
      values (${tap.eventId}, ${id}, ${tap.kind}, ${tap.kind === 'bought' || tap.kind === 'count' ? tap.packs : null}, ${now},
        (select id from staff where id = ${who.staffId}::uuid), ${who.deviceId}, ${estimatePacks(state, used)},
        ${row.anchor_at}, ${row.anchor_packs}, ${row.drinks_per_pack})`
    await tx`
      update ingredients set anchor_packs = ${next.packs}, drinks_per_pack = ${next.drinksPerPack},
        anchor_at = ${next.restart ? now : row.anchor_at}, last_event_id = ${tap.eventId}, updated_at = ${now}
      where id = ${id}`
    return one(tx, id, now)
  }) as Promise<StockItem>
}

/** Takes back the last tap, exactly. Only the last one: anything older has been built on. */
export async function undoTap(sql: postgres.Sql, id: string, eventId: string, now: Date): Promise<StockItem> {
  return sql.begin(async (tx) => {
    const row = await locked(tx, id)
    const [event] = await tx<{ undone_at: Date | null }[]>`
      select undone_at from ingredient_events where id = ${eventId} and ingredient_id = ${id}`
    if (event?.undone_at) return one(tx, id, now)
    if (!event || row.last_event_id !== eventId) throw apiError(409, 'TOO_LATE', 'This changed since. Set what is there instead.')
    await tx`
      update ingredients i set anchor_at = e.prev_anchor_at, anchor_packs = e.prev_anchor_packs,
        drinks_per_pack = e.prev_drinks_per_pack, last_event_id = null, updated_at = ${now}
      from ingredient_events e where e.id = ${eventId} and i.id = ${id}`
    await tx`update ingredient_events set undone_at = ${now} where id = ${eventId}`
    return one(tx, id, now)
  }) as Promise<StockItem>
}

/** Everything the owner's setup screen needs. */
export async function readSetup(sql: postgres.Sql, now: Date): Promise<StockSetup> {
  const stock = await listStock(sql, now)
  const items = await sql<{ id: string; name: string; category: string }[]>`
    select i.id, i.name, c.name as category from menu_items i join menu_categories c on c.id = i.category_id
    where not i.is_archived order by c.sort_order, c.name, i.sort_order, i.name`
  const options = await sql<{ id: string; name: string; group: string }[]>`
    select o.id, o.name, g.name as "group" from options o join option_groups g on g.id = o.group_id
    where not o.is_archived order by g.sort_order, g.name, o.sort_order, o.name`
  const itemLinks = await sql<{ ingredient_id: string; item_id: string }[]>`select ingredient_id, item_id from ingredient_items`
  const optionLinks = await sql<{ ingredient_id: string; option_id: string; effect: 'uses' | 'skips' }[]>`
    select ingredient_id, option_id, effect from ingredient_options`
  const optionsOf = (id: string, effect: 'uses' | 'skips') =>
    optionLinks.filter((l) => l.ingredient_id === id && l.effect === effect).map((l) => l.option_id)
  return {
    ingredients: stock.map((s) => ({
      ...s,
      itemIds: itemLinks.filter((l) => l.ingredient_id === s.id).map((l) => l.item_id),
      useOptionIds: optionsOf(s.id, 'uses'),
      skipOptionIds: optionsOf(s.id, 'skips'),
    })),
    items: [...items],
    options: [...options],
  }
}

async function saveLinks(tx: Db, id: string, form: StockForm): Promise<void> {
  await tx`delete from ingredient_items where ingredient_id = ${id}`
  await tx`delete from ingredient_options where ingredient_id = ${id}`
  const items = await tx`
    insert into ingredient_items (ingredient_id, item_id)
    select ${id}::uuid, m.id from menu_items m where m.id = any(${form.itemIds}::uuid[]) returning item_id`
  const options = await tx`
    insert into ingredient_options (ingredient_id, option_id, effect)
    select ${id}::uuid, o.id, case when o.id = any(${form.skipOptionIds}::uuid[]) then 'skips' else 'uses' end
    from options o where o.id = any(${[...form.useOptionIds, ...form.skipOptionIds]}::uuid[]) returning option_id`
  if (items.length !== form.itemIds.length || options.length !== form.useOptionIds.length + form.skipOptionIds.length) {
    throw apiError(409, 'MENU_CHANGED', 'The menu changed since this page opened. Refresh and try again.')
  }
}

const nameTaken = (err: unknown): never => {
  if ((err as { code?: string; constraint_name?: string })?.code === '23505') {
    throw apiError(409, 'NAME_TAKEN', 'That is already on the stock list.')
  }
  throw err
}

export async function createIngredient(sql: postgres.Sql, form: StockForm & { drinksPerPack: number }, now: Date): Promise<StockItem> {
  return sql
    .begin(async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        insert into ingredients (name, unit, drinks_per_pack, usual_packs, low_packs, anchor_at, anchor_packs, created_at, updated_at)
        values (${form.name}, ${form.unit}, ${form.drinksPerPack}, ${form.usualPacks}, ${form.lowPacks}, ${now},
          ${form.onHandPacks ?? 0}, ${now}, ${now}) returning id`
      await saveLinks(tx, row!.id, form)
      return one(tx, row!.id, now)
    })
    .catch(nameTaken) as Promise<StockItem>
}

const same = (a: string[], b: string[]) => a.length === b.length && new Set([...a, ...b]).size === a.length

export async function updateIngredient(sql: postgres.Sql, id: string, form: StockForm, now: Date): Promise<StockItem> {
  return sql
    .begin(async (tx) => {
      const row = await locked(tx, id)
      const items = await tx<{ item_id: string }[]>`select item_id from ingredient_items where ingredient_id = ${id}`
      const options = await tx<{ option_id: string; effect: string }[]>`
        select option_id, effect from ingredient_options where ingredient_id = ${id}`
      const effect = (e: string) => options.filter((o) => o.effect === e).map((o) => o.option_id)
      const drinksChanged = form.drinksPerPack !== null && form.drinksPerPack !== shownDrinks(row.drinks_per_pack)
      const rulesChanged =
        drinksChanged ||
        !same(items.map((i) => i.item_id), form.itemIds) ||
        !same(effect('uses'), form.useOptionIds) ||
        !same(effect('skips'), form.skipOptionIds)

      // New rules are for sales from now on; what was already used was worked out with the old ones.
      let anchor = { at: row.anchor_at, packs: row.anchor_packs, lastEventId: row.last_event_id }
      if (form.onHandPacks !== null) anchor = { at: now, packs: form.onHandPacks, lastEventId: null }
      else if (rulesChanged) {
        const used = (await usage(tx, [id], now)).get(id)!.sinceAnchor
        const packs = estimatePacks({ packs: row.anchor_packs, drinksPerPack: row.drinks_per_pack }, used)
        anchor = { at: now, packs: Math.max(0, packs), lastEventId: null }
      }
      await tx`
        update ingredients set name = ${form.name}, unit = ${form.unit}, usual_packs = ${form.usualPacks},
          low_packs = ${form.lowPacks}, drinks_per_pack = ${drinksChanged ? form.drinksPerPack : row.drinks_per_pack},
          anchor_at = ${anchor.at}, anchor_packs = ${anchor.packs}, last_event_id = ${anchor.lastEventId}, updated_at = ${now}
        where id = ${id}`
      if (rulesChanged) await saveLinks(tx, id, form)
      return one(tx, id, now)
    })
    .catch(nameTaken) as Promise<StockItem>
}

/** Off the list, with its history kept. */
export async function archiveIngredient(sql: postgres.Sql, id: string, now: Date): Promise<void> {
  const rows = await sql`
    update ingredients set is_archived = true, updated_at = ${now} where id = ${id} and not is_archived returning id`
  if (rows.length === 0) throw apiError(404, 'NOT_FOUND', 'That is no longer on the stock list.')
}
