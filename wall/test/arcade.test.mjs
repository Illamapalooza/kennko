import assert from "node:assert/strict";
import test from "node:test";
import {
  CATCH_DURATION_MS,
  COUNTDOWN_MS,
  createBeanCatchEngine,
  createPerfectPourEngine,
  POUR_ROUND_MS,
  POUR_ROUNDS,
} from "../public/scene/arcade.mjs";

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
