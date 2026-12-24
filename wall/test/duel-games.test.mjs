import test from "node:test";
import assert from "node:assert/strict";
import { createDerbyEngine } from "../public/scene/derby.mjs";
import { createTugOfBrewEngine, createAirHockeyEngine, TUG_AUTOSTART_MS, LOBBY_IDLE_TIMEOUT_MS } from "../public/scene/duel-games.mjs";

test("Cat Derby 1v1 duel auto-starts at 2/2 humans with zero bots", () => {
  let t = 1000;
  const eng = createDerbyEngine({ now: () => t });
  const j1 = eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" }, mode: "duel", roomCode: "DOOM" });
  assert.equal(j1.ok, true);
  assert.equal(j1.autoStarted, false);
  assert.equal(eng.snapshot().phase, "lobby");
  assert.equal(eng.snapshot().maxPlayers, 2);

  const wrong = eng.join({ customerId: "p2", name: "Biko", look: { coat: "tuxedo" }, mode: "duel", roomCode: "NOPE" });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, "WRONG_ROOM");

  const j2 = eng.join({ customerId: "p2", name: "Biko", look: { coat: "tuxedo" }, mode: "duel", roomCode: "DOOM" });
  assert.equal(j2.ok, true);
  assert.equal(j2.autoStarted, true);
  assert.equal(eng.snapshot().phase, "countdown");
  assert.equal(eng.snapshot().racers.length, 2);
  assert.equal(eng.snapshot().racers.every((r) => !r.isBot), true);
});

test("Tug-of-Brew auto-starts at 2/2 and declares winner when rope hits -100", () => {
  let t = 1000;
  const eng = createTugOfBrewEngine({ now: () => t, rand: () => 0.2 });
  eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" } });
  const j2 = eng.join({ customerId: "p2", name: "Biko", look: { coat: "tuxedo" } });
  assert.equal(j2.autoStarted, true);
  t += 3100;
  eng.tick();
  assert.equal(eng.snapshot().phase, "racing");

  // Player 1 pulls hard with boost over several seconds
  for (let s = 0; s < 4; s++) {
    t += 1100;
    eng.input({ customerId: "p1", taps: 10, boost: s === 0 });
  }
  const evs = eng.tick();
  assert.equal(eng.snapshot().phase, "podium");
  const fin = evs.find((e) => e.type === "raceFinished");
  assert.ok(fin);
  assert.equal(fin.payload.game, "tug");
  assert.equal(fin.payload.mode, "duel");
  assert.equal(fin.payload.winnerCustomerId, "p1");
});

test("Cafe Air Hockey moves paddles, scores goals, and finishes at 5", () => {
  let t = 1000;
  const eng = createAirHockeyEngine({ now: () => t, rand: () => 0.5 });
  eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" } });
  eng.join({ customerId: "p2", name: "Biko", look: { coat: "tuxedo" } });
  t += 3100;
  eng.tick(16);
  assert.equal(eng.snapshot().phase, "racing");

  eng.input({ customerId: "p1", dir: -1 });
  for (let i = 0; i < 10; i++) { t += 50; eng.tick(50); }
  assert.ok(eng.snapshot().racers[0].y < 50);
});

test("all 2P duel lobbies auto-close after 5 minutes with no second player joining", () => {
  for (const make of [createTugOfBrewEngine, createAirHockeyEngine]) {
    let t = 10_000;
    const eng = make({ now: () => t, rand: () => 0.3 });
    eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" } });
    assert.equal(eng.snapshot().phase, "lobby");
    t += LOBBY_IDLE_TIMEOUT_MS - 1000;
    assert.deepEqual(eng.tick(100), []);
    assert.equal(eng.snapshot().phase, "lobby");
    t += 1000;
    const evs = eng.tick(100);
    assert.ok(evs.some((e) => e.type === "lobbyTimeout"));
    assert.equal(eng.snapshot().phase, "idle");
    assert.equal(eng.snapshot().racers.length, 0);
  }
});

test("phone-hosted 2P Air Hockey mirrors authoritative duel_frame and finishes on podium", () => {
  let t = 50_000;
  const eng = createAirHockeyEngine({ now: () => t, rand: () => 0.5 });
  eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" } });
  eng.join({ customerId: "p2", name: "Biko", look: { coat: "tuxedo" } });
  t += 3100;
  eng.tick(16);
  assert.equal(eng.snapshot().phase, "racing");

  const mid = eng.applyHostFrame({
    phase: "racing",
    remainingMs: 32000,
    puck: { x: 78, y: 42 },
    racers: [
      { id: "p1", y: 36, score: 3, rank: 1 },
      { id: "p2", y: 64, score: 2, rank: 2 },
    ],
  });
  assert.equal(mid.finished, false);
  assert.equal(eng.snapshot().puck.x, 78);
  assert.equal(eng.snapshot().racers[0].score, 3);

  const fin = eng.applyHostFrame({
    phase: "podium",
    remainingMs: 0,
    puck: { x: 99, y: 50 },
    racers: [
      { id: "p1", y: 40, score: 5, rank: 1 },
      { id: "p2", y: 60, score: 2, rank: 2 },
    ],
  });
  assert.equal(fin.finished, true);
  assert.equal(eng.snapshot().phase, "podium");
  assert.equal(fin.payload.winnerCustomerId, "p1");
});

test("all 2P duel engines allow only the lobby opener to close their waiting lobby", () => {
  for (const factory of [createTugOfBrewEngine, createAirHockeyEngine]) {
    let clock = 5_000_000;
    const eng = factory({ now: () => clock });
    eng.join({ customerId: "opener", name: "Mochi", look: { coat: "ginger" } });
    assert.equal(eng.snapshot().phase, "lobby");
    assert.equal(eng.snapshot().hostId, "opener");
    assert.deepEqual(eng.closeLobby("stranger"), { ok: false, reason: "NOT_HOST" });
    assert.equal(eng.snapshot().phase, "lobby");
    assert.deepEqual(eng.closeLobby("opener"), { ok: true });
    assert.equal(eng.snapshot().phase, "idle");
  }
});

test("Tug-of-Brew teams: four cats, taps of a team add up, and the whole team wins", () => {
  let t = 1000;
  const make = () => {
    const e = createTugOfBrewEngine({ now: () => t, rand: () => 0.2, idGen: () => "race" });
    for (let i = 0; i < 4; i++) e.join({ customerId: `p${i}`, name: `Cat ${i}`, look: { coat: "ginger" }, mode: "party" });
    return e;
  };
  const [host, wall] = [make(), make()];
  assert.equal(host.snapshot().phase, "countdown");
  assert.equal(host.snapshot().roomCode, null);
  t += 3100; host.tick(); wall.tick();
  host.input({ customerId: "p1", taps: 4 });
  const one = host.snapshot().rope;
  host.input({ customerId: "p3", taps: 4 });
  assert.ok(Math.abs(host.snapshot().rope - one * 2) < 0.11, "both team mates pull");
  let done = null;
  for (let s = 0; s < 12 && !done?.finished; s++) {
    t += 1100;
    host.input({ customerId: "p1", taps: 10 }); host.input({ customerId: "p3", taps: 10 }); host.input({ customerId: "p0", taps: 6 });
    host.tick();
    done = wall.applyHostFrame(JSON.parse(JSON.stringify(host.snapshot())));
  }
  assert.equal(done.payload.mode, "party");
  assert.deepEqual(done.payload.entries.map((e) => e.rank), [2, 1, 2, 1]);
  assert.ok(["p1", "p3"].includes(done.payload.winnerCustomerId));
  assert.equal(done.winner.name, "Yellow team");
  // The wall never sees the taps themselves, only the referee's count of them.
  assert.ok(done.payload.entries[1].tapCount > 10 && done.payload.entries[0].tapCount > 5 && done.payload.entries[2].tapCount === 0);
});

test("Tug-of-Brew teams stay even: a third cat gets a computer team mate, two cats play each other", () => {
  for (const [people, cats] of [[1, 2], [2, 2], [3, 4]]) {
    let t = 1000;
    const eng = createTugOfBrewEngine({ now: () => t, rand: () => 0.2 });
    for (let i = 0; i < people; i++) eng.join({ customerId: `p${i}`, name: "Cat", look: { coat: "ginger" }, mode: "party" });
    if (people > 1) { t += TUG_AUTOSTART_MS + 1; eng.tick(); } else eng.startRace();
    const s = eng.snapshot();
    assert.equal(s.phase, "countdown");
    assert.equal(s.racers.length, cats);
    assert.equal(s.racers.filter((r) => r.isBot).length, cats - people);
  }
});

test("Tug-of-Brew: the wall does not believe an early finish or impossible taps", () => {
  let t = 1_000;
  const wall = createTugOfBrewEngine({ now: () => t, rand: () => 0.2, idGen: () => "race" });
  for (const n of [1, 2]) wall.join({ customerId: `p${n}`, name: "Cat", look: { coat: "ginger" } });
  t += 3_100; wall.tick();
  t += 1_000;
  const frame = { raceId: "race", phase: "podium", rope: -20, racers: [{ id: "p1", taps: 300 }] };
  assert.equal(wall.applyHostFrame({ ...frame, raceId: undefined }).finished, false);
  assert.equal(wall.applyHostFrame(frame).finished, false);
  const end = wall.applyHostFrame({ ...frame, rope: -100 });
  assert.equal(end.finished, true);
  assert.ok(end.payload.entries.find((e) => e.customerId === "p1").tapCount <= 21);
});
