'use client'

import { useEffect, useRef, useState } from 'react'
import { drawCat, BLUE, AMBER, INK } from '@/lib/cafe/scene/cats.mjs'
import type { CafeThemeId } from '@kennko/core'

type DemoRacer = {
  id: string
  name: string
  look: { coat: string; hat?: string; face?: string; neck?: string; held?: string }
  progress: number
  speed: number
  boostMs: number
  boostUsedAt: number
  finishedAt: number | null
}

type DerbyPhase = 'countdown' | 'racing' | 'podium'

const W = 288
const H = 152
const TRACK_TOP = 38
const LANE_H = 24
const START_X = 28
const FINISH_X = 256

const CLASSIC_RACERS = [
  { id: 'r1', name: 'Mochi', look: { coat: 'ginger', neck: 'checkered-scarf' } },
  { id: 'r2', name: 'Biko', look: { coat: 'tuxedo', hat: 'beanie' } },
  { id: 'r3', name: 'Yuzu', look: { coat: 'calico', hat: 'flower-crown' } },
  { id: 'r4', name: 'Nori', look: { coat: 'cream', face: 'round-glasses', neck: 'bow-tie' } },
]

const DOOMSDAY_RACERS = [
  { id: 'r1', name: 'Iron Cat', look: { coat: 'ginger', hat: 'iron-helm' } },
  { id: 'r2', name: 'Spidey', look: { coat: 'tabby', face: 'spidey-mask' } },
  { id: 'r3', name: 'Wolverine', look: { coat: 'tuxedo', hat: 'wolverine-mask', held: 'wolverine-claws' } },
  { id: 'r4', name: 'Doctor Doom', look: { coat: 'black', hat: 'doom-hood', face: 'doom-mask', neck: 'doom-cloak' } },
]

export function DerbySimOverlay({
  theme,
  onDone,
}: {
  theme: CafeThemeId
  onDone: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [phase, setPhase] = useState<DerbyPhase>('countdown')
  const [countdownNum, setCountdownNum] = useState(3)
  const [standings, setStandings] = useState<Array<{ id: string; name: string; rank: number }>>([])
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingEnabled = false

    const isDoom = theme === 'doomsday'
    const base = isDoom ? DOOMSDAY_RACERS : CLASSIC_RACERS
    const racers: DemoRacer[] = base.map((r, i) => ({
      ...r,
      progress: 0,
      speed: 0,
      boostMs: 0,
      boostUsedAt: 2200 + i * 1100 + Math.random() * 900,
      finishedAt: null,
    }))

    const confetti: Array<{ x: number; y: number; vx: number; vy: number; color: string }> = []
    const confettiColors = isDoom
      ? ['#22c55e', '#4ade80', '#f5c451', '#ffffff', '#15803d']
      : [BLUE, AMBER, '#ffffff', '#ff6f91', '#3fae5a']

    let localPhase: DerbyPhase = 'countdown'
    let elapsed = 0
    let raceElapsed = 0
    let podiumElapsed = 0
    let last = performance.now()
    let raf = 0
    let lastCount = 3

    const spawnConfetti = () => {
      confetti.length = 0
      for (let i = 0; i < 42; i++) {
        confetti.push({
          x: Math.random() * W,
          y: -Math.random() * 40,
          vx: (Math.random() - 0.5) * 28,
          vy: 28 + Math.random() * 42,
          color: confettiColors[i % confettiColors.length],
        })
      }
    }

    const sortedRacers = () =>
      [...racers].sort((a, b) => {
        if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt
        if (a.finishedAt !== null) return -1
        if (b.finishedAt !== null) return 1
        return b.progress - a.progress
      })

    const draw = (tSec: number, dtSec: number) => {
      // Sky / grandstand backdrop
      ctx.fillStyle = isDoom ? '#071710' : '#dbeafe'
      ctx.fillRect(0, 0, W, TRACK_TOP)
      ctx.fillStyle = isDoom ? '#0e2d1e' : '#bfdbfe'
      ctx.fillRect(0, 16, W, TRACK_TOP - 16)

      // Grandstand bunting flags
      const flagColors = isDoom ? ['#16a34a', '#f5c451', '#4ade80'] : [BLUE, AMBER, '#ffffff']
      for (let fx = 6; fx < W - 6; fx += 14) {
        ctx.fillStyle = flagColors[Math.floor(fx / 14) % flagColors.length]
        ctx.fillRect(fx, 10 + (Math.floor(tSec * 3 + fx) % 2), 8, 4)
      }

      // Track rails
      ctx.fillStyle = isDoom ? '#22c55e' : INK
      ctx.fillRect(0, TRACK_TOP - 2, W, 2)
      ctx.fillRect(0, TRACK_TOP + LANE_H * 4, W, 2)

      // Lanes
      for (let i = 0; i < 4; i++) {
        const y = TRACK_TOP + i * LANE_H
        ctx.fillStyle = isDoom
          ? (i % 2 === 0 ? '#0c2418' : '#091b12')
          : (i % 2 === 0 ? '#fef3c7' : '#fde68a')
        ctx.fillRect(0, y, W, LANE_H)
        if (i > 0) {
          ctx.fillStyle = isDoom ? 'rgba(74, 222, 128, 0.25)' : 'rgba(13, 27, 61, 0.16)'
          for (let dx = 4; dx < W; dx += 12) ctx.fillRect(dx, y, 6, 1)
        }
      }

      // Start & checkered finish lines
      ctx.fillStyle = isDoom ? '#4ade80' : BLUE
      ctx.fillRect(START_X + 8, TRACK_TOP, 2, LANE_H * 4)
      for (let row = 0; row < LANE_H * 4; row += 4) {
        for (let col = 0; col < 8; col += 4) {
          const even = ((row / 4) + (col / 4)) % 2 === 0
          ctx.fillStyle = even ? (isDoom ? '#4ade80' : '#ffffff') : INK
          ctx.fillRect(FINISH_X + col, TRACK_TOP + row, 4, 4)
        }
      }

      // Bottom apron
      ctx.fillStyle = isDoom ? '#06120d' : '#1e3a8a'
      ctx.fillRect(0, TRACK_TOP + LANE_H * 4 + 2, W, H - (TRACK_TOP + LANE_H * 4 + 2))

      // Racers
      racers.forEach((r, i) => {
        const laneY = TRACK_TOP + i * LANE_H
        const x = Math.round(START_X + (FINISH_X - START_X) * Math.min(1, r.progress))
        const bob = localPhase === 'racing' && r.finishedAt === null ? Math.floor(tSec * (r.boostMs > 0 ? 16 : 10) + i * 2) % 2 : 0
        const y = laneY + 5 - bob

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.22)'
        ctx.fillRect(x - 5, laneY + 19, 12, 2)

        // Boost flames / emerald aura
        if (r.boostMs > 0 && localPhase === 'racing') {
          ctx.fillStyle = isDoom ? '#4ade80' : AMBER
          ctx.fillRect(x - 12, y + 6, 6, 3)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(x - 10, y + 7, 3, 1)
        }

        drawCat(ctx, x - 6, y, r.look, { flip: false, blink: false })
      })

      // Confetti during podium
      if (localPhase === 'podium') {
        for (const p of confetti) {
          p.x += p.vx * dtSec
          p.y += p.vy * dtSec
          if (p.y > H) { p.y = -4; p.x = Math.random() * W }
          ctx.fillStyle = p.color
          ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 3)
        }
      }
    }

    const step = (now: number) => {
      const dtMs = Math.min(80, Math.max(0, now - last))
      const dtSec = dtMs / 1000
      last = now
      elapsed += dtMs

      if (localPhase === 'countdown') {
        const left = Math.max(0, 3 - Math.floor(elapsed / 800))
        if (left !== lastCount) {
          lastCount = left
          setCountdownNum(left)
        }
        if (elapsed >= 2400) {
          localPhase = 'racing'
          setPhase('racing')
        }
      } else if (localPhase === 'racing') {
        raceElapsed += dtMs
        let allDone = true
        for (let i = 0; i < racers.length; i++) {
          const r = racers[i]
          if (r.finishedAt !== null) continue
          allDone = false
          if (r.boostMs <= 0 && raceElapsed >= r.boostUsedAt && r.boostUsedAt > 0) {
            r.boostMs = 1300
            r.boostUsedAt = -1
          }
          if (r.boostMs > 0) r.boostMs = Math.max(0, r.boostMs - dtMs)
          const wave = 0.08 + 0.055 * Math.sin(raceElapsed / 420 + i * 1.9) + Math.random() * 0.04
          const boostMult = r.boostMs > 0 ? 1.55 : 1
          r.progress = Math.min(1, r.progress + wave * boostMult * dtSec)
          if (r.progress >= 1) {
            r.finishedAt = raceElapsed
          }
        }
        if (allDone || raceElapsed > 13000) {
          localPhase = 'podium'
          setPhase('podium')
          setStandings(sortedRacers().map((r, idx) => ({ id: r.id, name: r.name, rank: idx + 1 })))
          spawnConfetti()
        }
      } else if (localPhase === 'podium') {
        podiumElapsed += dtMs
        if (podiumElapsed >= 5500) {
          onDoneRef.current()
          return
        }
      }

      draw(now / 1000, dtSec)
      raf = requestAnimationFrame(step)
    }

    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [theme])

  const isDoom = theme === 'doomsday'

  return (
    <div className={`derby-sim-overlay${isDoom ? ' is-doomsday' : ''}`} aria-live="polite">
      <canvas ref={canvasRef} width={W} height={H} className="derby-sim-canvas" />
      <div className="derby-sim-hud">
        <div className="derby-sim-top">
          <span className="derby-sim-badge">
            {isDoom ? 'DOOMSDAY DERBY' : 'KENNKO CAT DERBY'}
          </span>
          <button type="button" className="derby-sim-close" onClick={onDone}>
            Close
          </button>
        </div>

        {phase === 'countdown' ? (
          <div className="derby-sim-center">
            <span className="derby-sim-count">{countdownNum > 0 ? countdownNum : 'GO!'}</span>
          </div>
        ) : null}

        {phase === 'podium' ? (
          <div className="derby-sim-podium">
            <h3>{standings[0]?.name} wins!</h3>
            <ol>
              {standings.slice(0, 3).map((s) => (
                <li key={s.id}>
                  <strong>#{s.rank}</strong> {s.name}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </div>
  )
}
