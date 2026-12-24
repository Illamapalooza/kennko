import { describe, expect, it } from 'vitest'
import { ONE_BUTTON_GAMES, WALL_GAMES } from '@kennko/core'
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
})
