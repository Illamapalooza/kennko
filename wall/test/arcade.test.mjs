import assert from "node:assert/strict";
import test from "node:test";
import {
  CATCH_DURATION_MS,
  COUNTDOWN_MS,
  createBeanCatchEngine,
  createPerfectPourEngine,
  LOBBY_IDLE_TIMEOUT_MS,
  POUR_ROUND_MS,
  POUR_ROUNDS,
} from "../public/scene/arcade.mjs";
import { seededRandom, createSnapshotSmoother } from "../public/scene/arcade-render.mjs";

test("Bean Catch waits in lobby until started, moves players left/right, catches treats, and finishes on podium", () => {
  let clock = 1_000_000;
  const eng = createBeanCatchEngine({ now: () => clock, rand: () => 0.5 });

  assert.equal(eng.join({ customerId: "u1", name: "Mochi", look: { coat: "ginger" } }).ok, true);
  assert.equal(eng.snapshot().phase, "lobby");

  eng.startRace();
  assert.equal(eng.snapshot().phase, "countdown");
  assert.equal(eng.snapshot().racers.length, 4);

  clock += COUNTDOWN_MS;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "racing");

  // Move right and dash
  const startX = eng.snapshot().racers[0].x;
  eng.input({ customerId: "u1", dir: 1, dash: true });
  clock += 200;
  eng.tick(200);
  assert.ok(eng.snapshot().racers[0].x > startX);

  // Run to end of 30s round
  for (let i = 0; i < 310; i++) {
    clock += 100;
    eng.tick(100);
    if (eng.snapshot().phase === "podium") break;
  }
  assert.equal(eng.snapshot().phase, "podium");
  assert.ok(eng.snapshot().winner);
});

test("Perfect Pour awards PERFECT (+100) in target zone and progresses through all 5 drinks to podium", () => {
  let clock = 2_000_000;
  const eng = createPerfectPourEngine({ now: () => clock, rand: () => 0.5 });

  eng.join({ customerId: "u1", name: "Latte", look: { coat: "cream" } });
  eng.startRace();
  clock += COUNTDOWN_MS;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "racing");
  assert.equal(eng.snapshot().round, 1);

  // Pour into round 1 target zone (Spanish Latte: 64..78%) -> ~2.05s at 34%/sec = ~70%
  eng.input({ customerId: "u1", pouring: true });
  for (let i = 0; i < 21; i++) {
    clock += 100;
    eng.tick(100);
  }
  eng.input({ customerId: "u1", pouring: false });
  const r1 = eng.snapshot().racers.find((r) => r.id === "u1");
  assert.equal(r1.roundResult, "PERFECT!");
  assert.equal(r1.score, 100);

  // Advance through remaining rounds to podium
  for (let i = 0; i < (POUR_ROUNDS * POUR_ROUND_MS) / 100 + 20; i++) {
    clock += 100;
    eng.tick(100);
    if (eng.snapshot().phase === "podium") break;
  }
  assert.equal(eng.snapshot().phase, "podium");
  assert.ok(eng.snapshot().winner);
});

test("Bean Catch and Perfect Pour lobbies auto-close after 5 minutes of inactivity", () => {
  for (const make of [createBeanCatchEngine, createPerfectPourEngine]) {
    let clock = 3_000_000;
    const eng = make({ now: () => clock, rand: () => 0.5 });
    eng.openLobby();
    assert.equal(eng.snapshot().phase, "lobby");
    clock += LOBBY_IDLE_TIMEOUT_MS - 1000;
    assert.deepEqual(eng.tick(100), []);
    assert.equal(eng.snapshot().phase, "lobby");
    clock += 1000;
    const evs = eng.tick(100);
    assert.ok(evs.some((e) => e.type === "lobbyTimeout"));
    assert.equal(eng.snapshot().phase, "idle");
  }
});

test("seededRandom is deterministic and createSnapshotSmoother interpolates smoothly while snapping goal resets", () => {
  const a = seededRandom(123456);
  const b = seededRandom(123456);
  for (let i = 0; i < 10; i++) assert.equal(a(), b());

  const sm = createSnapshotSmoother();
  const s0 = sm.smooth({ raceId: "r1", phase: "racing", puck: { x: 20, y: 50 }, racers: [{ id: "p1", progress: 10 }] }, 0.016);
  assert.equal(s0.racers[0].progress, 10);
  const s1 = sm.smooth({ raceId: "r1", phase: "racing", puck: { x: 30, y: 50 }, racers: [{ id: "p1", progress: 30 }] }, 0.016);
  assert.ok(s1.racers[0].progress > 10 && s1.racers[0].progress < 30, "lerps smoothly between snapshots");
  // Large jump (goal reset) snaps immediately
  const s2 = sm.smooth({ raceId: "r1", phase: "racing", puck: { x: 95, y: 50 }, racers: [{ id: "p1", progress: 30 }] }, 0.016);
  assert.equal(s2.puck.x, 95);
});

test("Bean Catch and Perfect Pour allow only the lobby opener to close their lobby", () => {
  for (const factory of [createBeanCatchEngine, createPerfectPourEngine]) {
    let clock = 4_000_000;
    const eng = factory({ now: () => clock });
    eng.join({ customerId: "opener", name: "Mochi", look: { coat: "ginger" } });
    eng.join({ customerId: "friend", name: "Biko", look: { coat: "tuxedo" } });
    assert.equal(eng.snapshot().hostId, "opener");
    assert.deepEqual(eng.closeLobby("friend"), { ok: false, reason: "NOT_HOST" });
    assert.equal(eng.snapshot().phase, "lobby");
    assert.deepEqual(eng.closeLobby("opener"), { ok: true });
    assert.equal(eng.snapshot().phase, "idle");
  }
});
