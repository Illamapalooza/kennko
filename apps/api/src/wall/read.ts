import {
  DEFAULT_CAFE_THEME,
  isShopOpenNow,
  parseLook,
  type CafeThemeId,
  type CatLook,
  type PrepStatus,
  type PublicWallActivityItem,
  type WallBarista,
  type WallVisitor,
} from '@kennko/core'
import type postgres from 'postgres'
import { readVisitors } from '../loyalty/visits.js'
import { readShopStatus } from '../shop/status.js'

const WALL_LINGER_MS = 2 * 60 * 60 * 1000
const WALL_ACTIVE_MAX_MS = 12 * 60 * 60 * 1000
const ACTIVITY_LIMIT = 20
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000

function manilaBusinessDay(now: Date): string {
  return new Date(now.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10)
}

export type PublicWallOrder = {
  id: number
  number: number
  series: 'C' | 'W'
  label?: string
  name: string
  items: { name: string; qty: number }[]
  status: 'queued' | 'preparing' | 'serving' | 'done'
  fulfilment: string
  prepStatus: PrepStatus
  createdAt: number
  updatedAt: number
  look?: CatLook
}

export type PublicWallSnapshot = {
  now: number
  baristas: number
  baristaCats?: WallBarista[]
  theme: CafeThemeId
  openNow: boolean
  isOpen: boolean
  barBusy: boolean
  closingTime: string | null
  orders: PublicWallOrder[]
  activity: PublicWallActivityItem[]
  visitors: WallVisitor[]
}

const PREP_TO_WALL: Record<PrepStatus, PublicWallOrder['status']> = {
  placed: 'queued',
  preparing: 'preparing',
  ready: 'serving',
  out_for_delivery: 'done',
  completed: 'done',
  cancelled: 'done',
}

type OrderRow = {
  id: string
  channel: string
  ticket_number: number
  fulfilment: string
  prep_status: PrepStatus
  created_at: Date
  updated_at: Date
  cat_equipped: unknown
  cat_name: string | null
}

/**
 * Public read-only cafe snapshot for the website's `/cafe` page. Never exposes customer names, emails, phones,
 * addresses, prices, or check-in secrets.
 */
export async function readPublicWall(sql: postgres.Sql, now: Date): Promise<PublicWallSnapshot> {
  const since = new Date(now.getTime() - WALL_LINGER_MS)
  const activeSince = new Date(now.getTime() - WALL_ACTIVE_MAX_MS)
  const [openShift] = await sql<{ id: string }[]>`select id from shifts where closed_at is null limit 1`
  const [settingsRow] = await sql<{ active_baristas: unknown }[]>`select active_baristas from shop_settings where id = 1`
  const shopStatus = await readShopStatus(sql)
  const openNow = isShopOpenNow(shopStatus, now.getTime())
  const baristaCats: WallBarista[] = Array.isArray(settingsRow?.active_baristas)
    ? (settingsRow.active_baristas as unknown[])
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const rec = item as Record<string, unknown>
          const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 24) : ''
          const look = parseLook(rec.look)
          return name && look ? { name, look } : null
        })
        .filter((x): x is WallBarista => x !== null)
        .slice(0, 3)
    : []
  const baristas = openNow ? (baristaCats.length > 0 ? baristaCats.length : openShift ? 2 : 0) : 0

  const theme = shopStatus.cafeTheme ?? DEFAULT_CAFE_THEME
  const barBusy = Boolean(shopStatus.barBusy)

  if (!openNow) {
    return {
      now: now.getTime(),
      baristas: 0,
      theme,
      openNow: false,
      isOpen: shopStatus.isOpen,
      barBusy,
      closingTime: shopStatus.closingTime,
      orders: [],
      activity: [],
      visitors: [],
    }
  }

  const today = manilaBusinessDay(now)

  const [rows, activityRows] = await Promise.all([
    sql<OrderRow[]>`
      select o.id, o.channel, o.ticket_number, o.fulfilment, o.prep_status, o.created_at, o.updated_at,
        case when ca.hidden_by_admin then null else ca.equipped end as cat_equipped,
        case when ca.hidden_by_admin then null else ca.name end as cat_name
      from orders o
      left join cats ca on ca.customer_id = coalesce(o.customer_id, o.customer_user_id)
      where (o.payment_status = 'paid' or (o.channel = 'online' and o.payment_status = 'unpaid' and o.fulfilment = 'pickup'))
        and (
          (o.prep_status in ('placed', 'preparing', 'ready', 'out_for_delivery') and o.updated_at >= ${activeSince})
          or (o.prep_status = 'completed' and o.updated_at >= ${since})
        )
      order by o.created_at asc, o.ticket_number asc
      limit 50`,
    sql<Omit<OrderRow, 'cat_equipped' | 'cat_name'>[]>`
      select o.id, o.channel, o.ticket_number, o.fulfilment, o.prep_status, o.created_at, o.updated_at
      from orders o
      where (o.payment_status = 'paid' or (o.channel = 'online' and o.payment_status = 'unpaid' and o.fulfilment = 'pickup'))
        and o.prep_status <> 'cancelled'
        and o.business_day = ${today}
      order by o.created_at desc, o.ticket_number desc
      limit ${ACTIVITY_LIMIT}`,
  ])

  const orderIds = [...new Set([...rows.map((r) => r.id), ...activityRows.map((r) => r.id)])]
  const lineRows =
    orderIds.length === 0
      ? []
      : await sql<{ order_id: string; item_name: string; quantity: number }[]>`
          select order_id, item_name, quantity from order_lines where order_id in ${sql(orderIds)}`

  const itemsByOrder = new Map<string, Map<string, number>>()
  for (const l of lineRows) {
    let map = itemsByOrder.get(l.order_id)
    if (!map) {
      map = new Map()
      itemsByOrder.set(l.order_id, map)
    }
    map.set(l.item_name, (map.get(l.item_name) ?? 0) + l.quantity)
  }

  const taken = new Set<number>()
  const orders: PublicWallOrder[] = []
  for (const r of rows) {
    const online = r.channel === 'online'
    let id = online ? 5000 + r.ticket_number : r.ticket_number
    while (taken.has(id)) id += 1000
    taken.add(id)

    const itemMap = itemsByOrder.get(r.id)
    const items = itemMap ? [...itemMap.entries()].map(([name, qty]) => ({ name, qty })) : []
    const look = r.cat_equipped ? parseLook(r.cat_equipped) : null
    orders.push({
      id,
      number: r.ticket_number,
      series: online ? 'W' : 'C',
      ...(online ? { label: `W${r.ticket_number}` } : {}),
      name: r.cat_name ?? '',
      items,
      status: PREP_TO_WALL[r.prep_status],
      fulfilment: r.fulfilment,
      prepStatus: r.prep_status,
      createdAt: new Date(r.created_at).getTime(),
      updatedAt: new Date(r.updated_at).getTime(),
      ...(look ? { look } : {}),
    })
  }

  const activityTaken = new Set<number>()
  const activity: PublicWallActivityItem[] = []
  for (const r of activityRows) {
    const online = r.channel === 'online'
    let id = online ? 5000 + r.ticket_number : r.ticket_number
    while (activityTaken.has(id)) id += 1000
    activityTaken.add(id)

    const itemMap = itemsByOrder.get(r.id)
    const items = itemMap ? [...itemMap.entries()].map(([name, qty]) => ({ name, qty })) : []
    activity.push({
      id,
      number: r.ticket_number,
      series: online ? 'W' : 'C',
      ...(online ? { label: `W${r.ticket_number}` } : {}),
      items,
      fulfilment: r.fulfilment,
      prepStatus: r.prep_status,
      createdAt: new Date(r.created_at).getTime(),
      updatedAt: new Date(r.updated_at).getTime(),
    })
  }

  const visitors = await readVisitors(sql, now)
  return {
    now: now.getTime(),
    baristas,
    ...(baristaCats.length > 0 ? { baristaCats } : {}),
    theme,
    openNow,
    isOpen: shopStatus.isOpen,
    barBusy,
    closingTime: shopStatus.closingTime,
    orders,
    activity,
    visitors,
  }
}
