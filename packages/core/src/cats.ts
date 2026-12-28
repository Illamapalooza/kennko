export const COSMETIC_SLOTS = ['coat', 'hat', 'face', 'neck', 'held'] as const
export type CosmeticSlot = (typeof COSMETIC_SLOTS)[number]

export const STARTER_COATS = ['ginger', 'tabby', 'black', 'cream']
export const STARTER_CAT_NAMES = ['Mochi', 'Kape', 'Biko', 'Ube', 'Turon', 'Latte', 'Mango', 'Puto']

export const CAT_NAME_MAX = 16
/** A visit has no time limit: it ends when the owner takes the cat out, or the till does. Until then it "ends" here. */
export const VISIT_OPEN_UNTIL = '2999-01-01T00:00:00.000Z'
export const MAX_VISITORS = 12
export const CHECKINS_PER_MINUTE = 6
export const CHECKIN_URL = 'https://kennkokape.com/here'
export const WALL_CODE_LENGTH = 8

export type CatLook = { coat: string } & Partial<Record<'hat' | 'face' | 'neck' | 'held', string>>

const LOOK_KEYS: readonly string[] = COSMETIC_SLOTS

/** How messy a cat is: 0 clean, 1 scruffy, 2 dirty, 3 very messy. */
export type CatMess = 0 | 1 | 2 | 3
/** Days without an order before each stage begins. */
export const MESS_DAYS = [3, 7, 14] as const

/** The stage of a cat that was last clean at `caredAt`. */
export function catMess(caredAt: Date, now: Date): CatMess {
  const days = (now.getTime() - caredAt.getTime()) / 86_400_000
  return MESS_DAYS.filter((d) => days >= d).length as CatMess
}

/** How messy a cat is, and whether a game now would be its full clean. */
export type CatCare = { mess: CatMess; playToClean: boolean }
/** A game cleans a cat only this long after a paid order, so that nobody keeps a cat clean without coming back. */
export const PLAY_CLEANS_DAYS = 3

/**
 * A cat that was clean at `from` (made, or cleaned by staff), after its owner's paid orders and finished games since
 * (times in ms). An order makes it one stage cleaner; a game soon after an order makes it clean. It gets messier from
 * the stage it is at, so a dirty cat still has a week until it is very messy.
 */
export function catCare(from: Date, ordered: readonly number[], played: readonly number[], now: Date): CatCare {
  const DAY = 86_400_000
  let clean = from.getTime()
  let lastOrder = -Infinity
  const stage = (at: number) => catMess(new Date(clean), new Date(at))
  const events = [...ordered.map((at) => ({ at, order: true })), ...played.map((at) => ({ at, order: false }))]
  for (const { at, order } of events.sort((a, b) => a.at - b.at || Number(b.order) - Number(a.order))) {
    const was = stage(at)
    if (order) {
      lastOrder = at
      clean = was > 1 ? at - MESS_DAYS[was - 2]! * DAY : at
    } else if (was > 0 && at - lastOrder <= PLAY_CLEANS_DAYS * DAY) {
      clean = at
    }
  }
  const mess = stage(now.getTime())
  return { mess, playToClean: mess > 0 && now.getTime() - lastOrder <= PLAY_CLEANS_DAYS * DAY }
}

/** A look on its way to be drawn, mess included. Never stored, never sent to the till, and refused by `parseLook`. */
export type ShownLook = CatLook & { mess?: CatMess }
export const shownLook = (look: CatLook, mess: CatMess | undefined): ShownLook => (mess ? { ...look, mess } : look)

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** A look from untrusted input: only slot keys, string values of 1–40 characters, a coat. */
export function parseLook(x: unknown): CatLook | null {
  if (!isRecord(x)) return null
  for (const [k, v] of Object.entries(x)) {
    if (!LOOK_KEYS.includes(k)) return null
    if (typeof v !== 'string' || v.length < 1 || v.length > 40) return null
  }
  if (typeof x.coat !== 'string') return null
  return { ...(x as CatLook) }
}

export type CatNameResult = { ok: true; name: string } | { ok: false; message: string }

/** The stored form of a cat name: NFC, trimmed, runs of spaces collapsed. */
export function normaliseCatName(raw: string): string {
  return raw.normalize('NFC').trim().replace(/ {2,}/g, ' ')
}

/** `name` in an ok result is the normalised form: store that, not the raw input. */
export function checkCatName(raw: string): CatNameResult {
  const name = normaliseCatName(raw)
  if (name.length === 0 || [...name].length > CAT_NAME_MAX) return { ok: false, message: 'Up to 16 letters or numbers.' }
  if (!/^[\p{L}\p{M}\p{Nd} .,'!?&-]+$/u.test(name)) {
    return { ok: false, message: "Letters, numbers, spaces and . , ' ! ? & - only." }
  }
  if (!/[\p{L}\p{Nd}]/u.test(name)) return { ok: false, message: 'Up to 16 letters or numbers.' }
  if (/\p{Nd}{4,}/u.test(name)) return { ok: false, message: 'Too many numbers in a row.' }
  if ((name.match(/\p{Nd}/gu) ?? []).length > 4) return { ok: false, message: 'No more than 4 numbers.' }
  return { ok: true, name }
}

export function wallMinute(serverMs: number): number {
  return Math.floor(serverMs / 60_000)
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

async function hmacCode(secret: string, label: string): Promise<string> {
  const enc = new TextEncoder()
  const subtle = globalThis.crypto.subtle
  const key = await subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await subtle.sign('HMAC', key, enc.encode(label)))
  let out = ''
  let buffer = 0
  let have = 0
  for (let i = 0; i < 5; i++) {
    buffer = (buffer << 8) | mac[i]
    have += 8
    while (have >= 5) {
      out += BASE32[(buffer >> (have - 5)) & 31]
      have -= 5
      buffer &= (1 << have) - 1
    }
  }
  return out
}

/** First 40 bits of HMAC-SHA256(secret, "kennko-wall:" + minute) as 8 lower-case base32 characters. */
export async function wallCode(secret: string, minute: number): Promise<string> {
  return hmacCode(secret, `kennko-wall:${minute}`)
}

/** Permanent static shop check-in code: first 40 bits of HMAC-SHA256(secret, "kennko-wall:static") as 8 base32 chars. */
export async function staticWallCode(secret: string): Promise<string> {
  return hmacCode(secret, 'kennko-wall:static')
}

export function checkinLink(url: string, code: string): string {
  return `${url}?c=${code}`
}

export type WallVisitor = { key: string; name: string; look: CatLook; endsAt: string }
/** Stages by visit key, beside the visitors: a till from before messy cats refuses a visitor with a field it does not know. */
export type VisitorMess = Record<string, CatMess>

export function isWallVisitor(x: unknown): x is WallVisitor {
  if (!isRecord(x)) return false
  const keys = Object.keys(x).sort().join(',')
  return (
    keys === 'endsAt,key,look,name' &&
    typeof x.key === 'string' &&
    typeof x.name === 'string' &&
    typeof x.endsAt === 'string' &&
    parseLook(x.look) !== null
  )
}

/** Two looks are the same cat's clothes when every slot matches, whatever order the keys came in. */
export function sameLook(a: CatLook | null | undefined, b: CatLook | null | undefined): boolean {
  if (!a || !b) return false
  return COSMETIC_SLOTS.every((slot) => (a[slot] ?? null) === (b[slot] ?? null))
}

/** A visit key as it travels with an order: a short opaque string, or null. */
export function cleanVisitorKey(x: unknown): string | null {
  return typeof x === 'string' && x.length > 0 && x.length <= 64 ? x : null
}

/**
 * The visiting cat that belongs to a customer, so an order uses the cat already walking the wall instead of a
 * second one that looks the same. The till never learns who a visitor is (a visit carries a per-visit key, a cat
 * name and a look, nothing else), so the match is by what both sides show: the cat's name and its look.
 *  - name and look both known: both must match;
 *  - only one known: that one must match, and only when exactly one visitor does.
 * Returns the visit key, or null when nobody (or more than one cat) fits.
 */
export function findVisitor(
  visitors: readonly Pick<WallVisitor, 'key' | 'name' | 'look'>[],
  cat: { name?: string | null; look?: CatLook | null },
): string | null {
  const name = cat.name ? normaliseCatName(cat.name).toLowerCase() : ''
  const look = cat.look ?? null
  if (!name && !look) return null
  const hits = visitors.filter((v) =>
    (!name || normaliseCatName(v.name).toLowerCase() === name) && (!look || sameLook(v.look, look)))
  if (name && look) return hits[0]?.key ?? null
  return hits.length === 1 ? hits[0]!.key : null
}
