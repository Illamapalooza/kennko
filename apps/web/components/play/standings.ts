import type { ArcadeGame, SyncedRacer } from './PhoneGameStage'
import { isTeamGame, TEAM_NAMES } from '@/lib/cafe/scene/micro-games.mjs'

/** One line of the score strip: a cat, or a whole team. */
export type Standing = {
  key: string
  name: string
  value: string
  /** Its colour in the game, or null where colours mean nothing. */
  lane: number | null
  me: boolean
  out: boolean
  turn: boolean
  /** Only once the game is over. */
  place: number | null
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function valueOf(game: ArcadeGame, r: SyncedRacer, over: boolean): string {
  const score = r.score ?? 0
  if (game === 'derby') return r.finishedMs ? `${(r.finishedMs / 1000).toFixed(1)}s` : `${Math.round(r.progress)}%`
  if (game === 'smash') return over ? count(score, 'KO', 'KOs') : r.out ? 'KO’d' : `${r.hits ?? 0}★ · ${Math.round(r.progress)}%`
  if (game === 'tanks') return r.out && !over ? 'Dizzy' : count(score, 'win', 'wins')
  if (game === 'wild') return over ? `${score} damage` : r.out ? 'Out' : `${Math.round(r.progress)} health`
  if (game === 'tug') return `${Math.round(r.progress)}%`
  return String(score)
}

/** How everyone is doing, for a phone that may be the only screen this game has. */
export function standings(game: ArcadeGame, racers: SyncedRacer[], meId: string, { over = false, turn = null }: { over?: boolean; turn?: number | null } = {}): Standing[] {
  const teams = isTeamGame(game, racers.length) || (game === 'tug' && racers.length > 2)
  const rows: Standing[] = teams
    ? [0, 1].map((side) => {
        const cats = racers.filter((r) => r.lane % 2 === side)
        return {
          key: `team-${side}`, name: `${TEAM_NAMES[side]}: ${cats.map((r) => r.name).join(', ')}`, value: cats[0] ? valueOf(game, cats[0], over) : '0',
          lane: side, me: cats.some((r) => r.id === meId), out: false, turn: false, place: over ? (cats[0]?.rank ?? null) : null,
        }
      })
    : racers.map((r) => ({
        key: r.id, name: r.name, value: valueOf(game, r, over), lane: game === 'derby' ? null : r.lane, me: r.id === meId,
        out: Boolean(r.out) && !over, turn: !over && turn === r.lane, place: over ? r.rank : null,
      }))
  // Places change all through a race; everywhere else a cat keeps its spot in the strip, so eyes find it again.
  if (over) return rows.sort((a, b) => (a.place ?? 9) - (b.place ?? 9))
  if (game !== 'derby') return rows
  const rank = new Map(racers.map((r) => [r.id, r.rank]))
  return rows.sort((a, b) => (rank.get(a.key) ?? 9) - (rank.get(b.key) ?? 9))
}
