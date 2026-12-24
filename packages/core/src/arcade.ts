/**
 * The Arcade's games: one list for the website, the till and the API. The wall imports nothing from the apps, so it
 * keeps its own copy of the ids and titles in wall/public/scene/arcade-list.mjs (a website test compares the two).
 */
export type ArcadeEntry = {
  id: string
  title: string
  icon: string
  /** How to play, in one short line. */
  how: string
  /** Where phones offer it. A 'duel' needs exactly two cats, a 'party' takes more. */
  modes: readonly ('duel' | 'party')[]
}

/** One button per cat. Those with a 'party' mode take up to four cats. Also playable alone against the computer. */
export const ONE_BUTTON_GAMES = [
  { id: 'shootout', title: 'Bean Shootout', icon: '🤠', how: 'One bean at a time. Tap to shoot past the sacks.', modes: ['duel'] },
  { id: 'toss', title: 'Croissant Toss', icon: '🥐', how: 'Tap to jump. Tap again in the air to throw.', modes: ['duel'] },
  { id: 'planes', title: 'Paper Planes', icon: '✈️', how: 'Tap to dash where you point. Grab bubbles, bump planes.', modes: ['duel', 'party'] },
  { id: 'football', title: 'Cat Football', icon: '⚽', how: 'Your cat spins. Tap to dash that way.', modes: ['duel'] },
  { id: 'rockets', title: 'Rocket Cats', icon: '🚀', how: 'Hold to fly up. Outlast the other cats.', modes: ['duel', 'party'] },
  { id: 'longcats', title: 'Long Cats', icon: '🐈', how: 'Tap to turn right. Do not bump into anyone.', modes: ['duel', 'party'] },
  { id: 'zoomies', title: 'Zoomies Cup', icon: '🏎️', how: 'Hold to run. Let go in red corners or spin out.', modes: ['duel', 'party'] },
  { id: 'sumo', title: 'Robo Vac Sumo', icon: '🤖', how: 'Hold to charge. Knock them off the rug.', modes: ['duel', 'party'] },
  { id: 'pickleball', title: 'Paw Pickleball', icon: '🏓', how: 'Tap to swing. Hit it high to smash. In the kitchen, let it bounce first.', modes: ['duel', 'party'] },
] as const satisfies readonly ArcadeEntry[]

/** Every game the wall can open, in the order players see them. */
export const WALL_GAMES = [
  { id: 'tanks', title: 'Cat Tanks', icon: '🎯', how: 'Drive, aim, and fire. Crates hold power-ups. Last cat standing.', modes: ['duel', 'party'] },
  { id: 'wild', title: 'Wild Paws', icon: '🧁', how: 'Take turns. Judge the distance on the big screen, then throw.', modes: ['duel', 'party'] },
  ...ONE_BUTTON_GAMES,
  { id: 'tug', title: 'Tug-of-Brew', icon: '🪢', how: 'Tap fast to pull the latte to your side. Four cats make two teams.', modes: ['duel', 'party'] },
  { id: 'hockey', title: 'Cafe Air Hockey', icon: '🏒', how: 'Move your paddle. First to 5 goals.', modes: ['duel'] },
  { id: 'derby', title: 'Cat Derby', icon: '🏁', how: 'Tap fast to sprint to the finish.', modes: ['duel', 'party'] },
] as const satisfies readonly ArcadeEntry[]

export type OneButtonGameId = (typeof ONE_BUTTON_GAMES)[number]['id']
export type WallGameId = (typeof WALL_GAMES)[number]['id']

/** Played alone on the phone; the wall never shows these. */
export const SOLO_ONLY_GAMES = ['hop', 'rush'] as const
/** Taken out of the Arcade in December 2026. Old results keep their name, and a wall not updated yet may still send one. */
export const RETIRED_GAMES = ['catch', 'pour', 'snatch', 'plank', 'twin', 'quickpaw'] as const

export type ArcadeGameId = WallGameId | (typeof SOLO_ONLY_GAMES)[number] | (typeof RETIRED_GAMES)[number]
export const ARCADE_GAME_IDS: [ArcadeGameId, ...ArcadeGameId[]] = ['derby', ...WALL_GAMES.map((g) => g.id).filter((id) => id !== 'derby'), ...SOLO_ONLY_GAMES, ...RETIRED_GAMES]

export const isWallGame = (id: unknown): id is WallGameId => WALL_GAMES.some((g) => g.id === id)
export const isOneButtonGame = (id: unknown): id is OneButtonGameId => ONE_BUTTON_GAMES.some((g) => g.id === id)
export const wallGameTitle = (id: WallGameId): string => WALL_GAMES.find((g) => g.id === id)!.title
