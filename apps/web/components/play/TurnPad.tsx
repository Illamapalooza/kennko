'use client'

import { useEffect, useRef, useState } from 'react'
import { usePreventTouchSelect } from './usePreventTouchSelect'

/** Right, down, left, up: the same numbers the games use. */
const WAYS = [['▶', 'right'], ['▼', 'down'], ['◀', 'left'], ['▲', 'up']] as const
const KEYS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']
const DEAD_ZONE = 0.2

type TurnPadProps = {
  disabled: boolean
  /** A new direction, or null when the thumb lifts. */
  onTurn: (way: number | null) => void
}

/** Four arrows under one thumb: tap one, or keep the thumb down and slide between them. */
export function TurnPad({ disabled, onTurn }: TurnPadProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLDivElement>(null)
  usePreventTouchSelect(wrapRef, !disabled)
  const pointerRef = useRef<number | null>(null)
  const wayRef = useRef<number | null>(null)
  const [way, setWay] = useState<number | null>(null)
  const onTurnRef = useRef(onTurn)
  useEffect(() => {
    onTurnRef.current = onTurn
  })

  function turn(next: number | null) {
    if (next === wayRef.current) return
    wayRef.current = next
    setWay(next)
    onTurnRef.current(next)
  }
  function release() {
    pointerRef.current = null
    turn(null)
  }
  useEffect(() => {
    if (disabled) release()
  }, [disabled])

  function track(e: React.PointerEvent) {
    const box = baseRef.current?.getBoundingClientRect()
    if (!box) return
    const dx = e.clientX - (box.left + box.width / 2)
    const dy = e.clientY - (box.top + box.height / 2)
    if (Math.max(Math.abs(dx), Math.abs(dy)) < (box.width / 2) * DEAD_ZONE) return
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3)
  }

  return (
    <div
      ref={wrapRef}
      className={`pg-turn${disabled ? ' is-disabled' : ''}`}
      role="application"
      aria-label="Turning pad: tap an arrow, slide between them, or use the arrow keys"
      tabIndex={0}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        const k = KEYS.indexOf(e.key)
        if (k < 0) return
        e.preventDefault()
        if (!disabled) turn(k)
      }}
      onKeyUp={(e) => { if (KEYS.indexOf(e.key) === wayRef.current) turn(null) }}
      onPointerDown={(e) => {
        if (disabled || pointerRef.current !== null) return
        pointerRef.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        track(e)
      }}
      onPointerMove={(e) => { if (e.pointerId === pointerRef.current) track(e) }}
      onPointerUp={(e) => { if (e.pointerId === pointerRef.current) release() }}
      onPointerCancel={(e) => { if (e.pointerId === pointerRef.current) release() }}
      onLostPointerCapture={(e) => { if (e.pointerId === pointerRef.current) release() }}
    >
      <div className="pg-turn-base" ref={baseRef} aria-hidden="true">
        {WAYS.map(([arrow, name], k) => <span key={name} className={`is-${name}${way === k ? ' is-on' : ''}`}>{arrow}</span>)}
      </div>
    </div>
  )
}
