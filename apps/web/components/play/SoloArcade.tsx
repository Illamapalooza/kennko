'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { drawFatCat } from '@kennko/cats/pixel'
import type { CatLook } from '@kennko/core'

export type SoloGameId = 'hop' | 'rush' | 'pour'

type SoloReward = {
  arcadePointsEarned: number
  pointsAwarded: number
  todayPointsEarned: number
  soloArcadePointsToday?: number
  soloDailyArcadeCap?: number
  derbyWins: number
  unlockedScarfNow: boolean
}

const HOP_MAX_SECONDS = 45
const RUSH_SECONDS = 30
const POUR_ROUND_SECONDS = 12

type SoloArcadeProps = {
  cat: { customerId: string; name: string; look: CatLook }
  theme?: string
  onReward?: (reward: SoloReward) => void
}

const RUSH_TICKETS = [
  { name: 'Spanish Latte', base: 'espresso', finish: 'milk' },
  { name: 'Iced Matcha', base: 'matcha', finish: 'ice' },
  { name: 'Choco Cloud', base: 'choco', finish: 'foam' },
  { name: 'Matcha Foam', base: 'matcha', finish: 'foam' },
  { name: 'Iced Americano', base: 'espresso', finish: 'ice' },
  { name: 'Creamy Choco', base: 'choco', finish: 'milk' },
] as const

const POUR_ROUNDS = [
  { name: 'Spanish Latte', color: '#c98b54', min: 64, max: 78 },
  { name: 'Strawberry Matcha', color: '#4fa85b', min: 56, max: 70 },
  { name: 'Signature Choco', color: '#5c341d', min: 68, max: 82 },
] as const

const SOLO_GAMES: { id: SoloGameId; icon: string; title: string; desc: string }[] = [
  { id: 'hop', icon: '⚡', title: 'Espresso Hop', desc: 'One-tap jump over cafe obstacles' },
  { id: 'rush', icon: '🧾', title: 'Barista Rush', desc: 'Build drink tickets fast for combos' },
  { id: 'pour', icon: '🥛', title: 'Solo Pour', desc: '3-round precision pour time trial' },
]

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function SoloArcade({ cat, theme = 'doomsday', onReward }: SoloArcadeProps) {
  const doom = theme === 'doomsday'
  const [game, setGame] = useState<SoloGameId>('hop')
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState<{
    score: number
    label: string
    won: boolean
    arcadePointsEarned?: number
    soloArcadePointsToday?: number
    soloDailyArcadeCap?: number
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Stable refs so parent re-renders (e.g. Wall realtime broadcasts) never restart active game loops/timers.
  const onRewardRef = useRef(onReward)
  onRewardRef.current = onReward
  const catLookRef = useRef(cat.look)
  catLookRef.current = cat.look
  const runTokenRef = useRef(0)

  // Espresso Hop state
  const hopCanvasRef = useRef<HTMLCanvasElement>(null)
  const hopStateRef = useRef({
    y: 0,
    vy: 0,
    jumps: 0,
    speed: 95,
    score: 0,
    startedAt: 0,
    endsAt: 0,
    finished: false,
    obstacles: [] as { x: number; w: number; h: number; kind: number }[],
    spawnIn: 0.9,
  })
  const [hopScore, setHopScore] = useState(0)
  const [hopSec, setHopSec] = useState(HOP_MAX_SECONDS)

  // Barista Rush state
  const [rushSec, setRushSec] = useState(RUSH_SECONDS)
  const [rushScore, setRushScore] = useState(0)
  const [rushCombo, setRushCombo] = useState(0)
  const [rushTicket, setRushTicket] = useState<(typeof RUSH_TICKETS)[number]>(RUSH_TICKETS[0])
  const [rushStep, setRushStep] = useState<'base' | 'finish'>('base')
  const [rushFeedback, setRushFeedback] = useState<string | null>(null)
  const rushMetaRef = useRef({ startedAt: 0, endsAt: 0, taps: 0, score: 0, finished: false })

  // Solo Pour state
  const [pourRound, setPourRound] = useState(0)
  const [pourSec, setPourSec] = useState(POUR_ROUND_SECONDS)
  const [pourFill, setPourFill] = useState(0)
  const [pouring, setPouring] = useState(false)
  const [pourScore, setPourScore] = useState(0)
  const [pourMsg, setPourMsg] = useState<string | null>(null)
  const pourMetaRef = useRef({
    startedAt: 0,
    roundEndsAt: 0,
    round: 0,
    taps: 0,
    score: 0,
    fill: 0,
    pouring: false,
    finished: false,
  })

  const submitSoloResult = useCallback(
    async (gameId: SoloGameId, score: number, won: boolean, startedAt: number, taps: number, token: number) => {
      setSubmitting(true)
      const endedAt = Date.now()
      const elapsed = Math.max(5000, Math.min(60_000, endedAt - startedAt))
      try {
        const res = await fetch('/api/derby/races', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            raceId: randomId(),
            game: gameId,
            mode: 'solo',
            startedAt: new Date(endedAt - elapsed).toISOString(),
            endedAt: new Date(endedAt).toISOString(),
            totalRacers: 1,
            winnerName: cat.name,
            winnerTimeMs: elapsed,
            winnerCustomerId: won ? cat.customerId : null,
            entries: [
              {
                customerId: cat.customerId,
                rank: won ? 1 : 2,
                finishTimeMs: elapsed,
                tapCount: Math.max(0, Math.min(300, Math.round(taps))),
                usedBoost: false,
              },
            ],
          }),
        })
        if (res.ok) {
          const data = (await res.json()) as { rewards?: (SoloReward & { customerId: string })[] }
          const mine = data.rewards?.find((r) => r.customerId === cat.customerId)
          if (mine) {
            onRewardRef.current?.(mine)
            if (runTokenRef.current === token) {
              setFinished((prev) =>
                prev
                  ? {
                      ...prev,
                      arcadePointsEarned: mine.arcadePointsEarned,
                      soloArcadePointsToday: mine.soloArcadePointsToday,
                      soloDailyArcadeCap: mine.soloDailyArcadeCap,
                    }
                  : prev,
              )
            }
          }
        }
      } catch {
        /* best effort */
      } finally {
        if (runTokenRef.current === token) setSubmitting(false)
      }
      void score
    },
    [cat.customerId, cat.name],
  )

  // ---------- 1) Espresso Hop Loop ----------
  function startHop() {
    runTokenRef.current += 1
    const startedAt = Date.now()
    hopStateRef.current = {
      y: 0,
      vy: 0,
      jumps: 0,
      speed: 98,
      score: 0,
      startedAt,
      endsAt: startedAt + HOP_MAX_SECONDS * 1000,
      finished: false,
      obstacles: [],
      spawnIn: 0.7,
    }
    setHopScore(0)
    setHopSec(HOP_MAX_SECONDS)
    setFinished(null)
    setRunning(true)
  }

  function jumpHop() {
    if (!running || game !== 'hop' || hopStateRef.current.finished) return
    const s = hopStateRef.current
    if (s.y <= 1) {
      s.vy = 215
      s.jumps += 1
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10)
    }
  }

  useEffect(() => {
    if (!running || game !== 'hop') return
    const token = runTokenRef.current
    let raf = 0
    let last = performance.now()
    let lastShownSec = HOP_MAX_SECONDS
    const W = 288
    const H = 132
    const GROUND = 106

    const loop = (now: number) => {
      const s = hopStateRef.current
      if (s.finished || runTokenRef.current !== token) return

      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const wallNow = Date.now()
      const remainingMs = Math.max(0, s.endsAt - wallNow)
      const secLeft = Math.ceil(remainingMs / 1000)
      if (secLeft !== lastShownSec) {
        lastShownSec = secLeft
        setHopSec(secLeft)
      }

      s.speed = Math.min(185, s.speed + dt * 4.5)
      s.score += dt * 25
      s.vy -= 560 * dt
      s.y = Math.max(0, s.y + s.vy * dt)
      if (s.y === 0) s.vy = 0

      s.spawnIn -= dt
      if (s.spawnIn <= 0) {
        s.obstacles.push({
          x: W + 10,
          w: 10 + Math.floor(Math.random() * 6),
          h: 11 + Math.floor(Math.random() * 8),
          kind: Math.floor(Math.random() * 3),
        })
        s.spawnIn = Math.max(0.68, 1.35 - (s.speed - 95) / 180) + Math.random() * 0.45
      }
      for (let i = s.obstacles.length - 1; i >= 0; i--) {
        s.obstacles[i]!.x -= s.speed * dt
        if (s.obstacles[i]!.x < -20) s.obstacles.splice(i, 1)
      }

      // Collision check (cat hitbox at x=32..44, y=GROUND-s.y-14..GROUND-s.y)
      const catL = 33
      const catR = 43
      const catBot = GROUND - s.y
      let hit = false
      for (const ob of s.obstacles) {
        if (catR > ob.x + 2 && catL < ob.x + ob.w - 2 && catBot > GROUND - ob.h + 2) {
          hit = true
          break
        }
      }

      const canvas = hopCanvasRef.current
      const ctx = canvas?.getContext('2d')
      if (ctx) {
        const tSec = now / 1000
        const scrollWall = Math.floor(s.score * 0.9)
        const scrollFloor = Math.floor(s.score * 2.4)
        ctx.imageSmoothingEnabled = false

        // Cozy scrolling Kennko Cafe wall backdrop (brick upper + warm cream wainscot + windows & pendant lamps)
        ctx.fillStyle = doom ? '#10281e' : '#8f4a32'
        ctx.fillRect(0, 0, W, 56)
        ctx.fillStyle = doom ? '#0a1c15' : '#6c3320'
        for (let by = 0; by < 56; by += 6) {
          ctx.fillRect(0, by, W, 1)
          const off = (Math.floor(by / 6) % 2) * 7
          for (let bx = -((scrollWall + off) % 14); bx < W; bx += 14) ctx.fillRect(bx, by, 1, 6)
        }
        // Cream tile lower wall + oak wainscoting rail
        ctx.fillStyle = doom ? '#0d2219' : '#f7f0e4'
        ctx.fillRect(0, 56, W, GROUND - 56)
        ctx.fillStyle = doom ? '#1f4d36' : '#c78c52'
        ctx.fillRect(0, 54, W, 4)
        ctx.fillStyle = '#1a2340'
        ctx.fillRect(0, 53, W, 1)
        ctx.fillRect(0, 58, W, 1)

        // Scrolling cafe windows & hanging pendant lamps
        for (let wx = -(scrollWall % 96) + 20; wx < W + 40; wx += 96) {
          // Window looking out to bright sky (or emerald rift night in Doomsday)
          ctx.fillStyle = '#1a2340'
          ctx.fillRect(wx, 14, 30, 32)
          ctx.fillStyle = doom ? '#061a12' : '#bfe3ff'
          ctx.fillRect(wx + 2, 16, 26, 28)
          ctx.fillStyle = doom ? '#22c55e' : '#ffffff'
          ctx.fillRect(wx + 5, 22, 9, 3)
          ctx.fillRect(wx + 16, 28, 8, 2)
          ctx.fillStyle = '#1a2340'
          ctx.fillRect(wx + 14, 16, 2, 28)
          ctx.fillRect(wx + 2, 29, 26, 2)
          // Pendant lamp between windows
          const lx = wx + 58
          ctx.fillStyle = '#1a2340'
          ctx.fillRect(lx, 0, 1, 10)
          ctx.fillRect(lx - 4, 10, 9, 4)
          ctx.fillStyle = doom ? '#16a34a' : '#b37943'
          ctx.fillRect(lx - 3, 11, 7, 2)
          ctx.fillStyle = doom ? '#86efac' : '#fff1b8'
          ctx.fillRect(lx - 1, 13, 3, 2)
        }

        // Scrolling checkered Kennko cafe floor + electric-blue baseboard strip
        ctx.fillStyle = '#1a2340'
        ctx.fillRect(0, GROUND, W, 2)
        for (let fy = GROUND + 2; fy < H - 8; fy += 8) {
          const rowIdx = Math.floor((fy - GROUND - 2) / 8)
          for (let fx = -(scrollFloor % 24); fx < W + 24; fx += 12) {
            const tileIdx = Math.floor((fx + scrollFloor) / 12)
            ctx.fillStyle = doom
              ? ((tileIdx + rowIdx) % 2 === 0 ? '#183326' : '#11241b')
              : ((tileIdx + rowIdx) % 2 === 0 ? '#e7d8c3' : '#f5ecdf')
            ctx.fillRect(fx, fy, 12, 8)
          }
        }
        ctx.fillStyle = doom ? '#116638' : '#0055ff'
        ctx.fillRect(0, H - 8, W, 8)
        ctx.fillStyle = doom ? '#4ade80' : '#ffb830'
        ctx.fillRect(0, H - 8, W, 2)

        // Obstacles (glowing green Doomsday rifts vs pixel-art Kennko cups & pastry boxes)
        for (const ob of s.obstacles) {
          const ox = Math.round(ob.x)
          const oy = GROUND - ob.h
          if (doom) {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.35)'
            ctx.fillRect(ox - 2, oy - 2, ob.w + 4, ob.h + 2)
            ctx.fillStyle = '#16a34a'
            ctx.fillRect(ox, oy, ob.w, ob.h)
            ctx.fillStyle = '#dcfce7'
            ctx.fillRect(ox + 2, oy + 2, Math.max(2, ob.w - 4), Math.max(2, ob.h - 4))
          } else if (ob.kind === 0) {
            // Oak pastry crate
            ctx.fillStyle = '#1a2340'
            ctx.fillRect(ox, oy, ob.w, ob.h)
            ctx.fillStyle = '#c78c52'
            ctx.fillRect(ox + 1, oy + 1, ob.w - 2, ob.h - 2)
            ctx.fillStyle = '#e3b278'
            ctx.fillRect(ox + 2, oy + 2, ob.w - 4, 2)
            ctx.fillStyle = '#ffb830'
            ctx.fillRect(ox + 2, oy + Math.floor(ob.h / 2), ob.w - 4, 2)
          } else {
            // Oversized Kennko iced coffee cup with lid & blue sleeve
            ctx.fillStyle = '#1a2340'
            ctx.fillRect(ox - 1, oy, ob.w + 2, 3)
            ctx.fillRect(ox, oy + 2, ob.w, ob.h - 2)
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(ox, oy + 1, ob.w, 1)
            ctx.fillRect(ox + 1, oy + 3, ob.w - 2, ob.h - 4)
            ctx.fillStyle = '#0055ff'
            ctx.fillRect(ox + 1, oy + 5, ob.w - 2, Math.max(3, Math.floor(ob.h / 3)))
          }
        }

        // Ground shadow shrinking smoothly as the Fat Cat hops!
        const shW = Math.max(6, Math.round(14 - s.y * 0.14))
        ctx.fillStyle = 'rgba(26, 35, 64, 0.22)'
        ctx.fillRect(Math.round(38 - shW / 2), GROUND - 1, shW, 2)

        drawFatCat(ctx, 38, Math.round(GROUND - s.y), catLookRef.current, {
          state: s.y > 2 ? 'happy' : 'walk',
          t: tSec * 1.6,
          seed: 3,
          flip: false,
        })
      }

      const rounded = Math.floor(s.score)
      setHopScore(rounded)

      const timeUp = remainingMs <= 0
      if (hit || timeUp) {
        s.finished = true
        setRunning(false)
        setHopSec(timeUp ? 0 : secLeft)
        const won = timeUp || rounded >= 250
        setFinished({
          score: rounded,
          label: timeUp
            ? `Course cleared! Survived all ${HOP_MAX_SECONDS}s!`
            : won
              ? 'Great run! Target 250+ cleared!'
              : 'Crash! Reach 250 pts to win.',
          won,
        })
        void submitSoloResult('hop', rounded, won, s.startedAt, s.jumps * 2, token)
        return
      }
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [running, game, doom, submitSoloResult])

  // ---------- 2) Barista Rush Loop ----------
  function startRush() {
    runTokenRef.current += 1
    const startedAt = Date.now()
    rushMetaRef.current = {
      startedAt,
      endsAt: startedAt + RUSH_SECONDS * 1000,
      taps: 0,
      score: 0,
      finished: false,
    }
    setRushSec(RUSH_SECONDS)
    setRushScore(0)
    setRushCombo(0)
    setRushTicket(RUSH_TICKETS[Math.floor(Math.random() * RUSH_TICKETS.length)]!)
    setRushStep('base')
    setRushFeedback(null)
    setFinished(null)
    setRunning(true)
  }

  useEffect(() => {
    if (!running || game !== 'rush') return
    const token = runTokenRef.current
    let lastShownSec = RUSH_SECONDS

    const tick = () => {
      const m = rushMetaRef.current
      if (m.finished || runTokenRef.current !== token) return
      const remainingMs = Math.max(0, m.endsAt - Date.now())
      const secLeft = Math.ceil(remainingMs / 1000)
      if (secLeft !== lastShownSec) {
        lastShownSec = secLeft
        setRushSec(secLeft)
      }
      if (remainingMs <= 0) {
        m.finished = true
        clearInterval(timer)
        setRushSec(0)
        setRunning(false)
        const finalScore = m.score
        const won = finalScore >= 400
        setFinished({
          score: finalScore,
          label: won ? 'Shift crushed! (400+ pts)' : 'Shift over! Reach 400 pts to win.',
          won,
        })
        void submitSoloResult('rush', finalScore, won, m.startedAt, m.taps, token)
      }
    }

    const timer = setInterval(tick, 100)
    tick()
    return () => clearInterval(timer)
  }, [running, game, submitSoloResult])

  function tapRush(choice: string) {
    if (!running || game !== 'rush' || rushMetaRef.current.finished) return
    rushMetaRef.current.taps += 1
    if (rushStep === 'base') {
      if (choice === rushTicket.base) {
        setRushStep('finish')
        setRushFeedback('Base ready! Now finish it →')
      } else {
        setRushCombo(0)
        setRushFeedback('Wrong base!')
      }
    } else {
      if (choice === rushTicket.finish) {
        const nextCombo = rushCombo + 1
        const pts = 100 + Math.min(100, (nextCombo - 1) * 20)
        rushMetaRef.current.score += pts
        setRushCombo(nextCombo)
        setRushScore(rushMetaRef.current.score)
        setRushFeedback(`+${pts} pts! (${nextCombo}x streak)`)
        setRushTicket(RUSH_TICKETS[Math.floor(Math.random() * RUSH_TICKETS.length)]!)
        setRushStep('base')
      } else {
        setRushCombo(0)
        setRushFeedback('Wrong finish!')
      }
    }
  }

  // ---------- 3) Solo Pour Loop ----------
  function startPour() {
    runTokenRef.current += 1
    const startedAt = Date.now()
    pourMetaRef.current = {
      startedAt,
      roundEndsAt: startedAt + POUR_ROUND_SECONDS * 1000,
      round: 0,
      taps: 0,
      score: 0,
      fill: 0,
      pouring: false,
      finished: false,
    }
    setPourRound(0)
    setPourSec(POUR_ROUND_SECONDS)
    setPourFill(0)
    setPouring(false)
    setPourScore(0)
    setPourMsg('Hold to pour into the green zone!')
    setFinished(null)
    setRunning(true)
  }

  const finishPourRound = useCallback(
    (reason: 'release' | 'overflow' | 'timeout') => {
      const m = pourMetaRef.current
      if (m.finished) return
      if (reason === 'release' && !m.pouring) return

      const token = runTokenRef.current
      m.pouring = false
      setPouring(false)

      const drink = POUR_ROUNDS[m.round] ?? POUR_ROUNDS[0]
      const f = m.fill
      if (f >= 5) m.taps += 3

      let pts = 0
      let msg = 'TIME UP! +0'
      if (reason === 'overflow' || f > 96) {
        pts = 0
        msg = 'OVERFLOW! +0'
      } else if (reason === 'timeout' && f < 5) {
        pts = 0
        msg = 'TIME UP! +0'
      } else if (f >= drink.min && f <= drink.max) {
        pts = 100
        msg = 'PERFECT! +100'
      } else if (Math.abs(f - (drink.min + drink.max) / 2) <= 14) {
        pts = 60
        msg = 'GREAT! +60'
      } else {
        pts = 20
        msg = 'SHORT +20'
      }

      m.score += pts
      setPourScore(m.score)
      setPourMsg(msg)

      if (m.round + 1 >= POUR_ROUNDS.length) {
        m.finished = true
        setRunning(false)
        const total = m.score
        const won = total >= 200
        setFinished({
          score: total,
          label: won ? 'Master barista! (200+ pts)' : 'Good try! Score 200+ to win.',
          won,
        })
        void submitSoloResult('pour', total, won, m.startedAt, m.taps, token)
      } else {
        m.round += 1
        m.fill = 0
        m.roundEndsAt = Date.now() + POUR_ROUND_SECONDS * 1000
        setPourFill(0)
        setPourRound(m.round)
        setPourSec(POUR_ROUND_SECONDS)
      }
    },
    [submitSoloResult],
  )

  useEffect(() => {
    if (!running || game !== 'pour') return
    const token = runTokenRef.current
    let raf = 0
    let last = performance.now()
    let lastShownSec = POUR_ROUND_SECONDS

    const step = (now: number) => {
      const m = pourMetaRef.current
      if (m.finished || runTokenRef.current !== token) return

      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now

      const remainingMs = Math.max(0, m.roundEndsAt - Date.now())
      const secLeft = Math.ceil(remainingMs / 1000)
      if (secLeft !== lastShownSec) {
        lastShownSec = secLeft
        setPourSec(secLeft)
      }

      if (m.pouring) {
        m.fill = Math.min(100, m.fill + dt * 52)
        setPourFill(Math.round(m.fill))
        if (m.fill >= 100) {
          finishPourRound('overflow')
          if (m.finished) return
          lastShownSec = POUR_ROUND_SECONDS
        }
      }

      if (remainingMs <= 0 && !m.finished) {
        finishPourRound('timeout')
        if (m.finished) return
        lastShownSec = POUR_ROUND_SECONDS
      }

      raf = requestAnimationFrame(step)
    }

    const onGlobalRelease = () => finishPourRound('release')
    window.addEventListener('pointerup', onGlobalRelease)
    window.addEventListener('pointercancel', onGlobalRelease)
    window.addEventListener('blur', onGlobalRelease)

    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointerup', onGlobalRelease)
      window.removeEventListener('pointercancel', onGlobalRelease)
      window.removeEventListener('blur', onGlobalRelease)
    }
  }, [running, game, finishPourRound])

  const handlePourRelease = () => {
    finishPourRound('release')
  }

  const activePourDrink = POUR_ROUNDS[pourRound] ?? POUR_ROUNDS[0]

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {SOLO_GAMES.map((g) => {
          const active = game === g.id
          return (
            <button
              key={g.id}
              type="button"
              disabled={running}
              aria-pressed={active}
              onClick={() => {
                setGame(g.id)
                setFinished(null)
              }}
              style={{
                border: active ? `2px solid ${doom ? '#16a34a' : '#0055FF'}` : '2px solid #dbe4ff',
                background: active ? (doom ? '#ecfdf5' : '#eef4ff') : '#ffffff',
                color: '#0f172a',
                borderRadius: 14,
                padding: '10px 8px',
                textAlign: 'center',
                cursor: running ? 'not-allowed' : 'pointer',
                display: 'grid',
                gap: 4,
              }}
            >
              <span style={{ fontSize: '1.3rem', lineHeight: 1 }}>{g.icon}</span>
              <strong style={{ fontSize: '0.84rem' }}>{g.title}</strong>
              <span style={{ fontSize: '0.68rem', opacity: 0.72, lineHeight: 1.2 }}>{g.desc}</span>
            </button>
          )
        })}
      </div>

      {game === 'hop' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem' }}>
            <span>Espresso Hop {running ? `· ⏱ ${hopSec}s` : doom ? '· Doomsday Rifts' : ''}</span>
            <span>Score: {hopScore}</span>
          </div>
          <canvas
            ref={hopCanvasRef}
            width={288}
            height={132}
            onPointerDown={jumpHop}
            style={{
              width: '100%',
              aspectRatio: '288 / 132',
              borderRadius: 14,
              border: '3px solid #0d1b3d',
              imageRendering: 'pixelated',
              background: doom ? '#091b14' : '#fff5f0',
              touchAction: 'manipulation',
            }}
          />
          <button
            type="button"
            className="play-pad"
            onPointerDown={running ? jumpHop : undefined}
            onClick={!running ? startHop : undefined}
          >
            <span className="play-pad-title">{running ? 'JUMP!' : finished ? 'Play Again' : 'Start Solo Hop'}</span>
            <span className="play-pad-sub">
              {running ? 'Tap anywhere to leap over obstacles' : 'Instant solo game · no wall queue needed'}
            </span>
          </button>
        </div>
      ) : null}

      {game === 'rush' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem' }}>
            <span>⏱ {rushSec}s · Streak {rushCombo}x</span>
            <span>Score: {rushScore}</span>
          </div>
          {running ? (
            <>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 14,
                  border: '3px solid #0d1b3d',
                  background: doom ? '#0b3d26' : '#0055ff',
                  color: '#fff',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.78rem', opacity: 0.85, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {rushStep === 'base' ? 'Step 1 · Pick Base' : 'Step 2 · Add Finish'}
                </div>
                <strong style={{ fontSize: '1.25rem' }}>{rushTicket.name}</strong>
                {rushFeedback ? <div style={{ fontSize: '0.82rem', marginTop: 4, color: '#f5c451' }}>{rushFeedback}</div> : null}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {(rushStep === 'base'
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
                ).map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => tapRush(btn.id)}
                    style={{
                      minHeight: 62,
                      borderRadius: 14,
                      border: '3px solid #0d1b3d',
                      background: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                    }}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button type="button" className="play-pad" onClick={startRush}>
              <span className="play-pad-title">{finished ? 'Play Again' : 'Start Barista Rush'}</span>
              <span className="play-pad-sub">30s solo shift · match drink bases &amp; finishes</span>
            </button>
          )}
        </div>
      ) : null}

      {game === 'pour' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem' }}>
            <span>
              Round {Math.min(POUR_ROUNDS.length, pourRound + 1)}/{POUR_ROUNDS.length} · {activePourDrink.name}
              {running ? ` · ⏱ ${pourSec}s` : ''}
            </span>
            <span>Score: {pourScore}</span>
          </div>
          {running ? (
            <>
              <div
                style={{
                  position: 'relative',
                  height: 36,
                  borderRadius: 999,
                  border: '3px solid #0d1b3d',
                  background: '#eef4ff',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: `${activePourDrink.min}%`,
                    width: `${activePourDrink.max - activePourDrink.min}%`,
                    top: 0,
                    bottom: 0,
                    background: 'rgba(34, 197, 94, 0.35)',
                    borderLeft: '2px solid #16a34a',
                    borderRight: '2px solid #16a34a',
                  }}
                />
                <div
                  style={{
                    width: `${pourFill}%`,
                    height: '100%',
                    background: activePourDrink.color,
                  }}
                />
              </div>
              {pourMsg ? <p style={{ margin: 0, textAlign: 'center', fontWeight: 800 }}>{pourMsg}</p> : null}
              <button
                type="button"
                className={`play-pad${pouring ? ' is-pressed' : ''}`}
                style={{
                  touchAction: 'none',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                }}
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.preventDefault()
                  if (pourMetaRef.current.finished) return
                  pourMetaRef.current.pouring = true
                  setPouring(true)
                }}
                onPointerUp={handlePourRelease}
                onPointerLeave={handlePourRelease}
                onPointerCancel={handlePourRelease}
              >
                <span className="play-pad-title">{pouring ? 'POURING…' : 'HOLD TO POUR'}</span>
                <span className="play-pad-sub">Release inside the green zone!</span>
              </button>
            </>
          ) : (
            <button type="button" className="play-pad" onClick={startPour}>
              <span className="play-pad-title">{finished ? 'Play Again' : 'Start Solo Pour'}</span>
              <span className="play-pad-sub">3 precision pours · earn solo arcade points</span>
            </button>
          )}
        </div>
      ) : null}

      {finished ? (
        <div className="play-banner" role="status">
          <strong>{finished.score} pts</strong> · {finished.label}{' '}
          {submitting
            ? '(Saving…)'
            : typeof finished.arcadePointsEarned === 'number'
              ? finished.arcadePointsEarned > 0
                ? `· +${finished.arcadePointsEarned} arcade pts${
                    typeof finished.soloArcadePointsToday === 'number' && typeof finished.soloDailyArcadeCap === 'number'
                      ? ` (${finished.soloArcadePointsToday}/${finished.soloDailyArcadeCap} solo today)`
                      : ''
                  }`
                : typeof finished.soloArcadePointsToday === 'number' &&
                    typeof finished.soloDailyArcadeCap === 'number' &&
                    finished.soloArcadePointsToday >= finished.soloDailyArcadeCap
                  ? `· Daily solo cap reached (${finished.soloArcadePointsToday}/${finished.soloDailyArcadeCap})`
                  : '· +0 arcade pts'
              : ''}
        </div>
      ) : null}
    </div>
  )
}
