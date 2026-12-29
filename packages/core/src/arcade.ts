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
  { id: 'longcats', title: 'Long Cats', icon: '🐈', how: 'Slide or tap an arrow to turn. Do not bump into anyone.', modes: ['duel', 'party'] },
  { id: 'zoomies', title: 'Zoomies Cup', icon: '🏎️', how: 'Hold to run. Let go in red corners or spin out.', modes: ['duel', 'party'] },
  { id: 'sumo', title: 'Robo Vac Sumo', icon: '🤖', how: 'Hold to charge. Knock them off the rug.', modes: ['duel', 'party'] },
  { id: 'pickleball', title: 'Paw Pickleball', icon: '🏓', how: 'Tap to swing. Hit it high to smash. In the kitchen, let it bounce first.', modes: ['duel', 'party'] },
] as const satisfies readonly ArcadeEntry[]

/** Every game the wall can open, in the order players see them. */
export const WALL_GAMES = [
  { id: 'smash', title: 'Cat Smash', icon: '💥', how: 'Move, double-jump, attack, and Up-B recover. Higher % flies further. Knock rivals off the stage!', modes: ['duel', 'party'] },
  { id: 'tanks', title: 'Cat Tanks', icon: '🎯', how: 'Drive, aim, and fire. Crates hold power-ups. Last cat standing.', modes: ['duel', 'party'] },
  { id: 'wild', title: 'Wild Paws', icon: '🧁', how: 'Take turns. Judge the distance, then throw.', modes: ['duel', 'party'] },
  ...ONE_BUTTON_GAMES,
  { id: 'tug', title: 'Tug-of-Brew', icon: '🪢', how: 'Tap fast to pull the latte to your side. Four cats make two teams.', modes: ['duel', 'party'] },
  { id: 'hockey', title: 'Cafe Air Hockey', icon: '🏒', how: 'Move your paddle. First to 5 goals.', modes: ['duel'] },
  { id: 'derby', title: 'Cat Derby', icon: '🏁', how: 'Tap fast to sprint to the finish.', modes: ['duel', 'party'] },
] as const satisfies readonly ArcadeEntry[]

export type OneButtonGameId = (typeof ONE_BUTTON_GAMES)[number]['id']
export type WallGameId = (typeof WALL_GAMES)[number]['id']

export type TableEntry = {
  id: string
  title: string
  icon: string
  how: string
  kind: 'board' | 'party' | 'night'
  /** Fewest and most cats that play. A party game can also have a host who does not play. */
  players: readonly [number, number]
  time: string
}

/**
 * Board games and the long Game Night games are played on phones, and the wall shows one only when asked. Party games have a host, and take the wall when it is free.
 * The rules are in wall/public/tables; the same website test keeps this list in step with them.
 */
export const TABLE_GAMES = [
  { id: 'dama', title: 'Dama', icon: '⚫', kind: 'board', players: [2, 2], time: '5 to 10 min', how: 'Move diagonally and jump to capture. You must take the longest capture. Reach the far side to become a flying king.' },
  { id: 'chess', title: 'Chess', icon: '♞', kind: 'board', players: [2, 2], time: '10 min or more', how: 'The full rules, with castling and en passant. Pawns become queens.' },
  { id: 'sea', title: 'Sea Battle', icon: '⛵', kind: 'board', players: [2, 2], time: '5 to 8 min', how: 'Hide your boats on your phone, then guess where the other fleet is. A hit shoots again.' },
  { id: 'memory', title: 'Memory Match', icon: '🃏', kind: 'board', players: [2, 4], time: '3 to 4 min', how: 'Flip two cards. Find a pair to keep it and go again.' },
  { id: 'shift', title: 'Coffee Shift', icon: '☕', kind: 'board', players: [2, 2], time: '3 to 5 min', how: 'Pick a secret card each round. Brew beats Serve, Serve beats Pour, Pour beats Brew. First to five stars or most after nine rounds wins.' },
  { id: 'catbattle', title: 'Coffee Shift · Cat Battle', icon: '🐾', kind: 'board', players: [2, 2], time: '2 to 4 min', how: 'Choose three of eight cats. Tap one each round. Win by knockout or lead on health after nine rounds.' },
  { id: 'werewolf', title: 'Werewolf', icon: '🐺', kind: 'party', players: [5, 8], time: '10 to 15 min', how: 'Secret roles on every phone. The werewolf strikes at night, then the café talks and votes.' },
  { id: 'impostor', title: 'Impostor', icon: '🕵️', kind: 'party', players: [4, 8], time: '4 to 6 min', how: 'Everyone gets the same word except one cat. Say one clue each, then vote for the faker.' },
  { id: 'charades', title: 'Charades', icon: '🎭', kind: 'party', players: [4, 8], time: '5 to 8 min', how: 'Act out the word on your phone, no talking. Your team guesses as many as it can before time runs out.' },
  { id: 'taboo', title: "Don't Say It", icon: '🤐', kind: 'party', players: [4, 8], time: '5 to 8 min', how: 'Describe the word without the five banned ones. The other team buzzes if you slip.' },
  { id: 'dream', title: 'Dream Cards', icon: '🌙', kind: 'party', players: [4, 8], time: '10 to 15 min', how: 'The storyteller gives a clue for a strange picture. Everyone plays a card that fits, then votes for the real one.' },
  { id: 'catpoly', title: 'Catpoly', icon: '🏘️', kind: 'night', players: [2, 6], time: '20 to 90 min', how: 'Roll, buy places around Butuan, and charge rent. Trade to own a whole colour, open cafes, and be the richest cat in town.' },
] as const satisfies readonly TableEntry[]
export type TableGameId = (typeof TABLE_GAMES)[number]['id']
/** The most cats one result can hold. */
export const RACERS_MAX = 8

/** Played alone on the phone; the wall never shows these. */
export const SOLO_ONLY_GAMES = ['hop', 'rush'] as const
/** Taken out of the Arcade in December 2026. Old results keep their name, and a wall not updated yet may still send one. */
export const RETIRED_GAMES = ['catch', 'pour', 'snatch', 'plank', 'twin', 'quickpaw', 'bomb'] as const

export type ArcadeGameId = WallGameId | TableGameId | (typeof SOLO_ONLY_GAMES)[number] | (typeof RETIRED_GAMES)[number]
export const ARCADE_GAME_IDS: [ArcadeGameId, ...ArcadeGameId[]] = ['derby', ...WALL_GAMES.map((g) => g.id).filter((id) => id !== 'derby'), ...TABLE_GAMES.map((g) => g.id), ...SOLO_ONLY_GAMES, ...RETIRED_GAMES]

export const isWallGame = (id: unknown): id is WallGameId => WALL_GAMES.some((g) => g.id === id)
export const isOneButtonGame = (id: unknown): id is OneButtonGameId => ONE_BUTTON_GAMES.some((g) => g.id === id)
export const wallGameTitle = (id: WallGameId): string => WALL_GAMES.find((g) => g.id === id)!.title
