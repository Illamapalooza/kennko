'use client'

import { useEffect, useRef, useState } from 'react'
import { isOneButtonGame, ONE_BUTTON_GAMES, wallGameTitle, type CatLook, type WallGameId } from '@kennko/core'
import { createDerbyEngine } from '@/lib/cafe/scene/derby.mjs'
import { createTugOfBrewEngine, createAirHockeyEngine } from '@/lib/cafe/scene/duel-games.mjs'
import { createCatTanksEngine, POWER_NAMES } from '@/lib/cafe/scene/tanks.mjs'
import { WHY_TEXT } from '@/lib/cafe/scene/pickleball.mjs'
import { isTeamGame, TEAM_NAMES } from '@/lib/cafe/scene/micro-games.mjs'
import { createMicroDuelEngine } from '@/lib/cafe/scene/micro-duel.mjs'
import { createWildEngine, wildNews } from '@/lib/cafe/scene/wild.mjs'
import { createSmashEngine, SMASH_ITEM_ICONS, SMASH_ITEM_NAMES } from '@/lib/cafe/scene/smash.mjs'
import { createBotDriver } from '@/lib/cafe/scene/arcade-bots.mjs'
import { AimPad, type Aim } from './AimPad'
import { SteerPad } from './SteerPad'
import { TankStick, type TankStickValue } from './TankStick'
import { TurnPad } from './TurnPad'
import { usePreventTouchSelect } from './usePreventTouchSelect'
import { standings, type Standing } from './standings'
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
  taps?: number
  stamina?: number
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
  onQuit?: () => void
  quitting?: boolean
  /** This match has the big screen. Without it the phones show everything. */
  onWall?: boolean
  /** What has the big screen now, if anything. */
  wallTitle?: string | null
  /** The host puts the match on the big screen, or takes it off. Missing with an older wall. */
  onShow?: () => void
}

// One phone referees every game except Cat Derby, where each phone runs its own cat.
const isRefereed = (g: ArcadeGame) => g !== 'derby'
// In these, the other phones run the game too and are corrected by the referee, so their own cat answers at once.
const isMirrored = (g: ArcadeGame) => g === 'tanks' || g === 'wild' || g === 'smash' || isOneButtonGame(g)

const LANE_COLORS = [
  { name: 'blue', button: 'pg-btn-primary' },
  { name: 'yellow', button: 'pg-btn-amber' },
  { name: 'pink', button: 'pg-btn-pink' },
  { name: 'green', button: 'pg-btn-green' },
]

function ordinal(n: number): string {
  if (n === 1) return '1st'
  if (n === 2) return '2nd'
  if (n === 3) return '3rd'
  return `${n}th`
}

function makeEngine(game: ArcadeGame, seed: number, mirror: boolean, selfId: string): LocalEngine {
  const rand = seededRandom(seed)
  if (game === 'tanks') return createCatTanksEngine({ rand, mirror, selfId }) as unknown as LocalEngine
  if (game === 'wild') return createWildEngine({ rand, mirror, selfId }) as unknown as LocalEngine
  if (game === 'smash') return createSmashEngine({ rand, mirror, selfId }) as unknown as LocalEngine
  if (isOneButtonGame(game)) return createMicroDuelEngine(game, { rand, mirror, selfId }) as unknown as LocalEngine
  if (game === 'tug') return createTugOfBrewEngine({ rand }) as unknown as LocalEngine
  if (game === 'hockey') return createAirHockeyEngine({ rand }) as unknown as LocalEngine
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
  onQuit,
  quitting = false,
  onWall = true,
  wallTitle = null,
  onShow,
}: PhoneGameStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const leftPadRef = useRef<HTMLDivElement | null>(null)
  const rightPadRef = useRef<HTMLDivElement | null>(null)
  usePreventTouchSelect(leftPadRef)
  usePreventTouchSelect(rightPadRef)
  const engineRef = useRef<LocalEngine | null>(null)
  const raceBootIdRef = useRef<string | null>(null)
  const smootherRef = useRef(createSnapshotSmoother())
  const latestDuelFrameRef = useRef<Record<string, unknown> | null>(null)
  const p2PaddleDirRef = useRef<-1 | 0 | 1>(0)
  const p2PredictedYRef = useRef<number | null>(null)
  const wallStateRef = useRef<WallGameState>(wallState)
  wallStateRef.current = wallState
  const onWallRef = useRef(onWall)
  onWallRef.current = onWall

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
    remainingSec: number
    countdownNum: number
    p0Score: number
    p1Score: number
    cats: number
    goal: number
    out: boolean
    myTurn: boolean
    turnName: string
    stamina: number
    gun: string
    smashAir: boolean
    smashItem: number
    smashStocks: number
    banner: string | null
    board: Standing[]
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
    remainingSec: 0,
    countdownNum: 3,
    p0Score: 0,
    p1Score: 0,
    cats: 2,
    goal: 5,
    out: false,
    myTurn: false,
    turnName: '',
    stamina: 100,
    gun: '',
    smashAir: false,
    smashItem: 0,
    smashStocks: 3,
    banner: null,
    board: [],
  })
  const stickRef = useRef<TankStickValue>(null)
  const shotsRef = useRef(0)
  const aimRef = useRef<Aim | null>(null)
  const walkRef = useRef<-1 | 0 | 1>(0)
  const smashRef = useRef({ move: 0 as -1 | 0 | 1, jumps: 0, attacks: 0, specials: 0 })
  const [firstAim, setFirstAim] = useState<Aim>({ angle: -Math.PI / 4, power: 0.6 })
  const buttonRef = useRef({ down: false, presses: 0, dir: -1 })
  const lastSendRef = useRef({ key: '', at: 0 })
  const botsRef = useRef<ReturnType<typeof createBotDriver> | null>(null)
  const [held, setHeld] = useState(false)
  const [tapCount, setTapCount] = useState(0)
  const [tapFlash, setTapFlash] = useState(false)
  const [confirmQuit, setConfirmQuit] = useState(false)

  const meWall = wallState.racers.find((r) => !r.isBot && r.id === cat.customerId) ?? null
  const isDuel = isRefereed(game)
  const isDuelHost = isDuel && ((wallState.hostId && wallState.hostId === cat.customerId) || meWall?.lane === 0)
  const isParty = !isDuel
  const isMatchHost = Boolean(wallState.hostId && wallState.hostId === cat.customerId) || wallState.racers.filter((r) => !r.isBot).length <= 1
  const botKey = wallState.racers.filter((r) => r.isBot).map((r) => r.id).join(',')

  useEffect(() => {
    setConfirmQuit(false)
  }, [wallState.raceId, wallState.phase])

  useEffect(() => {
    if (!isDuelHost || !engineRef.current) return
    const ids = botKey ? botKey.split(',') : []
    botsRef.current = ids.length > 0 ? createBotDriver(game, ids) : null
  }, [botKey, game, isDuelHost])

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
    aimRef.current = null
    walkRef.current = 0
    smashRef.current = { move: 0, jumps: 0, attacks: 0, specials: 0 }
    buttonRef.current = { down: false, presses: 0, dir: -1 }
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
    if (game === 'wild') {
      const mine = (eng.snapshot().racers as { id: string; aim: number; power: number }[]).find((r) => r.id === cat.customerId)
      if (mine) setFirstAim({ angle: mine.aim, power: mine.power })
    }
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

      // Wild Paws: the same again, with an aim, a walking direction and a count of throws.
      if (game === 'wild' && eng && ws.phase === 'racing') {
        const cmd = { ...aimRef.current, walk: walkRef.current, shots: shotsRef.current }
        eng.input({ customerId: cat.customerId, ...cmd })
        if (!isDuelHost) {
          const last = lastSendRef.current
          const key = `${aimRef.current?.angle}|${aimRef.current?.power}|${cmd.walk}|${cmd.shots}`
          const gap = now - last.at
          if ((key !== last.key && gap >= 80) || gap >= (cmd.walk ? 300 : 1000)) {
            lastSendRef.current = { key, at: now }
            realtime.send('duel_input', { raceId: ws.raceId, customerId: cat.customerId, ...cmd })
          }
        }
      }

      // Cat Smash: move + jump/attack/special counters
      if (game === 'smash' && eng && ws.phase === 'racing') {
        const cmd = { ...smashRef.current }
        eng.input({ customerId: cat.customerId, ...cmd })
        if (!isDuelHost) {
          const last = lastSendRef.current
          const key = `${cmd.move}|${cmd.jumps}|${cmd.attacks}|${cmd.specials}`
          const gap = now - last.at
          if ((key !== last.key && gap >= 45) || gap >= (cmd.move !== 0 ? 300 : 1000)) {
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
            tanks: localSnap.tanks ?? null,
            micro: localSnap.micro ?? null,
            wild: localSnap.wild ?? null,
            smash: localSnap.smash ?? null,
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
              taps: r.taps,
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
        drawArcadeFrame(ctx, game, smoothSnap, tSec, { highlightId: cat.customerId, closeUp: onWallRef.current }) // Wild Paws: only the wall shows the distance, when it can
      }

      // 4) Refresh React HUD badges at ~10Hz (lightweight, zero re-render jank!)
      if (now - lastHudSync >= 100) {
        lastHudSync = now
        const racers = (renderSnap.racers as SyncedRacer[]) ?? []
        const mine = racers.find((r) => r.id === cat.customerId)
        const drink = renderSnap.drink as { name?: string } | null | undefined
        const arena = renderSnap.tanks as { state?: string; winnerLane?: number | null; guns?: number[][] } | null | undefined
        const micro = renderSnap.micro as { pause: number; point: number | 'draw' | null; goal: number; state?: { why?: number } } | null | undefined
        const roundOver = arena ? arena.state === 'over' : Boolean(micro && micro.pause > 0 && micro.point !== null)
        const teams = isTeamGame(game, racers.length)
        const why = game === 'pickleball' ? WHY_TEXT[micro?.state?.why ?? 0] ?? '' : ''
        const roundWinner = racers.find((r) => r.lane === (arena ? arena.winnerLane : micro?.point))
        const wild = renderSnap.wild as { stage: string; turn: number } | null | undefined
        const smash = renderSnap.smash as { cats?: number[][]; banner?: string | null } | null | undefined
        const smashRow = mine ? smash?.cats?.[mine.lane] : undefined
        // A walking button that gets disabled under the thumb never reports its release.
        if (wild?.stage !== 'aim' || wild.turn !== mine?.lane || mine?.stamina === 0) walkRef.current = 0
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
          remainingSec: Math.max(0, Math.ceil(remMs / 1000)),
          countdownNum: Math.max(1, Math.ceil(remMs / 1000)),
          p0Score: racers[0]?.score ?? 0,
          p1Score: racers[1]?.score ?? 0,
          cats: racers.length,
          goal: micro?.goal ?? 5,
          out: Boolean(mine?.out),
          myTurn: wild?.stage === 'aim' && wild.turn === mine?.lane,
          turnName: racers.find((r) => r.lane === wild?.turn)?.name ?? '',
          stamina: Math.round((mine?.stamina ?? 1) * 100),
          board: standings(game, racers, cat.customerId, { over: ws.phase === 'podium', turn: wild?.stage === 'aim' ? wild.turn : null }),
          gun: POWER_NAMES[arena?.guns?.[mine?.lane ?? -1]?.[1] ?? 0] ?? '',
          smashAir: smashRow ? smashRow[3] === 0 : false,
          smashItem: smashRow?.[8] ?? 0,
          smashStocks: smashRow?.[1] ?? mine?.hits ?? 3,
          banner: smash?.banner
            ? smash.banner
            : wild
              ? wildNews(renderSnap)?.text ?? null
              : roundOver
                ? teams && typeof micro?.point === 'number'
                  ? `${why} ${mine && micro.point % 2 === mine.lane % 2 ? 'Your team’s point!' : `Point to ${TEAM_NAMES[micro.point % 2]}`}`.trim()
                : roundWinner && why
                  ? `${why} ${roundWinner.id === cat.customerId ? 'Your point!' : `Point to ${roundWinner.name}`}`
                : roundWinner
                  ? roundWinner.id === cat.customerId
                    ? arena ? 'You win the round!' : 'Your point!'
                    : arena ? `${roundWinner.name} wins the round` : `Point to ${roundWinner.name}`
                  : arena ? 'Everyone’s dizzy!' : 'No point!'
                : null,
        })
      }

    }

    // One bad frame must never freeze the game: skip it and draw the next.
    let failed = false
    const safeLoop = (now: number) => {
      try {
        loop(now)
      } catch (err) {
        if (!failed) console.error('Arcade frame failed', err)
        failed = true
      }
      raf = requestAnimationFrame(safeLoop)
    }

    raf = requestAnimationFrame(safeLoop)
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

  function handleWalk(dir: -1 | 0 | 1) {
    if (dir !== 0 && (wallState.phase !== 'racing' || !hud.myTurn)) return
    if (dir !== 0) vibrate(8)
    walkRef.current = dir
  }

  function holdButton(down: boolean) {
    if (down === buttonRef.current.down || (down && wallState.phase !== 'racing')) return
    buttonRef.current = { down, presses: buttonRef.current.presses + Number(down), dir: -1 }
    setHeld(down)
    if (down) vibrate(10)
  }

  function steer(way: number | null) {
    if (way !== null && wallState.phase !== 'racing') return
    buttonRef.current = { down: way !== null, presses: buttonRef.current.presses + Number(way !== null), dir: way ?? buttonRef.current.dir }
    if (way !== null) vibrate(8)
  }

  function handleSmashAction(kind: 'jumps' | 'attacks' | 'specials') {
    if (wallState.phase !== 'racing' || hud.out) return
    vibrate(kind === 'jumps' ? 8 : 14)
    smashRef.current = { ...smashRef.current, [kind]: smashRef.current[kind] + 1 }
  }

  // Desktop keyboard bindings for Cat Smash playtesting
  useEffect(() => {
    if (game !== 'smash') return
    const down = new Set<string>()
    const syncDir = () => {
      const l = down.has('ArrowLeft') || down.has('KeyA')
      const r = down.has('ArrowRight') || down.has('KeyD')
      smashRef.current = { ...smashRef.current, move: l === r ? 0 : l ? -1 : 1 }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (wallStateRef.current.phase !== 'racing') return
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault()
      const first = !down.has(e.code)
      down.add(e.code)
      syncDir()
      if (first) {
        if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') smashRef.current = { ...smashRef.current, jumps: smashRef.current.jumps + 1 }
        if (e.code === 'KeyJ' || e.code === 'KeyZ' || e.code === 'KeyF') smashRef.current = { ...smashRef.current, attacks: smashRef.current.attacks + 1 }
        if (e.code === 'KeyK' || e.code === 'KeyX' || e.code === 'KeyE') smashRef.current = { ...smashRef.current, specials: smashRef.current.specials + 1 }
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      down.delete(e.code)
      syncDir()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [game])

  const oneButton = ONE_BUTTON_GAMES.find((g) => g.id === game)
  const isRacing = wallState.phase === 'racing'
  const isCountdown = wallState.phase === 'countdown'
  const isPodium = wallState.phase === 'podium'
  const myLane = meWall?.lane ?? 0

  // Left & right control slots adapt automatically between Portrait (bottom stacked) and Landscape (Switch-style side pads)!
  let leftControls: React.ReactNode = null
  let rightControls: React.ReactNode = null

  const inTeam = isTeamGame(game, hud.cats)
  if (game === 'derby' || game === 'tug') {
    const yellowTeam = game === 'tug' && myLane % 2 === 1
    leftControls = (
      <button
        type="button"
        className={`pg-btn ${yellowTeam ? 'pg-btn-amber' : 'pg-btn-primary'}${tapFlash ? ' is-pressed' : ''}`}
        disabled={!isRacing}
        onPointerDown={handleTap}
      >
        <span className="pg-btn-title">{game === 'tug' ? 'PULL!' : 'TAP!'}</span>
        <span className="pg-btn-sub">{game === 'tug' && hud.cats > 2 ? `${myLane % 2 ? 'Yellow' : 'Blue'} team · ` : ''}{tapCount} taps</span>
      </button>
    )
    rightControls = (
      <button
        type="button"
        className={`pg-btn ${yellowTeam ? 'pg-btn-white' : 'pg-btn-amber'}`}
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
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); handleHockeyDir(-1) }}
        onPointerUp={() => handleHockeyDir(0)}
        onPointerCancel={() => handleHockeyDir(0)}
        onLostPointerCapture={() => handleHockeyDir(0)}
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
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); handleHockeyDir(1) }}
        onPointerUp={() => handleHockeyDir(0)}
        onPointerCancel={() => handleHockeyDir(0)}
        onLostPointerCapture={() => handleHockeyDir(0)}
      >
        <span className="pg-btn-title">▼</span>
        <span className="pg-btn-sub">DOWN</span>
      </button>
    )
  }

  if (game === 'smash') {
    const itemIcon = SMASH_ITEM_ICONS[hud.smashItem] ?? ''
    const itemName = SMASH_ITEM_NAMES[hud.smashItem] ?? ''
    leftControls = (
      <SteerPad
        disabled={!isRacing || hud.out}
        label="Move left or right"
        onChange={(dir) => { smashRef.current = { ...smashRef.current, move: dir } }}
      />
    )
    rightControls = (
      <div className="pg-smash-actions">
        <button
          type="button"
          className="pg-btn pg-btn-primary pg-smash-jump"
          disabled={!isRacing || hud.out}
          onPointerDown={() => handleSmashAction('jumps')}
        >
          <span className="pg-btn-title">▲ JUMP</span>
          <span className="pg-btn-sub">Double jump</span>
        </button>
        <button
          type="button"
          className="pg-btn pg-btn-amber"
          disabled={!isRacing || hud.out}
          onPointerDown={() => handleSmashAction('attacks')}
        >
          <span className="pg-btn-title">{hud.smashItem === 2 ? '🔨 WHISK' : 'ATTACK'}</span>
          <span className="pg-btn-sub">Run + tap = Smash</span>
        </button>
        <button
          type="button"
          className="pg-btn pg-btn-pink"
          disabled={!isRacing || hud.out}
          onPointerDown={() => handleSmashAction('specials')}
        >
          <span className="pg-btn-title">{hud.smashItem === 1 ? `${itemIcon} BOMB` : hud.smashAir ? '🚀 UP-B' : '☕ SPECIAL'}</span>
          <span className="pg-btn-sub">{hud.smashItem === 1 ? itemName : hud.smashAir ? 'Recover!' : 'Hot Cup'}</span>
        </button>
      </div>
    )
  }

  if (game === 'tanks') {
    leftControls = <TankStick disabled={!isRacing} onChange={(v) => { stickRef.current = v }} />
    rightControls = (
      <button type="button" className="pg-btn pg-btn-amber" disabled={!isRacing || hud.out} onPointerDown={handleFire}>
        <span className="pg-btn-title">{hud.out ? 'Dizzy!' : 'Fire'}</span>
        <span className="pg-btn-sub">{hud.out ? 'Back next round' : hud.gun || 'Beans bounce, watch out'}</span>
      </button>
    )
  }

  if (game === 'wild') {
    leftControls = <AimPad disabled={!isRacing || hud.out} start={firstAim} onChange={(aim) => { aimRef.current = aim }} />
    rightControls = (
      <div className="pg-wild">
        <div className="pg-walk">
          {([[-1, '◀', 'Walk left'], [1, '▶', 'Walk right']] as const).map(([dir, arrow, label]) => (
            <button
              key={dir}
              type="button"
              className="pg-btn pg-btn-white"
              aria-label={label}
              disabled={!isRacing || !hud.myTurn || hud.stamina === 0}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); handleWalk(dir) }}
              onPointerUp={() => handleWalk(0)}
              onPointerCancel={() => handleWalk(0)}
              onLostPointerCapture={() => handleWalk(0)}
            >
              <span className="pg-btn-title">{arrow}</span>
            </button>
          ))}
        </div>
        <div className="pg-stamina" role="meter" aria-label="Stamina" aria-valuemin={0} aria-valuemax={100} aria-valuenow={hud.stamina}>
          <span style={{ width: `${hud.stamina}%` }} />
        </div>
        <button
          type="button"
          className={`pg-btn ${LANE_COLORS[myLane]?.button ?? 'pg-btn-primary'}`}
          disabled={!isRacing || !hud.myTurn}
          onPointerDown={handleFire}
        >
          <span className="pg-btn-title">{hud.out ? 'Knocked out' : hud.myTurn ? 'Throw!' : 'Wait'}</span>
          <span className="pg-btn-sub">
            {hud.out ? 'Watch the rest' : hud.myTurn ? `${hud.remainingSec}s left` : `${hud.turnName}’s turn. Line up your aim`}
          </span>
        </button>
      </div>
    )
  }

  if (oneButton) {
    leftControls = (
      <div className="pg-info-card">
        <strong>{inTeam ? `You are on the ${TEAM_NAMES[myLane % 2]!.toLowerCase()}` : `You are ${LANE_COLORS[myLane]?.name ?? 'blue'}`}</strong>
        <span>{oneButton.how}</span>
        <span>First to {hud.goal}</span>
      </div>
    )
    rightControls = game === 'longcats' ? <TurnPad disabled={!isRacing || hud.out} onTurn={steer} /> : (
      <button
        type="button"
        className={`pg-btn pg-btn-hold ${LANE_COLORS[inTeam ? myLane % 2 : myLane]?.button ?? 'pg-btn-primary'}${held ? ' is-pressed' : ''}`}
        disabled={!isRacing}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); holdButton(true) }}
        onPointerUp={() => holdButton(false)}
        onPointerCancel={() => holdButton(false)}
        onLostPointerCapture={() => holdButton(false)}
      >
        <span className="pg-btn-title">{oneButton.how.startsWith('Hold') ? 'Hold' : 'Tap'}</span>
      </button>
    )
  }

  const statBadge =
    oneButton && hud.cats > 2 && !inTeam
      ? `${hud.score} of ${hud.goal}`
      : game === 'hockey' || oneButton
      ? `${hud.p0Score} – ${hud.p1Score}`
      : game === 'tug'
        ? `${hud.progress}%`
        : game === 'derby'
          ? `${ordinal(hud.rank)} · ${hud.progress}%`
          : game === 'wild'
            ? `${hud.progress} health`
          : game === 'tanks'
            ? `${hud.score} of 3 wins`
          : game === 'smash'
            ? hud.out ? 'KO’d' : `${hud.smashStocks}★ · ${hud.progress}%`
            : `${ordinal(hud.rank)} · ${hud.score} pts`

  return (
    <div className={`pg-shell${isRacing || isCountdown ? ' is-live' : ''}${onWall ? ' is-on-wall' : ''}`} data-game={game}>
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
              : game === 'wild'
                ? hud.myTurn ? `Your turn, ${hud.remainingSec}s` : `${hud.turnName}’s turn`
                : `${hud.remainingSec}s`}
        </span>
        {onQuit ? (
          <button
            type="button"
            className="pg-pill pg-pill-quit"
            disabled={quitting}
            onClick={() => (isPodium ? onQuit() : setConfirmQuit((v) => !v))}
          >
            {quitting ? 'Quitting…' : isPodium ? '✕ Done' : '✕ Quit'}
          </button>
        ) : null}
      </div>

      {onQuit && confirmQuit && !isPodium ? (
        <div className="pg-quit-bar" role="group" aria-label={isMatchHost ? 'End this game?' : 'Leave this game?'}>
          <span>{isMatchHost ? 'End game for everyone?' : 'Leave this game?'}</span>
          <div className="pg-quit-actions">
            <button type="button" className="pg-pill pg-pill-quit" disabled={quitting} onClick={onQuit}>
              {quitting ? 'Quitting…' : isMatchHost ? 'End game' : 'Leave'}
            </button>
            <button type="button" className="pg-pill pg-pill-ink" onClick={() => setConfirmQuit(false)}>
              Keep playing
            </button>
          </div>
        </div>
      ) : null}

      {hud.board.length > 1 ? (
        <ol className={`pg-board${isPodium ? ' is-over' : ''}`} aria-label={isPodium ? 'Final standings' : 'Standings'}>
          {hud.board.map((x) => (
            <li key={x.key} className={`${x.me ? 'is-me' : ''}${x.out ? ' is-out' : ''}${x.turn ? ' is-turn' : ''}`}>
              {x.place !== null ? <b className="pg-place">{x.place}</b> : x.lane !== null ? <i className={`pg-lane is-${x.lane % 4}`} aria-hidden="true" /> : null}
              <span>{x.name}</span>
              <strong>{x.value}</strong>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="pg-console">
        <div ref={leftPadRef} className="pg-side pg-side-left">{leftControls}</div>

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

        <div ref={rightPadRef} className="pg-side pg-side-right">{rightControls}</div>
      </div>

      <div className="pg-mirror-note">
        <span>
          {onWall
            ? game === 'wild' ? 'Look at the big screen to judge the distance' : 'Everyone can watch this match on the Kennko Wall'
            : wallTitle ? `${wallTitle} has the wall, so this match is on your phones` : 'This match is on your phones'}
        </span>
        {onShow && isMatchHost && !isPodium && (onWall || !wallTitle) ? (
          <button type="button" className="table-btn" onClick={onShow}>{onWall ? 'Take off the wall' : 'Show on wall'}</button>
        ) : null}
      </div>
    </div>
  )
}
