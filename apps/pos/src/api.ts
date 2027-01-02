import type { CashMove, CatLook, ChatMessage, ChatThreadStatus, Discount, LineInput, Menu, NewStockItem, OnlineQueueOrder, Order, OrderType, PaymentMethod, PendingPaymentOrder, PrepStatus, PricedLine, Shift, StaffChatThreadsSnapshot, StockEventKind, StockItem, Summary, TillCustomer, TillVoucher, WallGameId, WallVisitor } from '@kennko/core'
import { getTransport } from './transport.ts'

export type Bootstrap = {
  shop: { name: string; address: string; phone: string; receiptFooter: string }
  discounts: Discount[]
  /** off: no PIN to open the till; shared: the PINs in config.json; per-person: each person's own PIN. */
  pinMode: 'off' | 'shared' | 'per-person'
  websiteConfigured: boolean
  /** The https address of this same till, when it is running; installing as an app needs it. */
  secureUrl: string | null
  /** This till's connection to the Kennko API: null until paired; revoked once the owner disconnects it in admin. */
  device: { name: string; revoked: boolean } | null
  /** Paired, not revoked and the website address set: "Check now" runs one sync with no PIN. */
  syncConfigured: boolean
  host: 'node' | 'android'
  firstRun: 'pins' | 'connect'
  noLeads: boolean
}

/** The till's connection to the website, as the server's sync.ts reports it (copied here: the screens import no server code). */
export type SyncStatus = {
  paired: boolean
  revoked: boolean
  /** Paired, not revoked, and the last try failed to reach the website. */
  offline: boolean
  pendingSales: number
  pendingEvents: number
  lastSyncAt: number | null
  clockSkewMs: number | null
  problem: string | null
  menuVersion: number | null
  /** Rows from before this version still to be copied to Kennko. */
  importing: number
}

export type OnDutyBarista = { staffId: string; name: string; role: 'owner' | 'manager' | 'barista'; catLook: CatLook | null }
export type PinChoice = { id: string; name: string; role: string; catLook: CatLook | null }
export type StandbyOrder = {
  id: number
  type: OrderType
  customerName: string
  tableNumber: number | null
  lines: PricedLine[]
  rawLines: LineInput[]
  discount: Discount | null
  subtotalCentavos: number
  discountCentavos: number
  totalCentavos: number
  note: string
  served: boolean
  customerCode: string | null
  catLook: CatLook | null
  visitorKey: string | null
  voucherId: string | null
  createdAt: number
  updatedAt: number
}
export type WallTvLayout = 'full' | 'stage'
export type WallTvTrack = {
  id: string
  url: string
  videoId: string | null
  playlistId: string | null
  title: string
}
export type WallTvState = {
  enabled: boolean
  url: string
  videoId: string | null
  playlistId: string | null
  tracks: WallTvTrack[]
  currentIndex: number
  shuffle: boolean
  muted: boolean
  layout: WallTvLayout
  skipNonce: number
  skipDir: 'next' | 'prev' | null
  updatedAt: number
}

export type Live = { version: number; now: number; day: string; active: Order[]; seated?: Order[]; standby?: StandbyOrder[]; onDuty?: OnDutyBarista[]; online: OnlineQueueOrder[]; pendingPayments?: PendingPaymentOrder[]; shift: Shift | null; wallTv?: WallTvState; menuKey: string; sync: SyncStatus }

export type TillState = {
  shift: Shift | null
  summary: Summary | null
  moves: CashMove[]
  recent: { shift: Shift; summary: Summary }[]
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly data?: any) { super(message) }
}

/** The new total when the till refused a sale because prices changed, or null for any other error. */
export const driftedTotal = (err: unknown): number | null =>
  err instanceof ApiError && err.status === 409 && err.data?.code === 'PRICE_DRIFT' && Number.isInteger(err.data.newTotalCentavos)
    ? err.data.newTotalCentavos
    : null

/** Who opened the till in this browser. The session itself is an HttpOnly cookie the page never sees. */
export type Session = { role: 'staff' | 'manager'; name: string | null }

// Older versions kept the PIN itself in the browser. The till now uses a session cookie, so forget it.
try { localStorage.removeItem('kennko-pos-pin') } catch { /* nothing stored */ }

let onLocked: () => void = () => {}
/** Called when the till no longer knows this browser's session, so the app can ask for the PIN again. */
export const setOnLocked = (fn: () => void) => { onLocked = fn }

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let status: number
  let data: any
  try {
    const res = await getTransport().call(method, path, body, signal)
    status = res.status
    data = res.data
  } catch {
    throw new ApiError("Can't reach the till computer. Check the wifi.", 0)
  }
  if (status < 200 || status >= 300) {
    // 401 means the session is gone. A 429 lockout only stops PIN checks; sales go on with the session.
    if (status === 401) onLocked()
    throw new ApiError(data?.error || "That didn't work. Try again.", status, data)
  }
  return data as T
}

export const api = {
  bootstrap: () => call<Bootstrap>('GET', '/api/bootstrap'),
  startSession: (pin: string, staffId?: string) => call<Session>('POST', '/api/session', { pin, ...(staffId ? { staffId } : {}) }),
  joinBarista: (pin: string, staffId?: string) => call<{ onDuty: OnDutyBarista[]; joined: string | null }>('POST', '/api/baristas/join', { pin, ...(staffId ? { staffId } : {}) }),
  leaveBarista: (staffId: string) => call<{ onDuty: OnDutyBarista[] }>('POST', '/api/baristas/leave', { staffId }),
  session: () => call<Session>('GET', '/api/session'),
  endSession: () => call<{ ok: true }>('POST', '/api/session/end', {}),
  menu: () => call<Menu>('GET', '/api/menu'),
  visitors: () => call<WallVisitor[]>('GET', '/api/visitors'),
  removeVisitor: (key: string) => call<{ ok: boolean; removed: boolean }>('POST', '/api/visitors/remove', { key }),
  clearVisitors: () => call<{ ok: boolean; removed: number }>('POST', '/api/visitors/clear', {}),
  orders: (day: string) => call<Order[]>('GET', `/api/orders?day=${day}`),
  onlineOrders: (day: string) => call<OnlineQueueOrder[]>('GET', `/api/online-orders?day=${day}`),
  createOrder: (body: unknown) => call<Order>('POST', '/api/orders', body),
  createStandby: (body: unknown) => call<StandbyOrder>('POST', '/api/standby', body),
  setStandbyServed: (id: number, served: boolean) => call<StandbyOrder>('POST', `/api/standby/${id}/served`, { served }),
  addStandbyItems: (id: number, lines: LineInput[], checkoutKey?: string) => call<StandbyOrder>('POST', `/api/standby/${id}/items`, { lines, checkoutKey }),
  payStandby: (id: number, payment: { method: PaymentMethod; tenderedCentavos?: number; ref?: string }, expectedTotalCentavos: number) =>
    call<Order>('POST', `/api/standby/${id}/pay`, { payment, expectedTotalCentavos }),
  /** Puts a voucher on an unpaid order; null takes it off. */
  setStandbyVoucher: (id: number, voucher: TillVoucher | null, lineIndex: number | null = null) =>
    call<StandbyOrder>('POST', `/api/standby/${id}/voucher`, { voucher, lineIndex }),
  cancelStandby: (id: number) => call<{ ok: true }>('POST', `/api/standby/${id}/cancel`, {}),
  /** `from` is the step on screen, so a double tap or a second tablet cannot move the order twice. */
  advanceOnline: (id: string, from: PrepStatus) => call<OnlineQueueOrder>('POST', `/api/online/${id}/advance`, { from }),
  decideOnlinePayment: (paymentId: string, decision: 'verify' | 'reject') => call<{ ok: true }>('POST', `/api/online/payment/${paymentId}/${decision}`, {}),
  advance: (id: number) => call<Order>('POST', `/api/orders/${id}/advance`, {}),
  undo: (id: number) => call<Order>('POST', `/api/orders/${id}/undo`, {}),
  /** A Kennko card by code. `customer` is null (with a `note`) when the till could not ask Kennko just now. */
  customer: (code: string, signal?: AbortSignal) => call<{ customer: TillCustomer | null; code: string; note?: string }>('GET', `/api/customers/${encodeURIComponent(code)}`, undefined, signal),
  lookupVoucher: (code: string) => call<{ voucher: TillVoucher }>('GET', `/api/vouchers/code/${encodeURIComponent(code)}`),
  awardCustomerBonus: (code: string, kind: 'social_share') =>
    call<{ awarded: number; alreadyAwarded: boolean; balance: number }>('POST', `/api/customers/${encodeURIComponent(code)}/bonus`, { kind }),
  linkCustomer: (id: number, code: string) => call<Order>('POST', `/api/orders/${id}/customer`, { code }),
  unlinkCustomer: (id: number) => call<Order>('POST', `/api/orders/${id}/customer/remove`, {}),
  /** With `visitorKey` the order is tied to that walking cat; the till takes its look and name from the visit. */
  assignOrderCat: (id: number, catLook: CatLook | null, customerName?: string, visitorKey?: string | null) => call<Order>('POST', `/api/orders/${id}/cat`, { catLook, customerName, visitorKey: visitorKey ?? null }),
  setOrderTable: (id: number, tableNumber: number | null) => call<Order>('POST', `/api/orders/${id}/table`, { tableNumber }),
  removeFromWall: (id: number) => call<Order>('POST', `/api/orders/${id}/wall-remove`, {}),
  stampOrder: (id: number) => call<Order>('POST', `/api/orders/${id}/stamp`, {}),
  /** What the customer on a sale can use now, a stamp given a moment ago included. */
  orderVouchers: (id: number) => call<{ vouchers: TillVoucher[]; note: string | null }>('GET', `/api/orders/${id}/vouchers`),
  applyOrderVoucher: (id: number, voucher: TillVoucher, lineIndex: number | null, recordOnly = false) =>
    call<Order>('POST', `/api/orders/${id}/voucher`, { voucher, lineIndex, ...(recordOnly ? { recordOnly: true } : {}) }),
  stampOnline: (id: string) => call<OnlineQueueOrder>('POST', `/api/online/${id}/stamp`, {}),
  voidOrder: (id: number, reason: string, managerPin: string) => call<Order>('POST', `/api/orders/${id}/void`, { reason, managerPin }),
  voidOnline: (id: string, reason: string, managerPin: string) => call<OnlineQueueOrder>('POST', `/api/online/${id}/void`, { reason, managerPin }),
  setOrderNote: (id: number, note: string) => call<Order>('POST', `/api/orders/${id}/note`, { note }),
  setOnlineNote: (id: string, note: string) => call<OnlineQueueOrder>('POST', `/api/online/${id}/note`, { note }),
  setOrderPaymentMethod: (id: number, method: PaymentMethod, ref?: string | null) =>
    call<Order>('POST', `/api/orders/${id}/payment-method`, { method, ref: ref ?? null }),
  setOnlinePaymentMethod: (id: string, method: PaymentMethod, ref?: string | null) =>
    call<OnlineQueueOrder>('POST', `/api/online/${id}/payment-method`, { method, ref: ref ?? null }),
  /** `pin`: the person's own PIN, asked for in per-person mode so the change is credited to them. */
  setAvailable: (itemId: string, available: boolean, pin?: string) => call<Menu>('POST', '/api/menu/availability', { itemId, available, pin }),
  /**
   * Paired: "Check now", no PIN. Not connected: the manager-PIN pull of the published menu. `notice` is set when the
   * check is still running after 10 s ("Still checking — the menu updates by itself."): show it instead of "up to date".
   */
  syncMenu: (managerPin?: string) => call<Menu & { notice?: string }>('POST', '/api/menu/sync', { managerPin }),
  clearLocalData: (managerPin: string) => call<{ ok: true }>('POST', '/api/till/clear-local', { managerPin }),
  changePin: (currentPin: string, newPin: string) => call<{ ok: true }>('POST', '/api/staff/pin', { currentPin, newPin }),
  pairDevice: (code: string, managerPin: string) => call<{ name: string }>('POST', '/api/device/pair', { code, managerPin }),
  /** `ingredients` is null when the website could not be reached; `note` says why. */
  stock: () => call<{ ingredients: StockItem[] | null; note: string | null }>('GET', '/api/stock'),
  /** Send the same `eventId` again after an error: it counts once. */
  stockTap: (id: string, eventId: string, kind: StockEventKind, packs: number | null) =>
    call<StockItem>('POST', `/api/stock/${id}/taps`, { eventId, kind, packs }),
  stockAdd: (item: NewStockItem) => call<StockItem>('POST', '/api/stock', item),
  stockUndo: (id: string, eventId: string) => call<StockItem>('POST', `/api/stock/${id}/undo`, { eventId }),
  till: () => call<TillState>('GET', '/api/till'),
  checkinQr: () => call<{ checkin: { url: string; modules: string[] } | null }>('GET', '/api/checkin-qr'),
  derbyAction: (action: 'open' | 'start' | 'cancel', game: WallGameId = 'derby') =>
    call<{ ok: true; derbyCommand: { id: number; action: 'open' | 'start' | 'cancel'; game: WallGameId } }>(
      'POST',
      '/api/wall/derby',
      { action, game },
    ),
  wallTv: () => call<{ wallTv: WallTvState }>('GET', '/api/wall/tv'),
  setWallTv: (
    patch:
      | Partial<Pick<WallTvState, 'enabled' | 'url' | 'muted' | 'layout' | 'shuffle'>>
      | { action: 'add'; url: string; title?: string; playNow?: boolean }
      | { action: 'remove'; trackId: string }
      | { action: 'move'; trackId: string; dir: 'up' | 'down' }
      | { action: 'play'; trackId?: string; index?: number }
      | { action: 'next' | 'prev' },
  ) => call<{ ok: true; wallTv: WallTvState }>('POST', '/api/wall/tv', patch),
  shopStatus: () => call<{ isOpen: boolean; closingTime: string | null; kennkoDeliveryEnabled?: boolean; updatedAt: number; openNow: boolean }>('GET', '/api/shop'),
  setShopStatus: (patch: { isOpen?: boolean; closingTime?: string | null; kennkoDeliveryEnabled?: boolean }) =>
    call<{ isOpen: boolean; closingTime: string | null; kennkoDeliveryEnabled?: boolean; updatedAt: number; openNow: boolean }>('POST', '/api/shop', patch),
  openTill: (floatCentavos: number) => call<Shift>('POST', '/api/till/open', { floatCentavos }),
  cashMove: (kind: 'in' | 'out', amountCentavos: number, reason: string, managerPin: string) =>
    call<CashMove>('POST', '/api/till/cash', { kind, amountCentavos, reason, managerPin }),
  closeTill: (countedCentavos: number, note: string, managerPin: string) =>
    call<{ shift: Shift; summary: Summary }>('POST', '/api/till/close', { countedCentavos, note, managerPin }),
  report: (day: string) => call<{ day: string; summary: Summary }>('GET', `/api/report?day=${day}`),
  chatThreads: (status: 'open' | 'resolved' | 'all' = 'open') =>
    call<StaffChatThreadsSnapshot & { offline?: boolean }>('GET', `/api/chat/threads?status=${status}`),
  chatMessages: (threadId: string) =>
    call<{ thread: { id: string; status: ChatThreadStatus; customerUserId: string }; messages: ChatMessage[] }>(
      'GET',
      `/api/chat/threads/${encodeURIComponent(threadId)}/messages`,
    ),
  sendChatMessage: (threadId: string, body: string, senderName?: string) =>
    call<{ message: ChatMessage }>('POST', `/api/chat/threads/${encodeURIComponent(threadId)}/messages`, {
      body,
      ...(senderName ? { senderName } : {}),
    }),
  setChatThreadStatus: (threadId: string, status: ChatThreadStatus) =>
    call<{ id: string; status: ChatThreadStatus }>('POST', `/api/chat/threads/${encodeURIComponent(threadId)}/status`, {
      status,
    }),
  setChatBarBusy: (barBusy: boolean) => call<{ barBusy: boolean }>('POST', '/api/chat/busy', { barBusy }),
  csvUrl: (day: string) => `/api/report.csv?day=${day}`,
  eventsUrl: () => '/api/events',
  events: (onLive: (live: Live) => void, onDown: (closed: boolean) => void): (() => void) =>
    getTransport().follow((json) => onLive(JSON.parse(json) as Live), onDown),
  exportCsv: (day: string): Promise<void> =>
    getTransport().download(`/api/report.csv?day=${day}`, `kennko-sales-${day}.csv`),
  exportBackup: (): Promise<void> => {
    const fn = getTransport().exportBackup
    if (!fn) return Promise.reject(new Error('Only in the Kennko POS app.'))
    return fn()
  },
}
