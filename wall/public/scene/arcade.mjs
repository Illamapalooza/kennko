// Pure Kennko Wall Arcade engines for Bean Catch and Perfect Pour (zero DOM/network dependencies).
// Cat Derby stays in ./derby.mjs; this module shares the same lobby -> countdown -> playing -> podium -> cooldown lifecycle.

export const LOBBY_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // auto-close lobby after 5 min with no players joining
export const COUNTDOWN_MS = 3_000;
export const CATCH_DURATION_MS = 30_000;
export const POUR_ROUND_MS = 5_500;
export const POUR_ROUNDS = 5;
export const PODIUM_MS = 8_000;
export const COOLDOWN_MS = 60_000;
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 4;

export const HOUSE_CATS = [
  { id: "bot-kopi", name: "Kopi", look: { coat: "ginger", hat: "visor" } },
  { id: "bot-matcha", name: "Matcha", look: { coat: "white", neck: "bow-tie" } },
  { id: "bot-oat", name: "Oat", look: { coat: "cream", face: "round-glasses" } },
];

export const POUR_DRINKS = [
  { name: "Spanish Latte", color: "#c98b54", foam: "#fff6e8", targetMin: 64, targetMax: 78 },
  { name: "Strawberry Matcha", color: "#4fa85b", foam: "#ff8fa3", targetMin: 58, targetMax: 72 },
  { name: "Egg Coffee", color: "#6d4226", foam: "#ffd972", targetMin: 70, targetMax: 82 },
  { name: "Caramel Macchiato", color: "#d69244", foam: "#fff3df", targetMin: 52, targetMax: 65 },
  { name: "Signature Choco", color: "#4e2a1e", foam: "#c89f7b", targetMin: 68, targetMax: 80 },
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
  return out;
}

/**
 * Bean Catch: move your pixel cat left/right on the cafe floor catching falling beans, matcha, and golden cups.
 */
export function createBeanCatchEngine(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;
  const rand = opts.rand ?? Math.random;

  let phase = "idle"; // idle | lobby | countdown | racing | podium | cooldown
  let mode = "party";
  let roomCode = null;
  let raceId = null;
  let hostCustomerId = null;
  let phaseEndsAt = 0;
  let startedAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let items = [];
  let popups = [];
  let nextItemId = 1;
  let spawnAccum = 0;
  let lastWinner = null;

  const enter = (next, dur, t) => {
    phase = next;
    phaseEndsAt = dur > 0 ? t + dur : 0;
  };

  function rankPlayers() {
    const ordered = [...players].sort((a, b) => b.score - a.score || a.lane - b.lane);
    ordered.forEach((p, idx) => { p.rank = idx + 1; });
    return ordered;
  }

  function fillBots() {
    let idx = 0;
    while (players.length < MIN_PLAYERS && idx < HOUSE_CATS.length) {
      const b = HOUSE_CATS[idx++];
      const lane = players.length;
      players.push({
        id: b.id,
        name: b.name,
        look: b.look,
        isBot: true,
        lane,
        x: 18 + lane * 20, // 0..100 normalized arena X
        dir: 0,
        facing: 1,
        score: 0,
        rank: lane + 1,
        dashUntil: 0,
        usedDashAt: 0,
        dizzyUntil: 0,
        inputCount: 0,
      });
    }
    // Space players nicely across 10..90
    players.forEach((p, i) => {
      p.x = 14 + (i * 72) / Math.max(1, players.length - 1);
    });
  }

  function startCountdownNow(t) {
    if (mode !== "duel") fillBots();
    else {
      players.forEach((p, i) => { p.x = 26 + i * 48; });
    }
    items = [];
    popups = [];
    spawnAccum = 0;
    lastCountdownNum = 3;
    enter("countdown", COUNTDOWN_MS, t);
  }

  function join(player) {
    const t = now();
    if (!player || typeof player.customerId !== "string" || !player.customerId) return { ok: false, reason: "INVALID_PLAYER" };
    if (phase === "cooldown") return { ok: false, reason: "COOLDOWN", remainingMs: Math.max(0, phaseEndsAt - t) };
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };

    const existing = players.find((p) => !p.isBot && p.id === player.customerId);
    if (existing) return { ok: true, raceId, roomCode, lane: existing.lane, alreadyJoined: true };

    if (phase === "idle") {
      raceId = idGen();
      hostCustomerId = player.customerId;
      mode = player.mode === "duel" ? "duel" : "party";
      roomCode = mode === "duel" && typeof player.roomCode === "string" && player.roomCode.trim()
        ? player.roomCode.trim().toUpperCase().slice(0, 4) : null;
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    } else if (mode === "duel" && roomCode && player.roomCode && String(player.roomCode).toUpperCase() !== roomCode) {
      return { ok: false, reason: "WRONG_ROOM" };
    }
    const cap = mode === "duel" ? 2 : MAX_PLAYERS;
    if (players.length >= cap) return { ok: false, reason: "FULL" };

    const lane = players.length;
    const name = typeof player.name === "string" && player.name.trim() ? player.name.trim().slice(0, 16) : "Cat";
    players.push({
      id: player.customerId,
      name,
      look: cleanLook(player.look),
      isBot: false,
      lane,
      x: 15 + lane * 14,
      dir: 0,
      facing: 1,
      score: 0,
      rank: lane + 1,
      dashUntil: 0,
      usedDashAt: 0,
      dizzyUntil: 0,
      inputCount: 0,
    });

    let autoStarted = false;
    if (players.length >= cap) {
      startCountdownNow(t);
      autoStarted = true;
    } else {
      phaseEndsAt = t + LOBBY_IDLE_TIMEOUT_MS;
    }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  function openLobby() {
    const t = now();
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
    if (phase === "lobby") return { ok: true, raceId, alreadyOpen: true };
    raceId = idGen();
    hostCustomerId = null;
    players = [];
    enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    return { ok: true, raceId, alreadyOpen: false };
  }

  function startRace() {
    const t = now();
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
    if (phase === "idle" || phase === "cooldown") {
      raceId = idGen();
      players = [];
    }
    startCountdownNow(t);
    return { ok: true, raceId };
  }

  function input({ customerId, dir = 0, dash = false }) {
    if (phase !== "racing") return;
    const p = players.find((x) => !x.isBot && x.id === customerId);
    if (!p) return;
    const t = now();
    const clampedDir = dir < 0 ? -1 : dir > 0 ? 1 : 0;
    p.dir = clampedDir;
    if (clampedDir !== 0) {
      p.facing = clampedDir;
      p.inputCount += 1;
    }
    if (dash && t - p.usedDashAt >= 3500) {
      p.usedDashAt = t;
      p.dashUntil = t + 750;
      p.inputCount += 2;
      return { dashed: true };
    }
    return { dashed: false };
  }

  function spawnItem() {
    const roll = rand();
    let kind = "bean";
    let points = 10;
    let speed = 28 + rand() * 14;
    if (roll > 0.88) { kind = "cup"; points = 50; speed = 38 + rand() * 12; }
    else if (roll > 0.65) { kind = "matcha"; points = 20; speed = 32 + rand() * 12; }
    else if (roll < 0.18) { kind = "spill"; points = -15; speed = 34 + rand() * 10; }
    items.push({
      id: nextItemId++,
      kind,
      points,
      x: 6 + rand() * 88,
      y: 0,
      speed,
    });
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
      const rem = Math.max(0, phaseEndsAt - t);
      const num = Math.ceil(rem / 1000);
      if (num > 0 && num < lastCountdownNum) {
        lastCountdownNum = num;
        events.push({ type: "countdown", value: num });
      }
      if (t >= phaseEndsAt) {
        startedAt = t;
        enter("racing", CATCH_DURATION_MS, t);
        events.push({ type: "raceStarted", raceId });
      }
      return events;
    }

    if (phase === "racing") {
      const dt = Math.max(0, Math.min(0.15, dtMs / 1000));
      spawnAccum += dtMs;
      if (spawnAccum >= 480) {
        spawnAccum -= 480;
        spawnItem();
      }

      // Move players
      for (const p of players) {
        if (!p.isBot && p.phoneControlled) continue;
        const dizzy = t < p.dizzyUntil;
        const speed = dizzy ? 16 : t < p.dashUntil ? 72 : 42;
        if (p.isBot) {
          // Chase nearest positive item
          let best = null;
          let bestDist = Infinity;
          for (const it of items) {
            if (it.points <= 0 || it.y < 15) continue;
            const d = Math.abs(it.x - p.x) + (100 - it.y) * 0.4;
            if (d < bestDist) { bestDist = d; best = it; }
          }
          if (best) {
            const dx = best.x - p.x;
            p.dir = Math.abs(dx) < 2 ? 0 : dx > 0 ? 1 : -1;
          } else {
            p.dir = 0;
          }
          if (p.dir !== 0) p.facing = p.dir;
        }
        p.x = Math.max(5, Math.min(95, p.x + p.dir * speed * dt));
      }

      // Move items & check catches
      const kept = [];
      for (const it of items) {
        it.y += it.speed * dt;
        if (it.y >= 84 && it.y <= 98) {
          let catcher = null;
          let bestD = 7.5;
          for (const p of players) {
            const d = Math.abs(p.x - it.x);
            if (d < bestD) { bestD = d; catcher = p; }
          }
          if (catcher) {
            if (catcher.isBot || !catcher.phoneControlled) {
              catcher.score = Math.max(0, catcher.score + it.points);
              if (it.points < 0) catcher.dizzyUntil = t + 900;
              popups.push({ x: catcher.x, y: 78, text: it.points > 0 ? `+${it.points}` : `${it.points}`, good: it.points > 0, ttl: 0.7 });
              events.push({
                type: "sfx",
                kind: it.kind === "cup" ? "catchGolden" : it.points > 0 ? "catchGood" : "catchBad",
              });
            }
            continue;
          }
        }
        if (it.y < 104) kept.push(it);
      }
      items = kept;

      for (const pop of popups) { pop.y -= 18 * dt; pop.ttl -= dt; }
      popups = popups.filter((p) => p.ttl > 0);

      rankPlayers();

      if (t >= phaseEndsAt) {
        const ordered = rankPlayers();
        const winner = ordered[0];
        lastWinner = { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: winner.score };
        const humanEntries = ordered
          .filter((p) => !p.isBot)
          .map((p) => ({
            customerId: p.id,
            rank: p.rank,
            finishTimeMs: CATCH_DURATION_MS,
            tapCount: Math.min(300, Math.max(p.inputCount, p.score > 0 ? 10 : 0)),
            usedBoost: p.usedDashAt > 0,
          }));
        const payload =
          humanEntries.length > 0
            ? {
                raceId,
                game: "catch",
                startedAt: new Date(startedAt).toISOString(),
                endedAt: new Date(t).toISOString(),
                totalRacers: players.length,
                winnerName: winner.name,
                winnerTimeMs: CATCH_DURATION_MS,
                winnerCustomerId: winner.isBot ? null : winner.id,
                entries: humanEntries,
              }
            : null;
        enter("podium", PODIUM_MS, t);
        events.push({ type: "raceFinished", payload, winner: lastWinner });
      }
      return events;
    }

    if (phase === "podium" && t >= phaseEndsAt) {
      enter("cooldown", COOLDOWN_MS, t);
      events.push({ type: "cooldownStarted" });
    } else if (phase === "cooldown" && t >= phaseEndsAt) {
      reset();
      events.push({ type: "idle" });
    }
    return events;
  }

  function reset() {
    phase = "idle";
    mode = "party";
    roomCode = null;
    raceId = null;
    hostCustomerId = null;
    players = [];
    items = [];
    popups = [];
    phaseEndsAt = 0;
  }

  function closeLobby(customerId) {
    if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
    if (!customerId || !hostCustomerId || customerId !== hostCustomerId) {
      return { ok: false, reason: "NOT_HOST" };
    }
    reset();
    return { ok: true };
  }

  function snapshot() {
    const t = now();
    return {
      game: "catch",
      phase,
      mode,
      maxPlayers: mode === "duel" ? 2 : MAX_PLAYERS,
      roomCode,
      raceId,
      hostId: hostCustomerId,
      remainingMs: phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      items: items.map((it) => ({ id: it.id, kind: it.kind, x: Number(it.x.toFixed(1)), y: Number(it.y.toFixed(1)) })),
      popups: popups.map((p) => ({ x: p.x, y: p.y, text: p.text, good: p.good })),
      racers: players.map((p) => ({
        id: p.id,
        name: p.name,
        look: p.look,
        isBot: p.isBot,
        lane: p.lane,
        x: Number(p.x.toFixed(1)),
        dir: p.dir,
        facing: p.facing,
        score: p.score,
        progress: Math.min(100, p.score),
        rank: p.rank,
        boosted: phase === "racing" && t < p.dashUntil,
        dizzy: phase === "racing" && t < p.dizzyUntil,
        finishedMs: null,
      })),
    };
  }

  function applyRemoteState(payload) {
    if (phase !== "racing" || !payload || typeof payload.customerId !== "string") return false;
    if (payload.raceId && raceId && payload.raceId !== raceId) return false;
    const p = players.find((x) => !x.isBot && x.id === payload.customerId);
    if (!p) return false;
    const t = now();
    p.phoneControlled = true;
    if (typeof payload.x === "number" && Number.isFinite(payload.x)) p.x = Math.max(5, Math.min(95, payload.x));
    if (typeof payload.dir === "number") p.dir = payload.dir < 0 ? -1 : payload.dir > 0 ? 1 : 0;
    if (typeof payload.facing === "number") p.facing = payload.facing < 0 ? -1 : 1;
    if (typeof payload.score === "number" && Number.isFinite(payload.score)) {
      const nextScore = Math.max(0, Math.min(2500, Math.floor(payload.score)));
      if (nextScore !== p.score) {
        const delta = nextScore - p.score;
        popups.push({ x: p.x, y: 78, text: delta > 0 ? `+${delta}` : `${delta}`, good: delta > 0, ttl: 0.7 });
        p.score = nextScore;
      }
    }
    if (payload.boosted) { p.dashUntil = Math.max(p.dashUntil, t + 260); p.usedDashAt = p.usedDashAt || t; }
    if (payload.dizzy) p.dizzyUntil = Math.max(p.dizzyUntil, t + 300);
    if (typeof payload.inputCount === "number") p.inputCount = Math.max(p.inputCount, Math.min(300, Math.floor(payload.inputCount)));
    rankPlayers();
    return true;
  }

  return { join, openLobby, closeLobby, startRace, input, applyRemoteState, tick, snapshot, reset };
}

/**
 * Perfect Pour: hold to pour espresso/matcha into your cup across 5 signature Kennko drinks and release in the sweet spot!
 */
export function createPerfectPourEngine(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;
  const rand = opts.rand ?? Math.random;

  let phase = "idle";
  let mode = "party";
  let roomCode = null;
  let raceId = null;
  let hostCustomerId = null;
  let phaseEndsAt = 0;
  let round = 0; // 0..POUR_ROUNDS-1
  let roundEndsAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let lastWinner = null;

  const enter = (next, dur, t) => {
    phase = next;
    phaseEndsAt = dur > 0 ? t + dur : 0;
  };

  function rankPlayers() {
    const ordered = [...players].sort((a, b) => b.score - a.score || a.lane - b.lane);
    ordered.forEach((p, idx) => { p.rank = idx + 1; });
    return ordered;
  }

  function setupRound(idx, t) {
    round = idx;
    roundEndsAt = t + POUR_ROUND_MS;
    const drink = POUR_DRINKS[idx % POUR_DRINKS.length];
    for (const p of players) {
      p.fill = 0;
      p.pouring = false;
      p.locked = false;
      p.roundResult = null; // 'PERFECT' | 'GREAT' | 'OK' | 'OVERFLOW' | null
      if (p.isBot) {
        const mid = (drink.targetMin + drink.targetMax) / 2;
        p.botStopAt = Math.max(30, Math.min(104, mid + (rand() - 0.5) * 26));
        p.botStartAt = t + 400 + rand() * 800;
      }
    }
  }

  function scoreFill(fill, drink) {
    if (fill > 98) return { pts: 0, label: "OVERFLOW!" };
    if (fill >= drink.targetMin && fill <= drink.targetMax) return { pts: 100, label: "PERFECT!" };
    const dist = Math.min(Math.abs(fill - drink.targetMin), Math.abs(fill - drink.targetMax));
    if (dist <= 10) return { pts: 60, label: "GREAT!" };
    if (dist <= 22) return { pts: 30, label: "GOOD" };
    return { pts: 10, label: "SHORT" };
  }

  function fillBots() {
    let idx = 0;
    while (players.length < MIN_PLAYERS && idx < HOUSE_CATS.length) {
      const b = HOUSE_CATS[idx++];
      const lane = players.length;
      players.push({
        id: b.id,
        name: b.name,
        look: b.look,
        isBot: true,
        lane,
        fill: 0,
        pouring: false,
        locked: false,
        roundResult: null,
        score: 0,
        rank: lane + 1,
        botStopAt: 70,
        botStartAt: 0,
      });
    }
  }

  function startCountdownNow(t) {
    if (mode !== "duel") fillBots();
    lastCountdownNum = 3;
    enter("countdown", COUNTDOWN_MS, t);
  }

  function join(player) {
    const t = now();
    if (!player || typeof player.customerId !== "string" || !player.customerId) return { ok: false, reason: "INVALID_PLAYER" };
    if (phase === "cooldown") return { ok: false, reason: "COOLDOWN", remainingMs: Math.max(0, phaseEndsAt - t) };
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };

    const existing = players.find((p) => !p.isBot && p.id === player.customerId);
    if (existing) return { ok: true, raceId, roomCode, lane: existing.lane, alreadyJoined: true };

    if (phase === "idle") {
      raceId = idGen();
      hostCustomerId = player.customerId;
      mode = player.mode === "duel" ? "duel" : "party";
      roomCode = mode === "duel" && typeof player.roomCode === "string" && player.roomCode.trim()
        ? player.roomCode.trim().toUpperCase().slice(0, 4) : null;
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    } else if (mode === "duel" && roomCode && player.roomCode && String(player.roomCode).toUpperCase() !== roomCode) {
      return { ok: false, reason: "WRONG_ROOM" };
    }
    const cap = mode === "duel" ? 2 : MAX_PLAYERS;
    if (players.length >= cap) return { ok: false, reason: "FULL" };

    const lane = players.length;
    const name = typeof player.name === "string" && player.name.trim() ? player.name.trim().slice(0, 16) : "Cat";
    players.push({
      id: player.customerId,
      name,
      look: cleanLook(player.look),
      isBot: false,
      lane,
      fill: 0,
      pouring: false,
      locked: false,
      roundResult: null,
      score: 0,
      rank: lane + 1,
      botStopAt: 70,
      botStartAt: 0,
    });

    let autoStarted = false;
    if (players.length >= cap) {
      startCountdownNow(t);
      autoStarted = true;
    } else {
      phaseEndsAt = t + LOBBY_IDLE_TIMEOUT_MS;
    }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  function openLobby() {
    const t = now();
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
    if (phase === "lobby") return { ok: true, raceId, alreadyOpen: true };
    raceId = idGen();
    hostCustomerId = null;
    players = [];
    enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    return { ok: true, raceId, alreadyOpen: false };
  }

  function startRace() {
    const t = now();
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
    if (phase === "idle" || phase === "cooldown") {
      raceId = idGen();
      players = [];
    }
    startCountdownNow(t);
    return { ok: true, raceId };
  }

  function input({ customerId, pouring }) {
    if (phase !== "racing") return;
    const p = players.find((x) => !x.isBot && x.id === customerId);
    if (!p || p.locked) return;
    const drink = POUR_DRINKS[round % POUR_DRINKS.length];
    if (pouring) {
      p.pouring = true;
      return { result: null };
    } else if (p.pouring) {
      p.pouring = false;
      p.locked = true;
      const res = scoreFill(p.fill, drink);
      p.score += res.pts;
      p.roundResult = res.label;
      rankPlayers();
      return { result: res.label };
    }
    return { result: null };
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
      const rem = Math.max(0, phaseEndsAt - t);
      const num = Math.ceil(rem / 1000);
      if (num > 0 && num < lastCountdownNum) {
        lastCountdownNum = num;
        events.push({ type: "countdown", value: num });
      }
      if (t >= phaseEndsAt) {
        enter("racing", POUR_ROUNDS * POUR_ROUND_MS, t);
        setupRound(0, t);
        events.push({ type: "raceStarted", raceId });
      }
      return events;
    }

    if (phase === "racing") {
      const dt = Math.max(0, Math.min(0.15, dtMs / 1000));
      const drink = POUR_DRINKS[round % POUR_DRINKS.length];
      const pourSpeed = 34 + round * 4; // speeds up slightly each drink!
      let allLocked = true;

      for (const p of players) {
        if (p.locked) continue;
        if (!p.isBot && p.phoneControlled) {
          allLocked = false;
          continue;
        }
        if (p.isBot && t >= p.botStartAt) {
          p.pouring = true;
          if (p.fill >= p.botStopAt) {
            p.pouring = false;
            p.locked = true;
            const res = scoreFill(p.fill, drink);
            p.score += res.pts;
            p.roundResult = res.label;
            continue;
          }
        }
        if (p.pouring) {
          p.fill = Math.min(105, p.fill + pourSpeed * dt);
          if (p.fill >= 100) {
            p.pouring = false;
            p.locked = true;
            p.roundResult = "OVERFLOW!";
            events.push({ type: "sfx", kind: "pourOverflow" });
            continue;
          }
        }
        allLocked = false;
      }

      rankPlayers();

      if (allLocked || t >= roundEndsAt) {
        // Score anyone who didn't release before round end
        for (const p of players) {
          if (!p.locked) {
            p.pouring = false;
            p.locked = true;
            const res = scoreFill(p.fill, drink);
            p.score += res.pts;
            p.roundResult = res.label;
          }
        }
        rankPlayers();
        if (round + 1 < POUR_ROUNDS) {
          setupRound(round + 1, t);
          events.push({ type: "countdown", value: round + 1 });
        } else {
          const ordered = rankPlayers();
          const winner = ordered[0];
          lastWinner = { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: winner.score };
          const totalDur = POUR_ROUNDS * POUR_ROUND_MS;
          const humanEntries = ordered
            .filter((p) => !p.isBot)
            .map((p) => ({
              customerId: p.id,
              rank: p.rank,
              finishTimeMs: totalDur,
              tapCount: Math.min(300, p.score > 0 ? 15 : 0),
              usedBoost: false,
            }));
          const payload =
            humanEntries.length > 0
              ? {
                  raceId,
                  game: "pour",
                  startedAt: new Date(t - totalDur).toISOString(),
                  endedAt: new Date(t).toISOString(),
                  totalRacers: players.length,
                  winnerName: winner.name,
                  winnerTimeMs: totalDur,
                  winnerCustomerId: winner.isBot ? null : winner.id,
                  entries: humanEntries,
                }
              : null;
          enter("podium", PODIUM_MS, t);
          events.push({ type: "raceFinished", payload, winner: lastWinner });
        }
      }
      return events;
    }

    if (phase === "podium" && t >= phaseEndsAt) {
      enter("cooldown", COOLDOWN_MS, t);
      events.push({ type: "cooldownStarted" });
    } else if (phase === "cooldown" && t >= phaseEndsAt) {
      reset();
      events.push({ type: "idle" });
    }
    return events;
  }

  function reset() {
    phase = "idle";
    mode = "party";
    roomCode = null;
    raceId = null;
    hostCustomerId = null;
    players = [];
    round = 0;
    phaseEndsAt = 0;
    roundEndsAt = 0;
  }

  function closeLobby(customerId) {
    if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
    if (!customerId || !hostCustomerId || customerId !== hostCustomerId) {
      return { ok: false, reason: "NOT_HOST" };
    }
    reset();
    return { ok: true };
  }

  function snapshot() {
    const t = now();
    const drink = POUR_DRINKS[round % POUR_DRINKS.length];
    return {
      game: "pour",
      phase,
      mode,
      maxPlayers: mode === "duel" ? 2 : MAX_PLAYERS,
      roomCode,
      raceId,
      hostId: hostCustomerId,
      remainingMs: phase === "racing" ? Math.max(0, roundEndsAt - t) : phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      round: round + 1,
      totalRounds: POUR_ROUNDS,
      drink,
      winner: lastWinner,
      racers: players.map((p) => ({
        id: p.id,
        name: p.name,
        look: p.look,
        isBot: p.isBot,
        lane: p.lane,
        fill: Number(p.fill.toFixed(1)),
        pouring: p.pouring,
        locked: p.locked,
        roundResult: p.roundResult,
        score: p.score,
        progress: Number(p.fill.toFixed(1)),
        rank: p.rank,
        finishedMs: null,
      })),
    };
  }

  function applyRemoteState(payload) {
    if (phase !== "racing" || !payload || typeof payload.customerId !== "string") return false;
    if (payload.raceId && raceId && payload.raceId !== raceId) return false;
    if (typeof payload.round === "number" && payload.round !== round + 1) return false;
    const p = players.find((x) => !x.isBot && x.id === payload.customerId);
    if (!p) return false;
    p.phoneControlled = true;
    if (typeof payload.fill === "number" && Number.isFinite(payload.fill)) {
      p.fill = Math.max(0, Math.min(105, payload.fill));
    }
    if (typeof payload.pouring === "boolean") p.pouring = payload.pouring;
    if (typeof payload.locked === "boolean") p.locked = payload.locked;
    if (typeof payload.roundResult === "string" || payload.roundResult === null) p.roundResult = payload.roundResult;
    if (typeof payload.score === "number" && Number.isFinite(payload.score)) {
      p.score = Math.max(p.score, Math.min(500, Math.floor(payload.score)));
    }
    rankPlayers();
    return true;
  }

  return { join, openLobby, closeLobby, startRace, input, applyRemoteState, tick, snapshot, reset };
}
