// Pure Kennko Arcade engines: Tug-of-Brew (1v1 or two teams of two) and Cafe Air Hockey (1v1).
// Zero DOM/network dependencies; a duel auto-starts at 2/2 cats, or when the host starts early with a computer cat.
import { messOf } from "./cats.mjs";
import { HOUSE_CATS } from "./derby.mjs";

export const LOBBY_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // auto-close lobby after 5 min with no players joining
export const DUEL_COUNTDOWN_MS = 3_000;
export const DUEL_PODIUM_MS = 8_000;
export const TUG_DURATION_MS = 30_000;
export const HOCKEY_DURATION_MS = 45_000;
export const HOCKEY_GOALS_TO_WIN = 5;
export const TUG_AUTOSTART_MS = 25_000; // a team lobby with two cats waits this long for more

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeRoomCode(rand = Math.random) {
  let out = "";
  for (let i = 0; i < 4; i++) out += ROOM_ALPHABET[Math.floor(rand() * ROOM_ALPHABET.length)];
  return out;
}

export function defaultId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function cleanLook(raw) {
  if (!raw || typeof raw.coat !== "string") return { coat: "ginger" };
  const out = { coat: raw.coat };
  for (const slot of ["hat", "face", "neck", "held"]) {
    if (typeof raw[slot] === "string" && raw[slot]) out[slot] = raw[slot];
  }
  if (messOf(raw)) out.mess = raw.mess;
  return out;
}

/** Fills a waiting lobby to two cats, which starts it. An empty lobby cannot start. */
export function startEarly({ phase, players, join, raceId }) {
  if (phase !== "lobby" || !players.some((p) => !p.isBot)) return { ok: false };
  return { ok: players.length >= 2 || join(computerCat(players)).ok, raceId };
}

/** A computer cat that is not in the game yet, ready to join it. */
export function computerCat(players) {
  const seat = HOUSE_CATS.find((b) => !players.some((p) => p.id === b.id));
  return { customerId: seat.id, name: seat.name, look: seat.look, isBot: true };
}

/** Only people have results to save; with no person left there is nothing to send. */
export function humansOnly(payload, players) {
  const isBot = (id) => players.some((p) => p.id === id && p.isBot);
  const entries = payload.entries.filter((e) => !isBot(e.customerId)).map((e) => ({ ...e, finishTimeMs: Math.min(60_000, e.finishTimeMs) }));
  if (!entries.length) return null;
  return { ...payload, entries, winnerCustomerId: payload.winnerCustomerId && isBot(payload.winnerCustomerId) ? null : payload.winnerCustomerId };
}

export const cleanName = (raw) => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 16) : "Cat");

/**
 * 1) Tug-of-Brew: rapid-tap tug-of-war over a giant iced latte (or Doomsday Multiverse Relic).
 * A duel is 1v1. A party is two teams: lanes 0 and 2 pull left, lanes 1 and 3 pull right, and a team's taps add up.
 * rope: -100 (left wins) .. +100 (right wins).
 */
export function createTugOfBrewEngine(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;
  const rand = opts.rand ?? Math.random;

  let phase = "idle";
  let mode = "duel";
  let autoStart = false;
  let raceId = null;
  let roomCode = null;
  let hostCustomerId = null;
  let phaseEndsAt = 0;
  let startedAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let rope = 0; // -100..+100
  let lastWinner = null;
  let hostSyncedUntil = 0;

  const maxPlayers = () => (mode === "party" ? 4 : 2);
  const pullsLeft = (p) => p.lane % 2 === 0;
  const enter = (next, dur, t) => {
    phase = next;
    phaseEndsAt = dur > 0 ? t + dur : 0;
  };

  function startCountdownNow(t) {
    rope = 0;
    autoStart = false;
    hostSyncedUntil = 0;
    lastCountdownNum = 3;
    enter("countdown", DUEL_COUNTDOWN_MS, t);
  }

  function join(player) {
    const t = now();
    if (!player || typeof player.customerId !== "string" || !player.customerId) return { ok: false, reason: "INVALID_PLAYER" };
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };

    const existing = players.find((p) => p.id === player.customerId);
    if (existing) return { ok: true, raceId, roomCode, lane: existing.lane, alreadyJoined: true };

    if (phase === "lobby" && roomCode && player.roomCode && String(player.roomCode).toUpperCase() !== roomCode) {
      return { ok: false, reason: "WRONG_ROOM" };
    }

    if (phase === "idle") {
      mode = player.mode === "party" ? "party" : "duel";
      raceId = idGen();
      hostCustomerId = player.customerId;
      roomCode = mode === "party" ? null : player.roomCode ? String(player.roomCode).toUpperCase().slice(0, 4) : makeRoomCode(rand);
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    }
    if (players.length >= maxPlayers()) return { ok: false, reason: "FULL" };

    const lane = players.length;
    players.push({
      id: player.customerId,
      name: cleanName(player.name),
      look: cleanLook(player.look),
      isBot: player.isBot === true,
      lane,
      score: 0,
      rank: lane + 1,
      tapCount: 0,
      tapTimestamps: [],
      usedBoost: false,
      boostUntil: 0,
    });

    let autoStarted = false;
    if (players.length === maxPlayers()) {
      startCountdownNow(t);
      autoStarted = true;
    } else if (players.length === 2) {
      autoStart = true;
      phaseEndsAt = t + TUG_AUTOSTART_MS;
    }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  function input({ customerId, taps = 0, boost = false }) {
    // Once the rope is all the way over it stays there until the win is counted.
    if (phase !== "racing" || Math.abs(rope) >= 100) return { acceptedTaps: 0, boostActivated: false };
    const p = players.find((x) => x.id === customerId);
    if (!p) return { acceptedTaps: 0, boostActivated: false };
    const t = now();
    p.tapTimestamps = p.tapTimestamps.filter((ts) => t - ts < 1000);
    const room = Math.max(0, 10 - p.tapTimestamps.length);
    const accepted = Math.min(room, Math.max(0, Math.min(10, Math.floor(Number(taps) || 0))));
    for (let i = 0; i < accepted; i++) p.tapTimestamps.push(t);
    let boostActivated = false;
    if (boost && !p.usedBoost) {
      p.usedBoost = true;
      p.boostUntil = t + 2500;
      boostActivated = true;
    }
    if (accepted > 0) {
      p.tapCount += accepted;
      const mult = t < p.boostUntil ? 1.8 : 1;
      // Twice the cats pull twice as often, so each tap counts for half.
      const delta = (accepted * 3.4 * mult * 2) / Math.max(2, players.length);
      rope = Math.max(-100, Math.min(100, rope + (pullsLeft(p) ? -delta : delta)));
    }
    return { acceptedTaps: accepted, boostActivated };
  }

  function finalize(t) {
    const leftWon = rope <= 0;
    for (const p of players) {
      const won = pullsLeft(p) === leftWon;
      p.rank = won ? 1 : 2; // a whole team shares its place
      p.score = won ? Math.max(100, Math.round(Math.abs(rope))) : Math.max(0, Math.round(100 - Math.abs(rope)));
    }
    // A team has one name on the result: its busiest person, or a computer cat only if there is nobody else.
    const winner = players.filter((p) => p.rank === 1).sort((a, b) => Number(a.isBot) - Number(b.isBot) || b.tapCount - a.tapCount)[0];
    const elapsed = Math.max(5000, Math.round(t - startedAt));
    lastWinner = winner ? { id: winner.id, name: mode === "party" && players.length > 2 ? (leftWon ? "Blue team" : "Yellow team") : winner.name, look: winner.look, isBot: winner.isBot, score: winner.score } : null;
    const entries = players.map((p) => ({
      customerId: p.id,
      rank: p.rank,
      finishTimeMs: elapsed,
      tapCount: Math.min(300, p.tapCount),
      usedBoost: p.usedBoost,
    }));
    enter("podium", DUEL_PODIUM_MS, t);
    return humansOnly({
      raceId,
      game: "tug",
      mode,
      startedAt: new Date(startedAt).toISOString(),
      endedAt: new Date(t).toISOString(),
      totalRacers: players.length,
      winnerName: winner?.name ?? "Cat",
      winnerTimeMs: elapsed,
      winnerCustomerId: winner?.id ?? null,
      entries,
    }, players);
  }

  function tick() {
    const t = now();
    const events = [];
    if (phase === "lobby") {
      if (autoStart && t >= phaseEndsAt) begin(t);
      else if (phaseEndsAt > 0 && t >= phaseEndsAt) {
        reset();
        events.push({ type: "lobbyTimeout" }, { type: "idle" });
      }
      return events;
    }
    if (phase === "countdown") {
      const num = Math.ceil(Math.max(0, phaseEndsAt - t) / 1000);
      if (num > 0 && num < lastCountdownNum) { lastCountdownNum = num; events.push({ type: "countdown", value: num }); }
      if (t >= phaseEndsAt) { startedAt = t; enter("racing", TUG_DURATION_MS, t); events.push({ type: "raceStarted", raceId }); }
      return events;
    }
    if (phase === "racing") {
      if (t < hostSyncedUntil) return events;
      for (const p of players) {
        p.rank = pullsLeft(p) === rope <= 0 ? 1 : 2;
        p.score = Math.round(pullsLeft(p) ? 50 - rope / 2 : 50 + rope / 2);
      }
      if (Math.abs(rope) >= 100 || t >= phaseEndsAt) {
        const payload = finalize(t);
        events.push({ type: "raceFinished", payload, winner: lastWinner });
      }
      return events;
    }
    if (phase === "podium" && t >= phaseEndsAt) {
      reset();
      events.push({ type: "idle" });
    }
    return events;
  }

  /** Teams have to be even, so an odd cat out gets a computer cat for a team mate. */
  function begin(t) {
    if (players.length % 2 === 1) join(computerCat(players));
    if (phase === "lobby") startCountdownNow(t);
  }

  function reset() {
    phase = "idle"; mode = "duel"; autoStart = false; raceId = null; roomCode = null; hostCustomerId = null; phaseEndsAt = 0; players = []; rope = 0;
  }

  function closeLobby(customerId) {
    if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
    if (!customerId || !hostCustomerId || customerId !== hostCustomerId) return { ok: false, reason: "NOT_HOST" };
    reset();
    return { ok: true };
  }

  function quit(customerId) {
    if (phase === "idle" || !customerId) return { ok: false, reason: "IDLE" };
    const idx = players.findIndex((p) => !p.isBot && p.id === customerId);
    if (idx === -1) return { ok: false, reason: "NOT_IN_GAME" };
    const isHost = hostCustomerId === customerId;
    if (phase === "lobby") {
      if (isHost) { reset(); return { ok: true, ended: true }; }
      players.splice(idx, 1);
      players.forEach((p, i) => { p.lane = i; p.rank = i + 1; });
      if (!players.some((p) => !p.isBot)) { reset(); return { ok: true, ended: true }; }
      return { ok: true, ended: false };
    }
    const otherHumans = players.filter((p) => !p.isBot && p.id !== customerId);
    if (isHost || otherHumans.length === 0) { reset(); return { ok: true, ended: true }; }
    players[idx].isBot = true;
    return { ok: true, ended: false };
  }

  function snapshot() {
    const t = now();
    return {
      phase,
      mode,
      maxPlayers: maxPlayers(),
      autoStart,
      raceId,
      roomCode,
      hostId: hostCustomerId,
      remainingMs: phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      rope: Number(rope.toFixed(1)),
      winner: lastWinner,
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane,
        progress: Math.round(pullsLeft(p) ? 50 - rope / 2 : 50 + rope / 2), taps: p.tapCount,
        score: p.score, rank: p.rank, boosted: phase === "racing" && t < p.boostUntil, usedBoost: p.usedBoost, finishedMs: null,
      })),
    };
  }

  function applyHostFrame(frame) {
    if (!frame || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    if (frame.raceId !== raceId) return { finished: false };
    const t = now();
    hostSyncedUntil = t + 5000;
    if (phase === "countdown" && frame.phase === "racing") {
      startedAt = t;
      enter("racing", TUG_DURATION_MS, t);
    }
    if (typeof frame.rope === "number" && Number.isFinite(frame.rope)) rope = Math.max(-100, Math.min(100, frame.rope));
    if (typeof frame.remainingMs === "number" && frame.remainingMs >= 0) phaseEndsAt = t + frame.remainingMs;
    if (Array.isArray(frame.racers)) {
      for (const fr of frame.racers) {
        const p = players.find((x) => x.id === fr.id);
        if (!p) continue;
        if (typeof fr.score === "number") p.score = fr.score;
        if (typeof fr.rank === "number") p.rank = fr.rank;
        // Without it nobody would earn points. Never more than the ten taps a second a phone may make.
        if (Number.isInteger(fr.taps) && fr.taps >= 0) p.tapCount = Math.min(300, fr.taps, Math.ceil((t - startedAt) / 100) + 10);
        if (fr.boosted) p.boostUntil = Math.max(p.boostUntil, t + 260);
        if (fr.usedBoost) p.usedBoost = true;
      }
    }
    // The wall saves the result, so it checks for itself that the match can be over.
    const over = Math.abs(rope) >= 100 || t - startedAt >= TUG_DURATION_MS - 3_000;
    if (frame.phase === "podium" && phase === "racing" && over) {
      const payload = finalize(t);
      return { finished: true, payload, winner: lastWinner };
    }
    return { finished: false };
  }

  return {
    join,
    openLobby() {
      const t = now();
      if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
      if (phase === "lobby") return { ok: true, raceId, roomCode, alreadyOpen: true };
      reset();
      mode = "party";
      raceId = idGen();
      roomCode = null;
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
      return { ok: true, raceId, roomCode, alreadyOpen: false };
    },
    closeLobby,
    quit,
    /** The lobby's host may start early: a computer cat evens out the teams. */
    startRace() {
      if (phase !== "lobby" || !players.some((p) => !p.isBot)) return { ok: false };
      begin(now());
      return { ok: true, raceId };
    },
    input, applyHostFrame, tick, snapshot, reset,
  };
}

/**
 * 2) Cafe Air Hockey (1v1 Versus): 2 vertical paddles on the left/right of the projector table; first to 5 goals!
 */
export function createAirHockeyEngine(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;
  const rand = opts.rand ?? Math.random;

  let phase = "idle";
  let raceId = null;
  let roomCode = null;
  let hostCustomerId = null;
  let phaseEndsAt = 0;
  let startedAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let puck = { x: 50, y: 50, vx: 42, vy: 22 };
  let lastWinner = null;
  let hostSyncedUntil = 0;

  const enter = (next, dur, t) => { phase = next; phaseEndsAt = dur > 0 ? t + dur : 0; };

  function resetPuck(towardLane = 1) {
    const angle = (rand() - 0.5) * 0.85;
    const speed = 46;
    puck = {
      x: 50,
      y: 50,
      vx: Math.cos(angle) * speed * (towardLane === 0 ? -1 : 1),
      vy: Math.sin(angle) * speed,
    };
  }

  function startCountdownNow(t) {
    resetPuck(rand() > 0.5 ? 1 : 0);
    lastCountdownNum = 3;
    enter("countdown", DUEL_COUNTDOWN_MS, t);
  }

  function join(player) {
    const t = now();
    if (!player || typeof player.customerId !== "string" || !player.customerId) return { ok: false, reason: "INVALID_PLAYER" };
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };

    const existing = players.find((p) => p.id === player.customerId);
    if (existing) return { ok: true, raceId, roomCode, lane: existing.lane, alreadyJoined: true };

    if (phase === "lobby" && roomCode && player.roomCode && String(player.roomCode).toUpperCase() !== roomCode) {
      return { ok: false, reason: "WRONG_ROOM" };
    }

    if (phase === "idle") {
      raceId = idGen();
      hostCustomerId = player.customerId;
      roomCode = player.roomCode ? String(player.roomCode).toUpperCase().slice(0, 4) : makeRoomCode(rand);
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    }
    if (players.length >= 2) return { ok: false, reason: "FULL" };

    const lane = players.length;
    players.push({
      id: player.customerId,
      name: cleanName(player.name),
      look: cleanLook(player.look),
      isBot: player.isBot === true,
      lane,
      y: 50,
      dir: 0,
      score: 0,
      rank: lane + 1,
      inputCount: 0,
    });

    let autoStarted = false;
    if (players.length === 2) { startCountdownNow(t); autoStarted = true; }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  function input({ customerId, dir = 0 }) {
    if (phase !== "racing") return;
    const p = players.find((x) => x.id === customerId);
    if (!p) return;
    const clamped = dir < 0 ? -1 : dir > 0 ? 1 : 0;
    p.dir = clamped;
    if (clamped !== 0) p.inputCount += 1;
  }

  function finalize(t) {
    const ordered = [...players].sort((a, b) => b.score - a.score || a.lane - b.lane);
    ordered.forEach((p, i) => { p.rank = i + 1; });
    const winner = ordered[0];
    const elapsed = Math.max(5000, Math.round(t - startedAt));
    lastWinner = winner ? { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: winner.score } : null;
    enter("podium", DUEL_PODIUM_MS, t);
    return humansOnly({
      raceId,
      game: "hockey",
      mode: "duel",
      startedAt: new Date(startedAt).toISOString(),
      endedAt: new Date(t).toISOString(),
      totalRacers: players.length,
      winnerName: winner?.name ?? "Cat",
      winnerTimeMs: elapsed,
      winnerCustomerId: winner?.id ?? null,
      entries: ordered.map((p) => ({
        customerId: p.id, rank: p.rank, finishTimeMs: elapsed,
        tapCount: Math.min(300, Math.max(10, p.inputCount * 2)), usedBoost: false,
      })),
    }, players);
  }

  function tick(dtMs) {
    const t = now();
    const events = [];
    if (phase === "lobby") {
      if (phaseEndsAt > 0 && t >= phaseEndsAt) {
        reset();
        events.push({ type: "lobbyTimeout" }, { type: "idle" });
      }
      return events;
    }
    if (phase === "countdown") {
      const num = Math.ceil(Math.max(0, phaseEndsAt - t) / 1000);
      if (num > 0 && num < lastCountdownNum) { lastCountdownNum = num; events.push({ type: "countdown", value: num }); }
      if (t >= phaseEndsAt) { startedAt = t; enter("racing", HOCKEY_DURATION_MS, t); events.push({ type: "raceStarted", raceId }); }
      return events;
    }
    if (phase === "racing") {
      if (t < hostSyncedUntil) return events;
      const dt = Math.max(0, Math.min(0.1, dtMs / 1000));
      for (const p of players) {
        p.y = Math.max(14, Math.min(86, p.y + p.dir * 72 * dt));
      }
      puck.x += puck.vx * dt;
      puck.y += puck.vy * dt;
      if (puck.y <= 8) { puck.y = 8; puck.vy = Math.abs(puck.vy); }
      if (puck.y >= 92) { puck.y = 92; puck.vy = -Math.abs(puck.vy); }

      const p0 = players[0];
      const p1 = players[1];
      // Paddle collisions (x=10 and x=90, half-height 14)
      if (p0 && puck.vx < 0 && puck.x <= 13 && puck.x >= 7 && Math.abs(puck.y - p0.y) <= 15) {
        puck.x = 13;
        puck.vx = Math.min(92, Math.abs(puck.vx) * 1.07);
        puck.vy = Math.max(-68, Math.min(68, puck.vy + (puck.y - p0.y) * 2.2));
        events.push({ type: "sfx", kind: "catchGood" });
      }
      if (p1 && puck.vx > 0 && puck.x >= 87 && puck.x <= 93 && Math.abs(puck.y - p1.y) <= 15) {
        puck.x = 87;
        puck.vx = -Math.min(92, Math.abs(puck.vx) * 1.07);
        puck.vy = Math.max(-68, Math.min(68, puck.vy + (puck.y - p1.y) * 2.2));
        events.push({ type: "sfx", kind: "catchGood" });
      }
      // Goals
      if (puck.x < 2 && p1) {
        p1.score += 1;
        events.push({ type: "sfx", kind: "catchGold" });
        resetPuck(0);
      } else if (puck.x > 98 && p0) {
        p0.score += 1;
        events.push({ type: "sfx", kind: "catchGold" });
        resetPuck(1);
      }
      if (p0 && p1) {
        p0.rank = p0.score >= p1.score ? 1 : 2;
        p1.rank = p1.score > p0.score ? 1 : 2;
      }
      if ((p0 && p0.score >= HOCKEY_GOALS_TO_WIN) || (p1 && p1.score >= HOCKEY_GOALS_TO_WIN) || t >= phaseEndsAt) {
        const payload = finalize(t);
        events.push({ type: "raceFinished", payload, winner: lastWinner });
      }
      return events;
    }
    if (phase === "podium" && t >= phaseEndsAt) { reset(); events.push({ type: "idle" }); }
    return events;
  }

  function reset() { phase = "idle"; raceId = null; roomCode = null; hostCustomerId = null; phaseEndsAt = 0; players = []; resetPuck(1); }

  function closeLobby(customerId) {
    if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
    if (!customerId || !hostCustomerId || customerId !== hostCustomerId) return { ok: false, reason: "NOT_HOST" };
    reset();
    return { ok: true };
  }

  function quit(customerId) {
    if (phase === "idle" || !customerId) return { ok: false, reason: "IDLE" };
    const idx = players.findIndex((p) => !p.isBot && p.id === customerId);
    if (idx === -1) return { ok: false, reason: "NOT_IN_GAME" };
    const isHost = hostCustomerId === customerId;
    if (phase === "lobby") {
      if (isHost) { reset(); return { ok: true, ended: true }; }
      players.splice(idx, 1);
      players.forEach((p, i) => { p.lane = i; p.rank = i + 1; });
      if (!players.some((p) => !p.isBot)) { reset(); return { ok: true, ended: true }; }
      return { ok: true, ended: false };
    }
    const otherHumans = players.filter((p) => !p.isBot && p.id !== customerId);
    if (isHost || otherHumans.length === 0) { reset(); return { ok: true, ended: true }; }
    players[idx].isBot = true;
    return { ok: true, ended: false };
  }

  function snapshot() {
    const t = now();
    return {
      phase, mode: "duel", maxPlayers: 2, raceId, roomCode, hostId: hostCustomerId,
      remainingMs: phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      puck: { x: Number(puck.x.toFixed(1)), y: Number(puck.y.toFixed(1)) },
      winner: lastWinner,
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane,
        y: Number(p.y.toFixed(1)), progress: Math.round((p.score / HOCKEY_GOALS_TO_WIN) * 100),
        score: p.score, rank: p.rank, boosted: false, usedBoost: false, finishedMs: null,
      })),
    };
  }

  function applyHostFrame(frame) {
    if (!frame || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    if (frame.raceId && raceId && frame.raceId !== raceId) return { finished: false };
    const t = now();
    hostSyncedUntil = t + 5000;
    if (phase === "countdown" && frame.phase === "racing") {
      startedAt = t;
      enter("racing", HOCKEY_DURATION_MS, t);
    }
    if (frame.puck && typeof frame.puck.x === "number" && typeof frame.puck.y === "number") {
      puck.x = Math.max(0, Math.min(100, frame.puck.x));
      puck.y = Math.max(0, Math.min(100, frame.puck.y));
    }
    if (typeof frame.remainingMs === "number" && frame.remainingMs >= 0) phaseEndsAt = t + frame.remainingMs;
    if (Array.isArray(frame.racers)) {
      for (const fr of frame.racers) {
        const p = players.find((x) => x.id === fr.id);
        if (!p) continue;
        if (typeof fr.y === "number") p.y = Math.max(14, Math.min(86, fr.y));
        if (typeof fr.score === "number") p.score = fr.score;
        if (typeof fr.rank === "number") p.rank = fr.rank;
      }
    }
    if (frame.phase === "podium" && phase === "racing") {
      const payload = finalize(t);
      return { finished: true, payload, winner: lastWinner };
    }
    return { finished: false };
  }

  return {
    join,
    openLobby() {
      const t = now();
      if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
      if (phase === "lobby") return { ok: true, raceId, roomCode, alreadyOpen: true };
      raceId = idGen();
      hostCustomerId = null;
      roomCode = makeRoomCode(rand);
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
      return { ok: true, raceId, roomCode, alreadyOpen: false };
    },
    closeLobby,
    quit,
    /** The lobby's host may start early: a computer cat takes the empty seat. */
    startRace() { return startEarly({ phase, players, join, raceId }); },
    input, applyHostFrame, tick, snapshot, reset,
  };
}
