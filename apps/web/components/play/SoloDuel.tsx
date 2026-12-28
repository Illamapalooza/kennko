'use client'

import { useEffect, useRef, useState } from 'react'
import { ONE_BUTTON_GAMES, type CatLook, type OneButtonGameId } from '@kennko/core'
import { createMicroMatch, pointsToWin } from '@/lib/cafe/scene/micro-games.mjs'
import { microBotInput } from '@/lib/cafe/scene/micro-duel.mjs'
import { drawMicroFrame } from '@/lib/cafe/scene/micro-render.mjs'
import { TurnPad } from './TurnPad'
import { usePreventTouchSelect } from './usePreventTouchSelect'
import { HOUSE_CATS } from '@/lib/cafe/scene/derby.mjs'

export type SoloDuelResult = { game: OneButtonGameId; score: number; won: boolean; startedAt: number; presses: number }

type SoloDuelProps = {
  cat: { name: string; look: CatLook }
  running: boolean
  onStart: () => void
  onFinish: (result: SoloDuelResult) => void
}

const RIVAL = HOUSE_CATS[1]!

/** A one-button duel on this phone only, against a computer cat. */
export function SoloDuel({ cat, running, onStart, onFinish }: SoloDuelProps) {
  const [game, setGame] = useState<OneButtonGameId>('shootout')
  const [held, setHeld] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const holdBtnRef = useRef<HTMLButtonElement>(null)
  usePreventTouchSelect(holdBtnRef, running && game !== 'longcats')
  const buttonRef = useRef({ down: false, tapped: false, presses: 0, ways: [] as number[] })
  const lookRef = useRef(cat.look)
  const finishRef = useRef(onFinish)
  useEffect(() => {
    lookRef.current = cat.look
    finishRef.current = onFinish
  })
  const info = ONE_BUTTON_GAMES.find((g) => g.id === game)!

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { match, step } = createMicroMatch(game)
    const draw = (now: number) => drawMicroFrame(ctx, match, [lookRef.current, RIVAL.look], now / 1000, { selfLane: 0 })
    if (!running) {
      draw(0)
      return
    }
    buttonRef.current = { down: false, tapped: false, presses: 0, ways: [] }
    const startedAt = Date.now()
    const memo = {}
    let turning = false
    let last = performance.now()
    let raf = requestAnimationFrame(function loop(now: number) {
      const button = buttonRef.current
      // Every new arrow is its own short press, even when the thumb slides from one to the next.
      turning = !turning && button.ways.length > 0
      const dir = turning ? button.ways.shift()! : -1
      // A tap shorter than one frame still counts.
      step(Math.min(0.08, Math.max(0, (now - last) / 1000)), [{ down: turning || button.down || button.tapped, dir }, microBotInput(match, 1, memo)])
      button.tapped = false
      last = now
      draw(now)
      if (match.winner !== null) {
        finishRef.current({ game, score: match.score[0]!, won: match.winner === 0, startedAt, presses: button.presses })
        return
      }
      raf = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(raf)
  }, [game, running])

  function hold(down: boolean) {
    const button = buttonRef.current
    if (down === button.down) return
    buttonRef.current = { ...button, down, tapped: button.tapped || down, presses: button.presses + Number(down) }
    setHeld(down)
  }

  function steer(way: number | null) {
    if (way === null) return
    const button = buttonRef.current
    buttonRef.current = { ...button, presses: button.presses + 1, ways: [...button.ways, way].slice(-3) }
  }

  return (
    <div className="solo-stage">
      {running ? null : (
        <div className="arcade-games" role="group" aria-label="Choose a duel">
          {ONE_BUTTON_GAMES.map((g) => (
            <button key={g.id} type="button" className="arcade-game" aria-pressed={game === g.id} onClick={() => setGame(g.id)}>
              <span aria-hidden="true">{g.icon}</span>
              {g.title}
            </button>
          ))}
        </div>
      )}
      <p className="arcade-how">{info.how}</p>
      <canvas ref={canvasRef} width={288} height={152} aria-label={`${info.title} game screen`} />
      {running && game === 'longcats' ? <TurnPad disabled={false} onTurn={steer} /> : running ? (
        <button
          ref={holdBtnRef}
          type="button"
          className={`pg-btn pg-btn-primary pg-btn-hold${held ? ' is-pressed' : ''}`}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold(true) }}
          onPointerUp={() => hold(false)}
          onPointerCancel={() => hold(false)}
          onLostPointerCapture={() => hold(false)}
        >
          <span className="pg-btn-title">{info.how.startsWith('Hold') ? 'Hold' : 'Tap'}</span>
        </button>
      ) : (
        <button type="button" className="play-pad is-docked" onClick={onStart}>
          <span className="play-pad-title">Play {info.title}</span>
          <span className="play-pad-sub">You are the blue cat. First to {pointsToWin(game, 2)}.</span>
        </button>
      )}
    </div>
  )
}
