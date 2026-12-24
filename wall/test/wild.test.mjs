import test from "node:test";
import assert from "node:assert/strict";
import { createBotDriver } from "../public/scene/arcade-bots.mjs";
import { seededRandom } from "../public/scene/arcade-render.mjs";
import { drawWildFrame } from "../public/scene/wild-render.mjs";
import { CLOSE_UP, aimLine, closeUpAt, WILD_AWAY_TURN_S, WILD_HP, WILD_TURN_S, buildHills, createWildEngine, digCrater, wildNews, wildView } from "../public/scene/wild.mjs";

const cat = (i, mode) => ({ customerId: `c${i}`, name: `Cat ${i}`, look: { coat: "ginger" }, mode });

function table(n = 2, seed = 5, opts = {}) {
  let t = 1_000_000;
  const events = [];
  const eng = createWildEngine({ now: () => t, rand: seededRandom(seed), ...opts });
  for (let i = 0; i < n; i++) eng.join(cat(i, n > 2 ? "party" : "duel"));
  if (eng.snapshot().phase === "lobby") eng.startRace();
  const run = (seconds, each) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) { t += 1000 / 60; each?.(); events.push(...eng.tick(1000 / 60)); }
  };
  return { eng, run, events, wild: () => eng.snapshot().wild, up: () => `c${eng.snapshot().wild.turn}` };
}
const started = (...args) => { const g = table(...args); g.run(3.1); return g; };

test("hills: the same seed gives the same hills, and a crater only ever lowers the ground", () => {
  for (const cats of [2, 4]) {
    const { w, h } = wildView(cats);
    const a = buildHills(42, cats);
    assert.deepEqual(a, buildHills(42, cats));
    assert.notDeepEqual(a, buildHills(43, cats));
    assert.equal(a.length, w);
    const dug = Float32Array.from(a);
    digCrater(dug, [100, Math.round(a[100]), 17], h - 6);
    assert.ok(dug[100] > a[100] + 10);
    assert.ok(dug.every((y, x) => y >= a[x] && y <= h - 6));
    assert.equal(dug[140], a[140], "ground outside the crater stays");
  }
});

test("only the cat whose turn it is can throw, and one press is one throw", () => {
  const g = started();
  const me = g.up();
  const other = me === "c0" ? "c1" : "c0";
  g.eng.input({ customerId: other, angle: -1, power: 0.5, shots: 1 });
  assert.equal(g.wild().stage, "aim", "the other cat has to wait");
  g.eng.input({ customerId: me, angle: -Math.PI / 2, power: 0.2, shots: 1 });
  assert.equal(g.wild().stage, "fly");
  g.run(6);
  assert.equal(g.up(), other);
  g.eng.input({ customerId: other, shots: 1 }); // the press from before, sent again
  assert.equal(g.wild().stage, "aim", "an old press never throws later");
  g.eng.input({ customerId: other, shots: 2 });
  assert.equal(g.wild().stage, "fly");
});

test("a turn runs out after 15 seconds, and sooner for a cat that has gone away", () => {
  const g = started(2);
  const first = g.up();
  assert.ok(Math.abs(g.wild().left - WILD_TURN_S) < 0.3);
  g.run(WILD_TURN_S);
  assert.notEqual(g.up(), first);
  g.run(WILD_TURN_S * 3 + 0.2);
  assert.equal(g.up(), first);
  assert.ok(g.wild().left <= WILD_AWAY_TURN_S);
});

test("a throw at your own feet hurts you, digs a crater and scores nothing", () => {
  const g = started();
  const me = g.up();
  g.eng.input({ customerId: me, angle: Math.PI / 2, power: 1, shots: 1 });
  g.run(0.5);
  const s = g.eng.snapshot();
  const mine = s.racers.find((r) => r.id === me);
  assert.ok(mine.progress < WILD_HP);
  assert.equal(mine.score, 0);
  assert.equal(s.wild.craters.length, 1);
  assert.match(wildNews(s).text, /Oops/);
});

test("computer cats finish matches with 2, 3 and 4 cats, and the result is well formed", () => {
  for (const n of [2, 3, 4]) {
    const g = started(n, 20 + n);
    const driver = createBotDriver("wild", Array.from({ length: n }, (_, i) => `c${i}`), seededRandom(n));
    for (let i = 0; i < 260 && !g.events.some((e) => e.type === "raceFinished"); i++) g.run(1, () => driver.step(g.eng, 1000 / 60));
    const { payload } = g.events.find((e) => e.type === "raceFinished");
    assert.equal(payload.game, "wild");
    assert.deepEqual(payload.entries.map((e) => e.rank), Array.from({ length: n }, (_, i) => i + 1));
    assert.equal(payload.winnerCustomerId, payload.entries[0].customerId);
    assert.ok(payload.entries.every((e) => e.finishTimeMs <= 60_000 && Number.isInteger(e.tapCount)));
  }
});

test("a match nobody plays still ends, and nobody counts as active", () => {
  const g = started();
  g.run(300);
  const { payload } = g.events.find((e) => e.type === "raceFinished");
  assert.ok(payload.entries.every((e) => e.tapCount === 0));
});

test("the wall follows the referee's phone: same hills, same health, same winner", () => {
  const host = started(3, 9);
  const wall = table(3, 77);
  const link = () => ({ ...host.eng.snapshot(), raceId: wall.eng.snapshot().raceId });
  const driver = createBotDriver("wild", ["c0", "c1", "c2"], seededRandom(4));
  let done = null;
  for (let i = 0; i < 260 * 15 && !done?.finished; i++) {
    host.run(1 / 15, () => driver.step(host.eng, 1000 / 60));
    done = wall.eng.applyHostFrame(JSON.parse(JSON.stringify(link())));
    if (!done.finished) wall.run(1 / 15);
    const [a, b] = [host.wild(), wall.wild()];
    assert.equal(b.seed, a.seed);
    assert.deepEqual(b.craters, a.craters);
    assert.deepEqual(b.cats.map((c) => c[1]), a.cats.map((c) => c[1]));
  }
  assert.equal(done.finished, true);
  assert.equal(done.payload.winnerCustomerId, host.eng.snapshot().winner.id);
});

test("damaged or foreign frames are ignored", () => {
  const g = started();
  const good = JSON.parse(JSON.stringify(g.eng.snapshot()));
  const before = JSON.stringify(g.wild().cats);
  const bad = [null, {}, { ...good, raceId: "other" }];
  for (const wild of [
    { ...good.wild, turn: 9 }, { ...good.wild, stage: "dance" }, { ...good.wild, stage: "fly", shot: null },
    { ...good.wild, craters: [[1, 2]] }, { ...good.wild, craters: Array(500).fill([1, 1, 1]) }, { ...good.wild, craters: [[1, 1, 1e5]] },
    { ...good.wild, cats: good.wild.cats.slice(1) }, { ...good.wild, cats: [[null], [null]] },
    { ...good.wild, boom: { x: 1, y: 1, by: 0, hurt: [[7, 3]] } }, { ...good.wild, boom: { x: 1, y: 1, by: 0, hurt: [null] } },
  ]) bad.push({ ...good, wild });
  for (const frame of bad) assert.deepEqual(g.eng.applyHostFrame(frame), { finished: false });
  assert.equal(JSON.stringify(g.wild().cats), before);
  g.run(WILD_TURN_S);
  assert.equal(g.wild().turnNo, 2, "still its own referee");
});

test("if the referee's phone disappears, the best of the others wins", () => {
  const g = started(3);
  g.eng.applyHostFrame(JSON.parse(JSON.stringify(g.eng.snapshot())));
  g.run(7);
  const { payload } = g.events.find((e) => e.type === "raceFinished");
  assert.notEqual(payload.winnerCustomerId, "c0");
});

test("walking: only on your turn, uses up stamina, and a fresh bar comes with every turn", () => {
  const g = started(2, 12);
  const me = g.up();
  const other = me === "c0" ? "c1" : "c0";
  const cat = (id) => g.eng.snapshot().racers.find((r) => r.id === id);
  const from = { me: cat(me).x, other: cat(other).x };
  const way = from.me < from.other ? 1 : -1;
  g.run(6, () => { g.eng.input({ customerId: me, walk: way }); g.eng.input({ customerId: other, walk: -way }); });
  const walked = Math.abs(cat(me).x - from.me);
  assert.ok(walked > 8 && walked <= 71, `walked ${walked}`);
  assert.equal(cat(other).x, from.other, "the other cat stays put");
  assert.ok(cat(me).stamina < 0.9);
  assert.ok(Math.abs(cat(me).y - buildHills(g.wild().seed, 2)[Math.round(cat(me).x)]) < 1, "stands on the ground");
  g.run(WILD_TURN_S);
  assert.equal(g.up(), other);
  assert.ok(cat(other).stamina > 0.9);
});

test("walking stops by itself when the phone goes silent, and cats never walk through each other", () => {
  const g = started(2, 12);
  const me = g.up();
  const x = () => g.eng.snapshot().racers.find((r) => r.id === me).x;
  g.eng.input({ customerId: me, walk: 1 });
  g.run(1);
  const at = x();
  g.run(1);
  assert.equal(x(), at);
  for (let k = 0; k < 40; k++) g.run(1, () => g.eng.input({ customerId: g.up(), walk: g.up() === "c0" ? 1 : -1 }));
  const [a, b] = g.eng.snapshot().racers;
  assert.ok(Math.abs(a.x - b.x) >= 14);
});

test("a second phone walks its own cat at once and ends where the referee has it", () => {
  let t = 1_000_000;
  const make = (extra) => { const e = createWildEngine({ now: () => t, rand: seededRandom(12), ...extra }); e.join(cat(0, "duel")); e.join(cat(1, "duel")); return e; };
  const host = make();
  const guest = make({ mirror: true, selfId: "c1" });
  const post = [];
  let moved = null;
  const at = (e) => e.snapshot().racers[1].x;
  const step = (walk) => {
    t += 1000 / 60;
    while (post.length && post[0].at <= t) post.shift().fn();
    guest.input({ customerId: "c1", walk });
    post.push({ at: t + 120, fn: () => host.input({ customerId: "c1", walk }) });
    host.tick(1000 / 60); guest.tick(1000 / 60);
    const s = JSON.stringify(host.snapshot());
    if (Math.floor(t / 66) !== Math.floor((t - 1000 / 60) / 66)) post.push({ at: t + 120, fn: () => guest.applyHostFrame(JSON.parse(s)) });
    post.sort((a, b) => a.at - b.at);
  };
  while (host.snapshot().phase !== "racing" || host.snapshot().wild.turn !== 1) step(0);
  for (let i = 0; i < 20; i++) step(0);
  const start = at(guest);
  for (let i = 0; i < 6; i++) step(-1);
  moved = Math.abs(at(guest) - start);
  assert.ok(moved > 1, "moves within 100ms on its own screen");
  for (let i = 0; i < 50; i++) step(-1);
  for (let i = 0; i < 60; i++) step(0);
  assert.ok(Math.abs(at(guest) - at(host)) < 1);
  assert.ok(Math.abs(at(host) - start) > 5);
});

test("the aiming line is straight and only its length tells the power", () => {
  const p = { x: 100, y: 120 };
  for (const angle of [-0.4, -1.2, -2.6]) {
    const [soft, half, hard] = [0, 0.5, 1].map((power) => aimLine(p, angle, power));
    for (const l of [soft, half, hard]) assert.ok(Math.abs(Math.atan2(l.y2 - l.y, l.x2 - l.x) - angle) < 1e-6);
    assert.ok(Math.abs(half.len - (soft.len + hard.len) / 2) < 1e-6, "grows evenly");
    assert.ok(hard.len > soft.len * 3 && hard.len <= 30);
  }
});

test("the aiming line is drawn on your own phone and never on the wall", () => {
  const g = started(2, 12);
  const me = g.up();
  const draw = (power, opts) => {
    g.eng.input({ customerId: me, angle: -1, power });
    const calls = [];
    const ctx = new Proxy({ canvas: { width: 0, height: 0 } }, { get: (o, k) => o[k] ?? ((...a) => { calls.push([k, ...a]); }), set: (o, k, v) => { o[k] = v; if (k === "fillStyle") calls.push([k, v]); return true; } });
    drawWildFrame(ctx, g.eng.snapshot(), 1, opts);
    return JSON.stringify(calls);
  };
  for (const opts of [{ wall: true }, {}, { highlightId: me }]) assert.equal(draw(0, opts), draw(1, opts));
  assert.notEqual(draw(0, { highlightId: me, closeUp: true }), draw(1, { highlightId: me, closeUp: true }));
  const other = me === "c0" ? "c1" : "c0";
  assert.equal(draw(0, { highlightId: other, closeUp: true }), draw(1, { highlightId: other, closeUp: true }), "nor on another phone");
});

test("a phone frames its own cat, stays on the map, and never fits the other cats at the start", () => {
  for (const cats of [2, 3, 4]) {
    const { w, h } = wildView(cats);
    for (let seed = 1; seed <= 30; seed++) {
      const all = started(cats, seed).eng.snapshot().racers;
      for (const me of all) {
        const cam = closeUpAt(me, cats);
        const sees = (r) => r.x > cam.x && r.x < cam.x + CLOSE_UP.w && r.y > cam.y && r.y < cam.y + CLOSE_UP.h;
        assert.ok(cam.x >= 0 && cam.x + CLOSE_UP.w <= w && cam.y >= 0 && cam.y + CLOSE_UP.h <= h);
        assert.ok(sees(me));
        assert.equal(all.filter((r) => r !== me && sees(r)).length, 0, `${cats} cats, seed ${seed}`);
      }
    }
  }
});

test("the wall does not believe a finish while two cats are still in", () => {
  let t = 1_000_000;
  const wall = createWildEngine({ now: () => t, rand: seededRandom(12) });
  wall.join(cat(0, "duel")); wall.join(cat(1, "duel"));
  t += 3_100; wall.tick(16);
  t += 5_000;
  const s = JSON.parse(JSON.stringify(wall.snapshot()));
  s.phase = "podium";
  assert.equal(wall.applyHostFrame(s).finished, false);
  s.wild.cats[1][1] = 0; s.wild.cats[1][2] = 1;
  assert.equal(wall.applyHostFrame(s).finished, true);
});
