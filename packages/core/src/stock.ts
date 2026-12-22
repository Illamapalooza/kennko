/**
 * Ingredient stock as an estimate, in the packs it is bought in. Nobody records usage: sales lower the estimate, and
 * the "Low" and "Out" taps correct it and teach it how many drinks a pack really makes.
 *
 * One "drink" is a medium; bigger sizes count for more (`sizeWeight`). An estimate may go below zero: selling is never
 * blocked, it only means a purchase was not tapped in or a pack makes more than we think.
 */
export type StockEventKind = 'bought' | 'low' | 'out' | 'count'
export type StockStatus = 'ok' | 'soon' | 'low' | 'out'

/** What was last known: `packs` on hand then (plus packs bought since), and drinks one pack makes. */
export type StockState = { packs: number; drinksPerPack: number }

export type StockItem = {
  id: string
  name: string
  /** The pack it is bought in, singular: "carton". */
  unit: string
  drinksPerPack: number
  /** How many packs are usually bought at once. */
  usualPacks: number
  /** What "low" means for this one, in packs. */
  lowPacks: number
  /** The estimate; can be negative. */
  packs: number
  /** Null until there are recent sales to go by. */
  daysLeft: number | null
  status: StockStatus
  /** Staff said it is out, rather than the sales suggesting it. */
  saidOut: boolean
  /** Some drink or add-on uses it, so sales lower the estimate. */
  linked: boolean
  /** The last tap, when it can still be undone. */
  lastTap: { eventId: string; kind: StockEventKind; packs: number | null; at: string; byName: string | null } | null
}

/** A new one added at the till: the least that makes it useful. The owner can fill in the rest on the website. */
export type NewStockItem = { name: string; unit: string; packs: number; itemIds: string[]; drinksPerPack: number }

/** The owner's setup of one ingredient, on top of what everyone sees. */
export type StockSetupItem = StockItem & { itemIds: string[]; useOptionIds: string[]; skipOptionIds: string[] }
export type StockSetup = {
  ingredients: StockSetupItem[]
  items: { id: string; name: string; category: string }[]
  options: { id: string; name: string; group: string }[]
}

/** Warn when the sales suggest this many days or fewer are left. */
export const STOCK_SOON_DAYS = 2
/** How far one tap may move drinks per pack: 0 ignores it, 1 believes it completely. */
const LEARN_WEIGHT = 0.3
/** Less than this used up between two known points says too little about a pack. */
const LEARN_MIN_PACKS = 0.75
/** Sales under this share of what we expected are a corrected count or spoiled stock, not a lesson. */
const LEARN_MIN_SOLD = 0.25

const SIZE_WEIGHTS: Record<string, number> = { M: 1, L: 1.25, XL: 1.5 }
/** How much a size uses next to a medium. Hot, food and unknown sizes count as one. */
export const sizeWeight = (code: string): number => SIZE_WEIGHTS[code] ?? 1

export const estimatePacks = (s: StockState, drinksUsed: number): number => s.packs - drinksUsed / s.drinksPerPack

/** Drinks per pack nudged toward what was just seen. One odd week moves it by at most -15% or +30%. */
function learn(s: StockState, drinksUsed: number, packsNow: number): number {
  const packsUsed = s.packs - packsNow
  if (packsUsed < LEARN_MIN_PACKS || drinksUsed < LEARN_MIN_SOLD * s.drinksPerPack * packsUsed) return s.drinksPerPack
  const seen = Math.min(Math.max(drinksUsed / packsUsed, s.drinksPerPack / 2), s.drinksPerPack * 2)
  return s.drinksPerPack + LEARN_WEIGHT * (seen - s.drinksPerPack)
}

/**
 * The state after a tap. `restart` is true when `packs` is what is there now, so usage counts again from this moment;
 * false when packs were only added to what was known before.
 */
export function applyStockTap(
  s: StockState,
  drinksUsed: number,
  tap: { kind: 'bought' | 'count'; packs: number } | { kind: 'low'; lowPacks: number } | { kind: 'out' },
): StockState & { restart: boolean } {
  const now = estimatePacks(s, drinksUsed)
  if (tap.kind === 'bought') {
    // Below zero, the old guess was wrong: what is there now is what was just bought.
    if (now < 0) return { packs: tap.packs, drinksPerPack: s.drinksPerPack, restart: true }
    return { packs: s.packs + tap.packs, drinksPerPack: s.drinksPerPack, restart: false }
  }
  // "Low" about something already known to be low adds nothing; saying it again must not raise the estimate.
  if (tap.kind === 'low' && now > 0 && now <= tap.lowPacks) return { ...s, restart: false }
  const packs = tap.kind === 'out' ? 0 : tap.kind === 'low' ? tap.lowPacks : tap.packs
  // A whole pack more than expected is most likely a delivery nobody tapped in.
  const found = tap.kind === 'count' && packs >= now + 1
  return { packs, drinksPerPack: found ? s.drinksPerPack : learn(s, drinksUsed, packs), restart: true }
}

export const stockDaysLeft = (packs: number, drinksPerPack: number, drinksPerDay: number): number | null =>
  drinksPerDay > 0 ? Math.max(0, (packs * drinksPerPack) / drinksPerDay) : null

// Sums of fractions drift: 0.0000001 of a carton is not "some left".
const NOTHING = 0.01

export function stockStatus(packs: number, lowPacks: number, daysLeft: number | null): StockStatus {
  if (packs <= NOTHING) return 'out'
  if (packs <= lowPacks + NOTHING) return 'low'
  return daysLeft !== null && daysLeft <= STOCK_SOON_DAYS ? 'soon' : 'ok'
}

const URGENCY: Record<StockStatus, number> = { out: 0, low: 1, soon: 2, ok: 3 }

/** What to buy, most urgent first. */
export function toBuy<T extends StockItem>(items: T[]): T[] {
  const days = (i: StockItem) => i.daysLeft ?? Number.POSITIVE_INFINITY
  return items
    .filter((i) => i.status !== 'ok')
    .sort((a, b) => URGENCY[a.status] - URGENCY[b.status] || (days(a) === days(b) ? a.name.localeCompare(b.name) : days(a) - days(b)))
}

const plural = (unit: string) => (/(s|x|z|ch|sh)$/i.test(unit) ? `${unit}es` : `${unit}s`)

/** "2 cartons", "1½ bags", "½ bottle". */
export function packsText(packs: number, unit: string): string {
  const whole = Math.floor(packs)
  const half = packs - whole >= 0.5
  const text = `${whole === 0 && half ? '' : whole}${half ? '½' : ''}`
  return `${text} ${packs === 1 || packs === 0.5 ? unit : plural(unit)}`
}

/** The estimate in words, never more exact than it is: "About 2 cartons left". */
export function stockText(i: Pick<StockItem, 'packs' | 'unit' | 'saidOut'>): string {
  if (i.packs <= NOTHING) return i.saidOut ? 'Out' : 'Probably out'
  if (i.packs < 0.25) return 'Almost out'
  const rounded = i.packs >= 3 ? Math.round(i.packs) : Math.round(i.packs * 2) / 2
  return `About ${packsText(rounded, i.unit)} left`
}

/** "about 3 days", or null when there is nothing useful to say. */
export function daysText(daysLeft: number | null, status: StockStatus): string | null {
  if (daysLeft === null || status === 'out') return null
  if (daysLeft < 0.75) return 'less than a day'
  if (daysLeft >= 13.5) return 'over 2 weeks'
  const days = Math.round(daysLeft)
  return `about ${days} day${days === 1 ? '' : 's'}`
}

export const isStockKind = (x: unknown): x is StockEventKind => x === 'bought' || x === 'low' || x === 'out' || x === 'count'
