import test from "node:test";
import assert from "node:assert/strict";
import { MICRO_IDS, MICRO_AUTOSTART_MS, MICRO_HOST_LOST_MS, createMicroDuelEngine, microBotInput } from "../public/scene/micro-duel.mjs";
import { MICRO_GAMES, createMicroMatch, isTeamGame, microMax } from "../public/scene/micro-games.mjs";
import { createBotDriver } from "../public/scene/arcade-bots.mjs";
import { createCatTanksEngine } from "../public/scene/tanks.mjs";
import { createTugOfBrewEngine, createAirHockeyEngine } from "../public/scene/duel-games.mjs";
import { createDerbyEngine } from "../public/scene/derby.mjs";
import { seededRandom } from "../public/scene/arcade-render.mjs";

const A = { customerId: "a", name: "Mochi", look: { coat: "ginger" } };
const B = { customerId: "b", name: "Biko", look: { coat: "tuxedo" } };
const DT = 1000 / 60;

/** Two phones and the wall, with `lag` ms on every message. */
function table(id, seed, lag = 90) {
  const clock = { t: 1_000_000 };
  const now = () => clock.t;
  const make = (extra = {}) => createMicroDuelEngine(id, { now, rand: seededRandom(seed), ...extra });
  const host = make();
  const guest = make({ mirror: true, selfId: "b" });
  const wall = make();
  for (const e of [host, guest, wall]) { e.join(A); e.join(B); }
  const post = [];
  const send = (fn) => post.push({ at: clock.t + lag, fn });
  let frames = 0;
  let biggest = 0;
  const results = [];
  return {
    clock, host, guest, wall, results,
    size: () => biggest,
    step(hostCmd, guestCmd, hostAlive = true) {
      clock.t += DT;
      while (post.length && post[0].at <= clock.t) post.shift().fn();
      if (hostAlive) {
        if (hostCmd) host.input({ customerId: "a", ...hostCmd });
        host.tick(DT);
        if (++frames % 4 === 0) {
          const s = JSON.stringify(host.snapshot());
          biggest = Math.max(biggest, s.length);
          send(() => { guest.applyHostFrame(JSON.parse(s)); });
          send(() => { const r = wall.applyHostFrame({ ...JSON.parse(s), raceId: wall.snapshot().raceId }); if (r.finished) results.push(r.payload); });
        }
      }
      if (guestCmd) {
        const cmd = { customerId: "b", ...guestCmd };
        guest.input(cmd);
        const out = JSON.stringify(guest.outgoing(cmd));
        send(() => host.input(JSON.parse(out)));
      }
      guest.tick(DT);
      for (const e of wall.tick(DT)) if (e.type === "raceFinished") results.push(e.payload);
    },
  };
}

for (const id of MICRO_IDS) {
  test(`${id}: a whole match over a slow link gives the wall the referee's result once`, () => {
    const t = table(id, 11);
    const rand = seededRandom(5);
    const memos = [{}, {}];
    const bot = (eng, lane) => { const m = eng.snapshot().micro; return m ? microBotInput(m, lane, memos[lane], rand) : null; };
    for (let i = 0; i < 60 * 125 && t.wall.snapshot().phase !== "podium"; i++) t.step(bot(t.host, 0), bot(t.guest, 1));
    assert.equal(t.wall.snapshot().phase, "podium");
    assert.equal(t.results.length, 1);
    const [p] = t.results;
    assert.equal(p.game, id);
    assert.equal(p.winnerCustomerId, t.host.snapshot().winner.id);
    assert.deepEqual(p.entries.map((e) => e.customerId).sort(), ["a", "b"]);
    assert.ok(p.entries.every((e) => e.finishTimeMs <= 60_000 && e.tapCount >= 10) && p.winnerTimeMs <= 120_000);
    assert.ok(t.size() < 8_000, `frames stay small (${t.size()} bytes)`);
  });
}

test("the second phone sees its own button at once, and the referee agrees a moment later", () => {
  const t = table("zoomies", 3, 120);
  for (let i = 0; i < 60 * 5; i++) t.step({ down: false, presses: 0 }, { down: false, presses: 0 });
  const pace = (e) => e.snapshot().micro.state.v[1];
  assert.equal(pace(t.guest), 0);
  for (let i = 0; i < 6; i++) t.step({ down: false, presses: 0 }, { down: true, presses: 1 });
  assert.ok(pace(t.guest) > 0.02, "runs within 100ms on its own screen");
  assert.equal(pace(t.host), 0, "the referee has not heard yet");
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    const shown = pace(t.guest);
    t.step({ down: false, presses: 0 }, { down: true, presses: 1 });
    worst = Math.max(worst, Math.abs(pace(t.guest) - shown));
  }
  assert.ok(pace(t.host) > 0.1);
  assert.ok(worst < 0.03, `no visible jumps while holding (${worst.toFixed(3)})`);
});

test("a lost or repeated message never adds or drops a tap", () => {
  const t = { now: 0 };
  const eng = createMicroDuelEngine("shootout", { now: () => t.now, rand: seededRandom(2) });
  eng.join(A); eng.join(B);
  t.now = 3_001; eng.tick(16);
  for (const presses of [1, 1, 1]) { eng.input({ customerId: "a", down: false, presses }); t.now += 16; eng.tick(16); }
  assert.equal(eng.snapshot().micro.state.beans.length, 1);
});

test("a broken frame is ignored, and a vanished host loses after a few seconds", () => {
  const t = table("sumo", 4);
  for (let i = 0; i < 60 * 5; i++) t.step({ down: false, presses: 1 }, null);
  for (const micro of [null, { id: "sumo", state: { p: 1 }, score: [0, 0] }, { id: "toss", state: {}, score: [0, 0] }]) {
    assert.deepEqual(t.wall.applyHostFrame({ phase: "racing", raceId: t.wall.snapshot().raceId, micro }), { finished: false });
  }
  // A deep field of the wrong type, a huge number, a missing race id and an early "I won" for another race.
  const good = JSON.parse(JSON.stringify(t.host.snapshot()));
  const raceId = t.wall.snapshot().raceId;
  const before = JSON.stringify(t.wall.snapshot().micro.state);
  const spoil = (fn) => { const f = structuredClone({ ...good, raceId }); fn(f); t.wall.applyHostFrame(f); };
  const key = Object.keys(good.micro.state).find((k) => Array.isArray(good.micro.state[k]) && good.micro.state[k].length);
  spoil((f) => { f.micro.state[key][0] = "x"; });
  spoil((f) => { f.micro.state.t = 1e12; });
  spoil((f) => { delete f.raceId; f.micro.state.t += 1; });
  spoil((f) => { f.raceId = "other"; f.phase = "podium"; f.micro.winner = 0; });
  assert.equal(JSON.stringify(t.wall.snapshot().micro.state), before);
  assert.equal(t.wall.snapshot().phase, "racing");
  for (let i = 0; i < (MICRO_HOST_LOST_MS / 1000 + 1) * 60; i++) t.step(null, null, false);
  assert.equal(t.wall.snapshot().phase, "podium");
  assert.equal(t.results[0].winnerCustomerId, "b");
});

const TABLES = {
  tug: createTugOfBrewEngine, hockey: createAirHockeyEngine, tanks: createCatTanksEngine,
  ...Object.fromEntries(MICRO_IDS.map((id) => [id, (o) => createMicroDuelEngine(id, o)])),
};
for (const [game, make] of Object.entries(TABLES)) {
  test(`${game}: the host can start alone, plays a computer cat, and only the person gets a result`, () => {
    let t = 1_000_000;
    const eng = make({ now: () => t, rand: seededRandom(9) });
    assert.equal(eng.startRace().ok, false, "nothing to start yet");
    eng.join({ ...A, mode: "duel" });
    assert.equal(eng.snapshot().hostId, "a");
    assert.equal(eng.startRace().ok, true);
    const bots = eng.snapshot().racers.filter((r) => r.isBot);
    assert.equal(bots.length, 1);
    const driver = createBotDriver(game, [bots[0].id], seededRandom(3));
    let payload;
    let moved = false;
    const start = JSON.stringify(eng.snapshot().racers);
    for (let i = 0; i < 60 * 130 && payload === undefined; i++) {
      t += DT;
      if (i % 60 === 0) eng.input({ customerId: "a", down: false, presses: i / 60, taps: 1, choice: eng.snapshot().ticket?.base });
      driver.step(eng, DT);
      const done = eng.tick(DT).find((e) => e.type === "raceFinished");
      moved ||= JSON.stringify(eng.snapshot().racers) !== start;
      if (done) payload = done.payload;
    }
    assert.ok(payload && moved, "the match ends");
    assert.deepEqual(payload.entries.map((e) => e.customerId), ["a"]);
    assert.ok(payload.entries[0].finishTimeMs <= 60_000);
    assert.ok(payload.winnerCustomerId === null || payload.winnerCustomerId === "a");
    t += 8_001;
    eng.tick(DT);
    assert.equal(eng.snapshot().phase, "idle", "ready for the next game straight after the podium");
    assert.equal(eng.join(A).ok, true);
  });
}

test("Cat Tanks with 3 of 4 cats, and a derby duel with one, both start early", () => {
  const eng = createCatTanksEngine({ now: () => 5 });
  for (const id of ["a", "b", "c"]) eng.join({ ...A, customerId: id, mode: "party" });
  assert.equal(eng.startRace().ok, true);
  assert.equal(eng.snapshot().phase, "countdown");
  assert.equal(eng.snapshot().racers.length, 3);
  const derby = createDerbyEngine({ now: () => 5 });
  derby.join({ ...A, mode: "duel" });
  assert.equal(derby.startRace().ok, true);
  assert.deepEqual(derby.snapshot().racers.map((r) => r.isBot), [false, true]);
});

test("a lobby the till opened belongs to the till: no phone can close it, and the till can start it with one cat", () => {
  for (const make of [...Object.values(TABLES), createDerbyEngine]) {
    const eng = make({ now: () => 5 });
    eng.openLobby();
    eng.join(A);
    assert.equal(eng.snapshot().hostId, null);
    assert.equal(eng.closeLobby("a").ok, false);
    assert.equal(eng.startRace().ok, true);
  }
});

const C = { customerId: "c", name: "Yuzu", look: { coat: "calico" } };
const D = { customerId: "d", name: "Nori", look: { coat: "cream" } };

for (const id of MICRO_IDS.filter((g) => microMax(g) > 2)) {
  test(`${id}: four phones and the wall agree on one party result`, () => {
    let t = 1_000_000;
    const now = () => t;
    const make = (extra = {}) => createMicroDuelEngine(id, { now, rand: seededRandom(21), ...extra });
    const people = [A, B, C, D];
    const [host, wall, ...guests] = [make(), make(), ...["b", "c", "d"].map((selfId) => make({ mirror: true, selfId }))];
    for (const e of [host, wall, ...guests]) for (const p of people) e.join({ ...p, mode: "party" });
    assert.equal(host.snapshot().phase, "countdown", "a full lobby starts");
    const rand = seededRandom(5);
    const memos = people.map(() => ({}));
    const post = [];
    const results = [];
    let biggest = 0;
    for (let i = 0; i < 60 * 125 && wall.snapshot().phase !== "podium"; i++) {
      t += DT;
      while (post.length && post[0].at <= t) post.shift().fn();
      host.input({ customerId: "a", ...microBotInput(host.snapshot().micro, 0, memos[0], rand) });
      guests.forEach((g, k) => {
        const cmd = { customerId: people[k + 1].customerId, ...microBotInput(g.snapshot().micro, k + 1, memos[k + 1], rand) };
        g.input(cmd);
        const out = JSON.stringify(g.outgoing(cmd));
        post.push({ at: t + 90, fn: () => host.input(JSON.parse(out)) });
        g.tick(DT);
      });
      host.tick(DT);
      if (i % 4 === 0) {
        const s = JSON.stringify(host.snapshot());
        biggest = Math.max(biggest, s.length);
        post.push({ at: t + 90, fn: () => {
          for (const g of guests) g.applyHostFrame(JSON.parse(s));
          const r = wall.applyHostFrame({ ...JSON.parse(s), raceId: wall.snapshot().raceId });
          if (r.finished) results.push(r.payload);
        } });
      }
      for (const e of wall.tick(DT)) if (e.type === "raceFinished") results.push(e.payload);
    }
    assert.equal(results.length, 1);
    const [p] = results;
    assert.equal(p.mode, "party");
    assert.equal(p.winnerCustomerId, host.snapshot().winner.id);
    assert.deepEqual(p.entries.map((e) => e.rank).sort(), isTeamGame(id, 4) ? [1, 1, 2, 2] : [1, 2, 3, 4]);
    assert.ok(p.entries.some((e) => e.rank === 1 && e.customerId === p.winnerCustomerId));
    assert.ok(biggest < 12_000, `frames stay small (${biggest} bytes)`);
  });
}

test("a party lobby waits for more cats, starts by itself, and the host can start sooner", () => {
  let t = 1_000;
  const open = () => { const e = createMicroDuelEngine("sumo", { now: () => t, rand: seededRandom(3) }); e.join({ ...A, mode: "party" }); return e; };
  const waits = open();
  waits.join(B);
  assert.equal(waits.snapshot().phase, "lobby");
  assert.equal(waits.snapshot().maxPlayers, 4);
  t += MICRO_AUTOSTART_MS + 1;
  waits.tick(16);
  assert.equal(waits.snapshot().phase, "countdown");
  assert.equal(waits.snapshot().micro.score.length, 2);

  const three = open();
  three.join(B); three.join(C);
  assert.equal(three.startRace().ok, true);
  assert.equal(three.snapshot().micro.score.length, 3);

  const till = createMicroDuelEngine("sumo", { now: () => t });
  till.openLobby();
  assert.equal(till.snapshot().maxPlayers, 4);
  assert.equal(createMicroDuelEngine("toss", { now: () => t }).join({ ...A, mode: "party" }).ok, true);
});

test("when the host of a party vanishes, the best of the others wins", () => {
  let t = 1_000;
  const wall = createMicroDuelEngine("sumo", { now: () => t, rand: seededRandom(3) });
  for (const p of [A, B, C]) wall.join({ ...p, mode: "party" });
  wall.startRace();
  t += 3_001; wall.tick(16);
  const s = JSON.parse(JSON.stringify(wall.snapshot()));
  s.micro.score = [2, 0, 1];
  wall.applyHostFrame(s);
  t += MICRO_HOST_LOST_MS + 1;
  const end = wall.tick(16).find((e) => e.type === "raceFinished");
  assert.equal(end.payload.winnerCustomerId, "c");
});

test("pickleball doubles: a third cat gets a computer team mate, two cats play singles", () => {
  for (const [people, cats] of [[1, 2], [2, 2], [3, 4]]) {
    let t = 1_000;
    const e = createMicroDuelEngine("pickleball", { now: () => t, rand: seededRandom(3) });
    for (const p of [A, B, C].slice(0, people)) e.join({ ...p, mode: "party" });
    if (people === 3) { t += MICRO_AUTOSTART_MS + 1; e.tick(16); } else e.startRace();
    const s = e.snapshot();
    assert.equal(s.phase, "countdown");
    assert.equal(s.racers.length, cats);
    assert.equal(s.racers.filter((r) => r.isBot).length, cats - people);
  }
});

test("a match frame with a damaged list item is ignored", () => {
  for (const [id, list, bad] of [
    ["planes", "bubbles", null], ["planes", "balls", {}], ["planes", "beans", { o: 7, x: 1, y: 1, a: 0, l: 1 }],
    ["shootout", "beans", { o: 0.5, x: 1, y: 1 }], ["toss", "shots", 3], ["rockets", "rocks", { x: 1, y: 1, r: "5", v: 1 }],
  ]) {
    const t = table(id, 4);
    t.clock.t += 3_100; t.host.tick(DT); t.guest.tick(DT);
    const s = JSON.parse(JSON.stringify(t.host.snapshot()));
    s.micro.score = [1, 0];
    s.micro.state[list] = [bad];
    t.guest.applyHostFrame(s);
    for (let i = 0; i < 5; i++) { t.clock.t += DT; t.guest.tick(DT); }
    assert.deepEqual(t.guest.snapshot().micro.score, [0, 0], `${id} ${list}`);
  }
});

test("every item a game puts in its lists passes its own check", () => {
  for (const g of MICRO_GAMES.filter((x) => x.lists)) {
    const { match, step } = createMicroMatch(g.id, seededRandom(6));
    const rand = seededRandom(7);
    const seen = new Set();
    for (let i = 0; i < 60 * 60 && match.winner === null; i++) {
      step(1 / 60, [0, 1].map((k) => match.pause === 0 && g.bot(match.state, k, rand)));
      for (const [list, keys] of Object.entries(g.lists)) for (const it of match.state[list]) {
        seen.add(list);
        assert.deepEqual(Object.keys(it).sort(), [...keys].sort(), `${g.id} ${list}`);
      }
    }
    assert.ok(seen.size > 0, g.id);
  }
});
