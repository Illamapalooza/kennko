import { describe, expect, it, beforeEach } from 'vitest'
import { isSfxMuted, setSfxMuted, playCatSound, playChime } from './chime.ts'

describe('POS cat sound effects', () => {
  beforeEach(() => {
    setSfxMuted(false)
  })

  it('defaults to unmuted and persists mute toggle when localStorage is available', () => {
    const store = new Map<string, string>()
    const orig = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v) },
        removeItem: (k: string) => { store.delete(k) },
      },
    })
    try {
      expect(isSfxMuted()).toBe(false)
      setSfxMuted(true)
      expect(isSfxMuted()).toBe(true)
      setSfxMuted(false)
      expect(isSfxMuted()).toBe(false)
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: orig })
    }
  })

  it('does not throw in a non-browser environment without AudioContext', () => {
    expect(() => playCatSound('serving')).not.toThrow()
    expect(() => playCatSound('online')).not.toThrow()
    expect(() => playCatSound('join')).not.toThrow()
    expect(() => playCatSound('preparing')).not.toThrow()
    expect(() => playCatSound('done')).not.toThrow()
    expect(() => playChime()).not.toThrow()
  })
})
