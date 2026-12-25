// Runs any one-button game (./micro-games.mjs) between two to four phones, with the same lobby -> countdown -> racing ->
// podium life as the other arcade games. Zero DOM/network dependencies.
//
// Player 1's phone referees and sends the whole match state about 15 times a second. The other phones replay their own
// recent taps on top of each frame, so their cats answer at once. The wall only watches.
import { LOBBY_IDLE_TIMEOUT_MS, cleanLook, cleanName, computerCat, defaultId, humansOnly, makeRoomCode, startEarly } from "./duel-games.mjs";
import { MICRO_GAMES, MICRO_LIMIT_S, TEAM_NAMES, createMicroMatch, isTeamGame, microMax } from "./micro-games.mjs";

export const MICRO_IDS = MICRO_GAMES.map((g) => g.id);
export const isMicroGame = (id) => MICRO_IDS.includes(id);

export const MICRO_COUNTDOWN_MS = 3_000;
export const MICRO_AUTOSTART_MS = 25_000; // a party lobby with two cats waits this long for more
export const MICRO_PODIUM_MS = 8_000;
export const MICRO_HOST_LOST_MS = 6_000;
const INPUT_STALE_MS = 1_500;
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
/**
 * Same keys, types and list lengths all the way down, so a broken or hostile frame never reaches a game's step(). Lists
 * that start empty are checked by goodLists(); the ones a game names in grows (a long cat's trail) may only get longer.
 */
const sameShape = (a, b, grows = [], longer = false) => {
  if (b === null || typeof b !== "object") return b === null || a === null || typeof a === typeof b;
  if (!a || typeof a !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(b)) return b.length === 0 || ((longer === "inner" ? a.length >= b.length : a.length === b.length) && a.every((v, i) => sameShape(v, b[Math.min(i, b.length - 1)], grows, longer === "outer" ? "inner" : false)));
  return Object.keys(b).every((k) => Object.hasOwn(a, k) && sameShape(a[k], b[k], grows, grows.includes(k) ? "outer" : false));
};

const MAX_ITEMS = 60;
const goodLists = (state, lists = {}, cats) =>
  Object.entries(lists).every(([name, keys]) => state[name].length <= MAX_ITEMS && state[name].every((it) =>
    it && typeof it === "object" && keys.every((k) => isNum(it[k])) && (!keys.includes("o") || (Number.isInteger(it.o) && it.o >= 0 && it.o < cats))));

/** Mulberry32 whose position can be sent on, so every screen drops the same bubbles and asteroids. */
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
  let mode = "duel";
  let autoStart = false;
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
  const maxPlayers = () => (mode === "party" ? microMax(gameId) : 2);
  const watching = () => mirror || lastHostFrameAt > 0;
  const selfLane = () => (mirror ? players.findIndex((p) => p.id === selfId) : -1);

  function startCountdownNow(t) {
    rng = createRng(Math.floor(rand() * 4294967296));
    run = createMicroMatch(gameId, rng.next, players.length);
    autoStart = false;
    settled = false;
    taps = [];
    lastHostFrameAt = 0;
    lastCountdownNum = 3;
    enter("countdown", MICRO_COUNTDOWN_MS, t);
  }

  /** Doubles needs four, so a third cat gets a computer cat for a team mate. */
  function begin(t) {
    if (players.length === 3 && isTeamGame(gameId, 3)) join(computerCat(players)); // the fourth cat starts the countdown
    else startCountdownNow(t);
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
      mode = player.mode === "party" && microMax(gameId) > 2 ? "party" : "duel";
      raceId = idGen();
      hostCustomerId = player.customerId;
      roomCode = mode === "party" ? null : player.roomCode ? String(player.roomCode).toUpperCase().slice(0, 4) : makeRoomCode(rand);
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    }
    if (players.length >= maxPlayers()) return { ok: false, reason: "FULL" };
    const lane = players.length;
    players.push({
      id: player.customerId, name: cleanName(player.name), look: cleanLook(player.look), lane, rank: lane + 1, isBot: player.isBot === true,
      down: false, presses: 0, queued: 0, fed: false, inputs: 0, seq: 0, inputAt: 0,
      ways: [], dir: -1, // steering: where each waiting press points, and where the last one did
    });
    const autoStarted = players.length === maxPlayers();
    if (autoStarted) startCountdownNow(t);
    else if (players.length === 2) { autoStart = true; phaseEndsAt = t + MICRO_AUTOSTART_MS; }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  /**
   * down: is the button held. presses: how many times it was pressed in total, so a lost or repeated packet never adds
   * or drops a tap.
   */
  function input({ customerId, down, presses, dir, seq: inSeq } = {}) {
    if (phase !== "racing") return;
    const p = players.find((x) => x.id === customerId);
    if (!p) return;
    const t = now();
    const fresh = Number.isInteger(presses) ? Math.max(0, Math.min(3, presses - p.presses)) : 0;
    if (Number.isInteger(presses)) p.presses = presses;
    const held = Boolean(down);
    const way = Number.isInteger(dir) && dir >= 0 && dir < 4 ? dir : -1;
    if (mirror) {
      if (p.id === selfId && (fresh || held !== p.down)) taps.push({ t, down: held, pressed: fresh > 0, dir: way });
    } else {
      p.queued = Math.min(3, p.queued + fresh);
      p.ways = [...p.ways, ...Array(fresh).fill(way)].slice(-3);
      p.inputs += fresh;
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
    return { ...cmd, seq };
  }

  /** A queued tap becomes one released-to-pressed edge, even if the finger was up again before the next step. */
  function feed(p, t) {
    if (p.down && t - p.inputAt > INPUT_STALE_MS) p.down = false;
    if (p.queued > 0) {
      p.fed = !p.fed;
      if (p.fed) { p.queued -= 1; p.dir = p.ways.shift() ?? -1; }
    } else p.fed = p.down;
    return { down: p.fed, dir: p.dir };
  }

  function finalize(t, winnerLane) {
    const teams = isTeamGame(gameId, players.length);
    const won = (p) => p.lane % 2 === winnerLane % 2;
    // A team has one name on the result: its busiest person, or a computer cat only if there is nobody else.
    const winner = teams
      ? players.filter(won).sort((a, b) => Number(a.isBot) - Number(b.isBot) || b.inputs - a.inputs)[0]
      : players[winnerLane] ?? players[0];
    const elapsed = Math.max(5_000, Math.min(120_000, Math.round(t - startedAt)));
    const score = run?.match.score ?? [];
    [...players]
      .sort((a, b) => Number(b === winner) - Number(a === winner) || (score[b.lane] ?? 0) - (score[a.lane] ?? 0) || a.lane - b.lane)
      .forEach((p, i) => { p.rank = teams ? (won(p) ? 1 : 2) : i + 1; }); // a whole team shares its place
    lastWinner = winner ? { id: winner.id, name: teams ? TEAM_NAMES[winnerLane % 2] : winner.name, look: winner.look, isBot: winner.isBot, score: score[winner.lane] ?? 0 } : null;
    enter("podium", MICRO_PODIUM_MS, t);
    const payload = {
      raceId, game: gameId, mode,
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
    const before = m.score.join();
    run.step(dt, players.map((p) => feed(p, t)));
    if (m.score.join() !== before) events.push({ type: "sfx", kind: "microPoint" });
    if (m.winner !== null) events.push({ type: "raceFinished", ...finalize(t, m.winner) });
  }

  /** Move the picture on between frames without ever deciding a point. */
  function advance(dt, self) {
    const m = run.match;
    if (settled || m.pause > 0 || m.winner !== null) return;
    const inp = players.map((p, i) => (i === selfLane() ? self : { down: p.fed, pressed: false, dir: -1 }));
    const res = run.game.step(m.state, Math.min(dt, 0.04), inp, rng.next);
    if (res !== null) settled = true;
  }

  const ownInput = (from, to) => {
    let down = false;
    let pressed = false;
    let dir = -1;
    for (const k of taps) {
      if (k.t > to) break;
      down = k.down;
      if (k.t > from && k.pressed) { pressed = true; dir = k.dir; }
    }
    return { down: down || pressed, pressed, dir };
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
      if (autoStart && t >= phaseEndsAt) begin(t);
      else if (phaseEndsAt > 0 && t >= phaseEndsAt) { reset(); events.push({ type: "lobbyTimeout" }, { type: "idle" }); }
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
    // The referee's phone is gone, so the best of the others wins.
    const host = players.find((p) => p.id === hostCustomerId) ?? players[0];
    const next = players.filter((p) => p !== host).sort((a, b) => run.match.score[b.lane] - run.match.score[a.lane])[0];
    events.push({ type: "raceFinished", ...finalize(t, next?.lane ?? 0) });
  }

  function applyHostFrame(frame) {
    if (!frame || !run || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    if (!mirror && frame.raceId !== raceId) return { finished: false };
    const f = frame.micro;
    if (!f || f.id !== gameId || !sameShape(f.state, run.game.init(() => 0.5, players.length), run.game.grows) || !goodLists(f.state, run.game.lists, players.length) || !allFinite(f.state) || JSON.stringify(f.state).length > MAX_STATE_CHARS) return { finished: false };
    if (!Array.isArray(f.score) || f.score.length !== players.length || !f.score.every((n) => Number.isInteger(n) && n >= 0 && n <= run.goal)) return { finished: false };
    const isLane = (n) => Number.isInteger(n) && n >= 0 && n < players.length;
    const t = now();
    lastHostFrameAt = t;
    if (phase === "countdown" && frame.phase === "racing") { startedAt = t; enter("racing", 0, t); }

    const m = run.match;
    if (f.score.join() !== m.score.join()) pending.push({ type: "sfx", kind: "microPoint" });
    m.state = structuredClone(f.state);
    m.score = [...f.score];
    m.pause = isNum(f.pause) ? Math.max(0, Math.min(5, f.pause)) : 0;
    m.point = isLane(f.point) || f.point === "draw" ? f.point : null;
    m.left = isNum(f.left) ? Math.max(0, Math.min(MICRO_LIMIT_S, f.left)) : m.left;
    m.winner = isLane(f.winner) ? f.winner : null;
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
      if (p && Number.isInteger(r.score)) run.match.score[p.lane] = Math.max(0, Math.min(run.goal - 1, r.score));
    }
    if (isNum(state.remainingMs)) run.match.left = Math.max(1, Math.min(MICRO_LIMIT_S, state.remainingMs / 1000));
    startedAt = t - (MICRO_LIMIT_S - run.match.left) * 1000;
    shownAt = t;
    enter("racing", 0, t);
  }

  function reset() {
    phase = "idle"; mode = "duel"; autoStart = false; raceId = null; roomCode = null; hostCustomerId = null; phaseEndsAt = 0; players = []; run = null;
    lastHostFrameAt = 0; pending = []; taps = []; sent = new Map(); replayMs = 0; settled = false;
  }

  function snapshot() {
    const t = now();
    const m = run?.match;
    const scoreOf = (p) => m?.score[p.lane] ?? 0;
    const place = (p) => 1 + players.filter((o) => scoreOf(o) > scoreOf(p) || (scoreOf(o) === scoreOf(p) && o.lane < p.lane)).length;
    return {
      phase, mode, maxPlayers: maxPlayers(), raceId, roomCode, hostId: hostCustomerId, autoStart,
      remainingMs: phase === "racing" && m ? Math.round(m.left * 1000) : phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      micro: m
        ? {
            id: gameId, goal: run.goal, state: compact(m.state), score: [...m.score], pause: compact(m.pause), point: m.point, left: compact(m.left),
            winner: m.winner, rng: rng.a, down: players.map((p) => p.fed), inputs: players.map((p) => p.inputs),
            ack: players.map((p) => p.seq), age: players.map((p) => Math.round(t - p.inputAt)),
          }
        : null,
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane,
        progress: run ? Math.round((scoreOf(p) / run.goal) * 100) : 0, score: scoreOf(p),
        rank: phase === "podium" ? p.rank : place(p),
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
      mode = microMax(gameId) > 2 ? "party" : "duel";
      raceId = idGen();
      roomCode = mode === "party" ? null : makeRoomCode(rand);
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
      return { ok: true, raceId, roomCode, alreadyOpen: false };
    },
    closeLobby(customerId) {
      if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
      if (!customerId || customerId !== hostCustomerId) return { ok: false, reason: "NOT_HOST" };
      reset();
      return { ok: true };
    },
    quit(customerId) {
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
    },
    startRace() {
      const res = startEarly({ phase, players, join, raceId });
      if (res.ok && phase === "lobby") begin(now()); // fewer than four cats in a party lobby
      return res;
    },
    input, outgoing, applyHostFrame, resume, tick, snapshot, reset,
  };
}

/** A computer player's button, for the wall's demo, the solo games and the tests. Call it about 60 times a second. */
export function microBotInput(match, lane, memo, rand = Math.random) {
  const game = MICRO_GAMES.find((g) => g.id === match.id);
  const move = match.pause === 0 && match.winner === null && !match.state.out?.[lane] ? game.bot(match.state, lane, rand) : game.steers ? -1 : false;
  const down = game.steers ? move >= 0 : Boolean(move);
  if (down && !memo.down) memo.presses = (memo.presses ?? 0) + 1;
  memo.down = down;
  return { down, presses: memo.presses ?? 0, dir: game.steers ? move : -1 };
}
