'use client'

import { useEffect, useRef, useState } from 'react'
import { ONE_BUTTON_GAMES, type OneButtonGameId } from '@kennko/core'

const LOOKS = [{ coat: 'ginger', hat: 'visor' }, { coat: 'tuxedo', neck: 'bow-tie' }]

/** A real match between two computer cats. It loads and runs only while on screen, and holds still for reduced motion. */
export function ArcadeScreen() {
  const [game, setGame] = useState<OneButtonGameId>('sumo')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const info = ONE_BUTTON_GAMES.find((g) => g.id === game)!

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let visible = false
    let gone = false
    let frame: ((now: number) => void) | null = null
    const run = () => {
      cancelAnimationFrame(raf)
      if (visible && frame) raf = requestAnimationFrame(frame)
    }

    async function load() {
      const [{ createMicroMatch }, { microBotInput }, { drawMicroFrame }] = await Promise.all([
        import('@/lib/cafe/scene/micro-games.mjs'),
        import('@/lib/cafe/scene/micro-duel.mjs'),
        import('@/lib/cafe/scene/micro-render.mjs'),
      ])
      if (gone) return
      let live = createMicroMatch(game)
      let memos = [{}, {}]
      let last = 0
      frame = (now) => {
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
        last = now
        live.step(dt, [0, 1].map((i) => microBotInput(live.match, i, memos[i]).down))
        drawMicroFrame(ctx, live.match, LOOKS, now / 1000)
        if (live.match.winner !== null) { live = createMicroMatch(game); memos = [{}, {}] }
        if (!still) raf = requestAnimationFrame(frame!)
      }
      run()
    }

    let started = false
    const seen = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting)
      if (visible && !started) { started = true; void load() }
      run()
    }, { rootMargin: '200px' })
    seen.observe(canvas)
    return () => {
      gone = true
      seen.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [game])

  return (
    <div className="arcade-screen">
      <canvas ref={canvasRef} width={288} height={152} role="img" aria-label={`Two cats playing ${info.title}`} />
      <p className="arcade-screen-how" role="status"><strong>{info.title}</strong> {info.how}</p>
      <div className="arcade-picks" role="group" aria-label="Watch a game">
        {ONE_BUTTON_GAMES.map((g) => (
          <button key={g.id} type="button" aria-pressed={g.id === game} onClick={() => setGame(g.id)}>{g.title}</button>
        ))}
      </div>
    </div>
  )
}
