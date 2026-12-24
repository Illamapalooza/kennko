import { describe, expect, it } from 'vitest'
import { ONE_BUTTON_GAMES, TABLE_GAMES, WALL_GAMES } from '@kennko/core'
import { TABLE_GAMES as TABLE_RULES } from '../../../../wall/public/tables/tables.mjs'
import { WALL_GAMES as ON_THE_WALL } from './scene/arcade-list.mjs'
import { MICRO_GAMES } from './scene/micro-games.mjs'

describe('the Arcade list', () => {
  it('is the same on the wall as on the website, till and API', () => {
    expect(ON_THE_WALL).toEqual(Object.fromEntries(WALL_GAMES.map((g) => [g.id, g.title])))
  })
  it('describes each one-button duel the way the game itself does', () => {
    expect(ONE_BUTTON_GAMES.map(({ id, title, how }) => ({ id, title, how }))).toEqual(
      MICRO_GAMES.map(({ id, title, how }) => ({ id, title, how })),
    )
  })
  it('describes each board and party game the way its rules do', () => {
    expect(TABLE_GAMES.map(({ id, title, kind, players, time, how }) => ({ id, title, kind, players: [...players], time, how }))).toEqual(
      TABLE_RULES.map((g) => ({ id: g.id, title: g.title, kind: g.kind, players: [g.n[0], g.n.at(-1)], time: g.time, how: g.how })),
    )
  })
})
