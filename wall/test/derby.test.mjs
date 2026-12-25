import assert from "node:assert/strict";
import test from "node:test";
import {
  BOOST_DURATION_MS,
  COUNTDOWN_MS,
  createDerbyEngine,
  LOBBY_IDLE_TIMEOUT_MS,
  LOBBY_MS,
  MAX_TAPS_PER_SEC,
  MIN_RACERS,
  PODIUM_MS,
} from "../public/scene/derby.mjs";
import { createTugOfBrewEngine, createAirHockeyEngine } from "../public/scene/duel-games.mjs";
import { createCatTanksEngine } from "../public/scene/tanks.mjs";
import { createWildEngine } from "../public/scene/wild.mjs";
import { createMicroDuelEngine } from "../public/scene/micro-duel.mjs";
import { SIGNED } from "../public/tables/sign.mjs";

test("lobby waits indefinitely until explicitly started (or full 6/6), pads bots to 4, and lets human win", () => {
  let clock = 1_000_000;
  const eng = createDerbyEngine({ now: () => clock, idGen: () => "11111111-1111-4111-8111-111111111111" });

  const joined = eng.join({ customerId: "cust-1", name: "Mochi", look: { coat: "ginger", hat: "beanie" } });
  assert.equal(joined.ok, true);
  assert.equal(joined.lane, 0);
  assert.equal(eng.snapshot().phase, "lobby");

  // Even after 60s, lobby stays open waiting for more players or explicit POS start.
  clock += 60_000;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "lobby");

  // POS explicitly starts the race -> pads to 4 racers and enters countdown.
  const started = eng.startRace();
  assert.equal(started.ok, true);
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

  // Podium -> idle, with no wait before the next game
  clock += PODIUM_MS;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "idle");
  assert.equal(eng.join({ customerId: "cust-2", name: "Kape", look: { coat: "black" } }).ok, true);
});

test("auto-starts countdown immediately when 6/6 human racers join", () => {
  let clock = 1_500_000;
  const eng = createDerbyEngine({ now: () => clock, idGen: () => "33333333-3333-4333-8333-333333333333" });

  for (let i = 1; i <= 5; i++) {
    const r = eng.join({ customerId: `c-${i}`, name: `Cat${i}`, look: { coat: "ginger" } });
    assert.equal(r.ok, true);
    assert.equal(eng.snapshot().phase, "lobby");
  }
  const sixth = eng.join({ customerId: "c-6", name: "Cat6", look: { coat: "tuxedo" } });
  assert.equal(sixth.ok, true);
  assert.equal(sixth.autoStarted, true);
  assert.equal(eng.snapshot().phase, "countdown");
  assert.equal(eng.snapshot().racers.length, 6);
});

test("enforces 10 taps/sec cap and single-use Espresso Boost", () => {
  let clock = 2_000_000;
  const eng = createDerbyEngine({ now: () => clock, idGen: () => "22222222-2222-4222-8222-222222222222" });

  eng.join({ customerId: "cust-1", name: "FastCat", look: { coat: "tuxedo" } });
  eng.startRace();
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

test("lobby auto-closes after 5 minutes of inactivity and resets timer when a new player joins", () => {
  let clock = 5_000_000;
  const eng = createDerbyEngine({ now: () => clock });
  assert.equal(LOBBY_IDLE_TIMEOUT_MS, 5 * 60 * 1000);

  eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" } });
  assert.equal(eng.snapshot().phase, "lobby");
  assert.equal(eng.snapshot().remainingMs, LOBBY_IDLE_TIMEOUT_MS);

  // 4 minutes pass: still open; second player joins and resets the 5-min inactivity timer
  clock += 4 * 60 * 1000;
  assert.deepEqual(eng.tick(100), []);
  assert.equal(eng.snapshot().phase, "lobby");
  eng.join({ customerId: "p2", name: "Biko", look: { coat: "tuxedo" } });
  assert.equal(eng.snapshot().remainingMs, LOBBY_IDLE_TIMEOUT_MS);

  // Another 4 minutes pass: still open because timer reset on p2 join
  clock += 4 * 60 * 1000;
  assert.deepEqual(eng.tick(100), []);
  assert.equal(eng.snapshot().phase, "lobby");

  // 1 more minute (5 minutes since last join): auto-closes cleanly back to idle
  clock += 60 * 1000;
  const evs = eng.tick(100);
  assert.ok(evs.some((e) => e.type === "lobbyTimeout"));
  assert.ok(evs.some((e) => e.type === "idle"));
  assert.equal(eng.snapshot().phase, "idle");
  assert.equal(eng.snapshot().racers.length, 0);
});

test("phone-played Cat Derby accepts applyRemoteState progress & finish from player phone", () => {
  let clock = 7_000_000;
  const eng = createDerbyEngine({ now: () => clock });
  eng.join({ customerId: "p1", name: "Mochi", look: { coat: "ginger" } });
  eng.startRace();
  clock += COUNTDOWN_MS;
  eng.tick(100);
  assert.equal(eng.snapshot().phase, "racing");

  // Phone streams authoritative progress & boost
  const ok = eng.applyRemoteState({ customerId: "p1", progress: 64.5, boosted: true, usedBoost: true, tapCount: 42 });
  assert.equal(ok, true);
  assert.equal(eng.snapshot().racers.find((r) => r.id === "p1").progress, 64.5);

  // Wall tick does not overwrite phone-controlled human progress backwards
  clock += 100;
  eng.tick(100);
  assert.equal(eng.snapshot().racers.find((r) => r.id === "p1").progress, 64.5);

  // Phone crosses finish line
  clock += 6000;
  eng.applyRemoteState({ customerId: "p1", progress: 100, finishedMs: 6100, tapCount: 80 });
  const r = eng.snapshot().racers.find((x) => x.id === "p1");
  assert.equal(r.progress, 100);
  assert.equal(r.finishedMs, 6100);
});

test("only the player who opened a Cat Derby lobby can close it while in lobby", () => {
  let clock = 8_000_000;
  const eng = createDerbyEngine({ now: () => clock });
  eng.join({ customerId: "host-1", name: "Mochi", look: { coat: "ginger" } });
  eng.join({ customerId: "guest-2", name: "Biko", look: { coat: "tuxedo" } });
  assert.equal(eng.snapshot().hostId, "host-1");

  // Non-host cannot close
  assert.deepEqual(eng.closeLobby("guest-2"), { ok: false, reason: "NOT_HOST" });
  assert.equal(eng.snapshot().phase, "lobby");

  // Host can close back to idle
  assert.deepEqual(eng.closeLobby("host-1"), { ok: true });
  assert.equal(eng.snapshot().phase, "idle");
  assert.equal(eng.snapshot().racers.length, 0);

  // POS-opened lobby cannot be closed by a joining customer
  eng.openLobby();
  eng.join({ customerId: "guest-2", name: "Biko", look: { coat: "tuxedo" } });
  assert.equal(eng.snapshot().hostId, null);
  assert.deepEqual(eng.closeLobby("guest-2"), { ok: false, reason: "NOT_HOST" });

  // Once started, nobody can close it
  eng.startRace();
  assert.deepEqual(eng.closeLobby("host-1"), { ok: false, reason: "NOT_IN_LOBBY" });
});

test("quit lets a guest leave a lobby or active game, and ends the match when host or last human quits across all engines", () => {
  assert.ok(SIGNED.has("derby_quit"), "derby_quit must be signed");

  let clock = 9_000_000;
  const engines = [
    createDerbyEngine({ now: () => clock }),
    createTugOfBrewEngine({ now: () => clock }),
    createAirHockeyEngine({ now: () => clock }),
    createCatTanksEngine({ now: () => clock }),
    createWildEngine({ now: () => clock }),
    createMicroDuelEngine("shootout", { now: () => clock }),
  ];

  for (const eng of engines) {
    // 1. Guest can leave a 2-human active match (becomes a bot) without ending it for host
    eng.join({ customerId: "h1", name: "Mochi", look: { coat: "ginger" }, mode: "duel" });
    eng.join({ customerId: "g2", name: "Biko", look: { coat: "tuxedo" }, mode: "duel" });
    if (eng.snapshot().phase === "lobby") eng.startRace();
    assert.ok(eng.snapshot().phase === "countdown" || eng.snapshot().phase === "racing");

    const guestQuit = eng.quit("g2");
    assert.deepEqual(guestQuit, { ok: true, ended: false });
    assert.equal(eng.snapshot().racers.find((r) => r.id === "g2")?.isBot, true);
    assert.notEqual(eng.snapshot().phase, "idle");

    // 2. Host quitting immediately ends the match back to idle
    const hostQuit = eng.quit("h1");
    assert.deepEqual(hostQuit, { ok: true, ended: true });
    assert.equal(eng.snapshot().phase, "idle");
    assert.equal(eng.snapshot().racers.length, 0);

    // 3. Unknown player cannot quit
    eng.join({ customerId: "h1", name: "Mochi", look: { coat: "ginger" }, mode: "party" });
    assert.deepEqual(eng.quit("stranger"), { ok: false, reason: "NOT_IN_GAME" });
    assert.deepEqual(eng.quit("h1"), { ok: true, ended: true });
    assert.equal(eng.snapshot().phase, "idle");
  }
});
