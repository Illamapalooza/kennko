import { describe, expect, it } from 'vitest'
import { WALL_GAMES } from '@kennko/core'
import { standings } from './standings'
import type { SyncedRacer } from './PhoneGameStage'

const cat = (lane: number, more: Partial<SyncedRacer> = {}): SyncedRacer => ({
  id: `c${lane}`, name: `Cat ${lane}`, lane, progress: 0, score: 0, rank: lane + 1, boosted: false, usedBoost: false, finishedMs: null, isBot: false, ...more,
})

describe('standings', () => {
  it('has a line for every cat or team in every game', () => {
    for (const g of WALL_GAMES) {
      const two = standings(g.id, [cat(0), cat(1)], 'c1')
      expect(two.map((r) => r.me), g.id).toEqual([false, true])
      const four = standings(g.id, [0, 1, 2, 3].map((i) => cat(i)), 'c3')
      expect([2, 4], g.id).toContain(four.length)
      expect(four.filter((r) => r.me), g.id).toHaveLength(1)
    }
  })

  it('says whose turn it is, who is out, and how much health is left', () => {
    const rows = standings('wild', [cat(0, { progress: 40 }), cat(1, { out: true }), cat(2, { progress: 90 })], 'c0', { turn: 2 })
    expect(rows.map((r) => [r.value, r.out, r.turn])).toEqual([['40 health', false, false], ['Out', true, false], ['90 health', false, true]])
    expect(standings('tanks', [cat(0, { score: 1 }), cat(1, { out: true, score: 2 })], 'c0').map((r) => r.value)).toEqual(['1 win', 'Dizzy'])
    expect(standings('smash', [cat(0, { hits: 2, progress: 64 }), cat(1, { hits: 0, out: true, score: 1 })], 'c0').map((r) => r.value)).toEqual(['2★ · 64%', 'KO’d'])
  })

  it('orders a race by place, and every game by place once it is over', () => {
    expect(standings('derby', [cat(0, { rank: 2, progress: 30 }), cat(1, { rank: 1, progress: 55.4 })], 'c0').map((r) => r.value)).toEqual(['55%', '30%'])
    const over = standings('tanks', [cat(0, { rank: 2, score: 2, out: true }), cat(1, { rank: 1, score: 3 })], 'c0', { over: true })
    expect(over.map((r) => [r.place, r.name, r.value])).toEqual([[1, 'Cat 1', '3 wins'], [2, 'Cat 0', '2 wins']])
  })

  it('puts a tug-of-brew foursome in two teams', () => {
    const rows = standings('tug', [0, 1, 2, 3].map((i) => cat(i, { progress: i % 2 ? 35 : 65 })), 'c3')
    expect(rows.map((r) => [r.value, r.me])).toEqual([['65%', false], ['35%', true]])
    expect(rows[1]!.name).toContain('Cat 1, Cat 3')
  })
})
