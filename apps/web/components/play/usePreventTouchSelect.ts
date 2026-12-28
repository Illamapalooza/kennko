'use client'

import { useEffect, type RefObject } from 'react'

/**
 * Stops iOS Safari from starting text selection, word highlights, or the magnifying loupe
 * when a player holds down a game button or touch pad.
 *
 * Attach ONLY to real-time pointer-driven controls (`onPointerDown` / `onPointerUp`),
 * never to menu buttons that rely on `onClick` (preventing `touchstart` suppresses `click`).
 */
export function usePreventTouchSelect(ref: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    const el = ref.current
    if (!el || !active) return
    const stop = (e: Event) => { e.preventDefault() }
    el.addEventListener('touchstart', stop, { passive: false })
    el.addEventListener('selectstart', stop)
    el.addEventListener('contextmenu', stop)
    return () => {
      el.removeEventListener('touchstart', stop)
      el.removeEventListener('selectstart', stop)
      el.removeEventListener('contextmenu', stop)
    }
  }, [ref, active])
}
