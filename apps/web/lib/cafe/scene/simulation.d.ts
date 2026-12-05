import type { CafeThemeId } from '@kennko/core'
import type { WallBoardOrder } from './logic.mjs'

export type SimulatedWallSnapshot = {
  now: number
  theme: CafeThemeId
  openNow: boolean
  isOpen: boolean
  closingTime: string | null
  baristas: number
  baristaCats: Array<{ name: string; look: { coat: string; hat?: string; face?: string; neck?: string; held?: string } }>
  orders: WallBoardOrder[]
  visitors: Array<{ key: string; name: string; look: { coat: string; hat?: string; face?: string; neck?: string; held?: string }; endsAt: number }>
  offline: boolean
}

export type CafeSimulation = {
  start: () => SimulatedWallSnapshot
  stop: () => void
  step: () => SimulatedWallSnapshot
  setTheme: (nextTheme: CafeThemeId) => SimulatedWallSnapshot
  snapshot: () => SimulatedWallSnapshot
}

export function createCafeSimulation(opts?: {
  theme?: CafeThemeId
  onUpdate?: (snap: SimulatedWallSnapshot) => void
  intervalMs?: number
  now?: () => number
}): CafeSimulation
