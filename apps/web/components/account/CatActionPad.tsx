'use client'

import { useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import { drawFatCat, type CatAction, type FatCatState } from '@kennko/cats/pixel'

export type MoveDir = 'left' | 'right' | 'up' | 'down'

type CatActionPadProps = {
  cat: { customerId: string; name: string; look: CatLook }
  connected: boolean
  onAction: (action: CatAction, dir?: MoveDir) => void
}

const ACTION_BUTTONS: Array<{
  id: Exclude<CatAction, 'move' | 'wander'>
  label: string
  icon: string
  accent?: boolean
}> = [
  { id: 'sip', label: 'Sip Coffee', icon: '☕', accent: true },
  { id: 'happy', label: 'Happy Paws', icon: '💖' },
  { id: 'hop', label: 'Hop', icon: '🐾' },
  { id: 'loaf', label: 'Cat Loaf', icon: '🍞' },
  { id: 'nap', label: 'Sleep Loaf', icon: '💤' },
  { id: 'look', label: 'Look Around', icon: '👀' },
  { id: 'idle', label: 'Sit & Chill', icon: '✨' },
]

function previewStateFor(action: CatAction): FatCatState {
  if (action === 'sip') return 'sip'
  if (action === 'happy' || action === 'hop') return 'happy'
  if (action === 'loaf') return 'awake_loaf'
  if (action === 'nap') return 'sleep_loaf'
  if (action === 'move' || action === 'wander') return 'walk'
  return 'idle'
}

function statusTextFor(action: CatAction, dir?: MoveDir): string {
  if (action === 'sip') return 'Sipping Kennko coffee'
  if (action === 'happy') return 'Doing happy paws'
  if (action === 'hop') return 'Hopping around'
  if (action === 'loaf') return 'Loafing peacefully'
  if (action === 'nap') return 'Snoozing in loaf mode'
  if (action === 'look') return 'Looking around the cafe'
  if (action === 'wander') return 'Strolling through the cafe'
  if (action === 'move') return `Walking ${dir ?? 'around'}`
  return 'Chilling in the cafe'
}

export function CatActionPad({ cat, connected, onAction }: CatActionPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const lastSentRef = useRef(0)
  const [activeAction, setActiveAction] = useState<CatAction>('idle')
  const [lastDir, setLastDir] = useState<MoveDir | undefined>(undefined)
  const [flipPreview, setFlipPreview] = useState(false)
  const [feedback, setFeedback] = useState<string>('Tap any move or action to control your cat on the Kennko Wall')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    const draw = (now: number) => {
      const tSec = now / 1000
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.imageSmoothingEnabled = false
      // Cozy cafe tile floor strip in preview card
      ctx.scale(4, 4)
      ctx.fillStyle = '#f5ede0'
      ctx.fillRect(0, 0, 32, 26)
      ctx.fillStyle = '#e7d8c3'
      ctx.fillRect(0, 19, 32, 7)
      ctx.fillStyle = 'rgba(26,35,64,0.15)'
      ctx.fillRect(9, 21, 14, 2)
      const hopY = activeAction === 'hop' ? Math.abs(Math.round(Math.sin(tSec * 8) * 3)) : 0
      drawFatCat(ctx, 16, 22 - hopY, cat.look, {
        state: previewStateFor(activeAction),
        t: tSec,
        seed: 7,
        flip: flipPreview,
        blink: ((now % 4200) < 140),
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [cat.look, activeAction, flipPreview])

  function send(action: CatAction, dir?: MoveDir) {
    const now = Date.now()
    if (now - lastSentRef.current < 260) return
    lastSentRef.current = now
    setActiveAction(action)
    setLastDir(dir)
    if (action === 'move' && dir === 'left') setFlipPreview(true)
    else if (action === 'move' && dir === 'right') setFlipPreview(false)
    else if (action === 'look') setFlipPreview((prev) => !prev)
    setFeedback(
      connected
        ? `${cat.name}: ${statusTextFor(action, dir)}!`
        : 'Connecting to Kennko Wall…',
    )
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10)
    }
    if (connected) onAction(action, dir)
  }

  const dpadBtnStyle = {
    minHeight: 46,
    borderRadius: 12,
    border: '2px solid #1a2340',
    background: '#ffffff',
    color: '#1a2340',
    fontWeight: 900,
    fontSize: '1rem',
    cursor: connected ? 'pointer' : 'not-allowed',
    opacity: connected ? 1 : 0.55,
  } as const

  return (
    <div
      style={{
        display: 'grid',
        gap: 12,
        padding: 12,
        borderRadius: 16,
        border: '2px solid #1a2340',
        background: '#ffffff',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <canvas
          ref={canvasRef}
          width={32 * 4}
          height={26 * 4}
          style={{
            width: 96,
            height: 78,
            imageRendering: 'pixelated',
            borderRadius: 12,
            border: '2px solid #1a2340',
            background: '#f5ede0',
            flex: 'none',
          }}
          aria-label={`${cat.name} live action preview`}
        />
        <div style={{ display: 'grid', gap: 4 }}>
          <strong style={{ fontSize: '0.96rem', color: '#1a2340' }}>Control {cat.name} on Kennko Wall</strong>
          <span style={{ fontSize: '0.8rem', color: '#334155', lineHeight: 1.3 }}>{feedback}</span>
        </div>
      </div>

      {/* Walk D-pad */}
      <div
        role="group"
        aria-label="Walk your cat around the cafe"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 6,
          maxWidth: 230,
          margin: '0 auto',
          width: '100%',
        }}
      >
        <div />
        <button type="button" style={dpadBtnStyle} disabled={!connected} onClick={() => send('move', 'up')} aria-label="Walk up">
          ▲
        </button>
        <div />
        <button type="button" style={dpadBtnStyle} disabled={!connected} onClick={() => send('move', 'left')} aria-label="Walk left">
          ◀
        </button>
        <button
          type="button"
          disabled={!connected}
          onClick={() => send('wander')}
          style={{
            ...dpadBtnStyle,
            background: '#eef4ff',
            borderColor: '#0055FF',
            color: '#0055FF',
            fontSize: '0.78rem',
          }}
          aria-label="Stroll around"
        >
          🐾 Stroll
        </button>
        <button type="button" style={dpadBtnStyle} disabled={!connected} onClick={() => send('move', 'right')} aria-label="Walk right">
          ▶
        </button>
        <div />
        <button type="button" style={dpadBtnStyle} disabled={!connected} onClick={() => send('move', 'down')} aria-label="Walk down">
          ▼
        </button>
        <div />
      </div>

      {/* Cafe actions + Sip Coffee */}
      <div
        role="group"
        aria-label="Cat cafe actions"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 8,
        }}
      >
        {ACTION_BUTTONS.map((btn) => {
          const isCurrent = activeAction === btn.id
          return (
            <button
              key={btn.id}
              type="button"
              disabled={!connected}
              onClick={() => send(btn.id)}
              style={{
                minHeight: 46,
                borderRadius: 12,
                border: isCurrent ? '2px solid #0055FF' : btn.accent ? '2px solid #1a2340' : '2px solid #dbe4ff',
                background: isCurrent ? '#0055FF' : btn.accent ? '#ffb830' : '#f8fafc',
                color: isCurrent ? '#ffffff' : '#1a2340',
                fontWeight: 800,
                fontSize: '0.86rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                cursor: connected ? 'pointer' : 'not-allowed',
                opacity: connected ? 1 : 0.55,
              }}
            >
              <span aria-hidden="true">{btn.icon}</span>
              <span>{btn.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
