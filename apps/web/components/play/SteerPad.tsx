'use client'

import { useEffect, useRef, useState } from 'react'
import { usePreventTouchSelect } from './usePreventTouchSelect'

type SteerPadProps = {
  disabled: boolean
  label?: string
  onChange: (dir: -1 | 0 | 1) => void
}

/**
 * Tactile Left / Right pad with continuous thumb-slide support:
 * you can slide between Left and Right without lifting your finger.
 */
export function SteerPad({ disabled, label = 'Move left or right', onChange }: SteerPadProps) {
  const [dir, setDir] = useState<-1 | 0 | 1>(0)
  const boxRef = useRef<HTMLDivElement>(null)
  usePreventTouchSelect(boxRef, !disabled)
  const pointerRef = useRef<number | null>(null)
  const dirRef = useRef<-1 | 0 | 1>(0)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  function apply(next: -1 | 0 | 1) {
    if (next === dirRef.current) return
    dirRef.current = next
    setDir(next)
    onChangeRef.current(next)
  }

  function release() {
    pointerRef.current = null
    apply(0)
  }

  useEffect(() => {
    if (disabled) release()
  }, [disabled])

  function track(e: React.PointerEvent) {
    const box = boxRef.current?.getBoundingClientRect()
    if (!box) return
    const rel = (e.clientX - box.left) / box.width
    apply(rel < 0.48 ? -1 : rel > 0.52 ? 1 : 0)
  }

  return (
    <div
      ref={boxRef}
      className={`pg-steer${disabled ? ' is-disabled' : ''}`}
      role="application"
      aria-label={label}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (disabled || pointerRef.current !== null) return
        pointerRef.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        track(e)
      }}
      onPointerMove={(e) => {
        if (e.pointerId === pointerRef.current) track(e)
      }}
      onPointerUp={(e) => { if (e.pointerId === pointerRef.current) release() }}
      onPointerCancel={(e) => { if (e.pointerId === pointerRef.current) release() }}
      onLostPointerCapture={(e) => { if (e.pointerId === pointerRef.current) release() }}
    >
      <span className={`pg-steer-key${dir === -1 ? ' is-on' : ''}`}>◀</span>
      <span className={`pg-steer-key${dir === 1 ? ' is-on' : ''}`}>▶</span>
    </div>
  )
}
