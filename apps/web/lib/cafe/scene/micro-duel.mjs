// Runs any one-button duel (./micro-games.mjs) between two phones, with the same lobby -> countdown -> racing ->
// podium life as the other arcade games. Zero DOM/network dependencies.
//
// Player 1's phone referees and sends the whole match state about 15 times a second. Player 2's phone replays its own
// recent taps on top of each frame, so its cat answers at once. The wall only watches.
import { LOBBY_IDLE_TIMEOUT_MS, cleanLook, cleanName, defaultId, humansOnly, makeRoomCode, startEarly } from "./duel-games.mjs";
import { MICRO_GAMES, MICRO_LIMIT_S, MICRO_POINTS_TO_WIN, createMicroMatch } from "./micro-games.mjs";

export const MICRO_IDS = MICRO_GAMES.map((g) => g.id);
export const isMicroGame = (id) => MICRO_IDS.includes(id);

export const MICRO_COUNTDOWN_MS = 3_000;
export const MICRO_PODIUM_MS = 8_000;
export const MICRO_HOST_LOST_MS = 6_000;
const INPUT_STALE_MS = 1_500;
const QUICK_GRACE_S = 0.25;
const MAX_REPLAY_MS = 300;
const STEP_S = 1 / 60;

const isNum = (n) => typeof n === "number" && Number.isFinite(n);
const MAX_NUM = 1e5; // no game gets near this; a wild value must not send a loop spinning
const MAX_STATE_CHARS = 16_000;
const allFinite = (v) => (typeof v === "number" ? Math.abs(v) <= MAX_NUM : v && typeof v === "object" ? Object.values(v).every(allFinite) : true);
const compact = (v) =>
  typeof v === "number" ? Math.round(v * 1e4) / 1e4
    : Array.isArray(v) ? v.map(compact)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, compact(x)])) : v;
/** Same keys and types all the way down, so a broken or hostile frame never reaches a game's step(). Lists that start empty may hold anything finite. */
const sameShape = (a, b) => {
  if (b === null || typeof b !== "object") return b === null || a === null || typeof a === typeof b;
  if (!a || typeof a !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(b)) return b.length === 0 || (a.length >= b.length && a.every((v, i) => sameShape(v, b[Math.min(i, b.length - 1)])));
  return Object.keys(b).every((k) => k in a && sameShape(a[k], b[k]));
};

/** Mulberry32 whose position can be sent on, so every screen drops the same fish and asteroids. */
function createRng(seed) {
  const rng = {
    a: seed >>> 0,
    next() {
      rng.a = (rng.a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(rng.a ^ (rng.a >>> 15), 1 | rng.a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
  return rng;
}

export function createMicroDuelEngine(gameId, opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;
  const rand = opts.rand ?? Math.random;
  const mirror = Boolean(opts.mirror);
  const selfId = opts.selfId ?? null;

  let phase = "idle";
  let raceId = null;
  let roomCode = null;
  let hostCustomerId = null;
  let phaseEndsAt = 0;
  let startedAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let lastWinner = null;
  let lastHostFrameAt = 0;
  let rng = createRng(1);
  let run = null; // the running createMicroMatch()
  let settled = false; // a watching screen reached the end of a round and waits for the referee to say so
  let taps = []; // this phone's own recent button changes: { t, down, pressed }
  let sent = new Map(); // seq -> when this phone sent it
  let seq = 0;
  let replayMs = 0;
  let pending = [];

  const enter = (next, dur, t) => { phase = next; phaseEndsAt = dur > 0 ? t + dur : 0; };
  const watching = () => mirror || lastHostFrameAt > 0;
  const selfLane = () => (mirror ? players.findIndex((p) => p.id === selfId) : -1);

  function startCountdownNow(t) {
    rng = createRng(Math.floor(rand() * 4294967296));
    run = createMicroMatch(gameId, rng.next, QUICK_GRACE_S);
    settled = false;
    taps = [];
    lastHostFrameAt = 0;
    lastCountdownNum = 3;
    enter("countdown", MICRO_COUNTDOWN_MS, t);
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
      id: player.customerId, name: cleanName(player.name), look: cleanLook(player.look), lane, rank: lane + 1, isBot: player.isBot === true,
      down: false, presses: 0, queued: 0, fed: false, at: undefined, inputs: 0, seq: 0, inputAt: 0,
    });
    const autoStarted = players.length === 2;
    if (autoStarted) startCountdownNow(t);
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  /**
   * down: is the button held. presses: how many times it was pressed in total, so a lost or repeated packet never adds
   * or drops a tap. at: the game clock this phone was showing (Quick Paw compares them).
   */
  function input({ customerId, down, presses, at, seq: inSeq } = {}) {
    if (phase !== "racing") return;
    const p = players.find((x) => x.id === customerId);
    if (!p) return;
    const t = now();
    const fresh = Number.isInteger(presses) ? Math.max(0, Math.min(3, presses - p.presses)) : 0;
    if (Number.isInteger(presses)) p.presses = presses;
    const held = Boolean(down);
    if (mirror) {
      if (p.id === selfId && (fresh || held !== p.down)) taps.push({ t, down: held, pressed: fresh > 0 });
    } else {
      p.queued = Math.min(3, p.queued + fresh);
      p.inputs += fresh;
      const clock = run?.match.state.t;
      if (fresh && isNum(at) && isNum(clock)) p.at = Math.max(clock - 0.6, Math.min(clock + 0.4, at));
      if (Number.isInteger(inSeq)) p.seq = inSeq;
    }
    p.down = held;
    p.inputAt = t;
  }

  /** What this phone should send to the referee for its current button. */
  function outgoing(cmd) {
    seq += 1;
    sent.set(seq, now());
    if (sent.size > 40) sent.delete(sent.keys().next().value);
    return { ...cmd, seq, at: isNum(run?.match.state.t) ? run.match.state.t : undefined };
  }

  /** A queued tap becomes one released-to-pressed edge, even if the finger was up again before the next step. */
  function feed(p, t) {
    if (p.down && t - p.inputAt > INPUT_STALE_MS) p.down = false;
    if (p.queued > 0) {
      p.fed = !p.fed;
      if (p.fed) p.queued -= 1;
    } else p.fed = p.down;
    return p.fed;
  }

  function finalize(t, winnerLane) {
    const winner = players[winnerLane] ?? players[0];
    for (const p of players) p.rank = p === winner ? 1 : 2;
    const elapsed = Math.max(5_000, Math.min(120_000, Math.round(t - startedAt)));
    const score = run?.match.score ?? [0, 0];
    lastWinner = winner ? { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: score[winner.lane] } : null;
    enter("podium", MICRO_PODIUM_MS, t);
    const payload = {
      raceId, game: gameId, mode: "duel",
      startedAt: new Date(t - elapsed).toISOString(), endedAt: new Date(t).toISOString(),
      totalRacers: players.length,
      winnerName: winner?.name ?? "Cat", winnerTimeMs: elapsed, winnerCustomerId: winner?.id ?? null,
      // One tap can win a point here, so anyone who played counts as active. A phone left on the table does not.
      entries: players.map((p) => ({
        customerId: p.id, rank: p.rank, finishTimeMs: Math.min(60_000, elapsed),
        tapCount: p.inputs > 0 ? Math.min(300, Math.max(10, p.inputs)) : 0, usedBoost: false,
      })),
    };
    return { payload: humansOnly(payload, players), winner: lastWinner };
  }

  function referee(t, dt, events) {
    const m = run.match;
    const before = m.score[0] + m.score[1];
    run.step(dt, players.map((p) => feed(p, t)), players.map((p) => p.at));
    for (const p of players) if (!p.fed) p.at = undefined;
    if (m.score[0] + m.score[1] > before) events.push({ type: "sfx", kind: "microPoint" });
    if (m.winner !== null) events.push({ type: "raceFinished", ...finalize(t, m.winner) });
  }

  /** Move the picture on between frames without ever deciding a point. */
  function advance(dt, self) {
    const m = run.match;
    if (settled || m.pause > 0 || m.winner !== null) return;
    if (run.game.glide) { run.game.glide(m.state, dt); return; }
    const inp = players.map((p, i) => (i === selfLane() ? self : { down: p.fed, pressed: false }));
    const res = run.game.step(m.state, Math.min(dt, 0.04), inp, rng.next);
    if (res !== null && !run.game.keepsGoing) settled = true;
  }

  const ownInput = (from, to) => {
    let down = false;
    let pressed = false;
    for (const k of taps) {
      if (k.t > to) break;
      down = k.down;
      if (k.t > from && k.pressed) pressed = true;
    }
    return { down: down || pressed, pressed };
  };

  let shownAt = 0;
  function watch(t, dt) {
    run.match.left = Math.max(0, run.match.left - dt);
    advance(dt, ownInput(shownAt, t));
    shownAt = t;
  }

  function tick(dtMs = 16) {
    const t = now();
    const events = pending;
    pending = [];
    if (phase === "lobby") {
      if (phaseEndsAt > 0 && t >= phaseEndsAt) { reset(); events.push({ type: "lobbyTimeout" }, { type: "idle" }); }
      return events;
    }
    if (phase === "countdown") {
      const num = Math.ceil(Math.max(0, phaseEndsAt - t) / 1000);
      if (num > 0 && num < lastCountdownNum) { lastCountdownNum = num; events.push({ type: "countdown", value: num }); }
      if (t >= phaseEndsAt) { startedAt = t; shownAt = t; enter("racing", 0, t); events.push({ type: "raceStarted", raceId }); }
      return events;
    }
    if (phase === "racing") {
      const dt = Math.max(0, Math.min(0.1, dtMs / 1000));
      if (!watching()) referee(t, dt, events);
      else if (!mirror && t - lastHostFrameAt > MICRO_HOST_LOST_MS) lostHost(t, events);
      else watch(t, dt);
      return events;
    }
    if (phase === "podium" && t >= phaseEndsAt) { reset(); events.push({ type: "idle" }); }
    return events;
  }

  function lostHost(t, events) {
    const host = players.findIndex((p) => p.id === (hostCustomerId ?? players[0]?.id));
    events.push({ type: "raceFinished", ...finalize(t, host === 0 ? 1 : 0) });
  }

  function applyHostFrame(frame) {
    if (!frame || !run || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    if (!mirror && frame.raceId !== raceId) return { finished: false };
    const f = frame.micro;
    if (!f || f.id !== gameId || !sameShape(f.state, run.game.init(() => 0.5)) || !allFinite(f.state) || JSON.stringify(f.state).length > MAX_STATE_CHARS) return { finished: false };
    if (!Array.isArray(f.score) || f.score.length !== 2 || !f.score.every((n) => Number.isInteger(n) && n >= 0 && n <= MICRO_POINTS_TO_WIN)) return { finished: false };
    const t = now();
    lastHostFrameAt = t;
    if (phase === "countdown" && frame.phase === "racing") { startedAt = t; enter("racing", 0, t); }

    const m = run.match;
    if (f.score[0] + f.score[1] > m.score[0] + m.score[1]) pending.push({ type: "sfx", kind: "microPoint" });
    m.state = structuredClone(f.state);
    m.score = [f.score[0], f.score[1]];
    m.pause = isNum(f.pause) ? Math.max(0, Math.min(5, f.pause)) : 0;
    m.point = f.point === 0 || f.point === 1 || f.point === "draw" ? f.point : null;
    m.left = isNum(f.left) ? Math.max(0, Math.min(MICRO_LIMIT_S, f.left)) : m.left;
    m.winner = f.winner === 0 || f.winner === 1 ? f.winner : null;
    if (isNum(f.rng)) rng.a = f.rng >>> 0;
    settled = false;
    shownAt = t;
    players.forEach((p, i) => {
      p.fed = Boolean(f.down?.[i]);
      if (!mirror && isNum(f.inputs?.[i])) p.inputs = f.inputs[i];
    });

    const me = selfLane();
    if (me >= 0) {
      const sentAt = sent.get(f.ack?.[me]);
      if (sentAt !== undefined && isNum(f.age?.[me])) {
        const trip = Math.max(0, Math.min(MAX_REPLAY_MS, t - sentAt - f.age[me]));
        replayMs += (trip - replayMs) * (replayMs === 0 ? 1 : 0.2);
      }
      for (let at = t - replayMs; at < t; at += STEP_S * 1000) advance(STEP_S, ownInput(at, Math.min(t, at + STEP_S * 1000)));
      while (taps.length > 1 && taps[1].t < t - 1_000) taps.shift();
    }
    if (!mirror && phase === "racing" && frame.phase === "podium" && m.winner !== null) {
      return { finished: true, ...finalize(t, m.winner) };
    }
    return { finished: false };
  }

  /** The referee's page reloaded mid-match: carry on from the score the wall still holds. */
  function resume(state) {
    if (phase !== "countdown" || !state || !run) return;
    const t = now();
    for (const r of state.racers ?? []) {
      const p = players.find((x) => x.id === r.id);
      if (p && Number.isInteger(r.score)) run.match.score[p.lane] = Math.max(0, Math.min(MICRO_POINTS_TO_WIN - 1, r.score));
    }
    if (isNum(state.remainingMs)) run.match.left = Math.max(1, Math.min(MICRO_LIMIT_S, state.remainingMs / 1000));
    startedAt = t - (MICRO_LIMIT_S - run.match.left) * 1000;
    shownAt = t;
    enter("racing", 0, t);
  }

  function reset() {
    phase = "idle"; raceId = null; roomCode = null; hostCustomerId = null; phaseEndsAt = 0; players = []; run = null;
    lastHostFrameAt = 0; pending = []; taps = []; sent = new Map(); replayMs = 0; settled = false;
  }

  function snapshot() {
    const t = now();
    const m = run?.match;
    const lead = m ? Number(m.score[1] > m.score[0]) : 0;
    return {
      phase, mode: "duel", maxPlayers: 2, raceId, roomCode, hostId: hostCustomerId,
      remainingMs: phase === "racing" && m ? Math.round(m.left * 1000) : phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      micro: m
        ? {
            id: gameId, state: compact(m.state), score: [...m.score], pause: compact(m.pause), point: m.point, left: compact(m.left),
            winner: m.winner, rng: rng.a, down: players.map((p) => p.fed), inputs: players.map((p) => p.inputs),
            ack: players.map((p) => p.seq), age: players.map((p) => Math.round(t - p.inputAt)),
          }
        : null,
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane,
        progress: Math.round(((m?.score[p.lane] ?? 0) / MICRO_POINTS_TO_WIN) * 100), score: m?.score[p.lane] ?? 0,
        rank: phase === "podium" ? p.rank : p.lane === lead ? 1 : 2,
        boosted: false, usedBoost: false, finishedMs: null,
      })),
    };
  }

  return {
    join,
    openLobby() {
      const t = now();
      if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
      if (phase === "lobby") return { ok: true, raceId, roomCode, alreadyOpen: true };
      reset();
      raceId = idGen();
      roomCode = makeRoomCode(rand);
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
      return { ok: true, raceId, roomCode, alreadyOpen: false };
    },
    closeLobby(customerId) {
      if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
      if (!customerId || customerId !== hostCustomerId) return { ok: false, reason: "NOT_HOST" };
      reset();
      return { ok: true };
    },
    startRace() {
      return startEarly({ phase, players, join, raceId });
    },
    input, outgoing, applyHostFrame, resume, tick, snapshot, reset,
  };
}

/** A computer player's button, for the wall's demo, the solo games and the tests. Call it about 60 times a second. */
export function microBotInput(match, lane, memo, rand = Math.random) {
  const game = MICRO_GAMES.find((g) => g.id === match.id);
  const down = match.pause === 0 && match.winner === null && Boolean(game.bot(match.state, lane, rand));
  if (down && !memo.down) memo.presses = (memo.presses ?? 0) + 1;
  memo.down = down;
  return { down, presses: memo.presses ?? 0 };
}
