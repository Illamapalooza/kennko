import { OrderError, isCafeTheme, isShopOpenNow, isWallGame, manilaDay, parseClosingTime, type Menu, type Order, type PrepStatus, type TillVoucher, type WallGameId } from '@kennko/core'
import { randomUuid } from '@kennko/core/portable-crypto'
import { currentCheckin, msToNextMinute, storedSkew } from './checkin.ts'
import { checkPinFresh, createPinRefresh, forgetConnection, loadDevice, pairWithApi, saveDevice } from './device.ts'
import type { TillHost, TillRequest, TillResponse } from './host.ts'
import { NoAnswerError, VoucherUnsureError, addStock, awardCustomerBonus, chargeWithFreeDrink, lookupCustomer, lookupVoucher, readStock, sendStock, useVoucher } from './kennko-api.ts'
import { fetchApiMenu, loadSnapshot, saveSnapshot, splitSoldOut, tillDiscounts, tillMenu } from './menu.ts'
import { createPinDirectory } from './pins.ts'
import { reportCsv } from './report.ts'
import { createSessions, type Who } from './sessions.ts'
import { PriceDriftError, createStore, isTillVoucher } from './store.ts'
import { createSync, syncReady } from './sync.ts'
import { tabletSnapshot } from './tablet-feed.ts'
import { bounded } from './wait.ts'
import { wallMenu, wallSnapshot as wallFeed } from './wall-feed.ts'
import {
  MAX_WALL_TV_TRACKS,
  canonicalYouTubeUrl,
  normalizeWallTv,
  parseYouTubeInput,
  resolveYouTubeTitle,
  type WallTvLayout,
  type WallTvState,
  type WallTvTrack,
} from './wall-tv.ts'

class PinError extends Error {
  readonly code: number
  constructor(message: string, code: number) {
    super(message)
    this.code = code
  }
}

const MAX_STRIKES = 8
const LOCK_MS = 5 * 60_000
const PAIR_WAIT_MS = 5_000
const CHECK_WAIT_MS = 10_000
const BACKUP_EVERY_MS = 60 * 60 * 1000
const WALL_EVERY_MS = 20_000

const isDay = (text: string | null): text is string => Boolean(text && /^\d{4}-\d{2}-\d{2}$/.test(text))

export function createTill(host: TillHost) {
  const now = host.now ?? Date.now
  const timers = host.timers ?? {
    set: ((fn: (...a: any[]) => void, ms?: number) => setTimeout(fn, ms)) as typeof setTimeout,
    clear: ((id: any) => clearTimeout(id)) as typeof clearTimeout,
  }
  const log = host.log ?? (() => {})
  const { files, config, baseMenu, fetch: fetchFn } = host

  const store = createStore(host.sql, host.open)
  let loadedSnapshot = loadSnapshot(files)
  const sessions = createSessions(store.db, now)
  const pins = createPinDirectory({
    staffPin: config.staffPin,
    managerPin: config.managerPin,
    staff: () => store.staffCache(),
    perPersonOnly: config.firstRun === 'connect',
  })

  let lastBackup = ''
  function runBackup(): void {
    lastBackup = host.backup((file) => store.snapshot(file))
  }

  const tabletListeners = new Map<() => void, { session: string | undefined; onFrame: (json: string) => void; onEnd: () => void }>()
  const wallListeners = new Set<(json: string) => void>()
  let version = 0

  const menu = (): Menu => tillMenu(loadedSnapshot, baseMenu, new Set(store.soldOut()), now())

  const onMenu = (id: string): boolean => loadedSnapshot
    ? loadedSnapshot.categories.some((c) => c.items.some((i) => i.id === id))
    : baseMenu.categories.some((c) => c.items.some((i) => i.id === id))

  function shopDetails(): typeof config.shop {
    let pulled: any = null
    try { pulled = JSON.parse(store.kvGet('shop') ?? 'null') } catch { /* a broken value: config only */ }
    if (!pulled || typeof pulled.name !== 'string' || typeof pulled.address !== 'string') return config.shop
    return { ...config.shop, name: pulled.name, address: pulled.address, phone: typeof pulled.phone === 'string' ? pulled.phone : '' }
  }

  const sync = createSync({
    store,
    sessions,
    pins,
    files,
    apiUrl: config.apiUrl,
    fetchFn,
    now,
    timers,
    onChange: ({ menu: menuChanged, staff, online, status }) => {
      if (menuChanged) loadedSnapshot = loadSnapshot(files)
      if (staff) pushBaristasToApi()
      if (menuChanged || staff || online || status) broadcast()
    },
  })

  const pinRefresh = createPinRefresh({ files, refresh: sync.runOnce, now })
  const canSync = () => syncReady(loadDevice(files), config.apiUrl)

  const snapshot = () => JSON.stringify(tabletSnapshot(store, {
    version,
    now: now(),
    menuKey: `${loadedSnapshot?.version ?? 0}:${baseMenu.updatedAt}:${store.soldOut().sort().join(',')}`,
    sync: sync.status(),
  }))

  let derbyCommand: { id: number; action: 'open' | 'start' | 'cancel'; game: WallGameId } | null = null

  async function wallSnapshot(): Promise<string> {
    const t = now()
    let checkin = null
    try { checkin = await currentCheckin(store, t) } catch { log('  The wall check-in QR could not be made; the wall runs without it.') }
    return JSON.stringify(wallFeed(store, menu(), t, checkin, derbyCommand, store.wallTv()))
  }

  const wallFailed = (err: any) => log(`  The wall feed failed: ${err?.message ?? err}`)

  function sendWall(): void {
    if (!wallListeners.size) return
    wallSnapshot().then((frame) => {
      for (const listener of wallListeners) listener(frame)
    }, wallFailed)
  }

  function broadcast(): void {
    version += 1
    const frame = snapshot()
    const open = pins.mode() === 'off'
    for (const [key, entry] of [...tabletListeners.entries()]) {
      if (!open && !sessions.get(entry.session)) {
        tabletListeners.delete(key)
        entry.onEnd()
        continue
      }
      entry.onFrame(frame)
    }
    sendWall()
  }

  /**
   * Ends one visit on the website, or with `null` all of them. A visit has no time limit, so the website must hear of
   * it: a cat only taken off this till's list would be back at the next sync. When the website cannot be reached the
   * cats stay and the barista is told. A till with no connection has nobody to tell.
   */
  async function endVisits(key: string | null): Promise<{ ok: true; removed: unknown } | { ok: false; refusal: TillResponse }> {
    const device = loadDevice(files)
    if (!device || device.revokedAt !== null || !config.apiUrl) return { ok: true, removed: undefined }
    const path = key === null ? '/v1/checkin/visitors' : `/v1/checkin/visitors/${encodeURIComponent(key)}`
    try {
      const res = await fetchFn(`${config.apiUrl.replace(/\/+$/, '')}${path}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${device.token}` },
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) throw new Error(`the website answered ${res.status}`)
      return { ok: true, removed: ((await res.json()) as { removed?: unknown }).removed }
    } catch (err: any) {
      log(`  Taking a cat out failed: ${err?.message ?? err}`)
      return { ok: false, refusal: { status: 502, body: { error: `Could not reach Kennko, so ${key === null ? 'the cats are' : 'the cat is'} still in. Check the internet and try again.` } } }
    }
  }

  const strikes = new Map<string, { count: number; until: number }>()

  async function checkPin(client: string, given: unknown, need: 'staff' | 'manager'): Promise<Who> {
    const t = now()
    const s = strikes.get(client)
    if (s && s.until > t) throw new PinError('Too many wrong PINs. Try again in 5 minutes.', 429)
    const pin = typeof given === 'string' ? given : ''
    const who = await checkPinFresh(() => (need === 'manager' ? pins.checkManager(pin) : pins.checkGate(pin)), pinRefresh.soon)
    if (who) {
      strikes.delete(client)
      return who
    }
    const latest = strikes.get(client)
    if (latest && latest.until > t) throw new PinError('Too many wrong PINs. Try again in 5 minutes.', 429)
    const count = (latest && latest.until === 0 ? latest.count : 0) + 1
    strikes.set(client, count >= MAX_STRIKES ? { count: 0, until: t + LOCK_MS } : { count, until: 0 })
    throw new PinError(need === 'manager' ? 'Wrong manager PIN.' : 'Wrong PIN.', need === 'manager' ? 403 : 401)
  }

  function pushBaristasToApi(): void {
    const dev = loadDevice(files)
    if (!dev || dev.revokedAt !== null || !config.apiUrl) return
    const base = config.apiUrl.trim().replace(/\/+$/, '')
    const baristas = store.onDutyBaristas().map((b, i) => ({
      staffId: b.staffId,
      name: b.name.trim().split(/\s+/)[0] || b.name,
      look: b.catLook ?? { coat: (['tuxedo', 'ginger', 'tabby'] as const)[i % 3] },
    }))
    fetchFn(`${base}/v1/sync/baristas`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${dev.token}` },
      body: JSON.stringify({ baristas }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => { /* best effort */ })
  }

  function addOnDuty(who: Who): void {
    if (!who.staffId || !who.name) return
    const cur = store.onDutyBaristas()
    if (cur.some((b) => b.staffId === who.staffId)) return
    const staffRow = store.staffCache().find((s) => s.id === who.staffId)
    const next = [
      ...cur,
      {
        staffId: who.staffId,
        name: staffRow?.fullName ?? who.name,
        role: staffRow?.role ?? (who.role === 'manager' ? 'manager' : 'barista'),
        catLook: staffRow?.catLook ?? null,
      },
    ].slice(0, 3)
    store.setOnDutyBaristas(next)
    pushBaristasToApi()
  }

  function removeOnDuty(staffId: string): void {
    const cur = store.onDutyBaristas()
    const next = cur.filter((b) => b.staffId !== staffId)
    if (next.length === cur.length) return
    store.setOnDutyBaristas(next)
    pushBaristasToApi()
  }

  async function resolveGatePin(client: string, given: unknown, chosenStaffId?: unknown): Promise<{ kind: 'ok'; who: Who } | { kind: 'choose'; choices: { id: string; name: string; role: string; catLook: any }[] }> {
    if (pins.mode() === 'per-person' && typeof given === 'string') {
      const matches = await pins.checkGateMatches(given)
      if (matches.length > 1) {
        if (typeof chosenStaffId === 'string') {
          const picked = matches.find((m) => m.id === chosenStaffId)
          if (picked) {
            strikes.delete(client)
            return { kind: 'ok', who: { staffId: picked.id, name: picked.fullName, role: picked.role === 'barista' ? 'staff' : 'manager' } }
          }
        }
        strikes.delete(client)
        return {
          kind: 'choose',
          choices: matches.map((m) => ({ id: m.id, name: m.fullName, role: m.role, catLook: m.catLook ?? null })),
        }
      }
    }
    const who = await checkPin(client, given, 'staff')
    return { kind: 'ok', who }
  }

  async function personalPin(client: string, given: unknown): Promise<Who> {
    if (typeof given !== 'string' || given === '') throw new PinError('Enter your own PIN to mark a drink sold out.', 403)
    try {
      return await checkPin(client, given, 'staff')
    } catch (err) {
      if (err instanceof PinError && err.code === 401) throw new PinError('Wrong PIN.', 403)
      throw err
    }
  }

  function needSession(session: string | undefined): Who | null {
    if (pins.mode() === 'off') return null
    const who = sessions.get(session)
    if (!who) throw new PinError('Enter your PIN to open the till.', 401)
    return who
  }

  // Payments being saved, by checkout: a second try waits for the first, then finds its sale already there.
  const charging = new Map<string, Promise<unknown>>()
  async function oneAtATime<T>(key: unknown, work: () => Promise<T>): Promise<T> {
    if (typeof key !== 'string' || !key) return work()
    while (charging.has(key)) await charging.get(key)!.catch(() => {})
    const running = work()
    charging.set(key, running)
    try { return await running } finally { charging.delete(key) }
  }

  /**
   * Saves a counter sale. A voucher is used up last, once the sale is known to be good and any free drink is claimed,
   * and under the checkout's key, so trying again after a lost answer never costs the customer their voucher.
   */
  async function charge(body: any, t: number, by: string | null, managerStaffId: string | null): Promise<Order> {
    const saved = store.savedSale(body)
    if (saved) return saved
    // One menu for the whole charge: a price change while the website answers must not refuse the sale half-way.
    const current = menu()
    const voucherId = typeof body.voucherId === 'string' && body.voucherId ? body.voucherId : null
    const spendVoucher = async () => {
      if (!voucherId) return
      const name = typeof body.customerName === 'string' && body.customerName.trim() ? body.customerName.trim() : 'Counter'
      await useVoucher(files, config.apiUrl, voucherId, by, `Applied on POS (${name})`, fetchFn, typeof body.checkoutKey === 'string' ? body.checkoutKey : null)
      store.removeCachedVoucher(voucherId)
    }
    if (body.reward) {
      return chargeWithFreeDrink({
        store, menu: current, files, apiUrl: config.apiUrl, fetchFn, input: body, reward: body.reward, now: t, by,
        managerStaffId, beforeSave: spendVoucher, kick: () => sync.kick(),
      })
    }
    if (voucherId) {
      store.prepareOrder(current, body)
      await spendVoucher()
    }
    return store.createOrder(current, body, t, by)
  }

  /** A voucher tried on this order whose answer was lost: it may be used up, so only this order can still take it. */
  const unsureVoucher = (id: number): TillVoucher | null => {
    try {
      const kept = JSON.parse(store.kvGet(`order_voucher:${id}`) ?? 'null')
      return isTillVoucher(kept) ? kept : null
    } catch { return null }
  }

  /**
   * The vouchers the customer on a sale can use now. The till's waiting changes go out first, so the stamp just given
   * (the 5th, say) has already earned its voucher.
   */
  async function orderVouchers(id: number): Promise<{ vouchers: TillVoucher[]; note: string | null }> {
    const order = store.getOrder(id)
    const unsure = unsureVoucher(id)
    if (unsure) return { vouchers: [unsure], note: 'No answer came the last time. Apply it again to finish.' }
    if (!order.customerCode) return { vouchers: [], note: null }
    if (store.pending().events > 0 && canSync()) await bounded(sync.runOnce(), CHECK_WAIT_MS)
    const found = await lookupCustomer(store, files, config.apiUrl, order.customerCode, fetchFn)
    if (!found.customer) return { vouchers: [], note: 'Vouchers need the internet. Try again when online.' }
    return { vouchers: found.customer.vouchers ?? [], note: null }
  }

  /** The voucher as Kennko has it now. What it takes off is never read from the request. */
  async function kennkoVoucher(asked: unknown): Promise<TillVoucher> {
    if (!isTillVoucher(asked)) throw new OrderError('Pick the voucher again.')
    const found = await lookupVoucher(files, config.apiUrl, asked.code, fetchFn)
    if (!isTillVoucher(found) || found.id !== asked.id) throw new OrderError('Pick the voucher again.')
    return found
  }

  /** Puts a voucher on a sale already rung up. Checked first, then used up online under the order's own key, then saved. */
  async function applyOrderVoucher(id: number, body: any, t: number, by: string | null): Promise<Order> {
    const current = menu()
    const lineIndex = Number.isInteger(body.lineIndex) ? (body.lineIndex as number) : null
    const recordOnly = body.recordOnly === true
    const unsure = unsureVoucher(id)
    if (unsure && unsure.id !== body.voucher?.id) throw new OrderError(`Finish ${unsure.name} (${unsure.code}) on this order first.`)
    const voucher = unsure ?? (await kennkoVoucher(body.voucher))
    const { uid } = store.prepareOrderVoucher(current, id, voucher, lineIndex, recordOnly)
    const key = `order_voucher:${id}`
    const orderNumber = store.getOrder(id).number
    const note = recordOnly
      ? `Recorded on POS (order #${orderNumber}, price unchanged)`
      : `Applied on POS (order #${orderNumber})`
    try {
      await useVoucher(files, config.apiUrl, voucher.id, by, note, fetchFn, uid)
    } catch (err) {
      if (err instanceof VoucherUnsureError) store.kvSet(key, JSON.stringify(voucher))
      else store.kvDelete(key)
      throw err
    }
    const saved = store.applyOrderVoucher(current, id, voucher, lineIndex, t, by, recordOnly)
    store.kvDelete(key)
    store.removeCachedVoucher(voucher.id)
    return saved
  }

  async function handle(req: TillRequest): Promise<TillResponse> {
    const url = new URL(req.path, 'http://localhost')
    const route = url.pathname
    const t = now()
    const body: any = req.body ?? {}

    if (req.method === 'GET' && route === '/api/bootstrap') {
      const device = loadDevice(files)
      const staff = store.staffCache()
      const hasLead = staff.some((s) => s.role === 'owner' || s.role === 'manager')
      return {
        status: 200,
        body: {
          shop: shopDetails(),
          discounts: tillDiscounts(loadedSnapshot, config.discounts),
          pinMode: pins.mode(),
          websiteConfigured: Boolean(config.apiUrl),
          secureUrl: req.secureUrl ?? null,
          device: device ? { name: device.name, revoked: device.revokedAt !== null } : null,
          syncConfigured: canSync(),
          host: host.host,
          firstRun: config.firstRun,
          noLeads: device !== null && !hasLead,
        },
      }
    }

    if (route === '/api/session') {
      if (req.method === 'GET') {
        const who = sessions.get(req.session)
        if (who) return { status: 200, body: { role: who.role, name: who.name } }
        if (pins.mode() === 'off') return { status: 200, body: { role: 'staff', name: null } }
        throw new PinError('Enter your PIN to open the till.', 401)
      }
      if (req.method === 'POST') {
        if (config.firstRun === 'connect' && loadDevice(files) === null) {
          return { status: 409, body: { error: 'Connect this till first.' } }
        }
        const resolved = await resolveGatePin(req.client, body.pin, body.staffId)
        if (resolved.kind === 'choose') {
          return { status: 409, body: { needChoice: true, choices: resolved.choices, error: 'Pick your name.' } }
        }
        const who = resolved.who
        sessions.end(req.session)
        const token = sessions.start(who)
        addOnDuty(who)
        broadcast()
        return { status: 200, body: { role: who.role, name: who.name, staffId: who.staffId }, session: token }
      }
      return { status: 405, body: { error: 'Method not allowed.' } }
    }

    if (config.firstRun === 'connect' && loadDevice(files) === null) {
      if (!(req.method === 'POST' && route === '/api/device/pair')) {
        return { status: 409, body: { error: 'Connect this till first.' } }
      }
    }

    if (req.method === 'POST' && route === '/api/session/end') {
      sessions.end(req.session)
      broadcast()
      return { status: 200, body: { ok: true }, session: null }
    }

    if (req.method === 'POST' && route === '/api/device/pair') {
      const firstConnect = config.firstRun === 'connect' && loadDevice(files) === null
      if (!firstConnect) {
        needSession(req.session)
        await checkPin(req.client, body.managerPin, 'manager')
      }
      if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) throw new OrderError('The code is 6 digits.')
      let device
      try { device = await pairWithApi(config.apiUrl, body.code, t, fetchFn) } catch (err: any) { throw new OrderError(err.message) }
      saveDevice(files, device)
      await bounded(sync.runOnce(), PAIR_WAIT_MS)
      broadcast()
      return { status: 200, body: { name: device.name } }
    }

    const session = needSession(req.session)
    const by = session?.staffId ?? null

    if (req.method === 'GET') {
      if (route === '/api/menu') return { status: 200, body: menu() }
      const lookup = /^\/api\/customers\/([^/]{1,120})$/.exec(route)
      if (lookup) {
        let code = ''
        try { code = decodeURIComponent(lookup[1]!) } catch { /* refused as a typo below */ }
        return { status: 200, body: await lookupCustomer(store, files, config.apiUrl, code, fetchFn) }
      }
      const vLookup = /^\/api\/vouchers\/code\/([^/]{1,40})$/.exec(route)
      if (vLookup) {
        let code = ''
        try { code = decodeURIComponent(vLookup[1]!) } catch { /* refused below */ }
        return { status: 200, body: { voucher: await lookupVoucher(files, config.apiUrl, code, fetchFn) } }
      }
      const voucherList = /^\/api\/orders\/(\d+)\/vouchers$/.exec(route)
      if (voucherList) return { status: 200, body: await orderVouchers(Number(voucherList[1])) }
      if (route === '/api/orders') {
        const day = url.searchParams.get('day')
        return { status: 200, body: store.ordersForDay(isDay(day) ? day : manilaDay(t)) }
      }
      if (route === '/api/online-orders') {
        const day = url.searchParams.get('day')
        return { status: 200, body: store.onlineOrdersForDay(isDay(day) ? day : manilaDay(t)) }
      }
      if (route === '/api/stock') return { status: 200, body: await readStock(files, config.apiUrl, fetchFn) }
      if (route === '/api/visitors') return { status: 200, body: store.visitorsAt(t) }
      if (route === '/api/shop') {
        const s = store.shopStatus()
        return { status: 200, body: { ...s, openNow: isShopOpenNow(s, t) } }
      }
      if (route === '/api/checkin-qr') {
        let checkin = null
        try { checkin = await currentCheckin(store, t) } catch { checkin = null }
        return { status: 200, body: { checkin } }
      }
      if (route === '/api/chat/threads') {
        const device = loadDevice(files)
        if (!device || device.revokedAt !== null || !config.apiUrl) {
          return { status: 200, body: { offline: true, openNow: true, barBusy: false, unreadCount: 0, threads: [] } }
        }
        const statusParam = url.searchParams.get('status') || 'open'
        try {
          const r = await fetchFn(
            `${config.apiUrl.replace(/\/+$/, '')}/v1/sync/chat/threads?status=${encodeURIComponent(statusParam)}`,
            { headers: { authorization: `Bearer ${device.token}` } },
          )
          const data: any = await r.json().catch(() => null)
          if (!r.ok) return { status: 200, body: { offline: true, openNow: true, barBusy: false, unreadCount: 0, threads: [] } }
          return { status: 200, body: { ...data, offline: false } }
        } catch {
          return { status: 200, body: { offline: true, openNow: true, barBusy: false, unreadCount: 0, threads: [] } }
        }
      }
      const chatMsgsMatch = /^\/api\/chat\/threads\/([^/]+)\/messages$/.exec(route)
      if (chatMsgsMatch) {
        const device = loadDevice(files)
        if (!device || device.revokedAt !== null || !config.apiUrl) {
          throw new OrderError('Connect this till to Kennko to view chat messages.')
        }
        try {
          const r = await fetchFn(
            `${config.apiUrl.replace(/\/+$/, '')}/v1/sync/chat/threads/${encodeURIComponent(chatMsgsMatch[1]!)}/messages`,
            { headers: { authorization: `Bearer ${device.token}` } },
          )
          const data: any = await r.json().catch(() => null)
          if (!r.ok) throw new OrderError(data?.message || data?.error || 'Could not load chat messages.')
          return { status: 200, body: data }
        } catch (err: any) {
          if (err instanceof OrderError) throw err
          throw new OrderError('Chat needs internet — will reconnect automatically.')
        }
      }
      if (route === '/api/till') {
        const shift = store.openShift()
        return {
          status: 200,
          body: {
            shift,
            summary: shift ? store.shiftSummary(shift) : null,
            moves: shift ? store.cashMoves(shift.id) : [],
            recent: store.recentShifts(),
          },
        }
      }
      if (route === '/api/report') {
        const day = url.searchParams.get('day')
        const d = isDay(day) ? day : manilaDay(t)
        return { status: 200, body: { day: d, summary: store.daySummary(d) } }
      }
      if (route === '/api/report.csv') {
        const day = url.searchParams.get('day')
        const d = isDay(day) ? day : manilaDay(t)
        return {
          status: 200,
          body: null,
          csv: { filename: `kennko-sales-${d}.csv`, text: reportCsv(store.dayOrdersWithOnline(d)) },
        }
      }
      if (route === '/api/wall/tv') {
        return { status: 200, body: { wallTv: store.wallTv() } }
      }
      return { status: 404, body: { error: 'Not found.' } }
    }

    if (req.method !== 'POST') return { status: 405, body: { error: 'Method not allowed.' } }

    const done = (payload: unknown): TillResponse => {
      broadcast()
      sync.kick()
      return { status: 200, body: payload }
    }

    if (route === '/api/baristas/join') {
      const resolved = await resolveGatePin(req.client, body.pin, body.staffId)
      if (resolved.kind === 'choose') {
        return { status: 409, body: { needChoice: true, choices: resolved.choices, error: 'Pick your name.' } }
      }
      addOnDuty(resolved.who)
      broadcast()
      return { status: 200, body: { onDuty: store.onDutyBaristas(), joined: resolved.who.name } }
    }

    if (route === '/api/baristas/leave') {
      if (typeof body.staffId !== 'string' || !body.staffId) throw new OrderError('Pick a barista to clock out.')
      removeOnDuty(body.staffId)
      broadcast()
      return { status: 200, body: { onDuty: store.onDutyBaristas() } }
    }

    const bonusRoute = /^\/api\/customers\/([^/]{1,120})\/bonus$/.exec(route)
    if (bonusRoute) {
      let code = ''
      try { code = decodeURIComponent(bonusRoute[1]!) } catch { /* refused below */ }
      if (body.kind !== 'social_share') throw new OrderError('Unknown bonus type.')
      const out = await awardCustomerBonus(files, config.apiUrl, code, 'social_share', by, fetchFn)
      return { status: 200, body: out }
    }

    if (route === '/api/orders') {
      const manager = body.reward ? await checkPin(req.client, body.managerPin, 'manager') : null
      return done(await oneAtATime(body.checkoutKey, () => charge(body, t, by, manager?.staffId ?? null)))
    }

    if (route === '/api/stock') return { status: 200, body: await addStock(files, config.apiUrl, body, fetchFn) }
    const stockAction = /^\/api\/stock\/([0-9a-f-]{36})\/(taps|undo)$/i.exec(route)
    if (stockAction) {
      const action = stockAction[2] as 'taps' | 'undo'
      return { status: 200, body: await sendStock(files, config.apiUrl, stockAction[1]!, action, body, by, fetchFn) }
    }

    if (route === '/api/standby') {
      return done(await oneAtATime(body.checkoutKey, async () => {
        store.refuseIfSaved(body)
        return store.createStandby(menu(), body, t)
      }))
    }

    const standbyAction = /^\/api\/standby\/(\d+)\/(served|pay|cancel|items|voucher)$/.exec(route)
    if (standbyAction) {
      const id = Number(standbyAction[1])
      // One at a time per order: a payment may be waiting for its voucher's answer, and must find the order as it left it.
      const lock = `standby:${id}`
      if (standbyAction[2] === 'served') return done(await oneAtATime(lock, async () => store.setStandbyServed(id, Boolean(body.served), t)))
      if (standbyAction[2] === 'cancel') return done(await oneAtATime(lock, async () => store.cancelStandby(id)))
      if (standbyAction[2] === 'items') {
        return done(await oneAtATime(lock, () => oneAtATime(body.checkoutKey, async () => {
          store.refuseIfSaved(body)
          return store.addStandbyItems(menu(), id, body.lines, t)
        })))
      }
      if (standbyAction[2] === 'voucher') {
        return done(await oneAtATime(lock, async () => {
          const voucher = body.voucher ? await kennkoVoucher(body.voucher) : null
          return store.setStandbyVoucher(menu(), id, voucher, Number.isInteger(body.lineIndex) ? body.lineIndex : null, t)
        }))
      }
      return done(await oneAtATime(lock, async () => {
        const current = menu()
        const payment = body.payment ?? body
        const expected = body.expectedTotalCentavos ?? null
        // Parked with a voucher: it is used up now, once the payment is known to be good.
        const held = store.prepareStandby(current, id, payment, expected)
        if (held?.voucherId) {
          try {
            await useVoucher(files, config.apiUrl, held.voucherId, by, `Applied on POS (${held.customerName || 'Counter'})`, fetchFn, store.standbyUseKey(id))
          } catch (err) {
            store.setStandbyUnsure(id, err instanceof VoucherUnsureError)
            throw err
          }
          store.removeCachedVoucher(held.voucherId)
        }
        return store.settleStandby(current, id, payment, t, by, expected)
      }))
    }

    const customerAction = /^\/api\/orders\/(\d+)\/(customer|customer\/remove|stamp|cat|table|wall-remove|note|payment-method|voucher)$/.exec(route)
    if (customerAction) {
      const id = Number(customerAction[1])
      if (customerAction[2] === 'customer') return done(store.linkCustomer(id, body.code, t, by))
      if (customerAction[2] === 'customer/remove') return done(store.unlinkCustomer(id, t, by))
      if (customerAction[2] === 'table') return done(store.setOrderTable(id, body.tableNumber ?? null))
      if (customerAction[2] === 'wall-remove') {
        // Its visit ends too: otherwise the cat only gets up from the table and walks around the cafe again.
        const key = store.visitorOfOrder(id, t)
        if (key !== null) {
          const ended = await endVisits(key)
          if (!ended.ok) return ended.refusal
          store.removeVisitor(key, t)
        }
        return done(store.dismissFromWall(id))
      }
      if (customerAction[2] === 'note') return done(store.setOrderNote(id, typeof body.note === 'string' ? body.note : '', t, by))
      // One at a time with a voucher that is waiting for its answer: the payment and a void need the final total.
      if (customerAction[2] === 'voucher') return done(await oneAtATime(`order:${id}`, () => applyOrderVoucher(id, body, t, by)))
      if (customerAction[2] === 'payment-method') {
        return done(await oneAtATime(`order:${id}`, async () =>
          store.setOrderPaymentMethod(id, { method: body.method, tenderedCentavos: body.tenderedCentavos, ref: body.ref }, t, by)))
      }
      if (customerAction[2] === 'cat') {
        return done(store.setOrderCat(id, body.catLook ?? null, typeof body.customerName === 'string' ? body.customerName : undefined,
          typeof body.visitorKey === 'string' ? body.visitorKey : null, t))
      }
      return done(store.stampOrder(id, t, by))
    }

    const orderAction = /^\/api\/orders\/(\d+)\/(advance|undo|void)$/.exec(route)
    if (orderAction) {
      const id = Number(orderAction[1])
      if (orderAction[2] === 'advance') return done(store.advance(id, t, by))
      if (orderAction[2] === 'undo') return done(store.undo(id, t, by))
      const manager = await checkPin(req.client, body.managerPin, 'manager')
      return done(await oneAtATime(`order:${id}`, async () => store.voidOrder(id, body.reason, t, manager.staffId)))
    }

    const onlineAction = /^\/api\/online\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(advance|stamp|void|note|payment-method)$/i.exec(route)
    if (onlineAction?.[2] === 'stamp') return done(store.stampOnline(onlineAction[1]!, t, by))
    if (onlineAction?.[2] === 'note') return done(store.setOnlineNote(onlineAction[1]!, typeof body.note === 'string' ? body.note : '', t, by))
    if (onlineAction?.[2] === 'payment-method') {
      return done(store.setOnlinePaymentMethod(onlineAction[1]!, { method: body.method, ref: body.ref }, t, by))
    }
    if (onlineAction?.[2] === 'void') {
      const manager = await checkPin(req.client, body.managerPin, 'manager')
      return done(store.voidOnline(onlineAction[1]!, body.reason, t, manager.staffId))
    }
    if (onlineAction) {
      if (typeof body.from !== 'string') throw new OrderError('Reload the till, then try again.')
      return done(store.advanceOnline(onlineAction[1]!, t, by, body.from as PrepStatus))
    }

    const paymentAction = /^\/api\/online\/payment\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(verify|reject)$/i.exec(route)
    if (paymentAction) {
      const device = loadDevice(files)
      if (!device || device.revokedAt !== null || !config.apiUrl) {
        throw new OrderError('Connect this till to Kennko to confirm online payments.')
      }
      const staffId = by ?? store.staffCache()[0]?.id ?? null
      if (!staffId) throw new OrderError('Sign in with a staff PIN to confirm online payments.')
      let r: Response
      try {
        r = await fetchFn(`${config.apiUrl.replace(/\/+$/, '')}/v1/sync/online-payment`, {
          method: 'POST',
          headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ paymentId: paymentAction[1], decision: paymentAction[2], staffId }),
        })
      } catch {
        throw new OrderError('Connect to the internet to confirm online payments.')
      }
      const data: any = await r.json().catch(() => null)
      if (!r.ok) throw new OrderError(data?.error || 'Could not update payment.')
      if (Array.isArray(data?.pendingPayments)) store.replacePendingPayments(data.pendingPayments)
      if (Array.isArray(data?.onlineOrders)) store.replaceOnlineOrders(data.onlineOrders)
      broadcast()
      return { status: 200, body: { ok: true } }
    }

    const useVoucherRoute = /^\/api\/vouchers\/([^/]{1,64})\/use$/.exec(route)
    if (useVoucherRoute) {
      const id = decodeURIComponent(useVoucherRoute[1]!)
      const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : 'Applied on POS'
      const out = await useVoucher(files, config.apiUrl, id, by, note, fetchFn)
      store.removeCachedVoucher(id)
      return { status: 200, body: out }
    }

    if (route === '/api/till/clear-local') {
      await checkPin(req.client, body.managerPin, 'manager')
      store.clearLocalTransactions()
      broadcast()
      return { status: 200, body: { ok: true } }
    }

    if (route === '/api/staff/pin') {
      const device = loadDevice(files)
      if (!device || device.revokedAt !== null || !config.apiUrl) {
        throw new OrderError('Connect this till to Kennko to change your PIN.')
      }
      if (!by) throw new OrderError('Sign in with your own PIN first to change it.')
      const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : ''
      const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : ''
      if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin)) {
        throw new OrderError('PINs must be 6 digits.')
      }
      if (currentPin === newPin) throw new OrderError('Pick a new 6-digit PIN different from your current one.')
      let r: Response
      try {
        r = await fetchFn(`${config.apiUrl.replace(/\/+$/, '')}/v1/sync/staff/pin`, {
          method: 'POST',
          headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ staffId: by, currentPin, newPin }),
        })
      } catch {
        throw new OrderError('Connect to the internet to change your PIN.')
      }
      const data: any = await r.json().catch(() => null)
      if (!r.ok) throw new OrderError(data?.error || 'Could not change PIN.')
      if (typeof data?.pinHash === 'string') store.updateStaffPinHash(by, data.pinHash)
      return { status: 200, body: { ok: true } }
    }

    if (route === '/api/menu/availability') {
      if (typeof body.itemId !== 'string' || !onMenu(body.itemId)) throw new OrderError('That drink is not on the menu.')
      const credited = pins.mode() === 'per-person' ? (await personalPin(req.client, body.pin)).staffId : by
      store.setAvailable(body.itemId, Boolean(body.available), t, credited, { outbox: loadDevice(files)?.revokedAt === null })
      return done(menu())
    }

    if (route === '/api/menu/sync') {
      if (canSync()) {
        const finished = await bounded(sync.runOnce(), CHECK_WAIT_MS)
        if (!finished) {
          broadcast()
          return { status: 200, body: { ...menu(), notice: 'Still checking — the menu updates by itself.' } }
        }
        const problem = sync.status().problem
        if (problem) throw new OrderError(problem)
        broadcast()
        return { status: 200, body: menu() }
      }
      await checkPin(req.client, body.managerPin, 'manager')
      let pulled
      try { pulled = await fetchApiMenu(config.apiUrl, t, fetchFn) } catch (err: any) { throw new OrderError(err.message) }
      const { snapshot: clean, soldOut } = splitSoldOut(pulled)
      saveSnapshot(files, clean)
      for (const id of soldOut) store.setAvailable(id, false, t, null, { outbox: false })
      loadedSnapshot = clean
      return done(menu())
    }

    if (route === '/api/device/forget') {
      await checkPin(req.client, body.managerPin, 'manager')
      forgetConnection(store, files)
      broadcast()
      return { status: 200, body: { ok: true } }
    }

    const postChatMsgMatch = /^\/api\/chat\/threads\/([^/]+)\/messages$/.exec(route)
    if (postChatMsgMatch) {
      const device = loadDevice(files)
      if (!device || device.revokedAt !== null || !config.apiUrl) {
        throw new OrderError('Connect this till to Kennko to reply to customers.')
      }
      try {
        const r = await fetchFn(
          `${config.apiUrl.replace(/\/+$/, '')}/v1/sync/chat/threads/${encodeURIComponent(postChatMsgMatch[1]!)}/messages`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
            body: JSON.stringify({
              body: typeof body.body === 'string' ? body.body : '',
              ...(typeof body.senderName === 'string' && body.senderName.trim() ? { senderName: body.senderName.trim() } : {}),
            }),
          },
        )
        const data: any = await r.json().catch(() => null)
        if (!r.ok) throw new OrderError(data?.message || data?.error || 'Could not send reply.')
        return { status: 200, body: data }
      } catch (err: any) {
        if (err instanceof OrderError) throw err
        throw new OrderError('Chat needs internet — could not send reply.')
      }
    }

    const postChatStatusMatch = /^\/api\/chat\/threads\/([^/]+)\/status$/.exec(route)
    if (postChatStatusMatch) {
      const device = loadDevice(files)
      if (!device || device.revokedAt !== null || !config.apiUrl) {
        throw new OrderError('Connect this till to Kennko to update chat status.')
      }
      try {
        const r = await fetchFn(
          `${config.apiUrl.replace(/\/+$/, '')}/v1/sync/chat/threads/${encodeURIComponent(postChatStatusMatch[1]!)}/status`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ status: body.status }),
          },
        )
        const data: any = await r.json().catch(() => null)
        if (!r.ok) throw new OrderError(data?.message || data?.error || 'Could not update chat thread.')
        return { status: 200, body: data }
      } catch (err: any) {
        if (err instanceof OrderError) throw err
        throw new OrderError('Chat needs internet — could not update thread.')
      }
    }

    if (route === '/api/chat/busy') {
      const device = loadDevice(files)
      if (!device || device.revokedAt !== null || !config.apiUrl) {
        throw new OrderError('Connect this till to Kennko to toggle busy status.')
      }
      try {
        const r = await fetchFn(`${config.apiUrl.replace(/\/+$/, '')}/v1/sync/chat/busy`, {
          method: 'POST',
          headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ barBusy: Boolean(body.barBusy) }),
        })
        const data: any = await r.json().catch(() => null)
        if (!r.ok) throw new OrderError(data?.message || data?.error || 'Could not update busy status.')
        return { status: 200, body: data }
      } catch (err: any) {
        if (err instanceof OrderError) throw err
        throw new OrderError('Chat needs internet — could not update busy status.')
      }
    }

    if (route === '/api/shop') {
      const cur = store.shopStatus()
      const next = store.setShopStatus({
        isOpen: typeof body.isOpen === 'boolean' ? body.isOpen : cur.isOpen,
        closingTime: body.closingTime === undefined ? cur.closingTime : body.closingTime === null ? null : parseClosingTime(body.closingTime),
        cafeTheme: isCafeTheme(body.cafeTheme) ? body.cafeTheme : cur.cafeTheme,
        kennkoDeliveryEnabled:
          typeof body.kennkoDeliveryEnabled === 'boolean' ? body.kennkoDeliveryEnabled : Boolean(cur.kennkoDeliveryEnabled),
        updatedAt: t,
      })
      const device = loadDevice(files)
      if (device && device.revokedAt === null && config.apiUrl) {
        fetchFn(`${config.apiUrl.replace(/\/+$/, '')}/v1/sync/shop`, {
          method: 'PATCH',
          headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            isOpen: next.isOpen,
            closingTime: next.closingTime,
            kennkoDeliveryEnabled: Boolean(next.kennkoDeliveryEnabled),
          }),
        }).catch(() => {})
      }
      broadcast()
      return { status: 200, body: { ...next, openNow: isShopOpenNow(next, t) } }
    }

    if (route === '/api/till/open') {
      const opened = store.startShift(body.floatCentavos, t, by)
      const cur = store.shopStatus()
      if (!isShopOpenNow(cur, t)) {
        const next = store.setShopStatus({ ...cur, isOpen: true, updatedAt: t })
        const device = loadDevice(files)
        if (device && device.revokedAt === null && config.apiUrl) {
          fetchFn(`${config.apiUrl.replace(/\/+$/, '')}/v1/sync/shop`, {
            method: 'PATCH',
            headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ isOpen: true }),
          }).catch(() => {})
        }
      }
      return done(opened)
    }
    if (route === '/api/till/cash') {
      return done(store.cashMove(body.kind, body.amountCentavos, body.reason, t, by))
    }
    if (route === '/api/till/close') {
      const manager = await checkPin(req.client, body.managerPin, 'manager')
      const closed = store.endShift(body.countedCentavos, body.note, t, manager.staffId)
      const cur = store.shopStatus()
      const next = store.setShopStatus({ ...cur, isOpen: false, updatedAt: t })
      const device = loadDevice(files)
      if (device && device.revokedAt === null && config.apiUrl) {
        fetchFn(`${config.apiUrl.replace(/\/+$/, '')}/v1/sync/shop`, {
          method: 'PATCH',
          headers: { authorization: `Bearer ${device.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ isOpen: false }),
        }).catch(() => {})
      }
      runBackup()
      return done(closed)
    }

    if (route === '/api/visitors/remove' || route === '/api/visitors/clear') {
      const all = route === '/api/visitors/clear'
      const key = typeof body?.key === 'string' ? body.key.trim() : ''
      if (!all && (!key || key.length > 64)) return { status: 400, body: { error: 'Missing visitor key.' } }
      const inside = store.visitorsAt(t).length
      const ended = await endVisits(all ? null : key)
      if (!ended.ok) return ended.refusal
      let removed: boolean | number
      if (all) {
        removed = typeof ended.removed === 'number' ? ended.removed : inside
        store.removeAllVisitors(t)
      } else removed = store.removeVisitor(key, t)
      return done({ ok: true, removed })
    }

    if (route === '/api/wall/derby') {
      const action = body?.action === 'start' || body?.action === 'cancel' ? body.action : 'open'
      const game = isWallGame(body?.game) ? body.game : 'derby'
      const nextId = Math.max(t, (derbyCommand?.id ?? 0) + 1)
      derbyCommand = { id: nextId, action, game }
      sendWall()
      return { status: 200, body: { ok: true, derbyCommand } }
    }

    if (route === '/api/wall/tv') {
      const current = store.wallTv()
      const action = typeof body?.action === 'string' ? body.action : null
      const stamp = Math.max(t, current.updatedAt + 1)

      if (action === 'add') {
        const rawUrl = typeof body?.url === 'string' ? body.url.trim().slice(0, 500) : ''
        const parsed = parseYouTubeInput(rawUrl)
        if (!parsed) {
          return { status: 400, body: { error: 'Paste a valid YouTube video or playlist link.' } }
        }
        if (current.tracks.length >= MAX_WALL_TV_TRACKS) {
          return { status: 400, body: { error: `Playlist is full (max ${MAX_WALL_TV_TRACKS} items). Remove one first.` } }
        }
        const customTitle = typeof body?.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : null
        const title = customTitle ?? (await resolveYouTubeTitle(parsed, fetchFn))
        const existingIdx = current.tracks.findIndex(
          (tr) => tr.videoId === parsed.videoId && tr.playlistId === parsed.playlistId,
        )
        const tracks = [...current.tracks]
        let nextIndex = current.currentIndex
        if (existingIdx >= 0) {
          tracks[existingIdx] = { ...tracks[existingIdx]!, title }
          if (body?.playNow) nextIndex = existingIdx
        } else {
          const track: WallTvTrack = {
            id: randomUuid().slice(0, 12),
            url: rawUrl || canonicalYouTubeUrl(parsed),
            videoId: parsed.videoId,
            playlistId: parsed.playlistId,
            title,
          }
          tracks.push(track)
          if (tracks.length === 1 || body?.playNow) nextIndex = tracks.length - 1
        }
        const next = normalizeWallTv({
          ...current,
          tracks,
          currentIndex: nextIndex,
          enabled: body?.playNow ? true : current.enabled,
          updatedAt: stamp,
        })
        store.setWallTv(next)
        broadcast()
        return { status: 200, body: { ok: true, wallTv: next } }
      }

      if (action === 'remove') {
        const trackId = typeof body?.trackId === 'string' ? body.trackId : ''
        const idx = current.tracks.findIndex((tr) => tr.id === trackId)
        if (idx < 0) return { status: 200, body: { ok: true, wallTv: current } }
        const tracks = current.tracks.filter((tr) => tr.id !== trackId)
        let nextIndex = current.currentIndex
        if (idx < nextIndex) nextIndex -= 1
        if (nextIndex >= tracks.length) nextIndex = Math.max(0, tracks.length - 1)
        const next = normalizeWallTv({
          ...current,
          tracks,
          currentIndex: nextIndex,
          enabled: tracks.length > 0 ? current.enabled : false,
          updatedAt: stamp,
        })
        store.setWallTv(next)
        broadcast()
        return { status: 200, body: { ok: true, wallTv: next } }
      }

      if (action === 'move') {
        const trackId = typeof body?.trackId === 'string' ? body.trackId : ''
        const dir = body?.dir === 'up' ? -1 : body?.dir === 'down' ? 1 : 0
        const idx = current.tracks.findIndex((tr) => tr.id === trackId)
        const targetIdx = idx + dir
        if (idx < 0 || dir === 0 || targetIdx < 0 || targetIdx >= current.tracks.length) {
          return { status: 200, body: { ok: true, wallTv: current } }
        }
        const activeId = current.tracks[current.currentIndex]?.id ?? null
        const tracks = [...current.tracks]
        const [moved] = tracks.splice(idx, 1)
        tracks.splice(targetIdx, 0, moved!)
        const nextIndex = activeId ? Math.max(0, tracks.findIndex((tr) => tr.id === activeId)) : current.currentIndex
        const next = normalizeWallTv({ ...current, tracks, currentIndex: nextIndex, updatedAt: stamp })
        store.setWallTv(next)
        broadcast()
        return { status: 200, body: { ok: true, wallTv: next } }
      }

      if (action === 'play') {
        const trackId = typeof body?.trackId === 'string' ? body.trackId : ''
        const idx = trackId
          ? current.tracks.findIndex((tr) => tr.id === trackId)
          : typeof body?.index === 'number' && Number.isInteger(body.index)
            ? body.index
            : current.currentIndex
        if (idx < 0 || idx >= current.tracks.length) {
          return { status: 400, body: { error: 'Add a YouTube link to the playlist first.' } }
        }
        const next = normalizeWallTv({ ...current, enabled: true, currentIndex: idx, updatedAt: stamp })
        store.setWallTv(next)
        broadcast()
        return { status: 200, body: { ok: true, wallTv: next } }
      }

      if (action === 'next' || action === 'prev') {
        if (current.tracks.length === 0) {
          return { status: 400, body: { error: 'Playlist is empty.' } }
        }
        const active = current.tracks[current.currentIndex]
        if (current.tracks.length === 1 && active?.playlistId) {
          const next = normalizeWallTv({
            ...current,
            skipNonce: current.skipNonce + 1,
            skipDir: action,
            updatedAt: stamp,
          })
          store.setWallTv(next)
          broadcast()
          return { status: 200, body: { ok: true, wallTv: next } }
        }
        let nextIndex = current.currentIndex
        if (current.tracks.length > 1) {
          if (action === 'next' && current.shuffle) {
            const choices = current.tracks.map((_, i) => i).filter((i) => i !== current.currentIndex)
            nextIndex = choices[Math.floor(Math.random() * choices.length)] ?? 0
          } else {
            nextIndex = (current.currentIndex + (action === 'next' ? 1 : -1) + current.tracks.length) % current.tracks.length
          }
        }
        const next = normalizeWallTv({ ...current, currentIndex: nextIndex, updatedAt: stamp })
        store.setWallTv(next)
        broadcast()
        return { status: 200, body: { ok: true, wallTv: next } }
      }

      // General settings / quick toggle (backward-compatible with direct { enabled, url, muted, layout, shuffle })
      const rawUrl = typeof body?.url === 'string' ? body.url.trim().slice(0, 500) : ''
      let tracks = [...current.tracks]
      let currentIndex = current.currentIndex
      if (rawUrl) {
        const parsed = parseYouTubeInput(rawUrl)
        if (!parsed) {
          return { status: 400, body: { error: 'Paste a valid YouTube video or playlist link first.' } }
        }
        const existingIdx = tracks.findIndex((tr) => tr.videoId === parsed.videoId && tr.playlistId === parsed.playlistId)
        if (existingIdx >= 0) {
          currentIndex = existingIdx
        } else {
          const title = await resolveYouTubeTitle(parsed, fetchFn)
          tracks.push({
            id: randomUuid().slice(0, 12),
            url: rawUrl,
            videoId: parsed.videoId,
            playlistId: parsed.playlistId,
            title,
          })
          currentIndex = tracks.length - 1
        }
      }
      const enabled = typeof body?.enabled === 'boolean' ? body.enabled : current.enabled
      if (enabled && tracks.length === 0) {
        return { status: 400, body: { error: 'Add at least one YouTube link to the playlist first.' } }
      }
      const muted = typeof body?.muted === 'boolean' ? body.muted : current.muted
      const shuffle = typeof body?.shuffle === 'boolean' ? body.shuffle : current.shuffle
      const layout: WallTvLayout = body?.layout === 'stage' || body?.layout === 'full' ? body.layout : current.layout
      const next: WallTvState = normalizeWallTv({
        ...current,
        enabled,
        tracks,
        currentIndex,
        shuffle,
        muted,
        layout,
        updatedAt: stamp,
      })
      store.setWallTv(next)
      broadcast()
      return { status: 200, body: { ok: true, wallTv: next } }
    }

    return { status: 404, body: { error: 'Not found.' } }
  }

  let backupTimer: ReturnType<typeof setTimeout> | null = null
  let wallTimer: ReturnType<typeof setTimeout> | null = null
  let minuteTimer: ReturnType<typeof setTimeout> | null = null

  function scheduleBackup(): void {
    backupTimer = timers.set(() => {
      runBackup()
      scheduleBackup()
    }, BACKUP_EVERY_MS)
  }

  function scheduleWall(): void {
    wallTimer = timers.set(() => {
      sendWall()
      scheduleWall()
    }, WALL_EVERY_MS)
  }

  function scheduleMinute(): void {
    minuteTimer = timers.set(() => {
      sendWall()
      scheduleMinute()
    }, msToNextMinute(now(), storedSkew(store) ?? 0) + 50)
  }

  return {
    async request(req: TillRequest): Promise<TillResponse> {
      try {
        return await handle(req)
      } catch (err: any) {
        if (err instanceof PinError) return { status: err.code, body: { error: err.message } }
        if (err instanceof PriceDriftError) {
          return {
            status: 409,
            body: { error: err.message, code: 'PRICE_DRIFT', previousTotalCentavos: err.previousTotalCentavos, newTotalCentavos: err.newTotalCentavos },
          }
        }
        if (err instanceof NoAnswerError) return { status: 503, body: { error: err.message } }
        if (err instanceof OrderError) return { status: 400, body: { error: err.message } }
        throw err
      }
    },
    canFollow: (session?: string): boolean => pins.mode() === 'off' || Boolean(sessions.get(session)),
    followTablet(session: string | undefined, onFrame: (json: string) => void, onEnd: () => void): () => void {
      const key = () => {}
      tabletListeners.set(key, { session, onFrame, onEnd })
      onFrame(snapshot())
      return () => { tabletListeners.delete(key) }
    },
    followWall(onFrame: (json: string) => void): () => void {
      wallListeners.add(onFrame)
      wallSnapshot().then((frame) => {
        if (wallListeners.has(onFrame)) onFrame(frame)
      }, wallFailed)
      return () => { wallListeners.delete(onFrame) }
    },
    wallMenuJson: (): string => JSON.stringify(wallMenu(menu())),
    start(): void {
      runBackup()
      scheduleBackup()
      sync.start()
      scheduleWall()
      scheduleMinute()
    },
    pause(): void {
      sync.stop()
      if (backupTimer !== null) { timers.clear(backupTimer); backupTimer = null }
      if (wallTimer !== null) { timers.clear(wallTimer); wallTimer = null }
      if (minuteTimer !== null) { timers.clear(minuteTimer); minuteTimer = null }
      store.checkpoint()
    },
    /** Flushes pending outbox events, takes a backup, and checkpoints SQLite before an in-place APK update. */
    async prepareForUpdate(): Promise<void> {
      try {
        await sync.runOnce()
      } catch {
        /* offline or unreachable — still back up and checkpoint locally */
      }
      runBackup()
      store.checkpoint()
    },
    resume(): void {
      sync.runOnce()
      sendWall()
      sync.start()
      if (backupTimer === null) scheduleBackup()
      if (wallTimer === null) scheduleWall()
      if (minuteTimer === null) scheduleMinute()
    },
    status: () => sync.status(),
    lastBackup: () => lastBackup,
    pinMode: () => pins.mode(),
    loadedSnapshot: () => loadedSnapshot,
    store,
  }
}

export type Till = ReturnType<typeof createTill>
