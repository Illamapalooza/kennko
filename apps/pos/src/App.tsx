import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CatToon } from '@kennko/cats'
import { toBuy, type CatLook, type Discount, type LineInput, type Menu, type OrderType, type StockItem, type TillCustomer, type TillVoucher } from '@kennko/core'
import { ApiError, api, setOnLocked, type Bootstrap, type Live, type Session, type StandbyOrder } from './api.ts'
import { BoxIcon, ChatIcon, ClockIcon, CupIcon, DrawerIcon, ListIcon, LockIcon, TicketIcon } from './components/Icons.tsx'
import { Gate } from './screens/Gate.tsx'
import { FirstRun } from './screens/FirstRun.tsx'
import { Sell } from './screens/Sell.tsx'
import { Orders } from './screens/Orders.tsx'
import { Chat } from './screens/Chat.tsx'
import { History } from './screens/History.tsx'
import { Stock } from './screens/Stock.tsx'
import { Till } from './screens/Till.tsx'
import { MenuScreen } from './screens/MenuScreen.tsx'
import { bannerText, loadAlertMemory, nextOnlineAlerts, saveAlertMemory } from './onlineAlerts.ts'
import { nextChatAlerts } from './chatAlerts.ts'
import { isSfxMuted, playCatSound, playChime, setSfxMuted } from './chime.ts'
import { clockWarning, offlineBadge, syncProblem } from './syncText.ts'
import { UpdateBanner } from './app/UpdateBanner.tsx'
import { BaristasModal } from './components/BaristasModal.tsx'
import { DerbyModal } from './components/DerbyModal.tsx'
import { WalkCatModal } from './components/WalkCatModal.tsx'
import { WallTvModal } from './components/WallTvModal.tsx'
import { openProjectorWall } from './app/wall-control.ts'

export type CartLine = LineInput & { key: string }
/** A Kennko card on the sale: the code (formatted) and what the lookup said, null when it could not be asked. */
export type CartCustomer = { code: string; info: TillCustomer | null; note: string }
export type Cart = { lines: CartLine[]; type: OrderType; tableNumber?: number | null; customerName: string; discount: Discount | null; voucher?: TillVoucher | null; customer: CartCustomer | null; catLook?: CatLook | null; /** The walking cat picked or matched for this sale (its visit key). */ visitorKey?: string | null; /** One per sale, given when payment opens; it goes with the cart. */ checkoutKey?: string }
export const EMPTY_CART: Cart = { lines: [], type: 'dine_in', tableNumber: null, customerName: '', discount: null, voucher: null, customer: null, catLook: null, visitorKey: null }

type Tab = 'sell' | 'orders' | 'chat' | 'history' | 'till' | 'stock' | 'menu'
const TABS: { id: Tab; label: string; icon: () => React.JSX.Element }[] = [
  { id: 'sell', label: 'Sell', icon: CupIcon },
  { id: 'orders', label: 'Orders', icon: TicketIcon },
  { id: 'chat', label: 'Chat', icon: ChatIcon },
  { id: 'history', label: 'History', icon: ClockIcon },
  { id: 'till', label: 'Till', icon: DrawerIcon },
  { id: 'stock', label: 'Stock', icon: BoxIcon },
  { id: 'menu', label: 'Menu', icon: ListIcon },
]

/** Amber pills under the "Lost touch" banner; status only, never a modal, and they wrap on a narrow tablet. */
function SyncPills({ live }: { live: Live }) {
  const texts = [offlineBadge(live.sync) ?? syncProblem(live.sync), clockWarning(live.sync)].filter((t): t is string => t !== null)
  if (texts.length === 0) return null
  return (
    <div className="sync-pills">
      {texts.map((text) => <p key={text} className="sync-pill" role="status">{text}</p>)}
    </div>
  )
}

export function App() {
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [bootError, setBootError] = useState('')
  const [unlocked, setUnlocked] = useState(false)
  const [who, setWho] = useState<Session | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [live, setLive] = useState<Live | null>(null)
  const [online, setOnline] = useState(true)
  const [tab, setTab] = useState<Tab>('sell')
  const [cart, setCart] = useState<Cart>(EMPTY_CART)
  const [addingToStandby, setAddingToStandby] = useState<StandbyOrder | null>(null)
  const [toast, setToast] = useState('')
  const [newCount, setNewCount] = useState(0)
  const [stock, setStock] = useState<StockItem[] | null>(null)
  const [stockNote, setStockNote] = useState<string | null>(null)
  const [chatUnread, setChatUnread] = useState(0)
  const chatSeenRef = useRef<Set<string>>(new Set())
  const chatInitRef = useRef(false)
  const [freshBanner, setFreshBanner] = useState<string[]>([])
  const [showBaristas, setShowBaristas] = useState(false)
  const [showCatQr, setShowCatQr] = useState(false)
  const [showDerby, setShowDerby] = useState(false)
  const [showWallTv, setShowWallTv] = useState(false)
  const [sfxMuted, setSfxMutedState] = useState(() => isSfxMuted())

  const toggleSfx = useCallback(() => {
    const next = !sfxMuted
    setSfxMuted(next)
    setSfxMutedState(next)
    if (!next) playCatSound('join')
  }, [sfxMuted])

  const notify = useCallback((message: string) => setToast(message), [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  // The PIN mode and this till's connection change after pairing or a staff refresh; the Gate needs the current one.
  const refreshBoot = useCallback(() => { api.bootstrap().then(setBoot).catch(() => {}) }, [])
  // Locks this screen at once; ending the session on the till is best effort (the wifi may be down).
  const lock = useCallback(() => { setUnlocked(false); setWho(null); refreshBoot(); api.endSession().catch(() => {}) }, [refreshBoot])
  useEffect(() => { setOnLocked(() => { setUnlocked(false); setWho(null); refreshBoot() }) }, [refreshBoot])

  // Start: learn about the shop, then ask the till whether this browser already has a session.
  useEffect(() => {
    let cancelled = false
    const start = async () => {
      try {
        const b = await api.bootstrap()
        let open = b.pinMode === 'off'
        if (!open) {
          try { setWho(await api.session()); open = true } catch (err) {
            if (!(err instanceof ApiError && err.status === 401)) throw err
          }
        }
        if (cancelled) return
        setBoot(b)
        setBootError('')
        setUnlocked(open)
      } catch (err) {
        if (cancelled) return
        setBootError(err instanceof Error ? err.message : 'Could not start.')
        setTimeout(start, 3000)
      }
    }
    start()
    return () => { cancelled = true }
  }, [])

  // Live feed: every tablet sees the same queue and the same till within a second.
  // EventSource retries a dropped connection by itself, but a refused one (a 401) closes it for good: then ask the
  // till about the session. Gone → the PIN screen (call() does that); otherwise open the feed again shortly.
  useEffect(() => {
    if (!unlocked) return
    let close: (() => void) | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const reopen = () => { if (!stopped) retry = setTimeout(open, 2000) }
    function open() {
      close = api.events(
        (data) => { setLive(data); setOnline(true) },
        (closed) => {
          setOnline(false)
          if (!closed) return
          api.session().then(reopen, (err) => { if (!(err instanceof ApiError && err.status === 401)) reopen() })
        },
      )
    }
    open()
    return () => { stopped = true; clearTimeout(retry); close?.() }
  }, [unlocked])

  useEffect(() => {
    if (tab === 'orders') {
      setNewCount(0)
      setFreshBanner([])
    }
  }, [tab])

  useEffect(() => {
    if (!live) return
    const byId = new Map<string, { id: string; label: string }>()
    for (const o of live.online ?? []) byId.set(o.id, { id: o.id, label: `W${o.ticketNumber}` })
    for (const p of live.pendingPayments ?? []) if (!byId.has(p.id)) byId.set(p.id, { id: p.id, label: `W${p.ticketNumber}` })
    const items = [...byId.values()]
    const { memory, fresh } = nextOnlineAlerts(loadAlertMemory(), items)
    saveAlertMemory(memory)
    if (fresh.length > 0) {
      playChime()
      if (tab !== 'orders') {
        setNewCount((c) => c + fresh.length)
        setFreshBanner((prev) => [...prev, ...fresh])
      }
    }
  }, [live, tab])

  const menuKey = live?.menuKey
  useEffect(() => {
    if (!unlocked) return
    api.menu().then(setMenu).catch((err) => notify(err.message))
  }, [unlocked, menuKey, notify])

  // Discount presets and shop details come from the pulled snapshot: fetch them again when the menu or a sync changes.
  const lastSyncAt = live?.sync.lastSyncAt
  useEffect(() => {
    if (!unlocked || menuKey === undefined) return
    refreshBoot()
  }, [unlocked, menuKey, lastSyncAt, refreshBoot])

  // Background poll for customer chat inquiries so baristas get a badge + gentle chime on new messages.
  useEffect(() => {
    if (!unlocked) return
    let stopped = false
    const poll = async () => {
      try {
        const res = await api.chatThreads('open')
        if (stopped || res.offline) return
        setChatUnread(res.unreadCount)
        const { nextSeen, shouldChime } = nextChatAlerts(chatSeenRef.current, res.threads, chatInitRef.current)
        chatSeenRef.current = nextSeen
        chatInitRef.current = true
        if (shouldChime) playChime()
      } catch {
        /* ignore transient offline */
      }
    }
    poll()
    const timer = setInterval(poll, 5000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [unlocked])

  // Stock estimates move with sales, slowly: a look now and then keeps the "to buy" badge right. When the website
  // cannot be reached the last list stays, with a note.
  const loadStock = useCallback(async () => {
    try {
      const res = await api.stock()
      if (res.ingredients) setStock(res.ingredients)
      setStockNote(res.note)
    } catch (err) {
      setStockNote(err instanceof Error ? err.message : 'Could not load stock.')
    }
  }, [])
  useEffect(() => {
    if (!unlocked) return
    loadStock()
    const timer = setInterval(loadStock, 5 * 60_000)
    return () => clearInterval(timer)
  }, [unlocked, loadStock])
  const buyCount = useMemo(() => toBuy(stock ?? []).length, [stock])

  const startAddingToStandby = useCallback((item: StandbyOrder) => {
    setAddingToStandby(item)
    setCart(EMPTY_CART)
    setTab('sell')
  }, [])

  const finishAddingToStandby = useCallback(() => {
    setAddingToStandby(null)
    setCart(EMPTY_CART)
    setTab('orders')
  }, [])

  const activeCount = (live?.active.length ?? 0) + (live?.online?.length ?? 0) + (live?.pendingPayments?.length ?? 0) + (live?.standby?.length ?? 0)
  const chatSenderName = who?.name?.trim() || live?.onDuty?.[0]?.name || 'Kennko Barista'
  const screen = useMemo(() => {
    if (!boot || !menu || !live) return <div className="loading">Opening the till…</div>
    switch (tab) {
      case 'sell':
        return (
          <Sell
            boot={boot}
            menu={menu}
            live={live}
            cart={cart}
            setCart={setCart}
            notify={notify}
            goTill={() => setTab('till')}
            addingToStandby={addingToStandby}
            onDoneStandbyAdd={finishAddingToStandby}
          />
        )
      case 'orders':
        return (
          <Orders
            boot={boot}
            menu={menu}
            live={live}
            online={online && !live.sync.offline}
            notify={notify}
            onAddStandbyItems={startAddingToStandby}
          />
        )
      case 'chat': return <Chat senderName={chatSenderName} notify={notify} onUnreadChange={setChatUnread} />
      case 'history': return <History boot={boot} menu={menu} live={live} notify={notify} />
      case 'till': return <Till live={live} notify={notify} />
      case 'stock':
        return (
          <Stock
            menu={menu}
            stock={stock}
            note={stockNote}
            reload={loadStock}
            onChange={(item) => setStock((list) => [...(list ?? []).filter((i) => i.id !== item.id), item].sort((a, b) => a.name.localeCompare(b.name)))}
          />
        )
      case 'menu': return <MenuScreen boot={boot} live={live} menu={menu} setMenu={setMenu} notify={notify} onDeviceChange={refreshBoot} />
    }
  }, [boot, menu, live, tab, cart, notify, refreshBoot, chatSenderName, addingToStandby, finishAddingToStandby, startAddingToStandby, stock, stockNote, loadStock])

  if (!boot) {
    return (
      <div className="gate">
        <img src="/brand/wordmark-blue.png" alt="Kennko Coffee" className="gate-logo" />
        <CatToon coat="calico" pose="nap" className="gate-cat" />
        <p className="gate-note">{bootError || 'Opening the till…'}</p>
      </div>
    )
  }
  if (boot.firstRun === 'connect' && boot.device === null) {
    return <FirstRun onConnected={refreshBoot} />
  }
  if (!unlocked) {
    return (
      <Gate
        onUnlock={(session) => { setWho(session); setUnlocked(true) }}
        secureUrl={boot.secureUrl}
        pinMode={boot.pinMode}
        host={boot.host}
        noLeads={boot.noLeads}
        onRefresh={refreshBoot}
      />
    )
  }

  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <img src="/brand/icon.png" alt="Kennko" className="rail-logo" />
        {TABS.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} className={`rail-btn${tab === id ? ' on' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <Icon />
            <span>{label}</span>
            {id === 'orders' && newCount > 0
              ? <b className="badge badge-new">{newCount}</b>
              : id === 'orders' && activeCount > 0
                ? <b className="badge">{activeCount}</b>
                : id === 'chat' && chatUnread > 0
                  ? <b className="badge badge-new">{chatUnread}</b>
                  : id === 'stock' && buyCount > 0
                    ? <b className="badge" aria-label={`${buyCount} to buy`}>{buyCount}</b>
                    : null}
          </button>
        ))}
        <span className="rail-gap" />
        <button
          type="button"
          className="rail-btn"
          aria-pressed={!sfxMuted}
          onClick={toggleSfx}
          title={sfxMuted ? 'Unmute cat sound effects' : 'Mute cat sound effects'}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            {sfxMuted ? (
              <>
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </>
            ) : (
              <>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </>
            )}
          </svg>
          <span>{sfxMuted ? 'Muted' : 'Sound'}</span>
        </button>
        <button
          type="button"
          className="rail-btn"
          onClick={() => setShowCatQr(true)}
          title="Show Walk Your Cat In QR code"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z" />
          </svg>
          <span>Cat QR</span>
        </button>
        <button
          type="button"
          className="rail-btn"
          onClick={() => setShowDerby(true)}
          title="Open an Arcade game on the Kennko Wall"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 21V4" />
            <path d="M4 5h14l-2.5 4L18 13H4" />
          </svg>
          <span>Arcade</span>
        </button>
        <button
          type="button"
          className={`rail-btn${live?.wallTv?.enabled ? ' on' : ''}`}
          aria-pressed={Boolean(live?.wallTv?.enabled)}
          onClick={() => setShowWallTv(true)}
          title={live?.wallTv?.enabled ? 'Kennko Wall TV is ON — tap to manage or turn off' : 'Play a YouTube video on the Kennko Wall'}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2" y="4" width="20" height="14" rx="2" />
            <polygon points="10 8 15 11 10 14 10 8" fill="currentColor" stroke="none" />
            <path d="M8 20h8" />
          </svg>
          <span>{live?.wallTv?.enabled ? 'TV On' : 'Wall TV'}</span>
        </button>
        {boot.host === 'android' ? (
          <button
            type="button"
            className="rail-btn"
            onClick={() => openProjectorWall().then((res) => notify(res.message))}
            title="Open Kennko Wall on projector"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="4" width="20" height="14" rx="2" />
              <path d="M8 20h8" />
              <path d="M12 18v2" />
            </svg>
            <span>Wall</span>
          </button>
        ) : null}
        {boot.pinMode !== 'off' ? (
          <button
            type="button"
            className="rail-btn"
            onClick={() => setShowBaristas(true)}
            title="Manage baristas on bar"
          >
            <CupIcon />
            <span>Bar ({live?.onDuty?.length ?? (who?.name ? 1 : 0)})</span>
          </button>
        ) : null}
        {who?.name ? <span className="rail-who">{who.name.trim().split(/\s+/)[0]}</span> : null}
        {boot.pinMode !== 'off' ? (
          <button type="button" className="rail-btn rail-lock" onClick={lock} title={who?.name ? `Signed in as ${who.name}` : undefined}>
            <LockIcon />
            <span>Lock</span>
          </button>
        ) : null}
      </nav>
      <main className="main">
        {boot.host === 'android' ? <UpdateBanner notify={notify} /> : null}
        {!online ? <div className="banner" role="status">Lost touch with the till computer. Trying again…</div> : null}
        {freshBanner.length > 0 ? (
          <button type="button" className="banner order-banner" role="status" onClick={() => setTab('orders')}>
            {bannerText(freshBanner)}
          </button>
        ) : null}
        {live ? <SyncPills live={live} /> : null}
        {screen}
      </main>
      {showBaristas ? (
        <BaristasModal onDuty={live?.onDuty ?? []} notify={notify} onClose={() => setShowBaristas(false)} />
      ) : null}
      {showCatQr ? <WalkCatModal onClose={() => setShowCatQr(false)} /> : null}
      {showDerby ? <DerbyModal notify={notify} onClose={() => setShowDerby(false)} /> : null}
      {showWallTv ? <WallTvModal current={live?.wallTv} notify={notify} onClose={() => setShowWallTv(false)} /> : null}
      {toast ? <div className="toast" role="alert" onClick={() => setToast('')}>{toast}</div> : null}
    </div>
  )
}
