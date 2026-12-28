import { COAT_KEYS, SLOTS } from '@kennko/cats/pixel'
import { describe, expect, it } from 'vitest'
import { catCare, catMess, shownLook, COSMETIC_SLOTS, STARTER_COATS, checkCatName, normaliseCatName, checkinLink, CHECKIN_URL, isWallVisitor, parseLook, staticWallCode, wallCode, wallMinute, cleanVisitorKey, findVisitor, sameLook } from './index.ts'

const ok = (raw: string) => {
  const r = checkCatName(raw)
  return r.ok ? r.name : null
}

describe('checkCatName', () => {
  it('trims and collapses spaces', () => expect(ok('  Mochi   Bun ')).toBe('Mochi Bun'))
  it('accepts accents', () => expect(ok('Niño')).toBe('Niño'))
  it('refuses 17 characters, empty, markup and emoji', () => {
    expect(checkCatName('a'.repeat(17))).toEqual({ ok: false, message: 'Up to 16 letters or numbers.' })
    expect(checkCatName('')).toEqual({ ok: false, message: 'Up to 16 letters or numbers.' })
    expect(checkCatName('<b>')).toEqual({ ok: false, message: "Letters, numbers, spaces and . , ' ! ? & - only." })
    expect(checkCatName('Mochi 🐱').ok).toBe(false)
  })
  it('limits digits', () => {
    expect(ok('Cat 202')).toBe('Cat 202')
    expect(checkCatName('Cat 2025')).toEqual({ ok: false, message: 'Too many numbers in a row.' })
    expect(ok('R2 D2 C3')).toBe('R2 D2 C3')
    expect(checkCatName('091 712 345')).toEqual({ ok: false, message: 'No more than 4 numbers.' })
  })
})

describe('checkCatName unicode', () => {
  it('accepts exactly 16, refuses 17', () => {
    expect(ok('a'.repeat(16))).toBe('a'.repeat(16))
    expect(checkCatName('a'.repeat(17)).ok).toBe(false)
  })
  it('treats precomposed and combining ñ the same', () => {
    const pre = 'Ni\u00f1o'
    const comb = 'Nin\u0303o'
    expect(ok(pre)).toBe(pre)
    expect(ok(comb)).toBe(pre)
    expect(normaliseCatName(comb)).toBe(pre)
    expect(ok('N' + 'n\u0303'.repeat(15))).not.toBeNull()
    expect(ok('a'.repeat(15) + 'n\u0303')).not.toBeNull()
    // a + combining tilde composes to one character, so 16 a's and a tilde are still 16
    expect(checkCatName('a'.repeat(16) + '\u0303').ok).toBe(true)
  })
  it('refuses mark-only and punctuation-only names', () => {
    for (const bad of ['\u0301', '...', '---', '! ?', '&']) expect(checkCatName(bad).ok).toBe(false)
  })
})

describe('core and cats agree', () => {
  it('has the same slots, in the same order', () => expect([...COSMETIC_SLOTS]).toEqual(SLOTS))
  it('starter coats are real coats', () => {
    for (const c of STARTER_COATS) expect(COAT_KEYS).toContain(c)
  })
  it('non-coat slots match', () => {
    expect(COSMETIC_SLOTS.filter((s) => s !== 'coat')).toEqual(SLOTS.filter((s) => s !== 'coat'))
  })
})

describe('wall code', () => {
  it('is deterministic, 8 base32 characters', async () => {
    const a = await wallCode('test-secret', 29_000_000)
    expect(a).toMatch(/^[a-z2-7]{8}$/)
    expect(await wallCode('test-secret', 29_000_000)).toBe(a)
  })
  it('matches the pinned vector', async () => {
    expect(await wallCode('test-secret', 29_000_000)).toBe('yxyemrb6')
  })
  it('differs by minute and by secret', async () => {
    const a = await wallCode('test-secret', 29_000_000)
    expect(await wallCode('test-secret', 29_000_001)).not.toBe(a)
    expect(await wallCode('other-secret', 29_000_000)).not.toBe(a)
  })
  it('is accepted for the current and previous minute only', async () => {
    const m = wallMinute(29_000_000 * 60_000 + 5)
    const accepted = new Set([await wallCode('s', m), await wallCode('s', m - 1)])
    expect(accepted.has(await wallCode('s', m))).toBe(true)
    expect(accepted.has(await wallCode('s', m - 1))).toBe(true)
    expect(accepted.has(await wallCode('s', m + 1))).toBe(false)
    expect(accepted.has(await wallCode('s', m - 2))).toBe(false)
  })
  it('floors the minute', () => expect(wallMinute(60_000 * 5 + 59_999)).toBe(5))
  it('builds the link', () => expect(checkinLink(CHECKIN_URL, 'abcd2345')).toBe('https://kennkokape.com/here?c=abcd2345'))
  it('derives a deterministic static wall code distinct from minute codes and other secrets', async () => {
    const s = await staticWallCode('test-secret')
    expect(s).toMatch(/^[a-z2-7]{8}$/)
    expect(await staticWallCode('test-secret')).toBe(s)
    expect(await staticWallCode('other-secret')).not.toBe(s)
    expect(await wallCode('test-secret', 29_000_000)).not.toBe(s)
  })
})

describe('parseLook', () => {
  it('needs a coat', () => expect(parseLook({ hat: 'crown' })).toBeNull())
  it('refuses unknown keys and non-strings', () => {
    expect(parseLook({ coat: 'ginger', tail: 'x' })).toBeNull()
    expect(parseLook({ coat: 'ginger', hat: 3 })).toBeNull()
    expect(parseLook(null)).toBeNull()
    expect(parseLook({ coat: '' })).toBeNull()
  })
  it('round-trips', () => {
    const look = { coat: 'ginger', hat: 'crown', held: 'fish' }
    expect(parseLook(look)).toEqual(look)
  })
})

describe('isWallVisitor', () => {
  const v = { key: 'k', name: 'Mochi', look: { coat: 'ginger' }, endsAt: '2026-01-01T00:00:00.000Z' }
  it('accepts exactly the four keys', () => expect(isWallVisitor(v)).toBe(true))
  it('refuses an extra key or a missing one', () => {
    expect(isWallVisitor({ ...v, customerId: 'x' })).toBe(false)
    const { endsAt: _e, ...rest } = v
    expect(isWallVisitor(rest)).toBe(false)
  })
})

describe('one cat per customer', () => {
  const mochi = { key: 'a', name: 'Mochi', look: { coat: 'ginger', hat: 'beanie' } }
  const kape = { key: 'b', name: 'Kape', look: { coat: 'black' } }
  const twin = { key: 'c', name: 'Biko', look: { coat: 'black' } }

  it('sameLook ignores key order and treats a missing slot as empty', () => {
    expect(sameLook({ coat: 'ginger', hat: 'beanie' }, { hat: 'beanie', coat: 'ginger' })).toBe(true)
    expect(sameLook({ coat: 'ginger' }, { coat: 'ginger', hat: 'beanie' })).toBe(false)
    expect(sameLook(null, { coat: 'ginger' })).toBe(false)
  })

  it('finds a cat by name and look together', () => {
    expect(findVisitor([mochi, kape], { name: 'Mochi', look: { coat: 'ginger', hat: 'beanie' } })).toBe('a')
    expect(findVisitor([mochi, kape], { name: ' mochi ', look: { hat: 'beanie', coat: 'ginger' } })).toBe('a')
    expect(findVisitor([mochi, kape], { name: 'Mochi', look: { coat: 'black' } })).toBeNull()
  })

  it('with only a name or only a look, matches when exactly one cat fits', () => {
    expect(findVisitor([mochi, kape], { name: 'Kape' })).toBe('b')
    expect(findVisitor([mochi, kape], { look: { coat: 'black' } })).toBe('b')
    expect(findVisitor([mochi, kape, twin], { look: { coat: 'black' } })).toBeNull()
    expect(findVisitor([mochi, kape, twin], { name: 'Biko', look: { coat: 'black' } })).toBe('c')
  })

  it('finds nobody for a customer with no cat', () => {
    expect(findVisitor([mochi], { name: null, look: null })).toBeNull()
    expect(findVisitor([], { name: 'Mochi' })).toBeNull()
  })

  it('a visit key is a short non-empty string or nothing', () => {
    expect(cleanVisitorKey('abc')).toBe('abc')
    expect(cleanVisitorKey('')).toBeNull()
    expect(cleanVisitorKey('x'.repeat(65))).toBeNull()
    expect(cleanVisitorKey(12)).toBeNull()
  })
})

describe('catMess', () => {
  const now = new Date('2026-12-27T04:00:00Z')
  const ago = (days: number, ms = 0) => new Date(now.getTime() - days * 86_400_000 + ms)
  it('starts at 3 days, 1 week and 2 weeks', () => {
    expect([catMess(now, now), catMess(ago(3, 1), now)]).toEqual([0, 0])
    expect([catMess(ago(3), now), catMess(ago(7, 1), now)]).toEqual([1, 1])
    expect([catMess(ago(7), now), catMess(ago(14, 1), now)]).toEqual([2, 2])
    expect([catMess(ago(14), now), catMess(ago(400), now)]).toEqual([3, 3])
  })
  it('a till clock ahead of the server is not messy', () => expect(catMess(ago(-1), now)).toBe(0))
  it('a shown look carries the mess, and can never be stored', () => {
    expect(shownLook({ coat: 'ginger' }, 0)).toEqual({ coat: 'ginger' })
    expect(shownLook({ coat: 'ginger' }, 2)).toEqual({ coat: 'ginger', mess: 2 })
    expect(parseLook(shownLook({ coat: 'ginger' }, 2))).toBeNull()
  })
})

describe('catCare: an order is one step cleaner, and a game after it is the full clean', () => {
  const start = new Date('2026-12-01T04:00:00Z')
  const day = (n: number) => start.getTime() + n * 86_400_000
  const care = (ordered: number[], played: number[], now: number) => catCare(start, ordered.map(day), played.map(day), new Date(day(now)))
  it('an order takes one step off, and the cat gets messier from there', () => {
    expect(care([], [], 20)).toEqual({ mess: 3, playToClean: false })
    expect(care([20], [], 20)).toEqual({ mess: 2, playToClean: true })
    expect(care([20, 20.1], [], 20.1)).toEqual({ mess: 1, playToClean: true })
    expect(care([20, 20.1, 20.2], [], 20.2)).toEqual({ mess: 0, playToClean: false })
    // Dirty again after one order: 7 more days to very messy, as for any dirty cat.
    expect([care([20], [], 26.9).mess, care([20], [], 27).mess]).toEqual([2, 3])
  })
  it('regular orders keep a clean cat clean', () => {
    expect(care([2, 4, 6, 8], [], 10.9).mess).toBe(0)
    expect(care([2, 4, 6, 8], [], 11).mess).toBe(1)
  })
  it('a game cleans fully only within 3 days after an order', () => {
    expect(care([20], [20.01], 20.01)).toEqual({ mess: 0, playToClean: false })
    expect(care([20], [22.9], 22.9).mess).toBe(0)
    expect(care([20], [23.1], 23.1)).toEqual({ mess: 2, playToClean: false })
    expect(care([], [20], 20).mess).toBe(3)
    expect(care([20], [19.9], 20).mess).toBe(2)
  })
  it('a game does nothing for a clean cat, so only orders keep it clean', () => {
    expect(care([2], [4], 5).mess).toBe(1)
  })
  it('lists in any order give the same answer', () => {
    expect(care([20.1, 2, 20], [], 20.1)).toEqual(care([2, 20, 20.1], [], 20.1))
  })
})
