'use client'

import { useEffect, useRef } from 'react'
import { catBounds, drawFatCat } from '@kennko/cats/pixel'
import type { CatLook } from '@kennko/core'

/** The unified pure pixel-art Fat Cat drawn from the shared pixel module, crisp at a whole-number scale. */
export function CatCanvas({ look, label, scale = 10 }: { look: CatLook; label: string; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const b = catBounds(look)
  // Fat cat seated idle spans sprite cols 0..19 (anchorX=7 -> -7..+12) and rows 0..15; pad for hats & held items.
  const x0 = Math.min(-7, b.x0 - 6)
  const x1 = Math.max(12, b.x1 - 5)
  const y0 = Math.min(0, b.y0)
  const y1 = Math.max(15, b.y1)
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    drawFatCat(ctx, -x0, -y0 + 16, look, { state: 'idle' })
  }, [look, scale, x0, y0])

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
