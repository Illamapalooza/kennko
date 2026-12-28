'use client'

import { useEffect, useRef } from 'react'
import { usePreventTouchSelect } from './usePreventTouchSelect'

export type Aim = { angle: number; power: number }

type AimPadProps = {
  disabled: boolean
  start: Aim
  onChange: (aim: Aim) => void
}

const REACH = 0.62 // how far the knob travels, as a share of the pad's radius
const at = ({ angle, power }: Aim, radius: number) => {
  const far = (0.2 + power * 0.8) * radius * REACH
  return `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far}px)`
}

/** Drag the way you want to throw; further out is harder. The aim stays where you leave it. */
export function AimPad({ disabled, start, onChange }: AimPadProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLDivElement>(null)
  usePreventTouchSelect(wrapRef, !disabled)
  const knobRef = useRef<HTMLDivElement>(null)
  const pointerRef = useRef<number | null>(null)

  useEffect(() => {
    const radius = (baseRef.current?.offsetWidth ?? 148) / 2
    if (knobRef.current && pointerRef.current === null) knobRef.current.style.transform = at(start, radius)
  }, [start])

  function track(e: React.PointerEvent) {
    const box = baseRef.current?.getBoundingClientRect()
    if (!box) return
    const radius = box.width / 2
    const dx = e.clientX - (box.left + radius)
    const dy = e.clientY - (box.top + radius)
    const pull = Math.hypot(dx, dy) / radius
    if (pull < 0.1) return // too close to the middle to tell which way
    const aim = { angle: Math.atan2(dy, dx), power: Math.min(1, Math.max(0, (pull - 0.15) / 0.85)) }
    if (knobRef.current) knobRef.current.style.transform = at(aim, radius)
    onChange(aim)
  }
  const drop = (e: React.PointerEvent) => {
    if (e.pointerId === pointerRef.current) pointerRef.current = null
  }

  return (
    <div
      ref={wrapRef}
      className={`pg-stick${disabled ? ' is-disabled' : ''}`}
      role="application"
      aria-label="Aiming pad: drag the way you want to throw, further out to throw harder"
      onPointerDown={(e) => {
        if (disabled || pointerRef.current !== null) return
        pointerRef.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        track(e)
      }}
      onPointerMove={(e) => {
        if (e.pointerId === pointerRef.current) track(e)
      }}
      onPointerUp={drop}
      onPointerCancel={drop}
      onLostPointerCapture={drop}
    >
      <div className="pg-stick-base" ref={baseRef}>
        <div className="pg-stick-knob" ref={knobRef} />
      </div>
    </div>
  )
}
