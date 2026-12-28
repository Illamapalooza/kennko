import test from "node:test";
import assert from "node:assert/strict";
import {
  createSmashEngine,
  smashBotInput,
  SMASH_COUNTDOWN_MS,
  SMASH_STAGES,
  SMASH_STOCKS,
} from "../public/scene/smash.mjs";
import { createBotDriver } from "../public/scene/arcade-bots.mjs";
import { seededRandom } from "../public/scene/arcade-render.mjs";

function makeClock(start = 20_000) {
  let t = start;
  return { now: () => t, step: (ms) => { t += ms; } };
}

test("Cat Smash stages all have solid floors and valid spawns", () => {
  assert.ok(SMASH_STAGES.length >= 3);
  for (const st of SMASH_STAGES) {
    assert.ok(st.platforms.some((p) => p.solid), `${st.name} has a solid platform`);
    assert.equal(st.spawns.length, 4);
  }
});

test("Cat Smash jumping, double-jumping, Up-B recovery, and attacks increase damage and knock back", () => {
  const clock = makeClock();
  const eng = createSmashEngine({ now: clock.now, rand: seededRandom(5), stageId: 0 });
  eng.join({ customerId: "p1", name: "Mochi", mode: "duel" });
  eng.join({ customerId: "p2", name: "Biko", mode: "duel" });
  clock.step(SMASH_COUNTDOWN_MS + 50);
  eng.tick(50);
  assert.equal(eng.snapshot().phase, "racing");

  // Wait for spawn invulnerability to expire (0.6s)
  for (let i = 0; i < 20; i++) { clock.step(40); eng.tick(40); }

  // Walk p1 right toward p2 and attack until hit lands
  let attacks = 0;
  for (let i = 0; i < 60; i++) {
    const snap = eng.snapshot();
    const [a, b] = snap.racers;
    const close = Math.abs(b.x - a.x) < 22;
    if (close) attacks += 1;
    eng.input({ customerId: "p1", move: close ? 0 : 1, jumps: 0, attacks, specials: 0 });
    clock.step(33);
    eng.tick(33);
    if (eng.snapshot().smash.cats[1][0] > 0) break;
  }
  assert.ok(eng.snapshot().smash.cats[1][0] > 0, "attack deals % damage to opponent");

  // Jump + double jump + Up-B recovery raises cat cleanly above ground
  const yBefore = eng.snapshot().racers[0].y;
  eng.input({ customerId: "p1", move: 0, jumps: 1, attacks, specials: 0 });
  clock.step(80); eng.tick(80);
  eng.input({ customerId: "p1", move: 0, jumps: 2, attacks, specials: 0 });
  clock.step(80); eng.tick(80);
  eng.input({ customerId: "p1", move: 0, jumps: 2, attacks, specials: 1 });
  clock.step(80); eng.tick(80);
  assert.ok(eng.snapshot().racers[0].y < yBefore - 15, "double jump + Up-B launches upward");
});

test("Cat Smash bots fight a complete 4-player match with KOs and mirror frames to the wall", () => {
  for (const seed of [1, 2, 3]) {
    const clock = makeClock();
    const host = createSmashEngine({ now: clock.now, rand: seededRandom(seed), stageId: seed % SMASH_STAGES.length });
    const wall = createSmashEngine({ now: clock.now, rand: seededRandom(seed + 77), stageId: seed % SMASH_STAGES.length });
    const ids = ["c1", "c2", "c3", "c4"];
    for (const id of ids) {
      host.join({ customerId: id, name: id.toUpperCase(), mode: "party" });
      wall.join({ customerId: id, name: id.toUpperCase(), mode: "party" });
    }
    const wallRaceId = wall.snapshot().raceId;
    clock.step(SMASH_COUNTDOWN_MS + 50);
    host.tick(50);
    wall.tick(50);

    const memos = Object.fromEntries(ids.map((id) => [id, {}]));
    const rand = seededRandom(seed + 20);
    let finishedPayload = null;
    let wallFinished = null;
    let sawDamage = false;

    for (let step = 0; step < 3600 && !finishedPayload; step++) {
      if (step % 3 === 0) {
        const snap = host.snapshot();
        if (snap.smash.cats.some((c) => c[0] > 0)) sawDamage = true;
        for (const id of ids) host.input(smashBotInput(snap, id, memos[id], rand));
      }
      clock.step(33);
      const evs = host.tick(33);
      const fin = evs.find((e) => e.type === "raceFinished");
      if (fin) finishedPayload = fin.payload;
      if (step % 2 === 0 || fin) {
        const res = wall.applyHostFrame({ ...host.snapshot(), raceId: wallRaceId });
        if (res.finished) wallFinished = res.payload;
      }
      wall.tick(33);
    }

    assert.ok(sawDamage, `seed ${seed}: bots exchange hits`);
    assert.ok(finishedPayload, `seed ${seed}: host finishes match`);
    assert.equal(finishedPayload.game, "smash");
    assert.equal(finishedPayload.entries.length, 4);
    assert.ok(host.snapshot().smash.cats.some((c) => c[1] < SMASH_STOCKS), `seed ${seed}: at least one KO happened`);
    assert.ok(wallFinished, `seed ${seed}: wall finishes from mirrored frames`);
  }
});

test("Cat Smash bot driver works via createBotDriver", () => {
  const clock = makeClock();
  const eng = createSmashEngine({ now: clock.now, rand: seededRandom(11) });
  eng.join({ customerId: "b1", name: "Mochi", isBot: true, mode: "duel" });
  eng.join({ customerId: "b2", name: "Biko", isBot: true, mode: "duel" });
  clock.step(SMASH_COUNTDOWN_MS + 50);
  eng.tick(50);
  const driver = createBotDriver("smash", ["b1", "b2"], seededRandom(11));
  assert.ok(driver);
});
