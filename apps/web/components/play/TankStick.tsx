'use client'

import { useEffect, useRef } from 'react'
import { usePreventTouchSelect } from './usePreventTouchSelect'

/** `drive: false` means the thumb is near the middle: turn to aim without moving. */
export type TankStickValue = { angle: number; drive: boolean } | null

type TankStickProps = {
  disabled: boolean
  onChange: (value: TankStickValue) => void
}

const STEPS = 32 // enough directions to line up a bank shot, few enough to keep network messages rare
const DEAD_ZONE = 0.16
const DRIVE_FROM = 0.52

export function TankStick({ disabled, onChange }: TankStickProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLDivElement>(null)
  usePreventTouchSelect(wrapRef, !disabled)
  const knobRef = useRef<HTMLDivElement>(null)
  const pointerRef = useRef<number | null>(null)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  function moveKnob(x: number, y: number) {
    if (knobRef.current) knobRef.current.style.transform = `translate(${x}px, ${y}px)`
  }

  function release() {
    pointerRef.current = null
    moveKnob(0, 0)
    onChangeRef.current(null)
  }

  useEffect(() => {
    if (disabled) release()
  }, [disabled])

  function track(e: React.PointerEvent) {
    const box = baseRef.current?.getBoundingClientRect()
    if (!box) return
    const radius = box.width / 2
    const dx = e.clientX - (box.left + radius)
    const dy = e.clientY - (box.top + radius)
    const dist = Math.hypot(dx, dy)
    const reach = Math.min(1, dist / radius)
    const scale = dist > 0 ? (reach * radius * 0.62) / dist : 0
    moveKnob(dx * scale, dy * scale)
    if (reach < DEAD_ZONE) return onChangeRef.current(null)
    const step = (Math.PI * 2) / STEPS
    onChangeRef.current({ angle: Math.round(Math.atan2(dy, dx) / step) * step, drive: reach >= DRIVE_FROM })
  }

  return (
    <div
      ref={wrapRef}
      className={`pg-stick${disabled ? ' is-disabled' : ''}`}
      role="application"
      aria-label="Steering stick: push gently to aim, push further to drive"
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
      <div className="pg-stick-base" ref={baseRef}>
        <div className="pg-stick-knob" ref={knobRef} />
      </div>
    </div>
  )
}
