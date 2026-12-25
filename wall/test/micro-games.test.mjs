import test from "node:test";
import assert from "node:assert/strict";
import { MICRO_GAMES, createMicroMatch, isTeamGame, microMax, pointText, pointsToWin, PLANE_TUNING, MICRO_LIMIT_S } from "../public/scene/micro-games.mjs";
import { drawMicroFrame } from "../public/scene/micro-render.mjs";
import { TRACKS, trackOf } from "../public/scene/tracks.mjs";
import { COURT, WHY, shotFor } from "../public/scene/pickleball.mjs";
import { seededRandom } from "../public/scene/arcade-render.mjs";

const DT = 1 / 60;
const noop = new Proxy({}, { get: () => () => {}, set: () => true });
const finite = (v) => (typeof v === "number" ? Number.isFinite(v) : v && typeof v === "object" ? Object.values(v).every(finite) : true);

function play(id, seed, who) {
  const rand = seededRandom(seed);
  const { game, match, step } = createMicroMatch(id, rand, who.length);
  let t = 0;
  let draws = 0;
  while (match.winner === null && t < MICRO_LIMIT_S + 60) {
    const round = match.pause;
    step(DT, who.map((on, i) => {
      const move = on && match.pause === 0 && !match.state.out?.[i] ? game.bot(match.state, i, rand) : game.steers ? -1 : false;
      return game.steers ? { down: move >= 0, dir: move } : Boolean(move);
    }));
    if (round === 0 && match.pause > 0 && match.point === "draw") draws++;
    if (Math.round(t * 60) % 30 === 0) {
      assert.ok(finite(match.state), `${id} state stays finite`);
      assert.deepEqual(JSON.parse(JSON.stringify(match.state)), match.state, `${id} state survives the network`);
      drawMicroFrame(noop, match, ["ginger", "tuxedo", "calico", "cream"].map((coat) => ({ coat })), t);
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
    assert.ok(points / n > pointsToWin(id, 2) * 0.8, `${id} barely scores`);
  });
  test(`${id}: two idle cats still finish`, () => assert.notEqual(play(id, 5, [false, false]).match.winner, null));
}

for (const { id } of MICRO_GAMES.filter((g) => g.party)) {
  for (const cats of isTeamGame(id, 4) ? [4] : [3, 4]) {
    test(`${id}: ${cats} cats always finish, and no seat is favoured`, (ctx) => {
      const wins = Array(cats).fill(0);
      const n = 40;
      let time = 0;
      for (let seed = 1; seed <= n; seed++) {
        const r = play(id, seed * 7919, Array(cats).fill(true));
        wins[r.match.winner] += 1;
        time += r.t;
      }
      ctx.diagnostic(`wins ${wins.join("/")}, average ${(time / n).toFixed(0)}s`);
      assert.ok(Math.max(...wins) <= n * (isTeamGame(id, cats) ? 0.72 : cats === 3 ? 0.65 : 0.55), `${id}: ${wins.join("/")}`);
    });
  }
  test(`${id}: four idle cats still finish`, () => assert.notEqual(play(id, 5, [false, false, false, false]).match.winner, null));
}

test("long cats: a cat turns up, down, left or right, two quick turns both count, and it never turns into itself", () => {
  const go = (ways) => {
    const live = createMicroMatch("longcats", seededRandom(2)), s = live.match.state;
    for (const dir of ways) { live.step(DT, [{ down: true, dir }, false]); live.step(DT, [false, false]); }
    const heads = [];
    for (let i = 0; i < 60 && heads.length < 3; i++) { const n = s.body[0].length; live.step(DT, [false, false]); if (s.body[0].length > n) heads.push(s.d[0]); }
    return heads;
  }; // the first cat starts facing right (0)
  assert.deepEqual(go([]), [0, 0, 0]);
  assert.deepEqual(go([1]), [1, 1, 1], "down");
  assert.deepEqual(go([3]), [3, 3, 3], "up");
  assert.deepEqual(go([2]), [0, 0, 0], "straight back is ignored");
  assert.deepEqual(go([1, 2]), [1, 2, 2], "down, then back the other way");
  assert.deepEqual(go([3, 0]), [3, 0, 0], "a step up, then on");
});

test("only the party games take more than two cats", () => {
  assert.deepEqual(MICRO_GAMES.filter((g) => microMax(g.id) === 4).map((g) => g.id), ["planes", "rockets", "longcats", "zoomies", "sumo", "pickleball"]);
  assert.throws(() => createMicroMatch("toss", Math.random, 3));
});

test("paper planes: nobody shoots without a bubble, and each bubble gives its own item", () => {
  const fresh = () => {
    const live = createMicroMatch("planes", seededRandom(4));
    live.match.state.next = 1e4; // no other bubbles
    return live;
  };
  const quiet = fresh();
  for (let i = 0; i < 60 * 6; i++) quiet.step(DT, [false, false]);
  assert.equal(quiet.match.state.beans.length + quiet.match.state.balls.length, 0);

  const grab = (k) => {
    const live = fresh();
    const s = live.match.state;
    Object.assign(s.p[1], { x: s.p[0].x + 150, y: s.p[0].y + 60, a: Math.PI / 2 });
    Object.assign(s.p[0], { vx: 40, vy: 0, a: 2 }); // dashing right while its nose already points elsewhere
    s.bubbles.push({ x: s.p[0].x + 12, y: s.p[0].y, a: 0, k });
    let shots = 0;
    let last = 0;
    live.step(DT, [false, false]);
    const first = { beans: s.beans.length, balls: s.balls.length, ammo: s.p[0].ammo };
    for (let i = 0; i < 90; i++) { live.step(DT, [false, false]); if (s.beans.length > last) shots += s.beans.length - last; last = s.beans.length; }
    return { first, shots, s };
  };
  const shots = grab(0);
  assert.equal(shots.first.ammo, 3);
  assert.equal(shots.shots, 3, "three shots, one after another, by themselves");
  const ball = grab(1);
  assert.equal(ball.first.balls, 1);
  assert.ok(Math.abs(Math.sin(ball.s.balls[0].a)) < 1e-9, "the ball rolls the way the plane was flying");
  assert.equal(ball.s.out[0], false, "and does not hit the cat that threw it on the way out");
  assert.equal(grab(2).first.beans, 10);
  assert.ok(PLANE_TUNING.shot < 165, "slower than the first version");
});

test("paper planes: an asteroid never goes away, and a bullet flies for five seconds", () => {
  const live = createMicroMatch("planes", seededRandom(4)), s = live.match.state;
  s.next = 1e4;
  const away = () => { s.p[0].y = -500; s.p[1].y = -900; }; // out of everything's way
  s.balls.push({ o: 0, x: 100, y: 100, a: 0.3, l: 8, t: 0 });
  s.beans.push({ o: 0, x: 100, y: 60, a: 0, l: PLANE_TUNING.shotLasts });
  let bullet = 0;
  for (let i = 0; i < 60 * 30; i++) { away(); live.step(DT, [false, false]); bullet += s.beans.length ? DT : 0; }
  assert.equal(s.balls.length, 1);
  assert.ok(Math.abs(bullet - 5) < 0.1, `${bullet}`);
});

test("football: a ball pinned in a corner is dropped back in the middle", () => {
  const { match, step } = createMicroMatch("football", seededRandom(3));
  Object.assign(match.state.b, { x: 20, y: 38, vx: 0, vy: 0 });
  for (let i = 0; i < 60 * 2; i++) step(DT, [false, false]);
  assert.ok(match.state.b.x < 44);
  for (let i = 0; i < 60 * 1.1; i++) step(DT, [false, false]);
  assert.equal(match.state.b.x, 144);
});

test("paper planes: planes spin by themselves, a tap dashes, and at most three bubbles come, one every 5 seconds", () => {
  const { match, step } = createMicroMatch("planes", seededRandom(6));
  const [me] = match.state.p;
  const at = { ...me };
  for (let i = 0; i < 30; i++) step(DT, [false, false]);
  assert.ok(me.a > at.a + 1 && me.x === at.x && me.y === at.y, "spins on the spot");
  step(DT, [true, false]);
  const way = [me.vx, me.vy];
  for (let i = 0; i < 20; i++) step(DT, [true, false]);
  assert.ok(Math.hypot(me.x - at.x, me.y - at.y) > 15);
  assert.ok(Math.abs(Math.atan2(me.vy, me.vx) - Math.atan2(way[1], way[0])) < 1e-6, "holding on does not steer or dash again");

  const idle = createMicroMatch("planes", seededRandom(6));
  for (const p of idle.match.state.p) p.y = -500; // out of the bubbles' way
  const seen = [];
  for (let i = 0; i < 60 * 30; i++) {
    idle.step(DT, [false, false]);
    for (const p of idle.match.state.p) p.y = -500;
    if (idle.match.state.bubbles.length > seen.length) seen.push(i / 60);
  }
  assert.equal(seen.length, 3);
  assert.ok(Math.abs(seen[1] - seen[0] - 5) < 0.1 && Math.abs(seen[2] - seen[1] - 5) < 0.1);
});

test("paper planes: no spinning while dashing, and a dashing plane pushes the one it hits", () => {
  const { match, step } = createMicroMatch("planes", seededRandom(2));
  const s = match.state;
  s.next = 1e4;
  Object.assign(s.p[0], { x: 100, y: 100, a: 0 });
  Object.assign(s.p[1], { x: 135, y: 100, a: 1 });
  step(DT, [true, false]);
  const nose = s.p[0].a;
  for (let i = 0; i < 6; i++) step(DT, [false, false]);
  assert.equal(s.p[0].a, nose);
  for (let i = 0; i < 40; i++) step(DT, [false, false]);
  assert.ok(s.p[1].x > 145, `pushed along (${s.p[1].x.toFixed(0)})`);
  assert.deepEqual(s.out, [false, false], "a bump never knocks anyone out");
  for (let i = 0; i < 120; i++) step(DT, [false, false]);
  assert.notEqual(s.p[0].a, nose, "spins again once it floats");
});

test("bean shootout: a cat has one bean in the air at a time", () => {
  const { match, step } = createMicroMatch("shootout", seededRandom(2));
  match.state.sacks = [];
  let most = 0;
  for (let i = 0; i < 60; i++) { step(DT, [i % 2 === 0, false]); most = Math.max(most, match.state.beans.length); }
  assert.equal(most, 1);
});

test("football: a hard kick rolls to a stop within a few seconds", () => {
  const { match, step } = createMicroMatch("football", seededRandom(2));
  const s = match.state;
  Object.assign(s.p[0], { x: 40, y: 40 }); Object.assign(s.p[1], { x: 250, y: 140 });
  Object.assign(s.b, { x: 60, y: 89, vx: 150, vy: 0 });
  for (let i = 0; i < 60 * 3; i++) step(DT, [false, false]);
  assert.ok(Math.hypot(s.b.vx, s.b.vy) < 5);
});

test("zoomies: every round is on a new track until all have been seen, and any map number is safe", () => {
  let last = null;
  const seen = new Set();
  const zoomies = MICRO_GAMES.find((g) => g.id === "zoomies");
  for (let i = 0; i < TRACKS.length; i++) { last = zoomies.init(seededRandom(i + 1), 4, last); seen.add(last.map); }
  assert.equal(seen.size, TRACKS.length);
  for (const n of [-3, 2.5, 99_999]) assert.ok(TRACKS.includes(trackOf(n)));
  for (const t of TRACKS) {
    assert.ok(t.points.every((p) => Number.isFinite(p.pace) && p.x > 28 && p.x < 332 && p.y > 32), `${t.name} fits`);
    assert.ok(t.points.some((p) => p.pace < 0.3), `${t.name} has a corner to slow down for`);
  }
});

test("zoomies: holding the button all the way spins out on every track", () => {
  const zoomies = MICRO_GAMES.find((g) => g.id === "zoomies");
  TRACKS.forEach((t, map) => {
    const s = zoomies.init(() => 0, 2);
    s.map = map;
    let spun = false;
    for (let i = 0; i < 60 * 12 && !spun; i++) { zoomies.step(s, DT, [{ down: true }, { down: false }]); spun = s.spin[0] > 0; }
    assert.ok(spun, t.name);
  });
});

/** A pickleball rally with the ball hanging over cat 0 at a given height. */
function rally({ x = 60, high, bounced = false }) {
  const m = createMicroMatch("pickleball", seededRandom(4));
  Object.assign(m.match.state, { wait: 0, to: 0, bounced, land: x });
  m.match.state.x[0] = x;
  Object.assign(m.match.state.b, { x: x + 4, y: COURT.ground - high, vx: 0, vy: 0 });
  return m;
}

test("pickleball: the height of the ball decides the shot", () => {
  for (const [high, shot] of [[4, "drop"], [15, "drive"], [30, "smash"], [42, "long"], [60, null]]) {
    assert.equal(shotFor(rally({ high }).match.state, 0), shot);
  }
  const land = (high) => { const m = rally({ high }); m.step(DT, [true, false]); return m.match.state.land - COURT.net; };
  assert.ok(land(4) < COURT.kitchen, "a drop falls in the kitchen");
  assert.ok(land(30) > 80, "a smash goes deep");
});

test("pickleball: volleying in the kitchen loses the point, after a bounce it is fine", () => {
  const volley = rally({ x: 125, high: 14 });
  volley.step(DT, [true, false]);
  assert.deepEqual([volley.match.score, volley.match.state.why], [[0, 1], WHY.kitchen]);
  assert.equal(pointText(volley.match, ["Mochi", "Biko"]), "In the kitchen! Point to Biko!");
  const fine = rally({ x: 125, high: 14, bounced: true });
  fine.step(DT, [true, false]);
  assert.deepEqual([fine.match.score, fine.match.state.to], [[0, 0], 1]);
});

test("pickleball: hitting it too high sends it out, and a swing at nothing costs time", () => {
  const long = rally({ high: 42 });
  long.step(DT, [true, false]);
  for (let i = 0; i < 200 && long.match.pause === 0; i++) long.step(DT, [false, false]);
  assert.deepEqual([long.match.score, long.match.state.why], [[0, 1], WHY.out]);
  const early = rally({ high: 90 });
  early.step(DT, [true, false]);
  assert.ok(early.match.state.swing[0] > 0.3 && early.match.state.to === 0);
});

test("pickleball: every shot clears the net, however hard or low", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { game, match, step } = createMicroMatch("pickleball", seededRandom(seed), 4);
    const rand = seededRandom(seed + 500);
    for (let i = 0; i < 60 * 30 && match.winner === null; i++) {
      const { x, y } = match.state.b;
      const round = match.state;
      step(DT, match.score.map((_, k) => match.pause === 0 && game.bot(match.state, k, rand)));
      const b = match.state.b;
      if (match.state !== round || (x - COURT.net) * (b.x - COURT.net) >= 0) continue;
      const over = y + ((b.y - y) * (COURT.net - x)) / (b.x - x);
      assert.ok(over < COURT.tape + 1, `seed ${seed}: ${over}`);
    }
  }
});

test("pickleball doubles: a point counts for both team mates, and three cats are not even teams", () => {
  const { match, step } = createMicroMatch("pickleball", seededRandom(4), 4);
  while (match.pause === 0) step(DT, [false, false, false, false]);
  assert.equal(match.score[0], match.score[2]);
  assert.equal(match.score[1], match.score[3]);
  assert.equal(match.score[0] + match.score[1], 1);
  assert.match(pointText(match, ["a", "b", "c", "d"]), /^Missed it! Point to (Blue|Yellow) team!$/);
  assert.throws(() => createMicroMatch("pickleball", Math.random, 3));
});

test("pickleball: a tap just before the ball arrives still hits it, much earlier does not", () => {
  for (const [high, hits] of [[52, true], [80, false]]) {
    const m = rally({ high, bounced: true });
    m.match.state.b.vy = 130;
    m.step(DT, [true, false]);
    for (let i = 0; i < 8; i++) m.step(DT, [false, false]);
    assert.equal(m.match.state.to === 1, hits);
  }
});
