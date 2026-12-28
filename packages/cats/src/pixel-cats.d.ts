// Types for pixel-cats.js (plain JavaScript so the wall can carry a byte-identical copy).

export type CatSlot = 'coat' | 'hat' | 'face' | 'neck' | 'held'
export type OverlaySlot = Exclude<CatSlot, 'coat'>

export type CatBody = 'smol' | 'classic' | 'tall' | 'chubby' | 'fat'

export type CatLook = { coat: string; body?: CatBody; hat?: string; face?: string; neck?: string; held?: string; mess?: number }

export type Cosmetic = {
  slot: OverlaySlot
  /** Character map, '.' is clear. Every row has the same length. */
  rows: string[]
  /** Top-left of the map against the cat's top-left; dy < 0 rises above the cat. */
  dx: number
  dy: number
  colours: Record<string, string>
}

export type CatDrawOptions = {
  flip?: boolean
  apron?: boolean
  blink?: boolean
  /** Draw only the top N rows of the cat (and of its overlays). */
  rows?: number
  body?: CatBody
}

export type CatBounds = { x0: number; y0: number; x1: number; y1: number }

export const INK: string
export const BLUE: string
export const AMBER: string
export const CAT_FRONT: string[]
export const CAT_W: number
export const CAT_H: number
export const CAT_BODIES: Record<CatBody, { rows: string[]; w: number; h: number }>
export const BODY_KEYS: CatBody[]
export const COAT_COLOURS: Record<string, Record<string, string>>
export const COAT_KEYS: string[]
export const SLOTS: CatSlot[]
export const COSMETICS: Record<string, Cosmetic>
export const BARISTA_COSMETICS: Record<string, Cosmetic>

export function isKnownKey(slot: string, key: string): boolean
export function drawCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  look: string | CatLook,
  o?: CatDrawOptions,
): void
export function catBounds(look: string | CatLook): CatBounds
export type FatCatState =
  | 'idle'
  | 'walk'
  | 'awake_loaf'
  | 'sleep_loaf'
  | 'happy'
  | 'sip'
  | 'barista_idle'
  | 'barista_pour'

export type CatAction = 'idle' | 'sip' | 'happy' | 'hop' | 'loaf' | 'nap' | 'look' | 'wander' | 'move'

export type FatCatDrawOptions = {
  state?: FatCatState
  t?: number
  seed?: number
  flip?: boolean
  blink?: boolean
  apron?: boolean
  /** 0 clean to 3 very messy; the look's own `mess` when left out. A barista (`apron`) is always clean. */
  mess?: number
  /** A bath from 0 to 1; the cat is clean from the half on. */
  bath?: number
}

/** How messy a look says the cat is, 0 to 3. */
export function messOf(look: { mess?: unknown } | null | undefined): 0 | 1 | 2 | 3

export const CAT_ACTIONS: CatAction[]
export const FAT_COAT_PALETTES: Record<string, Record<string, string>>
export const FAT_CAT_SPRITES: Record<string, string[] | string[][]>

export function drawLoaf(ctx: CanvasRenderingContext2D, x: number, y: number, coatName: string, breathe?: number): void
export function drawFatCat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  look: string | CatLook,
  o?: FatCatDrawOptions,
): void
