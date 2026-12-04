export type CafeThemeId = 'classic' | 'doomsday'

export type CafeThemeMeta = {
  id: CafeThemeId
  name: string
  tagline: string
  badge: string | null
  swatches: readonly [string, string, string]
}

export const DEFAULT_CAFE_THEME: CafeThemeId = 'classic'

export const CAFE_THEMES: readonly CafeThemeMeta[] = [
  {
    id: 'classic',
    name: 'Classic Kennko',
    tagline: 'Signature electric blue, warm wood, and starry camp patio.',
    badge: null,
    swatches: ['#0055ff', '#ffb830', '#79c46b'],
  },
  {
    id: 'doomsday',
    name: 'Marvel Doomsday',
    tagline: 'Doctor Doom staff, Avengers cats, multiverse incursion sky, and Latverian cafe decor.',
    badge: 'Kennko × Marvel Doctor Doom',
    swatches: ['#12733f', '#22c55e', '#f5c451'],
  },
] as const

const THEME_IDS = new Set<string>(CAFE_THEMES.map((t) => t.id))

export function isCafeTheme(value: unknown): value is CafeThemeId {
  return typeof value === 'string' && THEME_IDS.has(value)
}

export function parseCafeTheme(value: unknown): CafeThemeId {
  return isCafeTheme(value) ? value : DEFAULT_CAFE_THEME
}

export function cafeThemeMeta(id: unknown): CafeThemeMeta {
  const parsed = parseCafeTheme(id)
  return CAFE_THEMES.find((t) => t.id === parsed) ?? CAFE_THEMES[0]!
}
