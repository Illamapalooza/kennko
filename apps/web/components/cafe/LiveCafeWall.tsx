'use client'

import { useEffect, useRef, useState } from 'react'
import { CatToon } from '@kennko/cats'
import { cafeThemeMeta, nextOpeningText, parseCafeTheme, type CafeThemeId, type PublicWallActivityItem } from '@kennko/core'
import { createScene } from '@/lib/cafe/scene/scene.mjs'
import { boardView, deliveryView, itemsLabel, type WallBoardOrder } from '@/lib/cafe/scene/logic.mjs'
import { createCafeSimulation } from '@/lib/cafe/scene/simulation.mjs'
import { DerbySimOverlay } from './DerbySimOverlay'
import { OrderActivityLog } from './OrderActivityLog'

type WallPayload = {
  now: number
  baristas: number
  baristaCats?: Array<{ name: string; look: { coat: string; hat?: string; face?: string; neck?: string; held?: string } }>
  theme?: CafeThemeId
  openNow?: boolean
  isOpen?: boolean
  barBusy?: boolean
  closingTime?: string | null
  orders: WallBoardOrder[]
  activity?: PublicWallActivityItem[]
  visitors: Array<{ key: string; name: string; look: { coat: string }; endsAt: number }>
  offline?: boolean
}

const POLL_MS = 10_000
const BOARD_CAP = 5

const DELIVERY_STAGE: Record<string, string> = {
  placed: 'Queued',
  preparing: 'Preparing',
  ready: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
}

function shownNumber(o: WallBoardOrder): string {
  return o.label || String(o.number)
}

export function LiveCafeWall({
  initial,
  previewTheme = null,
  initialSim = false,
  canSimulate = false,
}: {
  initial: WallPayload
  previewTheme?: CafeThemeId | null
  initialSim?: boolean
  canSimulate?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tagsRef = useRef<HTMLDivElement>(null)
  const [liveSnap, setLiveSnap] = useState<WallPayload>(initial)
  const [simulating, setSimulating] = useState(canSimulate && initialSim)
  const [simTheme, setSimTheme] = useState<CafeThemeId>(previewTheme ?? parseCafeTheme(initial.theme))
  const [simSnap, setSimSnap] = useState<WallPayload | null>(null)
  const [simDerbyRun, setSimDerbyRun] = useState<number>(0)
  const simRef = useRef<ReturnType<typeof createCafeSimulation> | null>(null)
  const clockSkewRef = useRef(initial.now ? initial.now - Date.now() : 0)

  const snap = simulating && simSnap ? simSnap : liveSnap
  const activeTheme: CafeThemeId = simulating ? simTheme : (previewTheme ?? parseCafeTheme(liveSnap.theme))
  const themeInfo = cafeThemeMeta(activeTheme)
  const closed = simulating ? false : liveSnap.openNow === false

  useEffect(() => {
    let alive = true
    const pull = async () => {
      try {
        const res = await fetch('/api/wall', { cache: 'no-store' })
        if (!res.ok) return
        const next = (await res.json()) as WallPayload
        if (!alive) return
        if (next.now) clockSkewRef.current = next.now - Date.now()
        setLiveSnap(next)
      } catch {
        /* keep showing last frame */
      }
    }
    const timer = setInterval(pull, POLL_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  // Run the self-contained cafe simulator when simulation mode is enabled.
  useEffect(() => {
    if (!simulating) {
      simRef.current?.stop()
      simRef.current = null
      setSimSnap(null)
      return
    }
    const sim = createCafeSimulation({
      theme: simTheme,
      onUpdate: (next) => setSimSnap(next as unknown as WallPayload),
    })
    simRef.current = sim
    setSimSnap(sim.start() as unknown as WallPayload)
    return () => {
      sim.stop()
      simRef.current = null
    }
    // Intentionally start/stop only on `simulating`; theme switches call `simRef.current.setTheme`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulating])

  useEffect(() => {
    if (simulating && simRef.current) {
      simRef.current.setTheme(simTheme)
    }
  }, [simulating, simTheme])

  const sceneRef = useRef<ReturnType<typeof createScene> | null>(null)
  const snapRef = useRef(snap)
  snapRef.current = snap

  // The scene runs its own animation loop and draws the labels into the tag layer.
  // Re-attach when `closed` toggles because closed and open render separate canvas elements.
  useEffect(() => {
    const canvas = canvasRef.current
    const tagLayer = tagsRef.current
    if (!canvas || !tagLayer) return
    const current = snapRef.current
    const scene = createScene(canvas, tagLayer, {
      clock: () => (simulating ? Date.now() : Date.now() + clockSkewRef.current),
      theme: activeTheme,
    })
    sceneRef.current = scene
    scene.sync(current.orders, current.baristas, true, current.visitors, current.baristaCats ?? [])
    return () => {
      scene.destroy()
      sceneRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed, simulating])

  useEffect(() => {
    sceneRef.current?.setTheme(activeTheme)
    const page = canvasRef.current?.closest('.cafe-page')
    if (page instanceof HTMLElement) page.dataset.theme = activeTheme
  }, [activeTheme])

  useEffect(() => {
    sceneRef.current?.sync(snap.orders, snap.baristas, false, snap.visitors, snap.baristaCats ?? [])
  }, [snap])

  const view = boardView(snap.orders, BOARD_CAP)
  const deliveries = deliveryView(snap.orders)
  const activityItems: PublicWallActivityItem[] = simulating
    ? [...snap.orders]
        .sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))
        .slice(0, 20)
        .map((o, idx) =>
          idx === 0
            ? {
                id: o.id,
                number: o.number,
                series: o.series === 'W' ? 'W' : 'C',
                ...(o.label ? { label: o.label } : {}),
                isMine: true,
                items: o.items,
                fulfilment: o.fulfilment ?? 'dine_in',
                prepStatus:
                  (o.prepStatus as PublicWallActivityItem['prepStatus']) ??
                  (o.status === 'done'
                    ? 'completed'
                    : o.status === 'serving'
                      ? 'ready'
                      : o.status === 'preparing'
                        ? 'preparing'
                        : 'placed'),
                createdAt: o.createdAt ?? snap.now ?? Date.now(),
                updatedAt: o.updatedAt ?? o.createdAt ?? snap.now ?? Date.now(),
              }
            : {
                id: o.id,
                number: o.number,
                series: o.series === 'W' ? 'W' : 'C',
                ...(o.label ? { label: o.label } : {}),
                prepStatus:
                  (o.prepStatus as PublicWallActivityItem['prepStatus']) ??
                  (o.status === 'done'
                    ? 'completed'
                    : o.status === 'serving'
                      ? 'ready'
                      : o.status === 'preparing'
                        ? 'preparing'
                        : 'placed'),
              },
        )
    : (snap.activity ?? [])

  return (
    <div className="cafe-shell" data-theme={activeTheme}>
      <div className="cafe-status-bar">
        <div className="cafe-status-pills">
          <span className={`cafe-pill${closed ? ' is-closed' : ''}`}>
            {simulating
              ? `Simulation · ${activeTheme === 'doomsday' ? 'Marvel Doomsday' : 'Kennko Classic'}`
              : snap.offline
                ? 'Live feed unavailable'
                : closed
                  ? 'Kennko is closed'
                  : 'Live from Kennko Butuan'}
          </span>
          {themeInfo.badge ? (
            <span className="cafe-theme-pill">
              {previewTheme || simulating ? `Preview · ${themeInfo.badge}` : themeInfo.badge}
            </span>
          ) : null}
          {canSimulate ? (
            <div className="cafe-sim-controls">
              <button
                type="button"
                className={`cafe-sim-btn${simulating ? ' is-on' : ''}`}
                onClick={() => {
                  if (!simulating) setSimTheme(activeTheme)
                  else setSimDerbyRun(0)
                  setSimulating((s) => !s)
                }}
              >
                {simulating ? 'Stop sim' : 'Simulate'}
              </button>
              {simulating ? (
                <>
                  <button
                    type="button"
                    className={`cafe-sim-btn${simTheme === 'classic' ? ' is-on' : ''}`}
                    onClick={() => setSimTheme('classic')}
                  >
                    Kennko
                  </button>
                  <button
                    type="button"
                    className={`cafe-sim-btn${simTheme === 'doomsday' ? ' is-on' : ''}`}
                    onClick={() => setSimTheme('doomsday')}
                  >
                    Doomsday
                  </button>
                  <button
                    type="button"
                    className={`cafe-sim-btn${simDerbyRun > 0 ? ' is-on' : ''}`}
                    onClick={() => setSimDerbyRun((n) => (n > 0 ? 0 : Date.now()))}
                  >
                    {simDerbyRun > 0 ? 'Stop Derby' : 'Run Derby'}
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <span className="cafe-meta">
          {simulating
            ? `Simulated cafe · ${snap.visitors.length} visiting cat${snap.visitors.length === 1 ? '' : 's'}`
            : closed
              ? nextOpeningText(snap.now || Date.now())
              : `Updates every ${POLL_MS / 1000} seconds · ${snap.visitors.length} visiting cat${snap.visitors.length === 1 ? '' : 's'}`}
        </span>
      </div>

      {closed ? (
        <section className="cafe-closed-hero" aria-live="polite">
          <div className="cafe-frame cafe-frame-closed">
            <canvas ref={canvasRef} width={288} height={152} role="img" aria-label="Kennko cat cafe closed for the night" />
            <div ref={tagsRef} className="cafe-tags" aria-hidden="true" />
            <div className="cafe-closed-overlay">
              <CatToon coat="calico" pose="nap" className="cafe-closed-cat" />
              <h1>Kennko is closed. See you tomorrow!</h1>
              <p>{nextOpeningText(snap.now || Date.now())}</p>
            </div>
          </div>
        </section>
      ) : (
        <>
          {deliveries.length > 0 ? (
            <section className="cafe-deliveries" aria-label="Online deliveries">
              <h2>Online deliveries</h2>
              <ul>
                {deliveries.slice(0, 6).map((o) => (
                  <li key={o.id}>
                    <strong>{shownNumber(o)}</strong>
                    <em>{DELIVERY_STAGE[o.prepStatus ?? ''] ?? 'Preparing'}</em>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="cafe-grid">
            <section className="cafe-stage">
              <div className="cafe-frame">
                <canvas ref={canvasRef} width={288} height={152} role="img" aria-label="Live Kennko cat cafe" />
                <div ref={tagsRef} className="cafe-tags" aria-hidden="true" />
                {simulating && simDerbyRun > 0 ? (
                  <DerbySimOverlay key={simDerbyRun} theme={activeTheme} onDone={() => setSimDerbyRun(0)} />
                ) : null}
              </div>
            </section>

            <aside className="cafe-board" aria-live="polite">
              <section className="cafe-col">
                <h2>Now preparing</h2>
                <ol className="cafe-rows">
                  {view.preparing.shown.length === 0 ? <li className="cafe-empty">—</li> : null}
                  {view.preparing.shown.map((o) => (
                    <li key={o.id} className={o.isMine ? 'is-mine' : undefined}>
                      <strong>{shownNumber(o)}</strong>
                      <div>
                        <b>{o.isMine ? (itemsLabel(o.items) || 'Your order') : 'Preparing'}</b>
                        {o.isMine ? <small className="cafe-mine-tag">Your order</small> : null}
                      </div>
                    </li>
                  ))}
                </ol>
                {view.preparing.more > 0 ? <p className="cafe-more">+{view.preparing.more} more</p> : null}
              </section>

              <section className="cafe-col cafe-serving">
                <h2>Now serving</h2>
                <ol className="cafe-rows">
                  {view.serving.shown.length === 0 ? <li className="cafe-empty">—</li> : null}
                  {view.serving.shown.map((o) => (
                    <li key={o.id} className={o.isMine ? 'is-mine' : undefined}>
                      <strong>{shownNumber(o)}</strong>
                      <div>
                        <b>{o.isMine ? (itemsLabel(o.items) || 'Your order') : 'Ready for pickup'}</b>
                        {o.isMine ? <small className="cafe-mine-tag">Your order</small> : null}
                      </div>
                    </li>
                  ))}
                </ol>
                {view.serving.more > 0 ? <p className="cafe-more">+{view.serving.more} more</p> : null}
              </section>

              <section className="cafe-col">
                <h2>In line</h2>
                <p className="cafe-chips">
                  {view.queued.shown.length === 0 ? <span className="cafe-none">No one waiting</span> : null}
                  {view.queued.shown.map((o) => <span key={o.id}>{shownNumber(o)}</span>)}
                  {view.queued.more > 0 ? <span>+{view.queued.more}</span> : null}
                </p>
              </section>
            </aside>
          </div>

          <OrderActivityLog
            items={activityItems}
            nowMs={simulating ? Date.now() : snap.now || Date.now()}
            simulating={simulating}
          />
        </>
      )}
    </div>
  )
}
