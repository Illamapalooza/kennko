import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMaze, createCatTanksEngine, hitsWall, tankBotInput, tanksView,
  TANK_RADIUS, TANKS_AUTOSTART_MS, TANKS_HOST_LOST_MS, TANKS_MATCH_MS, TANKS_OVERTIME_MS, POWER, POWER_ODDS, pickPower, CHARGE_MS, SHOT } from "../public/scene/tanks.mjs";
import { createBotDriver } from "../public/scene/arcade-bots.mjs";
import { seededRandom } from "../public/scene/arcade-render.mjs";

const cat = (n, mode) => ({ customerId: `p${n}`, name: `Cat ${n}`, look: { coat: "ginger" }, mode });

function setup(count, mode, seed = 7, extra = {}) {
  const clock = { t: 1_000_000 };
  const eng = createCatTanksEngine({ now: () => clock.t, rand: seededRandom(seed), ...extra });
  for (let i = 1; i <= count; i++) eng.join(cat(i, mode));
  return { clock, eng };
}

function run(clock, eng, ms, each) {
  const events = [];
  for (let el = 0; el < ms; el += 16) {
    clock.t += 16;
    each?.(eng.snapshot());
    events.push(...eng.tick(16));
  }
  return events;
}

test("every maze is fully connected and clear of the wall's order board", () => {
  for (const cats of [2, 3, 4]) {
    for (let seed = 1; seed <= 400; seed++) {
      const m = buildMaze(seed, cats);
      const view = tanksView(cats);
      const seen = new Set([0]);
      const queue = [0];
      while (queue.length) {
        const cur = queue.pop();
        const c = cur % m.cols;
        const r = Math.floor(cur / m.cols);
        const next = [];
        if (c < m.cols - 1 && !m.right[r][c]) next.push(cur + 1);
        if (c > 0 && !m.right[r][c - 1]) next.push(cur - 1);
        if (r < m.rows - 1 && !m.below[r][c]) next.push(cur + m.cols);
        if (r > 0 && !m.below[r - 1][c]) next.push(cur - m.cols);
        for (const n of next) if (!seen.has(n)) { seen.add(n); queue.push(n); }
      }
      assert.equal(seen.size, m.cols * m.rows);
      assert.ok((m.top + m.height) / view.h <= 138 / 152 && m.left >= 1 && m.left + m.width < view.w);
      assert.deepEqual(buildMaze(seed, cats).walls, m.walls);
    }
  }
});

test("the maze grows with the cats that are really playing, and keeps the screen's shape", () => {
  const cells = [2, 3, 4].map((n) => { const m = buildMaze(1, n); return m.cols * m.rows; });
  assert.deepEqual(cells, [40, 60, 90]);
  for (const n of [2, 3, 4]) assert.equal(tanksView(n).w / tanksView(n).h, 288 / 152);
  const { eng } = setup(3, "party"); // a 4-cat lobby started early by its host
  eng.startRace();
  const m = buildMaze(eng.snapshot().tanks.seed, 3);
  assert.ok(eng.snapshot().racers.some((r) => r.x === m.centre(m.cols - 1, 0).x));
});

test("2P starts at 2/2; 4P starts at 4/4", () => {
  const duel = setup(2, "duel").eng.snapshot();
  assert.equal(duel.phase, "countdown");
  assert.equal(duel.maxPlayers, 2);
  assert.ok(duel.roomCode);

  const { eng } = setup(3, "party");
  assert.equal(eng.snapshot().phase, "lobby");
  assert.equal(eng.snapshot().maxPlayers, 4);
  assert.equal(eng.snapshot().roomCode, null);
  assert.equal(eng.join(cat(4, "party")).autoStarted, true);
  const spots = new Set(eng.snapshot().racers.map((r) => `${r.x},${r.y}`));
  assert.equal(spots.size, 4);
  assert.equal(eng.join(cat(5, "party")).ok, false);
});

test("4P starts by itself with 2 or 3 cats, but one cat alone just times out", () => {
  const { clock, eng } = setup(2, "party");
  assert.equal(eng.snapshot().autoStart, true);
  clock.t += TANKS_AUTOSTART_MS - 1;
  eng.tick();
  assert.equal(eng.snapshot().phase, "lobby");
  clock.t += 1;
  eng.tick();
  assert.equal(eng.snapshot().phase, "countdown");

  const solo = setup(1, "party");
  solo.clock.t += TANKS_AUTOSTART_MS + 1000;
  solo.eng.tick();
  assert.equal(solo.eng.snapshot().phase, "lobby");
});

test("cats and beans never end up inside a wall, and matches always finish", () => {
  for (const [count, mode] of [[2, "duel"], [3, "party"], [4, "party"]]) {
    for (let seed = 1; seed <= 12; seed++) {
      const { clock, eng } = setup(count, mode, seed);
      if (eng.snapshot().phase === "lobby") eng.startRace();
      const memos = Array.from({ length: count }, () => ({}));
      let n = 0;
      let maze = null;
      // Worst case: 3s countdown, then full time and overtime each waiting out one 1.8s round-over pause.
      // That is 119.6s of play, inside the API's 120s limit.
      const evs = run(clock, eng, 3_000 + TANKS_MATCH_MS + TANKS_OVERTIME_MS + 2 * 1_800 + 100, (s) => {
        if (s.phase !== "racing") return;
        maze = buildMaze(s.tanks.seed, count);
        for (const r of s.racers) assert.equal(hitsWall(maze, r.x, r.y, TANK_RADIUS / 2), false);
        for (const b of s.tanks.beans) if (b[6] !== SHOT.star) assert.equal(hitsWall(maze, b[2], b[3], 0.5), false);
        if (n++ % 6 === 0) memos.forEach((m, i) => eng.input(tankBotInput(s, `p${i + 1}`, m)));
      });
      const done = evs.filter((e) => e.type === "raceFinished");
      assert.equal(done.length, 1, `${mode} ${count} seed ${seed}`);
      const { payload } = done[0];
      assert.equal(payload.game, "tanks");
      assert.equal(payload.mode, mode);
      assert.equal(payload.entries.length, count);
      assert.deepEqual(payload.entries.map((e) => e.rank), Array.from({ length: count }, (_, i) => i + 1));
      assert.equal(payload.winnerCustomerId, payload.entries[0].customerId);
      for (const e of payload.entries) assert.ok(e.finishTimeMs >= 5000 && e.finishTimeMs <= 60_000 && e.tapCount <= 300);
      assert.ok(payload.winnerTimeMs <= 120_000);
    }
  }
});

test("an idle match still ends", () => {
  const { clock, eng } = setup(2, "duel");
  const evs = run(clock, eng, 3_200 + TANKS_MATCH_MS + TANKS_OVERTIME_MS);
  assert.equal(evs.filter((e) => e.type === "raceFinished").length, 1);
});

test("shots are counted, so repeated or lost packets fire exactly once", () => {
  const { clock, eng } = setup(2, "duel");
  run(clock, eng, 3_100);
  eng.input({ customerId: "p1", shots: 1 });
  eng.input({ customerId: "p1", shots: 1 });
  assert.equal(eng.snapshot().tanks.beans.length, 1);
  run(clock, eng, 420);
  eng.input({ customerId: "p1", shots: 3 });
  assert.ok(eng.snapshot().tanks.beans.length <= 2);
});

test("a stick that goes silent stops the cat", () => {
  const { clock, eng } = setup(2, "duel");
  run(clock, eng, 3_100);
  eng.input({ customerId: "p1", angle: 0, drive: true });
  run(clock, eng, 1_400);
  const a = eng.snapshot().racers[0];
  eng.input({ customerId: "p2", angle: 0, drive: false });
  run(clock, eng, 600);
  assert.deepEqual([eng.snapshot().racers[0].x, eng.snapshot().racers[0].y], [a.x, a.y]);
});

test("the wall and another phone follow the host over JSON frames to the same result", () => {
  for (const [count, mode] of [[2, "duel"], [4, "party"]]) {
    const clock = { t: 5_000_000 };
    const mk = (extra = {}) => createCatTanksEngine({ now: () => clock.t, rand: seededRandom(99), ...extra });
    const host = mk();
    const wall = mk();
    const phone = mk({ mirror: true, selfId: "p2" });
    for (const e of [host, wall, phone]) for (let i = 1; i <= count; i++) e.join(cat(i, mode));
    const raceId = wall.snapshot().raceId;
    const memos = Array.from({ length: count }, () => ({}));
    let hostDone = null;
    let wallDone = null;
    let worstGap = 0;
    for (let i = 0; i < 9000 && !wallDone; i++) {
      clock.t += 16;
      const evs = host.tick(16);
      hostDone ??= evs.find((e) => e.type === "raceFinished") ?? null;
      wall.tick(16);
      phone.tick(16);
      const s = host.snapshot();
      if (i % 6 === 0 && s.phase === "racing") {
        memos.forEach((m, k) => {
          const inp = tankBotInput(s, `p${k + 1}`, m);
          host.input(inp);
          if (k === 1) phone.input(inp);
        });
      }
      if (i % 4 === 0) {
        const frame = JSON.parse(JSON.stringify({ ...s, raceId }));
        const res = wall.applyHostFrame(frame);
        phone.applyHostFrame(frame);
        if (res.finished) wallDone = res;
        if (s.phase === "racing") {
          assert.equal(phone.snapshot().tanks.seed, s.tanks.seed);
          for (const r of phone.snapshot().racers) worstGap = Math.max(worstGap, Math.hypot(r.x - s.racers[r.lane].x, r.y - s.racers[r.lane].y));
        }
      }
    }
    assert.ok(hostDone && wallDone);
    assert.equal(wallDone.payload.raceId, raceId);
    assert.deepEqual(wallDone.payload.entries.map((e) => e.customerId), hostDone.payload.entries.map((e) => e.customerId));
    assert.equal(phone.snapshot().phase, "racing"); // a mirroring phone never calls the result itself
    assert.ok(worstGap < 18, `drifted ${worstGap}`);
  }
});

test("if the refereeing phone vanishes, the wall ends the match and ranks it last", () => {
  const { clock, eng } = setup(2, "duel");
  run(clock, eng, 3_100);
  eng.applyHostFrame({ phase: "racing", raceId: eng.snapshot().raceId, remainingMs: 60_000, racers: [{ id: "p1", score: 2, rank: 1 }, { id: "p2", score: 1, rank: 2 }] });
  const evs = run(clock, eng, TANKS_HOST_LOST_MS + 100);
  assert.equal(evs.find((e) => e.type === "raceFinished").payload.winnerCustomerId, "p2");
});

test("a host that reloads mid-match keeps the scores", () => {
  const { eng } = setup(2, "duel");
  eng.resume({ remainingMs: 40_000, racers: [{ id: "p1", score: 2 }, { id: "p2", score: 1 }] });
  assert.equal(eng.snapshot().phase, "racing");
  assert.deepEqual(eng.snapshot().racers.map((r) => r.score), [2, 1]);
});

test("only the cat that opened the lobby can close it", () => {
  const { eng } = setup(1, "duel");
  assert.equal(eng.closeLobby("p9").ok, false);
  assert.equal(eng.closeLobby("p1").ok, true);
  assert.equal(eng.snapshot().phase, "idle");
});

test("with 3 cats, every cat gets a fair share of the wins", () => {
  const wins = { p1: 0, p2: 0, p3: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const { clock, eng } = setup(3, "party", seed);
    eng.startRace();
    const driver = createBotDriver("tanks", ["p1", "p2", "p3"], seededRandom(seed + 500));
    let done;
    while (!done) {
      clock.t += 16;
      driver.step(eng, 16);
      done = eng.tick(16).find((e) => e.type === "raceFinished");
    }
    wins[done.payload.winnerCustomerId] += 1;
  }
  assert.ok(Object.values(wins).every((n) => n >= 9), JSON.stringify(wins));
});

test("crates appear, are picked up, and every power-up gets used in real matches", () => {
  const carried = new Set();
  const flying = new Set();
  const beams = new Set();
  let crates = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { clock, eng } = setup(4, "party", seed);
    const driver = createBotDriver("tanks", ["p1", "p2", "p3", "p4"], seededRandom(seed));
    run(clock, eng, 90_000, (s) => {
      driver.step(eng, 16);
      if (!s.tanks) return;
      crates = Math.max(crates, s.tanks.items.length);
      for (const g of s.tanks.guns) if (g[1]) carried.add(g[1]);
      for (const b of s.tanks.beans) flying.add(b[6]);
      for (const b of s.tanks.beams) beams.add(b[1]);
      assert.ok(JSON.stringify(s).length < 9_000, "frames stay small");
    });
  }
  assert.ok(crates >= 1 && crates <= 3);
  assert.deepEqual([...carried].sort(), [1, 2, 3, 4]);
  assert.deepEqual([...flying].sort(), [SHOT.bean, SHOT.pellet, SHOT.star]);
  assert.deepEqual([...beams].sort(), [POWER.laser, POWER.cannon]);
});

test("the barrel shows a bean only while the cat can shoot", () => {
  const { clock, eng } = setup(2, "duel");
  run(clock, eng, 3_100);
  const ready = () => eng.snapshot().tanks.guns[0][0];
  assert.equal(ready(), 1);
  eng.input({ customerId: "p1", shots: 1 });
  assert.equal(ready(), 0, "reloading");
  run(clock, eng, 400);
  assert.equal(ready(), 1);
});

test("damaged power-up data from a phone is dropped, not drawn", () => {
  const { clock, eng } = setup(2, "duel");
  run(clock, eng, 3_100);
  const good = JSON.parse(JSON.stringify(eng.snapshot()));
  eng.applyHostFrame({ ...good, tanks: { ...good.tanks, items: [[1, "x", 2, 1], null, 5], beams: [[1, 2], [1, 2, 0, 1e9, 1, 1, 9e9, 1]], guns: [[1, 77, 0], "x"], beans: [[1, 0, 50, 50, 1e9, 0, 42]] } });
  run(clock, eng, 50);
  const { items, beams, guns, beans } = eng.snapshot().tanks;
  assert.deepEqual(items, []);
  assert.ok(beams.every((b) => b[3] <= 1 && b.slice(4).every((n) => Math.abs(n) <= 500)));
  assert.equal(guns[0][1], 0);
  assert.ok(beans.every((b) => Math.abs(b[4]) <= 200 && b[6] === SHOT.bean));
});

test("shurikens are the rarest crate, then the cannon", () => {
  const seen = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (let i = 0; i < 1000; i++) seen[pickPower(i / 1000)] += 1;
  assert.equal(POWER_ODDS.reduce((n, [, odds]) => n + odds, 0), 100);
  assert.deepEqual(seen, { [POWER.gun]: 400, [POWER.laser]: 350, [POWER.cannon]: 170, [POWER.stars]: 80 });
});

test("the laser charges first: the cat stands still, shows it, then fires", () => {
  // Play real matches until a cat starts charging a laser, then follow it.
  for (let seed = 1; seed <= 20; seed++) {
    const { clock, eng } = setup(4, "party", seed);
    const driver = createBotDriver("tanks", ["p1", "p2", "p3", "p4"], seededRandom(seed));
    let from = null;
    for (let i = 0; i < 60 * 90; i++) {
      driver.step(eng, 16); clock.t += 16; eng.tick(16);
      const s = eng.snapshot();
      if (!s.tanks) break;
      if (!from) {
        const lane = s.tanks.guns.findIndex((g) => g[2] === POWER.laser);
        if (lane >= 0) from = { lane, t: clock.t, x: s.racers[lane].x, y: s.racers[lane].y };
        continue;
      }
      const me = s.racers[from.lane];
      const beam = s.tanks.beams.find((b) => b[1] === POWER.laser && b[2] === from.lane);
      if (me.out || s.tanks.state !== "fight" && !beam) { from = null; continue; }
      if (!beam) { assert.deepEqual([me.x, me.y], [from.x, from.y]); continue; }
      assert.ok(clock.t - from.t >= CHARGE_MS[POWER.laser] - 17 && clock.t - from.t <= CHARGE_MS[POWER.laser] + 40, `${clock.t - from.t}ms`);
      return;
    }
  }
  assert.fail("no laser was ever fired");
});
