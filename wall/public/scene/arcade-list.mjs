// Every game the wall can open, by id. The till, website and API read the same list from packages/core/src/arcade.ts;
// apps/web/lib/cafe/arcade-list.test.ts fails if the two drift apart.
import { MICRO_GAMES } from "./micro-games.mjs";

export const WALL_GAMES = {
  derby: "Cat Derby",
  tanks: "Cat Tanks",
  tug: "Tug-of-Brew",
  hockey: "Cafe Air Hockey",
  twin: "Twin Baristas",
  ...Object.fromEntries(MICRO_GAMES.map((g) => [g.id, g.title])),
};
export const isWallGame = (id) => typeof id === "string" && Object.hasOwn(WALL_GAMES, id);
