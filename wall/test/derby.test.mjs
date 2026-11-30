import assert from "node:assert/strict";
import test from "node:test";
import {
  BOOST_DURATION_MS,
  COOLDOWN_MS,
  COUNTDOWN_MS,
  createDerbyEngine,
  LOBBY_MS,
  MAX_TAPS_PER_SEC,
  MIN_RACERS,
  PODIUM_MS,
} from "../public/scene/derby.mjs";

test("solo human triggers lobby, gets padded to 4 racers with house bots, and can win by tapping + boosting", () => {
  let clock = 1_000_000;
  const eng = createDerbyEngine({ now: () => clock, idGen: () => "11111111-1111-4111-8111-111111111111" });

  const joined = eng.join({ customerId: "cust-1", name: "Mochi", look: { coat: "ginger", hat: "beanie" } });
  assert.equal(joined.ok, true);
  assert.equal(joined.lane, 0);
  assert.equal(eng.snapshot().phase, "lobby");

  // Advance through 15s lobby -> enters countdown with 4 racers (1 human + 3 house bots)
  clock += LOBBY_MS;
  eng.tick(100);
  const cdSnap = eng.snapshot();
  assert.equal(cdSnap.phase, "countdown");
  assert.equal(cdSnap.racers.length, MIN_RACERS);
  assert.equal(cdSnap.racers.filter((r) => r.isBot).length, 3);

  // Advance through 3s countdown -> enters racing
  clock += COUNTDOWN_MS;
  const startEv = eng.tick(100);
  assert.ok(startEv.some((e) => e.type === "raceStarted"));
  assert.equal(eng.snapshot().phase, "racing");

  // Simulate human tapping 9x/sec + using boost at 3s
  let finishedEvent = null;
  for (let step = 0; step < 260; step++) {
    clock += 100;
    if (step % 1 === 0) eng.input({ customerId: "cust-1", taps: 1, boost: step === 30 });
    const evs = eng.tick(100);
    const fin = evs.find((e) => e.type === "raceFinished");
    if (fin) { finishedEvent = fin; break; }
  }

  assert.ok(finishedEvent, "race should finish");
  assert.equal(eng.snapshot().phase, "podium");
  assert.equal(finishedEvent.winner.name, "Mochi");
  assert.equal(finishedEvent.payload.winnerCustomerId, "cust-1");
  assert.equal(finishedEvent.payload.entries.length, 1);
  assert.equal(finishedEvent.payload.entries[0].rank, 1);
  assert.equal(finishedEvent.payload.entries[0].usedBoost, true);

  // Podium -> cooldown -> idle
  clock += PODIUM_MS;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "cooldown");
  const blocked = eng.join({ customerId: "cust-2", name: "Kape", look: { coat: "black" } });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "COOLDOWN");

  clock += COOLDOWN_MS;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "idle");
});

test("enforces 10 taps/sec cap and single-use Espresso Boost", () => {
  let clock = 2_000_000;
  const eng = createDerbyEngine({ now: () => clock, idGen: () => "22222222-2222-4222-8222-222222222222" });

  eng.join({ customerId: "cust-1", name: "FastCat", look: { coat: "tuxedo" } });
  clock += LOBBY_MS;
  eng.tick(100);
  clock += COUNTDOWN_MS;
  eng.tick(100);

  // Spam 50 taps in one burst -> capped to MAX_TAPS_PER_SEC (10)
  const first = eng.input({ customerId: "cust-1", taps: 50, boost: true });
  assert.equal(first.acceptedTaps, MAX_TAPS_PER_SEC);
  assert.equal(first.boostActivated, true);

  // Same second: 0 taps accepted, second boost rejected
  clock += 200;
  const second = eng.input({ customerId: "cust-1", taps: 10, boost: true });
  assert.equal(second.acceptedTaps, 0);
  assert.equal(second.boostActivated, false);
  assert.equal(eng.snapshot().racers[0].boosted, true);

  // After boost duration expires, boost flag clears and still cannot re-boost
  clock += BOOST_DURATION_MS + 100;
  assert.equal(eng.snapshot().racers[0].boosted, false);
  const third = eng.input({ customerId: "cust-1", taps: 5, boost: true });
  assert.equal(third.acceptedTaps, 5);
  assert.equal(third.boostActivated, false);
});
