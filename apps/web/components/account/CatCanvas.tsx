'use client'

import { useEffect, useRef } from 'react'
import { catBounds, drawFatCat, messOf } from '@kennko/cats/pixel'
import type { ShownLook } from '@kennko/core'

const BATH_MS = 4000

/**
 * The unified pure pixel-art Fat Cat drawn from the shared pixel module, crisp at a whole-number scale. A messy look is
 * drawn messy; `bathFrom` plays one bath for a cat that was that messy and is clean now. `still` never moves, for a long
 * list of cats.
 */
export function CatCanvas({ look, label, scale = 10, bathFrom = 0, still = false }: { look: ShownLook; label: string; scale?: number; bathFrom?: number; still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const bathStart = useRef<number | null>(null)
  const mess = messOf(look)
  const b = catBounds(look)
  // Fat cat seated idle spans sprite cols 0..19 (anchorX=7 -> -7..+12) and rows 0..15; pad for hats & held items, and
  // for the tub, the suds and the fly.
  const roomy = mess > 0 || bathFrom > 0
  const x0 = Math.min(roomy ? -11 : -7, b.x0 - 6)
  const x1 = Math.max(roomy ? 13 : 12, b.x1 - 5)
  const y0 = Math.min(roomy ? -7 : 0, b.y0)
  const y1 = Math.max(roomy ? 17 : 15, b.y1)
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const drawn = JSON.stringify(look)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const cat = JSON.parse(drawn) as ShownLook
    const paint = (o: { t?: number; mess?: number; bath?: number }) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.imageSmoothingEnabled = false
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      drawFatCat(ctx, -x0, -y0 + 16, cat, { state: 'idle', ...o })
    }
    paint({})
    // Only the fly and the bath move.
    if (still || (mess < 3 && !bathFrom) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const frame = (ms: number) => {
      if (bathFrom) {
        bathStart.current ??= ms
        const bath = (ms - bathStart.current) / BATH_MS
        if (bath >= 1) return paint({})
        paint({ t: ms / 1000, mess: bathFrom, bath })
      } else {
        paint({ t: ms / 1000 })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [drawn, mess, bathFrom, still, scale, x0, y0])

  return (
    <canvas
      ref={ref}
      className="cat-canvas"
      width={w * scale}
      height={h * scale}
      role="img"
      aria-label={label}
    />
  )
}
