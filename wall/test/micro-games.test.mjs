import test from "node:test";
import assert from "node:assert/strict";
import { MICRO_GAMES, createMicroMatch, MICRO_LIMIT_S } from "../public/scene/micro-games.mjs";
import { drawMicroFrame } from "../public/scene/micro-render.mjs";
import { seededRandom } from "../public/scene/arcade-render.mjs";

const DT = 1 / 60;
const noop = new Proxy({}, { get: () => () => {}, set: () => true });
const finite = (v) => (typeof v === "number" ? Number.isFinite(v) : v && typeof v === "object" ? Object.values(v).every(finite) : true);

function play(id, seed, who) {
  const rand = seededRandom(seed);
  const { game, match, step } = createMicroMatch(id, rand);
  let t = 0;
  let draws = 0;
  while (match.winner === null && t < MICRO_LIMIT_S + 60) {
    const round = match.pause;
    step(DT, who.map((on, i) => on && match.pause === 0 && Boolean(game.bot(match.state, i, rand))));
    if (round === 0 && match.pause > 0 && match.point === "draw") draws++;
    if (Math.round(t * 60) % 30 === 0) {
      assert.ok(finite(match.state), `${id} state stays finite`);
      assert.deepEqual(JSON.parse(JSON.stringify(match.state)), match.state, `${id} state survives the network`);
      drawMicroFrame(noop, match, [{ coat: "ginger" }, { coat: "tuxedo" }], t);
    }
    t += DT;
  }
  return { match, t, draws };
}

for (const { id } of MICRO_GAMES) {
  test(`${id}: always ends, and neither side is favoured`, (ctx) => {
    let left = 0;
    let time = 0;
    let points = 0;
    const n = 60;
    for (let seed = 1; seed <= n; seed++) {
      const r = play(id, seed * 7919, [true, true]);
      assert.notEqual(r.match.winner, null);
      left += r.match.winner === 0 ? 1 : 0;
      time += r.t;
      points += r.match.score[0] + r.match.score[1];
    }
    ctx.diagnostic(`left wins ${left}/${n}, average ${(time / n).toFixed(0)}s, ${(points / n).toFixed(1)} points`);
    assert.ok(left >= n * 0.25 && left <= n * 0.75, `${id}: left won ${left}/${n}`);
    assert.ok(points / n >= 4, `${id} barely scores`);
  });
  test(`${id}: two idle cats still finish`, () => assert.notEqual(play(id, 5, [false, false]).match.winner, null));
}

test("quick paw: tapping before the bell gives the point away", () => {
  const { match, step } = createMicroMatch("quickpaw", seededRandom(3));
  step(DT, [true, false]);
  assert.deepEqual(match.score, [0, 1]);
});
