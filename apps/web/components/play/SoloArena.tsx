'use client'

import { useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import { HOUSE_CATS } from '@/lib/cafe/scene/derby.mjs'
import { createBotDriver } from '@/lib/cafe/scene/arcade-bots.mjs'
import { drawArcadeFrame } from '@/lib/cafe/scene/arcade-render.mjs'
import { createSmashEngine, SMASH_ITEM_ICONS, SMASH_STAGES } from '@/lib/cafe/scene/smash.mjs'
import { SteerPad } from './SteerPad'
import { usePreventTouchSelect } from './usePreventTouchSelect'

export type SoloSmashResult = {
  game: 'smash'
  score: number
  won: boolean
  label: string
  startedAt: number
  presses: number
}

type SoloArenaProps = {
  cat: { customerId: string; name: string; look: CatLook }
  running: boolean
  onStart: () => void
  onFinish: (result: SoloSmashResult) => void
}

function ordinal(n: number): string {
  if (n === 1) return '1st'
  if (n === 2) return '2nd'
  if (n === 3) return '3rd'
  return `${n}th`
}

/** Play Cat Smash solo on your phone (or keyboard) against 1 or 3 computer cats. */
export function SoloArena({ cat, running, onStart, onFinish }: SoloArenaProps) {
  const [rivals, setRivals] = useState<1 | 3>(3)
  const [pick, setPick] = useState(0)
  const [hud, setHud] = useState({
    smashDmg: 0,
    smashStocks: 3,
    smashAir: false,
    smashItem: 0,
    out: false,
    sec: 0,
    countdown: 0,
    banner: null as string | null,
  })

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const padRowRef = useRef<HTMLDivElement>(null)
  usePreventTouchSelect(padRowRef, running)
  const smashRef = useRef({ move: 0 as -1 | 0 | 1, jumps: 0, attacks: 0, specials: 0 })
  const pressesRef = useRef(0)
  const lookRef = useRef(cat.look)
  const nameRef = useRef(cat.name)
  const idRef = useRef(cat.customerId)
  const finishRef = useRef(onFinish)
  useEffect(() => {
    lookRef.current = cat.look
    nameRef.current = cat.name
    idRef.current = cat.customerId
    finishRef.current = onFinish
  })

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return

    const meId = idRef.current || 'solo-me'
    const eng = createSmashEngine({ stageId: pick })

    const bots = HOUSE_CATS.slice(0, rivals).map((c, i) => ({
      customerId: `bot-${i + 1}`,
      name: c.name,
      look: c.look,
      isBot: true,
    }))
    const mode = rivals === 1 ? 'duel' : 'party'
    eng.join({ customerId: meId, name: nameRef.current, look: lookRef.current, mode })
    for (const b of bots) eng.join({ ...b, mode })

    if (!running) {
      drawArcadeFrame(ctx, 'smash', eng.snapshot(), 0, { highlightId: meId })
      return
    }

    smashRef.current = { move: 0, jumps: 0, attacks: 0, specials: 0 }
    pressesRef.current = 0

    const botDriver = createBotDriver('smash', bots.map((b) => b.customerId))
    const startedAt = Date.now()
    let last = performance.now()
    let lastHud = 0
    let done = false

    let raf = requestAnimationFrame(function loop(now: number) {
      const dtMs = Math.min(60, Math.max(1, now - last))
      last = now

      const pre = eng.snapshot()
      if (pre.phase === 'racing') {
        eng.input({ customerId: meId, ...smashRef.current })
        botDriver.step(eng, dtMs)
      }

      const evs = eng.tick(dtMs)
      const snap = eng.snapshot()
      drawArcadeFrame(ctx, 'smash', snap, now / 1000, { highlightId: meId })

      if (now - lastHud >= 90) {
        lastHud = now
        const mine = snap.racers.find((r) => r.id === meId)
        const smashSnap = (snap as { smash?: { cats?: number[][]; banner?: string | null } }).smash
        const sRow = mine ? smashSnap?.cats?.[mine.lane] : undefined
        setHud({
          smashDmg: sRow?.[0] ?? 0,
          smashStocks: sRow?.[1] ?? 3,
          smashAir: sRow ? sRow[3] === 0 : false,
          smashItem: sRow?.[8] ?? 0,
          out: Boolean(mine?.out),
          sec: Math.max(0, Math.ceil((snap.remainingMs ?? 0) / 1000)),
          countdown: snap.phase === 'countdown' ? Math.max(1, Math.ceil((snap.remainingMs ?? 0) / 1000)) : 0,
          banner: smashSnap?.banner ?? null,
        })
      }

      const fin = evs.find((e) => e.type === 'raceFinished')
      if (fin && !done) {
        done = true
        const mine = snap.racers.find((r) => r.id === meId)
        const rank = mine?.rank ?? 2
        const won = rank === 1
        const label = won
          ? `KO Champion on ${SMASH_STAGES[pick]?.name}!`
          : `Finished ${ordinal(rank)} (${mine?.score ?? 0} KOs)`
        finishRef.current({
          game: 'smash',
          score: (mine?.score ?? 0) * 20 + (won ? 40 : 10),
          won,
          label,
          startedAt,
          presses: Math.max(10, pressesRef.current),
        })
        return
      }

      raf = requestAnimationFrame(loop)
    })

    return () => cancelAnimationFrame(raf)
  }, [running, rivals, pick])

  useEffect(() => {
    if (!running) return
    const down = new Set<string>()
    const syncDir = () => {
      const l = down.has('ArrowLeft') || down.has('KeyA')
      const r = down.has('ArrowRight') || down.has('KeyD')
      smashRef.current = { ...smashRef.current, move: l === r ? 0 : l ? -1 : 1 }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault()
      const first = !down.has(e.code)
      down.add(e.code)
      syncDir()
      if (first) {
        pressesRef.current += 1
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
  }, [running])

  return (
    <div className="solo-stage">
      {running ? (
        <div className="solo-arena-bar">
          <span className="pg-pill pg-pill-blue">
            {hud.out ? 'KO’d' : `${hud.smashStocks}★ · ${hud.smashDmg}%`}
          </span>
          <span className="pg-pill pg-pill-ink">
            {hud.countdown > 0 ? `Starts in ${hud.countdown}` : `${hud.sec}s`}
          </span>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="arcade-games" role="group" aria-label="Choose stage">
            {SMASH_STAGES.map((c, idx) => (
              <button key={c.name} type="button" className="arcade-game" aria-pressed={pick === idx} onClick={() => setPick(idx)}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="arcade-modes" role="group" aria-label="Opponents">
            <button type="button" className="arcade-mode" aria-pressed={rivals === 1} onClick={() => setRivals(1)}>1 vs 1</button>
            <button type="button" className="arcade-mode" aria-pressed={rivals === 3} onClick={() => setRivals(3)}>4-Cat Free-for-All</button>
          </div>
        </div>
      )}

      <div className="pg-screen-wrap">
        <canvas ref={canvasRef} width={360} height={190} className="pg-canvas" aria-label="Cat Smash game screen" />
        {running && hud.countdown > 0 ? (
          <div className="pg-screen-overlay"><span className="pg-count">{hud.countdown}</span></div>
        ) : null}
        {running && hud.countdown === 0 && hud.banner ? (
          <div className="pg-screen-overlay"><div className="pg-podium-pill">{hud.banner}</div></div>
        ) : null}
      </div>

      {running ? (
        <div ref={padRowRef} className="solo-pad-row">
          <SteerPad
            disabled={hud.countdown > 0 || hud.out}
            label="Move left or right"
            onChange={(dir) => {
              pressesRef.current += 1
              smashRef.current = { ...smashRef.current, move: dir }
            }}
          />
          <div className="pg-smash-actions">
            <button
              type="button"
              className="pg-btn pg-btn-primary pg-smash-jump"
              disabled={hud.countdown > 0 || hud.out}
              onPointerDown={() => { pressesRef.current += 1; smashRef.current = { ...smashRef.current, jumps: smashRef.current.jumps + 1 } }}
            >
              <span className="pg-btn-title">▲ JUMP</span>
            </button>
            <button
              type="button"
              className="pg-btn pg-btn-amber"
              disabled={hud.countdown > 0 || hud.out}
              onPointerDown={() => { pressesRef.current += 1; smashRef.current = { ...smashRef.current, attacks: smashRef.current.attacks + 1 } }}
            >
              <span className="pg-btn-title">{hud.smashItem === 2 ? '🔨 WHISK' : 'ATTACK'}</span>
            </button>
            <button
              type="button"
              className="pg-btn pg-btn-pink"
              disabled={hud.countdown > 0 || hud.out}
              onPointerDown={() => { pressesRef.current += 1; smashRef.current = { ...smashRef.current, specials: smashRef.current.specials + 1 } }}
            >
              <span className="pg-btn-title">{hud.smashItem === 1 ? `${SMASH_ITEM_ICONS[1]} BOMB` : hud.smashAir ? '🚀 UP-B' : '☕ SPECIAL'}</span>
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="play-pad is-docked" onClick={onStart}>
          <span className="play-pad-title">Play Cat Smash</span>
          <span className="play-pad-sub">Touch pads or Keys: ◀▶ move · Space jump · J attack · K special</span>
        </button>
      )}
    </div>
  )
}
