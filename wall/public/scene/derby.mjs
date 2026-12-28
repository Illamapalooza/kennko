// Pure Kennko Cat Derby race engine (zero DOM/network dependencies; unit tested in wall/test/derby.test.mjs).
import { messOf } from "./cats.mjs";

export const LOBBY_MS = 15_000;
export const LOBBY_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // auto-close lobby after 5 min with no players joining
export const COUNTDOWN_MS = 3_000;
export const RACE_MAX_MS = 25_000;
export const PODIUM_MS = 8_000;
export const MAX_LANES = 6;
export const MIN_RACERS = 4;
export const TRACK_LENGTH = 100;
export const MAX_TAPS_PER_SEC = 10;
export const BOOST_DURATION_MS = 2_500;
export const BOOST_MULTIPLIER = 1.45;

// Physics tuned so ~7-9 taps/sec + 1 Espresso Boost finishes 100m in ~13-16s,
// and an active solo human reliably beats the house NPC cats (~16-19s).
const BASE_SPEED = 1.6;        // units/sec idle trot
const TAP_IMPULSE = 0.85;      // velocity added per accepted tap
const MAX_SPEED = 9.2;         // units/sec before boost
const FRICTION_PER_SEC = 4.6;  // velocity decay per second

export const HOUSE_CATS = [
  { id: "bot-kopi", name: "Kopi", look: { coat: "ginger", hat: "visor" }, pace: 5.55 },
  { id: "bot-matcha", name: "Matcha", look: { coat: "white", neck: "bow-tie" }, pace: 5.25 },
  { id: "bot-oat", name: "Oat", look: { coat: "cream", face: "round-glasses" }, pace: 4.95 },
];

function defaultId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function cleanLook(raw) {
  if (!raw || typeof raw.coat !== "string") return { coat: "ginger" };
  const out = { coat: raw.coat };
  for (const slot of ["hat", "face", "neck", "held"]) {
    if (typeof raw[slot] === "string" && raw[slot]) out[slot] = raw[slot];
  }
  if (messOf(raw)) out.mess = raw.mess;
  return out;
}

/**
 * Authoritative Cat Derby state machine & simulation.
 * @param {{ now?: () => number, idGen?: () => string }} [opts]
 */
export function createDerbyEngine(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;

  let phase = "idle"; // idle | lobby | countdown | racing | podium
  let mode = "party"; // party | duel
  let roomCode = null;
  let raceId = null;
  let hostCustomerId = null;
  let phaseStartedAt = 0;
  let phaseEndsAt = 0;
  let raceStartedAt = 0;
  let lastCountdownNum = 0;
  let racers = [];
  let lastWinner = null; // { id, name, look, isBot, finishTimeMs }

  function rankRacers() {
    const ordered = [...racers].sort((a, b) => {
      if (a.finishedMs !== null && b.finishedMs !== null) return a.finishedMs - b.finishedMs;
      if (a.finishedMs !== null) return -1;
      if (b.finishedMs !== null) return 1;
      return b.progress - a.progress || a.lane - b.lane;
    });
    ordered.forEach((r, idx) => { r.rank = idx + 1; });
    return ordered;
  }

  function enterPhase(next, durationMs, t) {
    phase = next;
    phaseStartedAt = t;
    phaseEndsAt = durationMs > 0 ? t + durationMs : 0;
  }

  function join(player) {
    const t = now();
    if (!player || typeof player.customerId !== "string" || !player.customerId) {
      return { ok: false, reason: "INVALID_PLAYER" };
    }
    if (phase === "countdown" || phase === "racing" || phase === "podium") {
      return { ok: false, reason: "IN_PROGRESS", remainingMs: Math.max(0, phaseEndsAt - t) };
    }

    const existing = racers.find((r) => !r.isBot && r.id === player.customerId);
    if (existing) {
      return { ok: true, raceId, lane: existing.lane, alreadyJoined: true };
    }

    if (phase === "idle") {
      raceId = idGen();
      hostCustomerId = player.customerId;
      mode = player.mode === "duel" ? "duel" : "party";
      roomCode = mode === "duel" && typeof player.roomCode === "string" && player.roomCode.trim()
        ? player.roomCode.trim().toUpperCase().slice(0, 4)
        : null;
      racers = [];
      // Lobby waits until full (2/2 in duel, 6/6 in party), explicitly started from POS, or 5m inactivity.
      enterPhase("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    } else if (mode === "duel" && roomCode && player.roomCode && String(player.roomCode).toUpperCase() !== roomCode) {
      return { ok: false, reason: "WRONG_ROOM" };
    }

    const cap = mode === "duel" ? 2 : MAX_LANES;
    if (racers.length >= cap) {
      return { ok: false, reason: "FULL" };
    }

    const lane = racers.length;
    const name = typeof player.name === "string" && player.name.trim() ? player.name.trim().slice(0, 16) : "Cat";
    racers.push({
      id: player.customerId,
      name,
      look: cleanLook(player.look),
      isBot: false,
      lane,
      progress: 0,
      speed: 0,
      rank: lane + 1,
      tapCount: 0,
      tapTimestamps: [],
      usedBoost: false,
      boostUntil: 0,
      finishedMs: null,
    });

    // Auto-start countdown as soon as all lanes are filled (2/2 in duel, 6/6 in party).
    // Otherwise reset the 5-minute inactivity auto-close timer on each new join.
    let autoStarted = false;
    if (racers.length >= cap) {
      startCountdownNow(t);
      autoStarted = true;
    } else {
      phaseEndsAt = t + LOBBY_IDLE_TIMEOUT_MS;
    }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  function startCountdownNow(t) {
    fillBots(mode === "duel" ? 2 : MIN_RACERS); // empty lanes get computer cats when the host or till starts early
    lastCountdownNum = 3;
    enterPhase("countdown", COUNTDOWN_MS, t);
  }

  function input({ customerId, taps = 0, boost = false }) {
    if (phase !== "racing") return { acceptedTaps: 0, boostActivated: false };
    const racer = racers.find((r) => !r.isBot && r.id === customerId);
    if (!racer || racer.finishedMs !== null) return { acceptedTaps: 0, boostActivated: false };

    const t = now();
    // Rolling 1-second window cap at MAX_TAPS_PER_SEC.
    racer.tapTimestamps = racer.tapTimestamps.filter((ts) => t - ts < 1000);
    const room = Math.max(0, MAX_TAPS_PER_SEC - racer.tapTimestamps.length);
    const wanted = Math.max(0, Math.min(20, Math.floor(Number(taps) || 0)));
    const acceptedTaps = Math.min(room, wanted);

    for (let i = 0; i < acceptedTaps; i++) racer.tapTimestamps.push(t);
    if (acceptedTaps > 0) {
      racer.tapCount += acceptedTaps;
      racer.speed = Math.min(MAX_SPEED, racer.speed + acceptedTaps * TAP_IMPULSE);
    }

    let boostActivated = false;
    if (boost && !racer.usedBoost) {
      racer.usedBoost = true;
      racer.boostUntil = t + BOOST_DURATION_MS;
      boostActivated = true;
    }

    return { acceptedTaps, boostActivated };
  }

  function fillBots(min) {
    let botIdx = 0;
    while (racers.length < min && botIdx < HOUSE_CATS.length) {
      const bot = HOUSE_CATS[botIdx++];
      const lane = racers.length;
      racers.push({
        id: bot.id,
        name: bot.name,
        look: bot.look,
        isBot: true,
        pace: bot.pace,
        lane,
        progress: 0,
        speed: 0,
        rank: lane + 1,
        tapCount: 0,
        tapTimestamps: [],
        usedBoost: false,
        boostUntil: 0,
        finishedMs: null,
      });
    }
  }

  function finalizeRace(t) {
    const elapsed = Math.max(5000, Math.round(t - raceStartedAt));
    for (const r of racers) {
      if (r.finishedMs === null) r.finishedMs = elapsed;
    }
    const ordered = rankRacers();
    const winner = ordered[0];
    lastWinner = {
      id: winner.id,
      name: winner.name,
      look: winner.look,
      isBot: winner.isBot,
      finishTimeMs: winner.finishedMs,
    };

    const humanEntries = ordered
      .filter((r) => !r.isBot)
      .map((r) => ({
        customerId: r.id,
        rank: r.rank,
        finishTimeMs: Math.max(5000, Math.round(r.finishedMs)),
        tapCount: Math.min(300, r.tapCount),
        usedBoost: r.usedBoost,
      }));

    const payload =
      humanEntries.length > 0
        ? {
            raceId,
            game: "derby",
            mode,
            startedAt: new Date(raceStartedAt).toISOString(),
            endedAt: new Date(t).toISOString(),
            totalRacers: racers.length,
            winnerName: winner.name,
            winnerTimeMs: Math.max(5000, Math.round(winner.finishedMs)),
            winnerCustomerId: winner.isBot ? null : winner.id,
            entries: humanEntries,
          }
        : null;

    enterPhase("podium", PODIUM_MS, t);
    return payload;
  }

  function tick(dtMs) {
    const t = now();
    const events = [];

    if (phase === "lobby") {
      // Auto-close lobby after 5 minutes with no new players joining.
      if (phaseEndsAt > 0 && t >= phaseEndsAt) {
        reset();
        events.push({ type: "lobbyTimeout" }, { type: "idle" });
      }
      return events;
    }

    if (phase === "countdown") {
      const rem = Math.max(0, phaseEndsAt - t);
      const num = Math.ceil(rem / 1000);
      if (num > 0 && num < lastCountdownNum) {
        lastCountdownNum = num;
        events.push({ type: "countdown", value: num });
      }
      if (t >= phaseEndsAt) {
        raceStartedAt = t;
        enterPhase("racing", RACE_MAX_MS, t);
        events.push({ type: "raceStarted", raceId });
      }
      return events;
    }

    if (phase === "racing") {
      const dt = Math.max(0, Math.min(0.15, dtMs / 1000));
      const elapsed = Math.max(0, t - raceStartedAt);
      let allFinished = true;

      for (const r of racers) {
        if (r.finishedMs !== null) continue;

        if (r.isBot) {
          // Organic gentle wave around bot's base pace.
          const wave = Math.sin(elapsed / 900 + r.lane * 1.7) * 0.75;
          r.speed = Math.max(2.5, r.pace + wave);
          r.progress = Math.min(TRACK_LENGTH, r.progress + r.speed * dt);
        } else if (!r.phoneControlled) {
          r.speed = Math.max(0, r.speed - FRICTION_PER_SEC * dt);
          const mult = t < r.boostUntil ? BOOST_MULTIPLIER : 1;
          const stepSpeed = (BASE_SPEED + r.speed) * mult;
          r.progress = Math.min(TRACK_LENGTH, r.progress + stepSpeed * dt);
        }

        if (r.progress >= TRACK_LENGTH) {
          r.finishedMs = Math.max(5000, Math.round(elapsed));
        } else {
          allFinished = false;
        }
      }

      rankRacers();

      if (allFinished || t >= phaseEndsAt) {
        const payload = finalizeRace(t);
        events.push({ type: "raceFinished", payload, winner: lastWinner });
      }
      return events;
    }

    if (phase === "podium") {
      if (t >= phaseEndsAt) {
        reset();
        events.push({ type: "idle" });
      }
      return events;
    }

    return events;
  }

  function snapshot() {
    const t = now();
    return {
      phase,
      mode,
      maxPlayers: mode === "duel" ? 2 : MAX_LANES,
      roomCode,
      raceId,
      hostId: hostCustomerId,
      remainingMs: phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      racers: racers.map((r) => ({
        id: r.id,
        name: r.name,
        look: r.look,
        isBot: r.isBot,
        lane: r.lane,
        progress: Number(r.progress.toFixed(2)),
        rank: r.rank,
        boosted: phase === "racing" && t < r.boostUntil,
        usedBoost: r.usedBoost,
        finishedMs: r.finishedMs,
      })),
    };
  }

  function openLobby() {
    const t = now();
    if (phase === "countdown" || phase === "racing" || phase === "podium") {
      return { ok: false, reason: "IN_PROGRESS" };
    }
    if (phase === "lobby") return { ok: true, raceId, alreadyOpen: true };
    raceId = idGen();
    hostCustomerId = null;
    racers = [];
    enterPhase("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    return { ok: true, raceId, alreadyOpen: false };
  }

  function closeLobby(customerId) {
    if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
    if (!customerId || !hostCustomerId || customerId !== hostCustomerId) {
      return { ok: false, reason: "NOT_HOST" };
    }
    reset();
    return { ok: true };
  }

  function quit(customerId) {
    if (phase === "idle" || !customerId) return { ok: false, reason: "IDLE" };
    const idx = racers.findIndex((r) => !r.isBot && r.id === customerId);
    if (idx === -1) return { ok: false, reason: "NOT_IN_GAME" };
    const isHost = hostCustomerId === customerId;
    if (phase === "lobby") {
      if (isHost) { reset(); return { ok: true, ended: true }; }
      racers.splice(idx, 1);
      racers.forEach((r, i) => { r.lane = i; r.rank = i + 1; });
      if (!racers.some((r) => !r.isBot)) { reset(); return { ok: true, ended: true }; }
      return { ok: true, ended: false };
    }
    const otherHumans = racers.filter((r) => !r.isBot && r.id !== customerId);
    if (isHost || otherHumans.length === 0) {
      reset();
      return { ok: true, ended: true };
    }
    racers[idx].isBot = true;
    racers[idx].phoneControlled = false;
    racers[idx].pace = 5.1;
    return { ok: true, ended: false };
  }

  function startRace() {
    const t = now();
    if (phase === "countdown" || phase === "racing" || phase === "podium") {
      return { ok: false, reason: "IN_PROGRESS" };
    }
    if (phase === "idle") {
      raceId = idGen();
      racers = [];
    }
    startCountdownNow(t);
    return { ok: true, raceId };
  }

  function reset() {
    phase = "idle";
    mode = "party";
    roomCode = null;
    raceId = null;
    hostCustomerId = null;
    racers = [];
    phaseStartedAt = 0;
    phaseEndsAt = 0;
    raceStartedAt = 0;
  }

  function applyRemoteState(payload) {
    if (phase !== "racing" || !payload || typeof payload.customerId !== "string") return false;
    if (payload.raceId && raceId && payload.raceId !== raceId) return false;
    const r = racers.find((x) => !x.isBot && x.id === payload.customerId);
    if (!r) return false;
    const t = now();
    r.phoneControlled = true;
    if (typeof payload.progress === "number" && Number.isFinite(payload.progress)) {
      r.progress = Math.max(r.progress, Math.min(TRACK_LENGTH, payload.progress));
    }
    if (typeof payload.tapCount === "number" && Number.isFinite(payload.tapCount)) {
      r.tapCount = Math.max(r.tapCount, Math.min(300, Math.floor(payload.tapCount)));
    }
    if (payload.usedBoost) r.usedBoost = true;
    if (payload.boosted) r.boostUntil = Math.max(r.boostUntil, t + 260);
    if (r.finishedMs === null && (payload.finishedMs !== null && typeof payload.finishedMs === "number" || r.progress >= TRACK_LENGTH)) {
      const elapsed = Math.max(5000, Math.round(t - raceStartedAt));
      r.finishedMs = typeof payload.finishedMs === "number" ? Math.max(5000, Math.round(payload.finishedMs)) : elapsed;
      r.progress = TRACK_LENGTH;
    }
    rankRacers();
    return true;
  }

  return { join, openLobby, closeLobby, quit, startRace, input, applyRemoteState, tick, snapshot, reset };
}
