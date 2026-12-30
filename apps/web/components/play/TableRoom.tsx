'use client'

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type SyntheticEvent } from 'react'
import { browserMarker, commanderAction, type CommanderTable } from './commander'
import { TABLE_GAMES, type TableGameId } from '@kennko/core'
import { cleanMarkup } from '@/lib/cafe/tables/clean'
import { setFaces } from '@/lib/cafe/tables/faces.mjs'
import { INK_NAMES, INKS, lineAttrs, POINTS_MAX } from '@/lib/cafe/tables/strokes.mjs'
import type { TableList, TableView } from '@/lib/cafe/tables/link.mjs'

type Say = (m: Record<string, unknown>) => void
type Kind = 'board' | 'party' | 'night'

const buzz = (ms: number) => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms)
}
const howMany = ([min, max]: readonly [number, number]) => (min === max ? `${min} players` : `${min} to ${max} players`)

// Only the two local Commander hosts are supported. Never trust a broadcast URL.
function commanderLink(ip: unknown, port = 8793) {
  if (typeof ip !== 'string') return null
  const parts = ip.split('.')
  if (parts.length !== 4 || parts.some(p => !/^(0|[1-9]\d{0,2})$/.test(p) || +p > 255)) return null
  const [a, b] = parts.map(Number)
  if (!(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))) return null
  if (port !== 8793 && port !== 8803) return null
  return 'http://' + ip + ':' + port + '/commander'
}

/** Pick a board or party game, or sit down at a table somebody already opened. */
export function TablePicker({ kind, list, arcadeBusy, wallTitle, customer, commanderTable, commanderHost, say }: { customer: string; commanderTable?: CommanderTable; commanderHost?: string; kind: Kind; list: TableList | null; arcadeBusy: boolean; wallTitle: string | null; say: Say }) {
  const commanderUrl = commanderLink(commanderHost, commanderTable?.port)
  const [identity, setIdentity] = useState<{ id: string; customer: string; marker: string } | null>(null)
  const roomId = commanderTable?.id
  useEffect(() => {
    if (roomId) setIdentity({ id: roomId, customer, marker: browserMarker(customer, roomId) })
  }, [customer, roomId])
  const marker = identity && identity.id === roomId && identity.customer === customer ? identity.marker : null
  const action = commanderAction(commanderTable, marker)
  const unavailable = action !== 'Resume table' && commanderTable &&
    (!commanderTable.open ? 'Match in progress' : commanderTable.free === 0 ? 'All seats reserved' : null)
  const [computer, setComputer] = useState(false)
  const canSolo = commanderTable?.open && (commanderTable.free === 6 || (action === 'Resume table' && commanderTable.free === 5))
  const solo = canSolo && computer
  const commanderBusy = Boolean(wallTitle && wallTitle !== 'Commander') || arcadeBusy
  const games = TABLE_GAMES.filter((g) => g.kind === kind)
  const [picked, setPicked] = useState<TableGameId>(games[0]!.id)
  const [commander, setCommander] = useState(false)
  const [plays, setPlays] = useState(true)
  const [opening, setOpening] = useState(false)
  const game = games.find((g) => g.id === picked) ?? games[0]!
  const open = (list?.tables ?? []).filter((t) => t.phase === 'lobby' && t.players < t.max && games.some((g) => g.id === t.game))
  // Only a wall from before games could run side by side makes a party game wait.
  const taken = kind === 'party' && (arcadeBusy || Boolean(list?.busy))

  function start() {
    buzz(15)
    setOpening(true)
    say({ t: 'open', game: game.id, plays: kind !== 'party' || plays })
    setTimeout(() => setOpening(false), 1500) // a lost message leaves the button ready to try again
  }

  return (
    <div className="table-pick">
      {open.length > 0 ? (
        <ul className="table-open" aria-label="Open tables">
          {open.map((t) => (
            <li key={t.id}>
              <span>
                <strong>{games.find((g) => g.id === t.game)?.title}</strong>
                {t.host} is waiting, {t.players} of {t.max} in
              </span>
              <button type="button" className="table-btn is-go" onClick={() => { buzz(15); say({ t: 'join', table: t.id }) }}>Join</button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={`arcade-games${kind === 'party' ? '' : ' is-two'}`} role="group" aria-label="Choose a game">
        {games.map((g) => (
          <button key={g.id} type="button" className="arcade-game" aria-pressed={!commander && game.id === g.id} onClick={() => { setCommander(false); setPicked(g.id) }}>
            <span aria-hidden="true">{g.icon}</span>
            {g.title}
          </button>
        ))}
        {kind === 'board' && (
          <button type="button" className="arcade-game" aria-pressed={commander} onClick={() => setCommander(true)}>
            <span aria-hidden="true">♛</span>
            Commander
          </button>
        )}
      </div>
      {commander ? (
        <>
          {canSolo && (
            <div className="arcade-modes is-two" role="group" aria-label="Commander opponents">
              <button type="button" className="arcade-mode" aria-pressed={!solo} onClick={() => setComputer(false)}>Play with friends</button>
              <button type="button" className="arcade-mode" aria-pressed={!!solo} onClick={() => setComputer(true)}>Play with computer</button>
            </div>
          )}
          <p className="arcade-how">{solo ? 'Choose your deck on your phone. Forge plays the other five decks on the wall.' : 'Pick a seat and a deck. Your hand stays on your phone and the battlefield appears on the wall.'} <span className="table-size">{solo ? '1 player · 5 computers' : '6 players'}</span></p>
          <div className="play-dock">
            <button type="button" className="play-pad is-docked" disabled={commanderBusy || !commanderUrl || !!unavailable || (!!roomId && !marker)}
              onClick={() => { if (commanderUrl) { buzz(15); window.location.assign(commanderUrl + (marker ? '?marker=' + encodeURIComponent(marker) + (solo ? '&computer=1' : '') : '')) } }}>
              <span>
                <span className="play-pad-title">{unavailable || action}</span>
                <span className="play-pad-sub" role="status">
                  {commanderBusy ? 'Another game is using the wall' : unavailable ? 'Return to your controller or ask the host for help' : commanderUrl ? (action === 'Resume table' ? 'Return to your seat on café Wi-Fi' : 'Use café Wi-Fi to open your controller') : wallTitle === 'Commander' ? 'Scan the lobby QR or return to your controller' : 'Waiting for the café Mac to pair with the wall'}
                </span>
              </span>
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="arcade-how" role="status">
            {game.how} <span className="table-size">{howMany(game.players)}, {game.time}.</span>
          </p>
          {kind === 'party' ? (
            <>
              <div className="arcade-modes is-two" role="group" aria-label="What the host does">
                <button type="button" className="arcade-mode" aria-pressed={plays} onClick={() => setPlays(true)}>Host and play</button>
                <button type="button" className="arcade-mode" aria-pressed={!plays} onClick={() => setPlays(false)}>Host only</button>
              </div>
              <p className="table-note">
                {plays ? 'You run the game and play too, so you never see the secrets.' : 'You run the game, see every secret, and do not play or earn points.'}
              </p>
            </>
          ) : null}
          <div className="play-dock">
            <button type="button" className="play-pad is-docked" disabled={!list || taken || opening} onClick={start}>
              <span>
                <span className="play-pad-title">{opening ? 'Opening…' : 'Open a table'}</span>
                <span className="play-pad-sub">
                  {!list ? 'Waiting for the Kennko Wall…' : taken ? 'The wall is busy with another game' : kind === 'party' ? (wallTitle ? `${wallTitle} has the wall, so this plays on your phones` : `${game.title} on the big wall`) : `${game.title} on your phones`}
                </span>
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  )
}

const PEEK_MS = 5000

/** Markup from the wall, with its taps and small forms sent back. What someone is typing survives a redraw. */
function Screen({ html, act }: { html: string; act: (a: Record<string, unknown>) => void }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const typed = Array.from(el.querySelectorAll('form')).map((f) => [f.dataset.host ?? '', f.querySelector('input')] as const)
    const focused = document.activeElement as HTMLElement | null
    const inside = focused && el.contains(focused) ? focused : null
    const key = inside?.dataset.a, form = inside?.closest('form')?.dataset.host
    el.replaceChildren(cleanMarkup(html))
    const forms = Array.from(el.querySelectorAll('form'))
    for (const [host, input] of typed) {
      const next = forms.find((f) => (f.dataset.host ?? '') === host)?.querySelector('input')
      if (!input || !next) continue
      if (input.value !== input.defaultValue) next.value = input.value
      if (inside === input && form === next.closest('form')?.dataset.host) next.focus({ preventScroll: true })
    }
    if (key) Array.from(el.querySelectorAll<HTMLElement>('[data-a]')).find((b) => b.dataset.a === key)?.focus({ preventScroll: true })
  }, [html])

  const hide = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(hide.current), [])
  /** A secret opens for a moment, then hides itself again. A redraw hides it too. */
  function peek(b: Element, open: boolean) {
    clearTimeout(hide.current)
    b.classList.toggle('is-open', open)
    b.setAttribute('aria-expanded', String(open))
    if (open) hide.current = setTimeout(() => peek(b, false), PEEK_MS)
  }
  function tap(e: MouseEvent) {
    const secret = (e.target as Element).closest('[data-peek]')
    if (secret) return peek(secret, !secret.classList.contains('is-open'))
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-a]')
    if (!b || b.disabled) return
    buzz(8)
    try { act(JSON.parse(b.dataset.a ?? '{}')) } catch { /* not a tap of ours */ }
  }
  function submit(e: SyntheticEvent) {
    e.preventDefault()
    const f = (e.target as Element).closest('form'), input = f?.querySelector('input')
    const text = input?.value.trim()
    if (!f || !input || !text) return
    input.value = ''
    act(f.dataset.host ? { h: f.dataset.host, v: text } : { text })
  }
  return <div ref={box} className="ph" onClick={tap} onSubmit={submit} />
}

/** The host draws a Dream card with a finger. */
function DrawPad({ onDone }: { onDone: (strokes: number[][]) => void }) {
  const [lines, setLines] = useState<number[][]>([])
  const [ink, setInk] = useState(0)
  const [thick, setThick] = useState(4)
  const used = lines.reduce((n, l) => n + l.length / 2, 0)
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * 120, ((e.clientY - r.top) / r.height) * 170].map((x) => Math.round(x))
  }
  return (
    <div className="pad">
      <p className="lbl">Draw your own card</p>
      <svg
        viewBox="0 0 120 170"
        aria-label="Drawing area"
        onPointerDown={(e) => { if (used >= POINTS_MAX) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setLines((l) => [...l, [ink, thick, ...p]]) }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId) || used >= POINTS_MAX) return
          const [x, y] = at(e) as [number, number]
          setLines((l) => {
            const last = l.at(-1)
            if (!last || last.length >= 400 || Math.hypot(x - last.at(-2)!, y - last.at(-1)!) < 2) return l
            return [...l.slice(0, -1), [...last, x, y]]
          })
        }}
      >
        {lines.map((l, i) => { const a = lineAttrs(l); return <path key={i} d={a.d} fill="none" stroke={a.stroke} strokeWidth={a.width} strokeLinecap="round" strokeLinejoin="round" /> })}
      </svg>
      {used >= POINTS_MAX ? <p>The card is full. Add it, or undo a line.</p> : null}
      <div className="inks">
        {INKS.map((c, i) => <button key={c} type="button" style={{ background: c }} aria-label={INK_NAMES[i]} aria-pressed={ink === i} onClick={() => setInk(i)} />)}
      </div>
      <div className="tools">
        <button type="button" aria-pressed={thick === 4} onClick={() => setThick(4)}>Thin</button>
        <button type="button" aria-pressed={thick === 9} onClick={() => setThick(9)}>Thick</button>
        <button type="button" onClick={() => setLines((l) => l.slice(0, -1))}>Undo</button>
        <button type="button" className="go" disabled={lines.length === 0} onClick={() => { onDone(lines); setLines([]) }}>Add card</button>
      </div>
    </div>
  )
}

function Clock({ left }: { left: number }) {
  const [secs, setSecs] = useState(Math.ceil(left / 1000))
  useEffect(() => {
    const end = Date.now() + left
    const tick = () => setSecs(Math.max(0, Math.ceil((end - Date.now()) / 1000)))
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [left])
  return <span className={`table-clock${secs <= 10 ? ' is-low' : ''}`}>{secs}s</span>
}

/** Everything this phone shows while its cat sits at a table. */
export function TableRoom({ view, reward, note, say }: { view: TableView; reward: string | null; note: string | null; say: Say }) {
  const box = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  const looks = JSON.stringify(view.players.map((p) => p.look))
  useLayoutEffect(() => {
    if (box.current) setFaces(box.current, (JSON.parse(looks) as Record<string, string>[]).map((look) => ({ look })))
  }, [looks])
  useEffect(() => { if (view.turn) buzz(25) }, [view.turn])
  useEffect(() => setLeaving(false), [view.phase])

  const act = (a: Record<string, unknown>) => say({ t: 'act', a })
  const hostAct = (a: Record<string, unknown>) => say({ t: 'act', host: true, a })
  const party = view.kind === 'party'
  const canShow = view.own && (view.wall ? view.wall !== 'taken' : !party) // an older wall always shows party games
  const short = Math.max(0, view.min - view.players.length)
  const closes = view.own && (party || view.phase === 'lobby' || view.players.length === 1)
  const running = view.phase === 'play'

  return (
    <section className={`table-room${view.all ? ' has-all' : ''}`} aria-label={view.title}>
      <header className="table-head">
        <h2>{view.title}</h2>
        {running && view.left !== null ? <Clock left={view.left} /> : null}
        {view.turn ? <em>Your turn</em> : null}
      </header>
      {note ? <p className="order-error" role="alert">{note}</p> : null}

      {(view.quiet ?? []).map((q) => (
        <div key={q.seat} className="table-quiet" role="status">
          <span>{q.covered ? `The computer is playing for ${q.name} until they are back.` : `${q.name}'s phone has gone quiet.`}</span>
          {q.covered || view.seat < 0 ? null : <button type="button" className="table-btn" onClick={() => say({ t: 'cover', seat: q.seat })}>Let the computer play</button>}
        </div>
      ))}

      <div ref={box} className="tbl table-screen">
        {view.phase === 'lobby' ? (
          <div className="ph">
            <h3>{view.own ? (party ? 'You are the host' : 'Your table is open') : `${view.host}'s table`}</h3>
            <div className="ppl">
              {view.players.map((p, i) => (
                <div key={`${p.name}-${i}`} className="table-cat"><i className="cat" style={{ ['--k' as string]: `var(--cat${i})` }} /><b>{p.name}</b></div>
              ))}
            </div>
            <p>{view.players.length} of {view.max} in.{' '}
              {view.own ? (short === 0 ? 'Start when you are ready.' : party ? `${view.title} needs ${short} more.` : 'Wait for a friend, or play the computer.') : `Waiting for ${view.host} to start.`}
            </p>
            {view.own ? (
              <button type="button" className="go huge" disabled={party && short > 0} onClick={() => say({ t: 'start' })}>
                {!party && view.players.length === 1 && short > 0 ? 'Play the computer' : 'Start'}
              </button>
            ) : null}
            {view.own && view.bots !== undefined ? (
              <div className="table-bots" role="group" aria-label="Computer cats">
                <span>Computer cats</span>
                <button type="button" aria-label="One less" disabled={view.bots === 0} onClick={() => say({ t: 'bots', v: -1 })}>−</button>
                <b>{view.bots}</b>
                <button type="button" aria-label="One more" disabled={view.players.length + view.bots >= view.max} onClick={() => say({ t: 'bots', v: 1 })}>+</button>
              </div>
            ) : null}
            {view.hosting ? (
              <button type="button" onClick={() => say({ t: 'plays' })}>{view.plays ? 'Only host, I will not play' : 'I want to play too'}</button>
            ) : null}
          </div>
        ) : (
          <>
            {view.html && !view.setup ? <Screen html={view.html} act={act} /> : null}
            {view.all ? <div className="table-all" role="region" aria-label="What everyone sees"><Screen html={view.all} act={act} /></div> : null}
            {view.control ? (
              <div className={view.html && !view.setup ? 'table-host' : undefined}>
                {view.html && !view.setup ? <p className="lbl">Host controls</p> : null}
                <Screen html={view.control} act={view.hosting ? hostAct : act} />
                {view.control.includes('data-pad') ? <DrawPad onDone={(v) => hostAct({ h: 'drawn', v })} /> : null}
              </div>
            ) : null}
          </>
        )}
      </div>

      {view.phase === 'over' && (reward || view.short) ? <p className="play-banner" role="status">{reward ?? 'That was too quick to earn points'}</p> : null}
      <div className="table-foot">
        {view.own && !party && view.phase === 'over' ? <button type="button" className="table-btn is-go" onClick={() => say({ t: 'again' })}>Play again</button> : null}
        {canShow ? (
          <button type="button" className="table-btn" aria-pressed={view.shown} onClick={() => say({ t: 'show' })}>{view.shown ? 'Take off the wall' : 'Show on wall'}</button>
        ) : null}
        {leaving ? (
          <div className="table-sure" role="group" aria-label={closes ? 'Close the table?' : 'Leave the table?'}>
            <span>{closes ? 'Close it for everyone?' : party ? 'Leave this game?' : view.players.length > 2 ? 'Leave? The computer plays on for you.' : 'Leave? The other cat wins.'}</span>
            <button type="button" className="table-btn is-danger" onClick={() => say({ t: 'leave' })}>{closes ? 'Close' : 'Leave'}</button>
            <button type="button" className="table-btn" onClick={() => setLeaving(false)}>Stay</button>
          </div>
        ) : (
          <button type="button" className="table-btn" onClick={() => (running ? setLeaving(true) : say({ t: 'leave' }))}>{closes ? 'Close the table' : 'Leave the table'}</button>
        )}
      </div>
    </section>
  )
}
