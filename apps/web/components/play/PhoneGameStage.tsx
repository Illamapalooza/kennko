'use client'

import { useEffect, useRef, useState } from 'react'
import { isOneButtonGame, ONE_BUTTON_GAMES, wallGameTitle, type CatLook, type WallGameId } from '@kennko/core'
import { createDerbyEngine } from '@/lib/cafe/scene/derby.mjs'
import { createTugOfBrewEngine, createAirHockeyEngine, createTwinBaristasEngine } from '@/lib/cafe/scene/duel-games.mjs'
import { createCatTanksEngine } from '@/lib/cafe/scene/tanks.mjs'
import { createMicroDuelEngine } from '@/lib/cafe/scene/micro-duel.mjs'
import { createBotDriver } from '@/lib/cafe/scene/arcade-bots.mjs'
import { TankStick, type TankStickValue } from './TankStick'
import {
  ARCADE_W,
  ARCADE_H,
  drawArcadeFrame,
  createSnapshotSmoother,
  seededRandom,
} from '@/lib/cafe/scene/arcade-render.mjs'

export type ArcadeGame = WallGameId

export type SyncedRacer = {
  id: string
  name: string
  look?: CatLook
  lane: number
  x?: number
  y?: number
  aim?: number
  out?: boolean
  hits?: number
  dir?: number
  facing?: number
  fill?: number
  pouring?: boolean
  progress: number
  score?: number
  rank: number
  boosted: boolean
  usedBoost: boolean
  dizzy?: boolean
  locked?: boolean
  roundResult?: string | null
  finishedMs: number | null
  isBot: boolean
}

export type WallGameState = {
  game?: ArcadeGame
  mode?: 'duel' | 'party'
  maxPlayers?: number
  roomCode?: string | null
  seed?: number
  hostId?: string | null
  lobbyOwnerId?: string | null
  autoStart?: boolean
  phase: 'idle' | 'lobby' | 'countdown' | 'racing' | 'podium' | 'cooldown'
  raceId: string | null
  remainingMs: number
  round?: number | null
  totalRounds?: number | null
  drink?: { name: string; color?: string; foam?: string; targetMin: number; targetMax: number } | null
  rope?: number | null
  puck?: { x: number; y: number } | null
  ticket?: { name: string; base: string; finish: string } | null
  step?: 'brew' | 'finish' | null
  teamScore?: number | null
  combo?: number | null
  ordersDone?: number | null
  winner: { id: string; name: string; finishTimeMs?: number; score?: number; isBot: boolean } | null
  racers: SyncedRacer[]
}

export type RealtimeSender = {
  send: (event: string, payload: Record<string, unknown>) => void
}

type LocalEngine = {
  join: (p: Record<string, unknown>) => Record<string, unknown>
  startRace: () => Record<string, unknown>
  input: (p: Record<string, unknown>) => Record<string, unknown> | void
  applyRemoteState?: (p: Record<string, unknown>) => boolean
  applyHostFrame?: (f: Record<string, unknown>) => { finished: boolean }
  tick: (dtMs?: number) => Array<{ type: string; kind?: string; payload?: Record<string, unknown> }>
  snapshot: () => Record<string, unknown>
  reset: () => void
  resume?: (state: WallGameState) => void
  outgoing?: (cmd: Record<string, unknown>) => Record<string, unknown>
}

type PhoneGameStageProps = {
  game: ArcadeGame
  wallState: WallGameState
  cat: { customerId: string; name: string; look: CatLook }
  realtime: RealtimeSender
  remotePlayerPacketsRef: React.MutableRefObject<Array<Record<string, unknown>>>
  remoteDuelFramesRef: React.MutableRefObject<Array<Record<string, unknown>>>
  remoteDuelInputsRef: React.MutableRefObject<Array<Record<string, unknown>>>
}

// One phone referees every game except Cat Derby, where each phone runs its own cat.
const isRefereed = (g: ArcadeGame) => g !== 'derby'
// In these, the other phones run the game too and are corrected by the referee, so their own cat answers at once.
const isMirrored = (g: ArcadeGame) => g === 'tanks' || isOneButtonGame(g)

function ordinal(n: number): string {
  if (n === 1) return '1st'
  if (n === 2) return '2nd'
  if (n === 3) return '3rd'
  return `${n}th`
}

function makeEngine(game: ArcadeGame, seed: number, mirror: boolean, selfId: string): LocalEngine {
  const rand = seededRandom(seed)
  if (game === 'tanks') return createCatTanksEngine({ rand, mirror, selfId }) as unknown as LocalEngine
  if (isOneButtonGame(game)) return createMicroDuelEngine(game, { rand, mirror, selfId }) as unknown as LocalEngine
  if (game === 'tug') return createTugOfBrewEngine({ rand }) as unknown as LocalEngine
  if (game === 'hockey') return createAirHockeyEngine({ rand }) as unknown as LocalEngine
  if (game === 'twin') return createTwinBaristasEngine({ rand }) as unknown as LocalEngine
  return createDerbyEngine() as unknown as LocalEngine
}

export function PhoneGameStage({
  game,
  wallState,
  cat,
  realtime,
  remotePlayerPacketsRef,
  remoteDuelFramesRef,
  remoteDuelInputsRef,
}: PhoneGameStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<LocalEngine | null>(null)
  const raceBootIdRef = useRef<string | null>(null)
  const smootherRef = useRef(createSnapshotSmoother())
  const latestDuelFrameRef = useRef<Record<string, unknown> | null>(null)
  const p2PaddleDirRef = useRef<-1 | 0 | 1>(0)
  const p2PredictedYRef = useRef<number | null>(null)
  const wallStateRef = useRef<WallGameState>(wallState)
  wallStateRef.current = wallState

  const [hud, setHud] = useState<{
    rank: number
    progress: number
    score: number
    boosted: boolean
    usedBoost: boolean
    locked: boolean
    roundResult: string | null
    round: number | null
    totalRounds: number | null
    drinkName: string | null
    ticketName: string | null
    ticketBase: string | null
    ticketFinish: string | null
    step: 'brew' | 'finish' | null
    teamScore: number
    combo: number
    remainingSec: number
    countdownNum: number
    p0Score: number
    p1Score: number
    out: boolean
    banner: string | null
  }>({
    rank: 1,
    progress: 0,
    score: 0,
    boosted: false,
    usedBoost: false,
    locked: false,
    roundResult: null,
    round: null,
    totalRounds: null,
    drinkName: null,
    ticketName: null,
    ticketBase: null,
    ticketFinish: null,
    step: null,
    teamScore: 0,
    combo: 0,
    remainingSec: 0,
    countdownNum: 3,
    p0Score: 0,
    p1Score: 0,
    out: false,
    banner: null,
  })
  const stickRef = useRef<TankStickValue>(null)
  const shotsRef = useRef(0)
  const buttonRef = useRef({ down: false, presses: 0 })
  const lastSendRef = useRef({ key: '', at: 0 })
  const botsRef = useRef<ReturnType<typeof createBotDriver> | null>(null)
  const [held, setHeld] = useState(false)
  const [tapCount, setTapCount] = useState(0)
  const [tapFlash, setTapFlash] = useState(false)

  const meWall = wallState.racers.find((r) => !r.isBot && r.id === cat.customerId) ?? null
  const isDuel = isRefereed(game)
  const isDuelHost = isDuel && ((wallState.hostId && wallState.hostId === cat.customerId) || meWall?.lane === 0)
  const isParty = !isDuel

  // Boot the deterministic local 60fps engine once per raceId!
  useEffect(() => {
    const rid = wallState.raceId
    if (!rid || (wallState.phase !== 'countdown' && wallState.phase !== 'racing')) {
      if (wallState.phase === 'idle' || wallState.phase === 'lobby') {
        engineRef.current = null
        raceBootIdRef.current = null
        latestDuelFrameRef.current = null
        p2PredictedYRef.current = null
        smootherRef.current.reset()
      }
      return
    }
    if (raceBootIdRef.current === rid) return
    raceBootIdRef.current = rid
    latestDuelFrameRef.current = null
    p2PredictedYRef.current = 50
    smootherRef.current.reset()
    setHeld(false)
    setTapCount(0)

    // P2 in a 2P duel renders from P1's authoritative duel_frame stream (with instant local paddle prediction).
    // In mirrored games guests run the engine as well, which moves their own cat at once.
    if (isDuel && !isDuelHost && !isMirrored(game)) {
      engineRef.current = null
      return
    }

    stickRef.current = null
    shotsRef.current = 0
    buttonRef.current = { down: false, presses: 0 }
    const eng = makeEngine(game, wallState.seed ?? 1, isDuel && !isDuelHost, cat.customerId)
    // Cat Derby adds its own computer cats; everywhere else they take a seat like anyone else.
    const seated = wallState.racers.filter((r) => isDuel || !r.isBot).sort((a, b) => a.lane - b.lane)
    const bots = seated.filter((r) => r.isBot).map((r) => r.id)
    botsRef.current = isDuelHost && bots.length > 0 ? createBotDriver(game, bots) : null
    for (const h of seated) {
      eng.join({
        customerId: h.id,
        isBot: h.isBot,
        name: h.name,
        look: h.look ?? (h.id === cat.customerId ? cat.look : { coat: 'ginger' }),
        mode: wallState.mode ?? (isDuel ? 'duel' : 'party'),
        roomCode: wallState.roomCode ?? undefined,
      })
    }
    if (eng.snapshot().phase === 'lobby') {
      eng.startRace()
    }
    // If phone joined mid-race (e.g. page refresh during racing), skip countdown locally.
    if (wallState.phase === 'racing' && eng.resume) {
      eng.resume(wallState)
    } else if (wallState.phase === 'racing' && eng.snapshot().phase === 'countdown') {
      eng.tick(3500)
    }
    engineRef.current = eng
  }, [wallState.raceId, wallState.phase, wallState.seed, wallState.mode, wallState.roomCode, wallState.racers, game, isDuel, isDuelHost, cat.customerId, cat.look])

  // Main 60fps local physics + pixel-art render + 10–15Hz Wall projection stream!
  useEffect(() => {
    let raf = 0
    let lastNow = performance.now()
    let lastEmit = 0
    let lastHudSync = 0
    let sentPodiumFinish = false

    const loop = (now: number) => {
      const dtMs = Math.min(80, Math.max(1, now - lastNow))
      lastNow = now
      const tSec = now / 1000
      const ws = wallStateRef.current
      const eng = engineRef.current

      // 1) Drain incoming peer packets
      if (isParty && eng) {
        while (remotePlayerPacketsRef.current.length > 0) {
          const pkt = remotePlayerPacketsRef.current.shift()!
          if (pkt.customerId !== cat.customerId) {
            eng.applyRemoteState?.(pkt)
          }
        }
      }
      if (isDuelHost && eng) {
        while (remoteDuelInputsRef.current.length > 0) {
          const inp = remoteDuelInputsRef.current.shift()!
          if (inp.raceId && ws.raceId && inp.raceId !== ws.raceId) continue
          eng.input(inp)
        }
      }
      if (isDuel && !isDuelHost) {
        while (remoteDuelFramesRef.current.length > 0) {
          const fr = remoteDuelFramesRef.current.shift()!
          if (fr.raceId && ws.raceId && fr.raceId !== ws.raceId) continue
          if (isMirrored(game)) eng?.applyHostFrame?.(fr)
          else latestDuelFrameRef.current = fr
        }
      }

      // Cat Tanks: the stick drives this phone's engine every frame; guests also tell the host when it changes,
      // and repeat it while held so a lost message never leaves a cat running.
      if (game === 'tanks' && eng && ws.phase === 'racing') {
        const stick = stickRef.current
        const cmd = { angle: stick?.angle ?? null, drive: stick?.drive ?? false, shots: shotsRef.current }
        eng.input({ customerId: cat.customerId, ...cmd })
        if (!isDuelHost) {
          const last = lastSendRef.current
          const key = `${cmd.angle}|${cmd.drive}|${cmd.shots}`
          const gap = now - last.at
          if ((key !== last.key && gap >= 80) || gap >= (stick ? 300 : 1000)) {
            lastSendRef.current = { key, at: now }
            realtime.send('duel_input', { raceId: ws.raceId, customerId: cat.customerId, ...cmd })
          }
        }
      }

      // One-button duels: the same, for a single button. Presses are counted, so a lost message never loses a tap.
      if (isOneButtonGame(game) && eng && ws.phase === 'racing') {
        const cmd = { customerId: cat.customerId, ...buttonRef.current }
        eng.input(cmd)
        if (!isDuelHost) {
          const last = lastSendRef.current
          const key = `${cmd.down}|${cmd.presses}`
          const gap = now - last.at
          if ((key !== last.key && gap >= 50) || gap >= (cmd.down ? 300 : 1000)) {
            lastSendRef.current = { key, at: now }
            realtime.send('duel_input', { raceId: ws.raceId, ...eng.outgoing?.(cmd) })
          }
        }
      }
      if (eng && ws.phase === 'racing') botsRef.current?.step(eng, dtMs)

      // 2) Tick local 60fps engine
      let renderSnap: Record<string, unknown> = ws as unknown as Record<string, unknown>
      if (eng && (ws.phase === 'countdown' || ws.phase === 'racing')) {
        const evs = eng.tick(dtMs)
        const localSnap = eng.snapshot()

        // Merge Wall's latest bot/remote racers if any remote player hasn't broadcast yet
        const localRacers = (localSnap.racers as SyncedRacer[]) ?? []
        const myLocal = localRacers.find((r) => r.id === cat.customerId)

        // Emit 10Hz phone-authoritative state for Party games -> Wall & peers!
        if (isParty && localSnap.phase === 'racing' && myLocal && now - lastEmit >= 100) {
          lastEmit = now
          realtime.send('player_state', {
            raceId: ws.raceId,
            game,
            customerId: cat.customerId,
            progress: myLocal.progress,
            x: myLocal.x,
            dir: myLocal.dir,
            facing: myLocal.facing,
            fill: myLocal.fill,
            pouring: Boolean(myLocal.pouring),
            locked: Boolean(myLocal.locked),
            round: localSnap.round ?? null,
            roundResult: myLocal.roundResult ?? null,
            score: myLocal.score ?? 0,
            boosted: Boolean(myLocal.boosted),
            usedBoost: Boolean(myLocal.usedBoost),
            dizzy: Boolean(myLocal.dizzy),
            tapCount,
            finishedMs: myLocal.finishedMs ?? null,
          })
        }

        // Emit 15Hz authoritative match frames from Player 1's phone for 2P Duels -> P2 & Wall!
        const finishedNow = evs.some((e) => e.type === 'raceFinished')
        if (isDuelHost && (now - lastEmit >= 66 || (finishedNow && !sentPodiumFinish))) {
          lastEmit = now
          if (finishedNow) sentPodiumFinish = true
          realtime.send('duel_frame', {
            raceId: ws.raceId,
            game,
            phase: localSnap.phase,
            remainingMs: localSnap.remainingMs,
            rope: localSnap.rope ?? null,
            puck: localSnap.puck ?? null,
            ticket: localSnap.ticket ?? null,
            step: localSnap.step ?? null,
            teamScore: localSnap.teamScore ?? null,
            combo: localSnap.combo ?? null,
            ordersDone: localSnap.ordersDone ?? null,
            tanks: localSnap.tanks ?? null,
            micro: localSnap.micro ?? null,
            winner: localSnap.winner ?? null,
            racers: localRacers.map((r) => ({
              id: r.id,
              name: r.name,
              look: r.look,
              lane: r.lane,
              x: r.x,
              y: r.y,
              aim: r.aim,
              out: r.out,
              hits: r.hits,
              progress: r.progress,
              score: r.score ?? 0,
              rank: r.rank,
              boosted: Boolean(r.boosted),
              usedBoost: Boolean(r.usedBoost),
              isBot: r.isBot,
              finishedMs: r.finishedMs ?? null,
            })),
          })
        }

        renderSnap = localSnap
      } else if (isMirrored(game) && eng && ws.phase === 'podium') {
        renderSnap = { ...eng.snapshot(), phase: 'podium' }
      } else if (isDuel && !isDuelHost && latestDuelFrameRef.current) {
        // Player 2 live 60fps view from P1's duel_frame stream + instant local Air Hockey paddle prediction!
        const fr = latestDuelFrameRef.current
        const racers = ((fr.racers as SyncedRacer[]) ?? []).map((r) => {
          if (game === 'hockey' && r.id === cat.customerId) {
            const baseY = p2PredictedYRef.current ?? r.y ?? 50
            const nextY = Math.max(14, Math.min(86, baseY + p2PaddleDirRef.current * 72 * (dtMs / 1000)))
            // Gently reconcile toward host Y when idle so we never drift
            const syncedY = p2PaddleDirRef.current === 0 && typeof r.y === 'number'
              ? nextY + (r.y - nextY) * 0.35
              : nextY
            p2PredictedYRef.current = syncedY
            return { ...r, y: syncedY }
          }
          return r
        })
        renderSnap = { ...ws, ...fr, racers }
      }

      // 3) Draw crisp 288x152 pixel-art game onto phone canvas at 60fps!
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (ctx) {
        const smoothSnap =
          isMirrored(game) ? renderSnap : smootherRef.current.smooth(renderSnap, dtMs / 1000, { skipId: cat.customerId })
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
        drawArcadeFrame(ctx, game, smoothSnap, tSec, { highlightId: cat.customerId })
      }

      // 4) Refresh React HUD badges at ~10Hz (lightweight, zero re-render jank!)
      if (now - lastHudSync >= 100) {
        lastHudSync = now
        const racers = (renderSnap.racers as SyncedRacer[]) ?? []
        const mine = racers.find((r) => r.id === cat.customerId)
        const drink = renderSnap.drink as { name?: string } | null | undefined
        const ticket = renderSnap.ticket as { name?: string; base?: string; finish?: string } | null | undefined
        const arena = renderSnap.tanks as { state?: string; winnerLane?: number | null } | null | undefined
        const micro = renderSnap.micro as { pause: number; point: 0 | 1 | 'draw' | null } | null | undefined
        const roundOver = arena ? arena.state === 'over' : Boolean(micro && micro.pause > 0 && micro.point !== null)
        const roundWinner = racers.find((r) => r.lane === (arena ? arena.winnerLane : micro?.point))
        const remMs = Number(renderSnap.remainingMs ?? ws.remainingMs ?? 0)
        setHud({
          rank: mine?.rank ?? 1,
          progress: Math.round(mine?.progress ?? 0),
          score: mine?.score ?? 0,
          boosted: Boolean(mine?.boosted),
          usedBoost: Boolean(mine?.usedBoost),
          locked: Boolean(mine?.locked),
          roundResult: mine?.roundResult ?? null,
          round: typeof renderSnap.round === 'number' ? renderSnap.round : ws.round ?? null,
          totalRounds: typeof renderSnap.totalRounds === 'number' ? renderSnap.totalRounds : ws.totalRounds ?? null,
          drinkName: drink?.name ?? ws.drink?.name ?? null,
          ticketName: ticket?.name ?? ws.ticket?.name ?? null,
          ticketBase: ticket?.base ?? ws.ticket?.base ?? null,
          ticketFinish: ticket?.finish ?? ws.ticket?.finish ?? null,
          step: (renderSnap.step as 'brew' | 'finish' | null) ?? ws.step ?? null,
          teamScore: Number(renderSnap.teamScore ?? ws.teamScore ?? 0),
          combo: Number(renderSnap.combo ?? ws.combo ?? 0),
          remainingSec: Math.max(0, Math.ceil(remMs / 1000)),
          countdownNum: Math.max(1, Math.ceil(remMs / 1000)),
          p0Score: racers[0]?.score ?? 0,
          p1Score: racers[1]?.score ?? 0,
          out: Boolean(mine?.out),
          banner:
            roundOver
              ? roundWinner
                ? roundWinner.id === cat.customerId
                  ? arena ? 'You win the round!' : 'Your point!'
                  : arena ? `${roundWinner.name} wins the round` : `Point to ${roundWinner.name}`
                : arena ? 'Everyone’s dizzy!' : 'No point!'
              : null,
        })
      }

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [game, cat.customerId, isParty, isDuel, isDuelHost, realtime, remotePlayerPacketsRef, remoteDuelFramesRef, remoteDuelInputsRef, tapCount])

  // ---------- Zero-Lag Local Input Handlers ----------
  function vibrate(pattern: number | number[]) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern)
  }

  function applyLocalOrDuelInput(payload: Record<string, unknown>) {
    const ws = wallStateRef.current
    const full = { raceId: ws.raceId, customerId: cat.customerId, ...payload }
    if (engineRef.current) {
      engineRef.current.input(full)
    }
    if (isDuel && !isDuelHost) {
      realtime.send('duel_input', full)
    }
  }

  function handleTap() {
    if (wallState.phase !== 'racing') return
    vibrate(10)
    setTapCount((n) => n + 1)
    setTapFlash(true)
    setTimeout(() => setTapFlash(false), 75)
    applyLocalOrDuelInput({ taps: 1 })
  }

  function handleBoost() {
    if (wallState.phase !== 'racing' || hud.usedBoost) return
    vibrate([20, 25, 35])
    applyLocalOrDuelInput({ taps: 0, boost: true })
  }

  function handleHockeyDir(dir: -1 | 0 | 1) {
    if (wallState.phase !== 'racing') return
    p2PaddleDirRef.current = dir
    applyLocalOrDuelInput({ dir })
  }

  function handleFire() {
    if (wallState.phase !== 'racing' || hud.out) return
    vibrate(12)
    shotsRef.current += 1
  }

  function holdButton(down: boolean) {
    if (down === buttonRef.current.down || (down && wallState.phase !== 'racing')) return
    buttonRef.current = { down, presses: buttonRef.current.presses + Number(down) }
    setHeld(down)
    if (down) vibrate(10)
  }

  function handleTwinChoice(choice: string) {
    if (wallState.phase !== 'racing') return
    vibrate(12)
    applyLocalOrDuelInput({ choice })
  }

  const oneButton = ONE_BUTTON_GAMES.find((g) => g.id === game)
  const isRacing = wallState.phase === 'racing'
  const isCountdown = wallState.phase === 'countdown'
  const isPodium = wallState.phase === 'podium'
  const myLane = meWall?.lane ?? 0

  // Left & right control slots adapt automatically between Portrait (bottom stacked) and Landscape (Switch-style side pads)!
  let leftControls: React.ReactNode = null
  let rightControls: React.ReactNode = null

  if (game === 'derby' || game === 'tug') {
    leftControls = (
      <button
        type="button"
        className={`pg-btn pg-btn-primary${tapFlash ? ' is-pressed' : ''}`}
        disabled={!isRacing}
        onPointerDown={handleTap}
      >
        <span className="pg-btn-title">{game === 'tug' ? 'PULL!' : 'TAP!'}</span>
        <span className="pg-btn-sub">{tapCount} taps</span>
      </button>
    )
    rightControls = (
      <button
        type="button"
        className="pg-btn pg-btn-amber"
        disabled={!isRacing || hud.usedBoost}
        onPointerDown={handleBoost}
      >
        <span className="pg-btn-title">⚡ BOOST</span>
        <span className="pg-btn-sub">{hud.usedBoost ? 'Used' : 'Espresso Surge'}</span>
      </button>
    )
  } else if (game === 'hockey') {
    leftControls = (
      <button
        type="button"
        className="pg-btn pg-btn-primary"
        disabled={!isRacing}
        onPointerDown={() => handleHockeyDir(-1)}
        onPointerUp={() => handleHockeyDir(0)}
        onPointerLeave={() => handleHockeyDir(0)}
        onPointerCancel={() => handleHockeyDir(0)}
      >
        <span className="pg-btn-title">▲</span>
        <span className="pg-btn-sub">UP</span>
      </button>
    )
    rightControls = (
      <button
        type="button"
        className="pg-btn pg-btn-primary"
        disabled={!isRacing}
        onPointerDown={() => handleHockeyDir(1)}
        onPointerUp={() => handleHockeyDir(0)}
        onPointerLeave={() => handleHockeyDir(0)}
        onPointerCancel={() => handleHockeyDir(0)}
      >
        <span className="pg-btn-title">▼</span>
        <span className="pg-btn-sub">DOWN</span>
      </button>
    )
  } else if (game === 'twin') {
    const isBrewer = myLane === 0
    const myTurn = isRacing && ((isBrewer && hud.step === 'brew') || (!isBrewer && hud.step === 'finish'))
    const options = isBrewer
      ? [
          { id: 'espresso', label: '☕ Espresso' },
          { id: 'matcha', label: '🍵 Matcha' },
          { id: 'choco', label: '🍫 Choco' },
        ]
      : [
          { id: 'milk', label: '🥛 Milk' },
          { id: 'ice', label: '🧊 Ice' },
          { id: 'foam', label: '☁️ Foam' },
        ]
    leftControls = (
      <div className="pg-info-card">
        <strong>{hud.ticketName ?? 'Order'}</strong>
        <span>{isBrewer ? 'Your role: Brewer (Base)' : 'Your role: Finisher (Top)'}</span>
        <em>{myTurn ? 'YOUR TURN!' : 'Partner working…'}</em>
      </div>
    )
    rightControls = (
      <div className="pg-choice-stack">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className="pg-btn pg-btn-primary pg-btn-compact"
            disabled={!myTurn}
            onPointerDown={() => handleTwinChoice(opt.id)}
          >
            <span className="pg-btn-title" style={{ fontSize: '0.95rem' }}>{opt.label}</span>
          </button>
        ))}
      </div>
    )
  }

  if (game === 'tanks') {
    leftControls = <TankStick disabled={!isRacing} onChange={(v) => { stickRef.current = v }} />
    rightControls = (
      <button type="button" className="pg-btn pg-btn-amber" disabled={!isRacing || hud.out} onPointerDown={handleFire}>
        <span className="pg-btn-title">{hud.out ? 'Dizzy!' : 'Fire'}</span>
        <span className="pg-btn-sub">{hud.out ? 'Back next round' : 'Beans bounce, watch out'}</span>
      </button>
    )
  }

  if (oneButton) {
    leftControls = (
      <div className="pg-info-card">
        <strong>You are {myLane === 0 ? 'blue' : 'amber'}</strong>
        <span>{oneButton.how}</span>
        <span>First to 5</span>
      </div>
    )
    rightControls = (
      <button
        type="button"
        className={`pg-btn pg-btn-hold ${myLane === 0 ? 'pg-btn-primary' : 'pg-btn-amber'}${held ? ' is-pressed' : ''}`}
        disabled={!isRacing}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={() => holdButton(true)}
        onPointerUp={() => holdButton(false)}
        onPointerLeave={() => holdButton(false)}
        onPointerCancel={() => holdButton(false)}
      >
        <span className="pg-btn-title">{oneButton.how.startsWith('Hold') ? 'Hold' : 'Tap'}</span>
      </button>
    )
  }

  const statBadge =
    game === 'hockey' || oneButton
      ? `${hud.p0Score} – ${hud.p1Score}`
      : game === 'twin'
        ? `Team ${hud.teamScore} pts`
        : game === 'derby'
          ? `${ordinal(hud.rank)} · ${hud.progress}%`
          : game === 'tanks'
            ? `${hud.score} of 3 wins`
            : `${ordinal(hud.rank)} · ${hud.score} pts`

  return (
    <div className={`pg-shell${isRacing || isCountdown ? ' is-live' : ''}`} data-game={game}>
      <div className="pg-topbar">
        <span className="pg-pill pg-pill-blue">
          {wallGameTitle(game)}
        </span>
        <span className="pg-pill pg-pill-amber">{statBadge}</span>
        <span className="pg-pill pg-pill-ink">
          {isCountdown
            ? `Starts in ${hud.countdownNum}`
            : isPodium
              ? `${wallState.winner?.name ?? 'Cat'} Wins!`
              : `${hud.remainingSec}s`}
        </span>
      </div>

      <div className="pg-console">
        <div className="pg-side pg-side-left">{leftControls}</div>

        <div className="pg-screen-wrap">
          <canvas
            ref={canvasRef}
            width={ARCADE_W}
            height={ARCADE_H}
            className="pg-canvas"
            aria-label={`Live ${wallGameTitle(game)} game screen`}
          />
          {isCountdown ? (
            <div className="pg-screen-overlay" aria-live="assertive">
              <span className="pg-count">{hud.countdownNum}</span>
            </div>
          ) : null}
          {isRacing && hud.banner ? (
            <div className="pg-screen-overlay" role="status">
              <div className="pg-podium-pill">{hud.banner}</div>
            </div>
          ) : null}
          {isPodium ? (
            <div className="pg-screen-overlay">
              <div className="pg-podium-pill">🏆 {wallState.winner?.name ?? 'Cat'} Wins!</div>
            </div>
          ) : null}
        </div>

        <div className="pg-side pg-side-right">{rightControls}</div>
      </div>

      <div className="pg-mirror-note">
        Everyone can watch this match on the Kennko Wall
      </div>
    </div>
  )
}
