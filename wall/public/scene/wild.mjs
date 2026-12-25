// Wild Paws: a turn-based throwing game for 2 to 4 cats on hills that break apart. Zero DOM/network dependencies.
//
// Player 1's phone referees: it runs the turns, the throws and the damage, and streams the match about 15 times a second.
// The other phones and the wall draw the same hills from a seed plus the list of craters, and fly the muffin on their own
// between frames, but they never decide a hit.
import { cleanLook, cleanName, defaultId, makeRoomCode, LOBBY_IDLE_TIMEOUT_MS, humansOnly, startEarly } from "./duel-games.mjs";

export const WILD_COUNTDOWN_MS = 3_000;
export const WILD_PODIUM_MS = 8_000;
export const WILD_AUTOSTART_MS = 25_000;
export const WILD_HOST_LOST_MS = 6_000;
export const WILD_TURN_S = 15;
export const WILD_AWAY_TURN_S = 5; // for a cat whose last two turns ran out
export const WILD_MATCH_S = 240;
export const WILD_HP = 100;
export const WILD_TOP = 25; // the strip along the top that holds the health bars on phones
const END_SLACK_MS = 3_000; // the wall hears about the start a moment after the referee
const BOOM_S = 1.6;
const GRAVITY = 150;
const SPEED_MIN = 60;
const SPEED_MAX = 265;
const BLAST = 30;
const CRATER = 17;
const CAT_R = 9;
const MAX_CRATERS = 120;
const FLY_MAX_S = 7;
const STEP_S = 1 / 120;
const WALK_SPEED = 36;
const WALK_PX = 70; // how far a full stamina bar takes a cat on level ground
const MAX_SLOPE = 3.2; // steeper than this is a cliff
const WALK_STALE_MS = 800; // a held button repeats itself, so silence means the thumb (or phone) has gone
const START_AIM = [-Math.PI / 4, (-Math.PI * 3) / 4];

const isNum = (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e6;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const r1 = (n) => Math.round(n * 10) / 10;

export const wildView = (cats = 2) => (cats > 2 ? { w: 432, h: 228 } : { w: 360, h: 190 });

/** The height of the ground at every column, before any muffin has landed. The same seed gives the same hills everywhere. */
export function buildHills(seed, cats = 2) {
  const { w, h } = wildView(cats);
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const waves = [[1.2 + rand() * 0.8, 0.13], [2.6 + rand() * 1.4, 0.09], [6 + rand() * 3, 0.025]].map(([n, size]) => ({ n, size: size * h, at: rand() * 7 }));
  return Float32Array.from({ length: w }, (_, x) =>
    clamp(h * 0.72 + waves.reduce((sum, k) => sum + Math.sin((x / w) * Math.PI * 2 * k.n + k.at) * k.size, 0), h * 0.45, h - 16));
}

/** Take a round bite out of the hills. Anything left hanging above the hole drops into it. */
export function digCrater(hills, [cx, cy, r], floor) {
  for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(hills.length - 1, cx + r); x++) {
    const half = Math.sqrt(r * r - (x - cx) ** 2);
    const top = cy - half;
    const bottom = cy + half;
    if (hills[x] >= bottom) continue;
    hills[x] = Math.min(floor, hills[x] + (bottom - Math.max(top, hills[x])));
  }
}

const groundAt = (hills, x) => hills[clamp(Math.round(x), 0, hills.length - 1)];

/** Where a throw begins, clear of the cat that throws it. */
export function throwFrom(p, angle, power) {
  const v = SPEED_MIN + (SPEED_MAX - SPEED_MIN) * power;
  return { x: p.x + Math.cos(angle) * 11, y: p.y - 9 + Math.sin(angle) * 11, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, t: 0 };
}

/** Move a muffin on. Returns "hit", "gone" or null. `cats` are the ones it can bump into. */
function fly(shot, dt, hills, cats, view) {
  for (let left = dt; left > 0; left -= STEP_S) {
    const d = Math.min(STEP_S, left);
    shot.vy += GRAVITY * d;
    shot.x += shot.vx * d;
    shot.y += shot.vy * d;
    shot.t += d;
    if (shot.x < -20 || shot.x > view.w + 20 || shot.t > FLY_MAX_S) return "gone";
    if (shot.x >= 0 && shot.x < view.w && shot.y >= groundAt(hills, shot.x)) return "hit";
    if (cats.some((c) => !c.out && (c.lane !== shot.lane || shot.t > 0.4) && Math.hypot(c.x - shot.x, c.y - 8 - shot.y) < CAT_R + 2)) return "hit";
  }
  return null;
}

/** The aiming line: straight, and longer for a harder throw. It never shows the curve or the landing spot. */
export function aimLine(p, angle, power) {
  const s = throwFrom(p, angle, 0);
  const len = 6 + clamp(power, 0, 1) * 24;
  return { x: s.x, y: s.y, len, x2: s.x + Math.cos(angle) * len, y2: s.y + Math.sin(angle) * len };
}

/** The part of the map a phone shows: a small frame around its own cat. The whole map is only on the wall. */
export const CLOSE_UP = { w: 144, h: 63, scale: 2 };
export function closeUpAt(cat, cats) {
  const { w, h } = wildView(cats);
  return { x: Math.round(clamp(cat.x - CLOSE_UP.w / 2, 0, w - CLOSE_UP.w)), y: Math.round(clamp(cat.y - 52, 0, h - CLOSE_UP.h)) };
}

export function createWildEngine(opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const idGen = opts.idGen ?? defaultId;
  const rand = opts.rand ?? Math.random;
  const mirror = Boolean(opts.mirror);
  const selfId = opts.selfId ?? null;

  let phase = "idle";
  let mode = "duel";
  let raceId = null;
  let roomCode = null;
  let hostCustomerId = null;
  let phaseEndsAt = 0;
  let autoStart = false;
  let startedAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let lastWinner = null;
  let lastHostFrameAt = 0;
  let pending = [];

  let seed = 0;
  let hills = null;
  let craters = [];
  let stage = "aim"; // "aim" | "fly" | "boom"
  let turn = 0; // lane
  let turnNo = 0;
  let stageLeft = 0; // seconds left to aim, or to look at the damage
  let shot = null;
  let boom = null; // { x, y, by, hurt: [lane, damage][] }

  const maxPlayers = () => (mode === "duel" ? 2 : 4);
  const view = () => wildView(players.length);
  const enter = (next, dur, t) => { phase = next; phaseEndsAt = dur > 0 ? t + dur : 0; };
  const alive = () => players.filter((p) => !p.out);
  const myTurn = (p) => stage === "aim" && turn === p.lane && !p.out;
  const watching = () => mirror || lastHostFrameAt > 0;

  function setHills(nextSeed, nextCraters) {
    const grown = nextSeed === seed && hills && nextCraters.length >= craters.length;
    if (!grown) hills = buildHills(nextSeed, players.length);
    for (const c of nextCraters.slice(grown ? craters.length : 0)) digCrater(hills, c, view().h - 6);
    seed = nextSeed;
    craters = nextCraters;
  }

  function startTurn(lane) {
    turn = lane;
    turnNo += 1;
    stage = "aim";
    shot = null;
    boom = null;
    players[lane].stamina = 1;
    players[lane].walk = 0;
    stageLeft = players[lane].skipped >= 2 ? WILD_AWAY_TURN_S : WILD_TURN_S;
  }

  function startCountdownNow(t) {
    autoStart = false;
    lastHostFrameAt = 0;
    lastCountdownNum = 3;
    turnNo = 0;
    hills = null;
    setHills(Math.floor(rand() * 1e9) + 1, []);
    const n = players.length;
    // Seats are dealt afresh, so the first to join is not always on the edge or always first to throw.
    const deal = players.map((_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [deal[i], deal[j]] = [deal[j], deal[i]]; }
    for (const p of players) {
      const x = Math.round(view().w * (0.11 + (0.78 * deal[p.lane]) / (n - 1)));
      Object.assign(p, { x, y: groundAt(hills, x), hp: WILD_HP, tx: x, out: false, outAt: 0, score: 0, throws: 0, shots: 0, skipped: 0, stamina: 1, walk: 0, walkAt: 0, angle: START_AIM[Number(x > view().w / 2)], power: 0.6 });
    }
    startTurn(Math.floor(rand() * n));
    enter("countdown", WILD_COUNTDOWN_MS, t);
  }

  function join(player) {
    const t = now();
    if (!player || typeof player.customerId !== "string" || !player.customerId) return { ok: false, reason: "INVALID_PLAYER" };
    if (phase === "countdown" || phase === "racing" || phase === "podium") return { ok: false, reason: "IN_PROGRESS" };
    const existing = players.find((p) => p.id === player.customerId);
    if (existing) return { ok: true, raceId, roomCode, lane: existing.lane, alreadyJoined: true };
    if (phase === "lobby" && roomCode && player.roomCode && String(player.roomCode).toUpperCase() !== roomCode) return { ok: false, reason: "WRONG_ROOM" };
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
      id: player.customerId, name: cleanName(player.name), look: cleanLook(player.look), lane, isBot: player.isBot === true, rank: lane + 1,
      x: 0, tx: 0, y: 0, stamina: 1, walk: 0, walkAt: 0, hp: WILD_HP, out: false, outAt: 0, score: 0, throws: 0, shots: 0, skipped: 0, angle: START_AIM[0], power: 0.6,
    });
    const autoStarted = players.length === maxPlayers();
    if (autoStarted) startCountdownNow(t);
    else if (players.length === 2) { autoStart = true; phaseEndsAt = t + WILD_AUTOSTART_MS; }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  /**
   * angle: radians, power: 0..1. A cat may line up its next throw while others play.
   * walk: -1, 0 or 1 while a walking button is held. It only does something on the cat's own turn.
   * shots: how many times this phone has thrown in total, so a lost or repeated packet never adds or drops a throw.
   */
  function input({ customerId, angle, power, walk, shots } = {}) {
    if (phase !== "racing") return;
    const p = players.find((x) => x.id === customerId);
    if (!p || p.out) return;
    if (isNum(angle)) p.angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (isNum(power)) p.power = clamp(power, 0, 1);
    if (walk === -1 || walk === 0 || walk === 1) { p.walk = walk; p.walkAt = now(); }
    if (!Number.isInteger(shots) || shots === p.shots) return;
    p.shots = shots;
    if (watching() || shots <= 0 || stage !== "aim" || turn !== p.lane) return;
    p.throws += 1;
    p.skipped = 0;
    stage = "fly";
    shot = { ...throwFrom(p, p.angle, p.power), lane: p.lane };
    pending.push({ type: "sfx", kind: "beanShot" });
  }

  /** Walking uses up stamina, faster uphill. Cliffs, other cats and the edges stop a cat. */
  function step(p, t, dt) {
    if (p.walk !== 0 && t - p.walkAt > WALK_STALE_MS) p.walk = 0;
    if (p.walk === 0 || p.stamina <= 0 || !myTurn(p)) return;
    const slope = (groundAt(hills, p.x) - groundAt(hills, p.x + p.walk * 4)) / 4;
    if (slope > MAX_SLOPE) return;
    const x = clamp(p.x + (p.walk * WALK_SPEED * dt) / (1 + Math.max(0, slope)), 10, view().w - 10);
    if (players.some((o) => o !== p && !o.out && Math.abs(o.x - x) < 15 && Math.abs(o.x - x) < Math.abs(o.x - p.x))) return;
    p.stamina = Math.max(0, p.stamina - (Math.abs(x - p.x) * (1 + Math.max(0, slope) * 0.8)) / WALK_PX);
    p.x = x;
    p.tx = x;
    p.skipped = 0;
  }

  function explode(t, events) {
    const { x, y } = shot;
    boom = { x: r1(x), y: r1(y), by: shot.lane, hurt: [] };
    for (const p of alive()) {
      const d = Math.max(0, Math.hypot(p.x - x, p.y - 8 - y) - CAT_R);
      if (d >= BLAST) continue;
      const damage = Math.round(12 + 43 * (1 - d / BLAST));
      boom.hurt.push([p.lane, Math.min(p.hp, damage)]);
      if (p.lane !== shot.lane) players[shot.lane].score += Math.min(p.hp, damage);
      p.hp = Math.max(0, p.hp - damage);
      if (p.hp === 0) { p.out = true; p.outAt = turnNo; events.push({ type: "sfx", kind: "catDizzy" }); }
      else { p.x = clamp(p.x + Math.sign(p.x - x || 1) * Math.round(10 * (1 - d / BLAST)), 10, view().w - 10); p.tx = p.x; }
    }
    setHills(seed, [...craters, [Math.round(x), Math.round(y), CRATER]].slice(0, MAX_CRATERS));
    stage = "boom";
    stageLeft = BOOM_S;
    shot = null;
  }

  function ranked() {
    const ordered = [...players].sort((a, b) =>
      Number(a.out) - Number(b.out) || b.outAt - a.outAt || (a.out ? 0 : b.hp - a.hp) || b.score - a.score || a.lane - b.lane);
    ordered.forEach((p, i) => { p.rank = i + 1; });
    return ordered;
  }

  function finalize(t, ordered) {
    const [winner] = ordered;
    ordered.forEach((p, i) => { p.rank = i + 1; });
    const elapsed = clamp(Math.round(t - startedAt), 5_000, 120_000);
    lastWinner = winner ? { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: winner.score } : null;
    enter("podium", WILD_PODIUM_MS, t);
    const payload = {
      raceId, game: "wild", mode,
      startedAt: new Date(t - elapsed).toISOString(), endedAt: new Date(t).toISOString(),
      totalRacers: players.length, winnerName: winner?.name ?? "Cat", winnerTimeMs: elapsed, winnerCustomerId: winner?.id ?? null,
      // A few throws are a whole match here, so anyone who threw counts as active. A phone left on the table does not.
      entries: ordered.map((p) => ({
        customerId: p.id, rank: p.rank, finishTimeMs: Math.min(60_000, elapsed), tapCount: p.throws > 0 ? Math.max(10, p.throws) : 0, usedBoost: false,
      })),
    };
    return { payload: humansOnly(payload, players), winner: lastWinner };
  }

  function nextTurn(t, events) {
    if (alive().length <= 1 || t - startedAt > WILD_MATCH_S * 1000) {
      events.push({ type: "raceFinished", ...finalize(t, ranked()) });
      return;
    }
    let lane = turn;
    do lane = (lane + 1) % players.length; while (players[lane].out);
    startTurn(lane);
  }

  /** Cats slide down into a crater instead of jumping there. */
  const settle = (dt) => { for (const p of players) { const g = groundAt(hills, p.x); p.y = p.y < g ? Math.min(g, p.y + 130 * dt) : g; } };

  function referee(t, dt, events) {
    if (stage === "fly") {
      const end = fly(shot, dt, hills, players, view());
      if (end === "hit") explode(t, events);
      else if (end === "gone") { boom = { x: r1(shot.x), y: r1(shot.y), by: shot.lane, hurt: [] }; stage = "boom"; stageLeft = BOOM_S / 2; shot = null; }
      return;
    }
    if (stage === "aim") step(players[turn], t, dt);
    stageLeft -= dt;
    if (stageLeft > 0) return;
    if (stage === "aim") players[turn].skipped += 1;
    nextTurn(t, events);
  }

  function glide(t, dt) {
    for (const p of players) {
      if (mirror && p.id === selfId && p.walk !== 0 && myTurn(p)) step(p, t, dt); // its own button answers at once
      else p.x += (p.tx - p.x) * Math.min(1, dt * 14);
    }
    if (stage === "fly" && shot) {
      // Stop just short of a landing and wait for the referee to say what it hit.
      const next = { ...shot };
      if (fly(next, dt, hills, players, view()) === null) shot = next;
    } else stageLeft = Math.max(0, stageLeft - dt);
  }

  function tick(dtMs = 16) {
    const t = now();
    const events = pending;
    pending = [];
    if (phase === "lobby") {
      if (autoStart && t >= phaseEndsAt) startCountdownNow(t);
      else if (phaseEndsAt > 0 && t >= phaseEndsAt) { reset(); events.push({ type: "lobbyTimeout" }, { type: "idle" }); }
      return events;
    }
    if (phase === "countdown") {
      const num = Math.ceil(Math.max(0, phaseEndsAt - t) / 1000);
      if (num > 0 && num < lastCountdownNum) { lastCountdownNum = num; events.push({ type: "countdown", value: num }); }
      if (t >= phaseEndsAt) { startedAt = t; enter("racing", 0, t); events.push({ type: "raceStarted", raceId }); }
      return events;
    }
    if (phase === "racing") {
      const dt = clamp(dtMs / 1000, 0, 0.1);
      settle(dt);
      if (!watching()) referee(t, dt, events);
      else if (!mirror && t - lastHostFrameAt > WILD_HOST_LOST_MS) {
        // The referee's phone is gone, so the best of the others wins.
        const host = hostCustomerId ?? players[0]?.id;
        events.push({ type: "raceFinished", ...finalize(t, ranked().sort((a, b) => Number(a.id === host) - Number(b.id === host))) });
      } else glide(t, dt);
      return events;
    }
    if (phase === "podium" && t >= phaseEndsAt) { reset(); events.push({ type: "idle" }); }
    return events;
  }

  const isLane = (n) => Number.isInteger(n) && n >= 0 && n < players.length;
  const isCrater = (c) => Array.isArray(c) && c.length === 3 && c.every(isNum) && c[2] > 0 && c[2] <= 60;
  const isRow = (r) => Array.isArray(r) && r.length === 10 && r.every(isNum) && Number.isInteger(r[5]) && r[5] >= 0 && r[5] <= 100; // [5]: throws

  function applyHostFrame(frame) {
    if (!frame || !hills || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    // A mirroring phone made its own race id; its caller already matches frames to the wall's race.
    if (!mirror && frame.raceId !== raceId) return { finished: false };
    const f = frame.wild;
    if (!f || !Number.isInteger(f.seed) || !isLane(f.turn) || !Number.isInteger(f.turnNo) || !isNum(f.left) || !["aim", "fly", "boom"].includes(f.stage)) return { finished: false };
    if (!Array.isArray(f.craters) || f.craters.length > MAX_CRATERS || !f.craters.every(isCrater)) return { finished: false };
    if (!Array.isArray(f.cats) || f.cats.length !== players.length || !f.cats.every(isRow)) return { finished: false };
    if (f.shot !== null && !(Array.isArray(f.shot) && f.shot.length === 6 && f.shot.every(isNum) && isLane(f.shot[0]))) return { finished: false };
    if (f.stage === "fly" && !f.shot) return { finished: false };
    const hurtOk = (h) => Array.isArray(h) && isLane(h[0]) && isNum(h[1]);
    if (f.boom !== null && !(f.boom && isNum(f.boom.x) && isNum(f.boom.y) && isLane(f.boom.by) && Array.isArray(f.boom.hurt) && f.boom.hurt.length <= 4 && f.boom.hurt.every(hurtOk))) return { finished: false };

    const t = now();
    lastHostFrameAt = t;
    if (phase === "countdown" && frame.phase === "racing") { startedAt = t; enter("racing", 0, t); }
    if (f.stage === "fly" && stage !== "fly") pending.push({ type: "sfx", kind: "beanShot" });
    setHills(f.seed, f.craters.map((c) => [...c]));
    turn = f.turn;
    turnNo = f.turnNo;
    stage = f.stage;
    stageLeft = clamp(f.left, 0, WILD_TURN_S);
    shot = f.shot && { lane: f.shot[0], x: f.shot[1], y: f.shot[2], vx: f.shot[3], vy: f.shot[4], t: f.shot[5] };
    boom = f.boom && { x: f.boom.x, y: f.boom.y, by: f.boom.by, hurt: f.boom.hurt.map((h) => [h[0], h[1]]) };
    f.cats.forEach(([x, hp, out, outAt, score, throws, angle, power, skipped, stamina], i) => {
      const p = players[i];
      if (out && !p.out) pending.push({ type: "sfx", kind: "catDizzy" });
      const walking = mirror && p.id === selfId && p.walk !== 0 && myTurn(p);
      p.tx = clamp(x, 0, view().w - 1);
      // The referee is always a moment behind this phone's own walking: correct it gently.
      if (walking) p.x += (p.tx - p.x) * (Math.abs(p.tx - p.x) > 20 ? 1 : 0.1);
      else if (Math.abs(p.tx - p.x) > 30) p.x = p.tx;
      if (!walking || stamina < p.stamina) p.stamina = clamp(stamina, 0, 1);
      Object.assign(p, { hp: clamp(hp, 0, WILD_HP), out: Boolean(out), outAt, score, throws, skipped });
      // This phone's own aim is always ahead of what the referee has heard.
      if (!(mirror && p.id === selfId)) { p.angle = angle; p.power = clamp(power, 0, 1); }
    });
    // The wall saves the result, so it checks for itself that the match can be over.
    const over = alive().length <= 1 || t - startedAt > WILD_MATCH_S * 1000 - END_SLACK_MS;
    if (!mirror && phase === "racing" && frame.phase === "podium" && over) return { finished: true, ...finalize(t, ranked()) };
    return { finished: false };
  }

  /** The referee's page reloaded mid-match: the same hills, fresh again, with the health the wall still holds. */
  function resume(state) {
    if (phase !== "countdown" || !state) return;
    for (const r of state.racers ?? []) {
      const p = players.find((x) => x.id === r.id);
      if (!p || !isNum(r.progress)) continue;
      p.hp = clamp(Math.round(r.progress), 0, WILD_HP);
      p.out = p.hp === 0;
    }
    const t = now();
    startedAt = t;
    enter("racing", 0, t);
    if (players[turn].out && alive().length) startTurn(alive()[0].lane);
  }

  function reset() {
    phase = "idle"; mode = "duel"; raceId = null; roomCode = null; hostCustomerId = null; phaseEndsAt = 0; autoStart = false;
    players = []; pending = []; lastHostFrameAt = 0; seed = 0; hills = null; craters = []; shot = null; boom = null; stage = "aim"; turn = 0; turnNo = 0;
  }

  function snapshot() {
    const t = now();
    if (hills && phase === "racing") ranked();
    return {
      phase, mode, maxPlayers: maxPlayers(), raceId, roomCode, hostId: hostCustomerId, autoStart,
      // During play this is the time left in the turn.
      remainingMs: phase === "racing" ? (stage === "aim" ? Math.round(stageLeft * 1000) : 0) : phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      wild: hills
        ? {
            seed, craters, stage, turn, turnNo, left: Math.round(stageLeft * 100) / 100,
            shot: shot && [shot.lane, r1(shot.x), r1(shot.y), r1(shot.vx), r1(shot.vy), Math.round(shot.t * 100) / 100],
            boom,
            cats: players.map((p) => [r1(p.x), p.hp, Number(p.out), p.outAt, p.score, p.throws, Math.round(p.angle * 1000) / 1000, Math.round(p.power * 100) / 100, p.skipped, Math.round(p.stamina * 100) / 100]),
          }
        : null,
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane, x: r1(p.x), y: r1(p.y), stamina: p.stamina,
        walking: p.stamina > 0 && myTurn(p) ? p.walk || (Math.abs(p.tx - p.x) > 0.4 ? Math.sign(p.tx - p.x) : 0) : 0, aim: p.angle, power: p.power, out: p.out,
        progress: p.hp, score: p.score, rank: p.rank, boosted: false, usedBoost: false, finishedMs: null,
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
      mode = "party";
      raceId = idGen();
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
      if (res.ok && phase === "lobby") startCountdownNow(now()); // 2 or 3 cats in a 4-cat lobby
      return res;
    },
    input, applyHostFrame, resume, tick, snapshot, reset,
  };
}

/** What just happened, in words, for the wall and the phones. */
export function wildNews(snap) {
  const w = snap.wild;
  if (!w || w.stage !== "boom" || !w.boom) return null;
  const name = (lane) => snap.racers.find((r) => r.lane === lane)?.name ?? "Cat";
  const others = w.boom.hurt.filter(([lane]) => lane !== w.boom.by);
  if (others.length) return { good: true, text: `${name(w.boom.by)} hit ${others.map(([lane, n]) => `${name(lane)} for ${n}`).join(", ")}!` };
  return { good: false, text: w.boom.hurt.length ? `Oops! ${name(w.boom.by)} got caught in it` : `${name(w.boom.by)} missed!` };
}

/** The hills as they are now, for drawing and for computer cats. Keeps the last ones, since most frames change nothing. */
export function createHillsCache() {
  let key = "";
  let hills = null;
  return (wild) => {
    const next = `${wild.seed}:${wild.cats.length}:${wild.craters.length}`;
    if (next !== key) {
      hills = buildHills(wild.seed, wild.cats.length);
      for (const c of wild.craters) digCrater(hills, c, wildView(wild.cats.length).h - 6);
      key = next;
    }
    return hills;
  };
}

/** A computer cat: works out a good throw at the nearest cat, spoils it a little, and swings its aim round before throwing. */
export function wildBotInput(snap, id, memo, rand = Math.random) {
  const me = snap.racers.find((r) => r.id === id);
  const w = snap.wild;
  if (!me || me.out || !w || w.stage !== "aim" || w.turn !== me.lane) return { customerId: id };
  if (memo.turnNo !== w.turnNo) {
    // Half the time, walk a little first; the throw is worked out from where that ends.
    if (memo.strollNo !== w.turnNo) {
      memo.strollNo = w.turnNo;
      memo.stroll = rand() < 0.5 ? 0 : 3 + Math.floor(rand() * 7);
      memo.way = rand() < 0.5 ? -1 : 1;
    }
    if (memo.stroll > 0) { memo.stroll -= 1; return { customerId: id, walk: memo.stroll > 0 ? memo.way : 0 }; }
    memo.turnNo = w.turnNo;
    memo.hills ??= createHillsCache();
    const hills = memo.hills(w);
    const view = wildView(w.cats.length);
    const cats = snap.racers.map((r) => ({ lane: r.lane, x: r.x, y: r.y, out: r.out }));
    const foe = snap.racers.filter((r) => r.id !== id && !r.out).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
    if (!foe) return { customerId: id };
    const way = Math.sign(foe.x - me.x) || 1;
    let best = { miss: Infinity };
    for (let up = 0.35; up < 1.45; up += 0.11) {
      const angle = way > 0 ? -up : -Math.PI + up;
      for (let power = 0.1; power <= 1; power += 0.06) {
        const s = { ...throwFrom(me, angle, power), lane: me.lane };
        let end = null;
        while (end === null) end = fly(s, 0.05, hills, cats, view);
        const miss = end === "gone" ? 1e3 : Math.hypot(s.x - foe.x, s.y - (foe.y - 8));
        if (miss < best.miss) best = { miss, angle, power };
      }
    }
    memo.angle = best.angle + (rand() - 0.5) * 0.24;
    memo.power = clamp(best.power + (rand() - 0.5) * 0.15, 0, 1);
    memo.wait = 8 + Math.floor(rand() * 8);
  }
  memo.wait -= 1;
  if (memo.wait === 0) memo.shots = (memo.shots ?? 0) + 1;
  const k = memo.wait > 4 ? 0.25 : 1;
  return { customerId: id, angle: me.aim + (memo.angle - me.aim) * k, power: me.power + (memo.power - me.power) * k, shots: memo.shots ?? 0 };
}
