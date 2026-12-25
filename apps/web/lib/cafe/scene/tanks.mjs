// Cat Tanks: top-down maze battle where every cat is a tank and coffee beans bounce off the walls.
// 2P duel (starts at 2/2) or 4P free-for-all (starts at 4/4, or shortly after the 2nd cat joins).
// Zero DOM/network dependencies. One phone (the host) referees; the wall and the other phones mirror its frames.
import { cleanLook, cleanName, defaultId, makeRoomCode, LOBBY_IDLE_TIMEOUT_MS, humansOnly, startEarly } from "./duel-games.mjs";

export const TANKS_COUNTDOWN_MS = 3_000;
export const TANKS_PODIUM_MS = 8_000;
export const TANKS_AUTOSTART_MS = 25_000; // 4P: wait this long for more cats once two have joined
export const TANKS_MATCH_MS = 100_000; // time is called here when somebody leads
export const TANKS_OVERTIME_MS = 16_000; // a tie plays on, but never past this
export const TANKS_WINS_TO_FINISH = 3;
export const TANKS_HOST_LOST_MS = 6_000; // no frames for this long: the refereeing phone has gone

/**
 * More cats, more maze. Cats and corridors keep their size; the canvas itself grows (same 288:152 shape), so a
 * bigger maze simply looks further away. The top band is the scoreboard, and the wall's order board covers
 * everything below 138/152 of the height, so each maze ends above that.
 */
export function tanksView(cats = 2) {
  if (cats >= 4) return { w: 432, h: 228, top: 38, cols: 15, rows: 6 };
  if (cats === 3) return { w: 360, h: 190, top: 31, cols: 12, rows: 5 };
  return { w: 288, h: 152, top: 25, cols: 10, rows: 4 };
}
export const TANK_RADIUS = 6;
const WALL_T = 3;
const TANK_SPEED = 38;
const TURN_SPEED = 9;
const BEAN_SPEED = 80;
const BEAN_RADIUS = 1.5;
const BEAN_LIFE_S = 5.5;
const BEAN_SAFE_S = 0.25; // a fresh bean cannot hit the cat that fired it
const RELOAD_MS = 380;

/** What a crate can hold. A cat carries one at a time, and its next shot uses it. */
export const POWER = { gun: 1, laser: 2, stars: 3, cannon: 4 };
export const POWER_NAMES = ["", "Machine gun", "Laser", "Shurikens", "Cannon"];
/** Out of 100 crates, how many hold each one: the harder it is to dodge, the rarer. */
export const POWER_ODDS = [[POWER.gun, 40], [POWER.laser, 35], [POWER.cannon, 17], [POWER.stars, 8]];
/** Which power-up a crate holds, for a random number from 0 to 1. */
export function pickPower(roll) {
  let left = roll * 100;
  for (const [power, odds] of POWER_ODDS) if ((left -= odds) < 0) return power;
  return POWER.gun;
}
/** Beans bounce for a while; pellets are small, quick and soon gone; stars fly slowly through walls. */
export const SHOT = { bean: 0, pellet: 1, star: 2 };
const SHOT_LIFE_S = [BEAN_LIFE_S, 0.75, 4.5];
const FIRST_CRATE_MS = 1_500;
const CRATE_EVERY_MS = 4_500;
const PELLETS = 14;
const PELLET_MS = 85;
const PELLET_SPEED = 150;
const STARS = 8;
const STAR_SPEED = 52;
const LASER_RANGE = 250;
// While charging, the cat stands still and shows its line, so others can jump aside.
export const CHARGE_MS = { [POWER.laser]: 300, [POWER.cannon]: 450 };
const CANNON_HALF = 5;
const BEAM_S = 0.35;
const ROUND_READY_MS = 1_100;
const ROUND_OVER_MS = 1_800;
const INPUT_STALE_MS = 1_200; // a held stick repeats itself, so silence means the thumb (or phone) has gone

const TAU = Math.PI * 2;
const wrapAngle = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
const round1 = (n) => Math.round(n * 10) / 10;
const isNum = (n) => typeof n === "number" && Number.isFinite(n);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The same seed and number of cats always give the same maze, so only the seed is ever sent to other screens. */
export function buildMaze(seed, cats = 2) {
  const { w, top, cols, rows } = tanksView(cats);
  const cell = 28;
  const left = Math.floor((w - cols * cell) / 2);
  const rand = mulberry(seed);
  const right = Array.from({ length: rows }, () => Array(cols).fill(true)); // wall on the cell's right side
  const below = Array.from({ length: rows }, () => Array(cols).fill(true)); // wall on the cell's bottom side

  // Carve a path to every cell, then knock out extra walls so there are loops to flank through.
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const c = cur % cols;
    const r = Math.floor(cur / cols);
    const next = [];
    if (c > 0 && !seen.has(cur - 1)) next.push(cur - 1);
    if (c < cols - 1 && !seen.has(cur + 1)) next.push(cur + 1);
    if (r > 0 && !seen.has(cur - cols)) next.push(cur - cols);
    if (r < rows - 1 && !seen.has(cur + cols)) next.push(cur + cols);
    if (!next.length) { stack.pop(); continue; }
    const to = next[Math.floor(rand() * next.length)];
    if (to === cur + 1) right[r][c] = false;
    else if (to === cur - 1) right[r][c - 1] = false;
    else if (to === cur + cols) below[r][c] = false;
    else below[r - 1][c] = false;
    seen.add(to);
    stack.push(to);
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c < cols - 1 && right[r][c] && rand() < 0.42) right[r][c] = false;
      if (r < rows - 1 && below[r][c] && rand() < 0.42) below[r][c] = false;
    }
  }

  const half = Math.floor(WALL_T / 2);
  const width = cols * cell;
  const height = rows * cell;
  const walls = [
    { x: left - half, y: top - half, w: width + WALL_T, h: WALL_T },
    { x: left - half, y: top + height - half, w: width + WALL_T, h: WALL_T },
    { x: left - half, y: top - half, w: WALL_T, h: height + WALL_T },
    { x: left + width - half, y: top - half, w: WALL_T, h: height + WALL_T },
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = left + c * cell;
      const y = top + r * cell;
      if (c < cols - 1 && right[r][c]) walls.push({ x: x + cell - half, y: y - half, w: WALL_T, h: cell + WALL_T });
      if (r < rows - 1 && below[r][c]) walls.push({ x: x - half, y: y + cell - half, w: cell + WALL_T, h: WALL_T });
    }
  }
  const centre = (c, r) => ({ x: left + (c + 0.5) * cell, y: top + (r + 0.5) * cell });
  return { cols, rows, cell, left, top, width, height, right, below, walls, centre };
}

export function hitsWall(maze, x, y, radius) {
  for (const w of maze.walls) {
    if (x + radius > w.x && x - radius < w.x + w.w && y + radius > w.y && y - radius < w.y + w.h) return true;
  }
  return false;
}

/** Push a cat out of any wall it overlaps, which also makes it slide along walls instead of sticking. */
function pushOut(maze, p) {
  for (let pass = 0; pass < 2; pass++) {
    for (const w of maze.walls) {
      const nx = Math.max(w.x, Math.min(w.x + w.w, p.x));
      const ny = Math.max(w.y, Math.min(w.y + w.h, p.y));
      const dx = p.x - nx;
      const dy = p.y - ny;
      const d = Math.hypot(dx, dy);
      if (d >= TANK_RADIUS || d === 0) continue;
      p.x = nx + (dx / d) * TANK_RADIUS;
      p.y = ny + (dy / d) * TANK_RADIUS;
    }
  }
}

function stepTank(maze, p, dt) {
  if (p.want === null) return;
  const diff = wrapAngle(p.want - p.aim);
  const turn = TURN_SPEED * dt;
  p.aim = Math.abs(diff) <= turn ? p.want : wrapAngle(p.aim + Math.sign(diff) * turn);
  // Turn on the spot first, so a cat never drives out from behind cover backwards.
  if (!p.drive || Math.abs(diff) > 1.1) return;
  p.x += Math.cos(p.want) * TANK_SPEED * dt;
  p.y += Math.sin(p.want) * TANK_SPEED * dt;
  pushOut(maze, p);
}

function stepBean(maze, b, dt) {
  if (b.kind === SHOT.star) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.age += dt;
    return;
  }
  const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 1.2));
  const sdt = dt / steps;
  for (let i = 0; i < steps; i++) {
    const nx = b.x + b.vx * sdt;
    if (hitsWall(maze, nx, b.y, BEAN_RADIUS)) b.vx = -b.vx;
    else b.x = nx;
    const ny = b.y + b.vy * sdt;
    if (hitsWall(maze, b.x, ny, BEAN_RADIUS)) b.vy = -b.vy;
    else b.y = ny;
  }
  b.age += dt;
}

/** The path of a thin beam that bounces off walls until it has gone LASER_RANGE pixels. */
export function laserPath(maze, x, y, a) {
  let dx = Math.cos(a);
  let dy = Math.sin(a);
  const pts = [x, y];
  for (let far = 0; far < LASER_RANGE; far += 1) {
    const flipX = hitsWall(maze, x + dx, y, 0.5);
    if (flipX) dx = -dx; else x += dx;
    const flipY = hitsWall(maze, x, y + dy, 0.5);
    if (flipY) dy = -dy; else y += dy;
    if (flipX || flipY) pts.push(x, y);
  }
  pts.push(x, y);
  return pts;
}

/** How far a spot is from the line between two others. */
function lineGap(px, py, x1, y1, x2, y2) {
  const len = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1;
  const k = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / len));
  return Math.hypot(px - x1 - k * (x2 - x1), py - y1 - k * (y2 - y1));
}

/**
 * opts.selfId + opts.mirror: a non-host phone. It moves its own cat at once and eases towards the host's frames,
 * but never decides hits, rounds or the result.
 */
export function createCatTanksEngine(opts = {}) {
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
  let overtime = false;
  let lastCountdownNum = 0;
  let players = [];
  let lastWinner = null;
  let lastHostFrameAt = 0;

  let maze = null;
  let mazeSeed = 0;
  let round = 0;
  let roundState = "fight"; // "ready" | "fight" | "over"
  let roundStateEndsAt = 0;
  let roundWinner = null; // lane, or null for a draw
  let beans = [];
  let items = []; // crates: { id, x, y, power }
  let beams = []; // what a laser or cannon leaves on screen for a moment: { id, power, lane, l, pts }
  let nextCrateAt = 0;
  let nextBeanId = 1;
  let pending = [];

  const maxPlayers = () => (mode === "duel" ? 2 : 4);
  const enter = (next, dur, t) => { phase = next; phaseEndsAt = dur > 0 ? t + dur : 0; };
  const alive = () => players.filter((p) => !p.out);

  function setMaze(seed) {
    if (maze && seed === mazeSeed) return;
    mazeSeed = seed;
    maze = buildMaze(seed, players.length);
  }

  function startRound(t, ready) {
    round += 1;
    setMaze(Math.floor(rand() * 1e9) + 1);
    beans = [];
    items = [];
    beams = [];
    nextCrateAt = 0;
    roundWinner = null;
    roundState = ready ? "ready" : "fight";
    roundStateEndsAt = ready ? t + ROUND_READY_MS : 0;
    const r = maze.rows - 1;
    const c = maze.cols - 1;
    const corners = [maze.centre(0, 0), maze.centre(c, r), maze.centre(0, r), maze.centre(c, 0)];
    // Two cats always start in opposite corners. With more, corners are dealt afresh every round: with 3 cats
    // one of them has no close neighbour, and it must not be the same cat each time.
    const shift = Math.floor(rand() * 2) * 2 + Math.floor(rand() * 2);
    const deal = [0, 1, 2, 3].map((i) => i ^ shift);
    if (players.length > 2) {
      for (let i = 3; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [deal[i], deal[j]] = [deal[j], deal[i]]; }
    }
    for (const p of players) {
      const at = corners[deal[p.lane]];
      Object.assign(p, { x: at.x, y: at.y, tx: at.x, ty: at.y, aim: at.x < maze.left + maze.width / 2 ? 0 : Math.PI, out: false, want: null, drive: false, reloadAt: 0, power: 0, burst: 0, fireAt: 0, charging: 0, ready: true });
    }
  }

  function startCountdownNow(t) {
    autoStart = false;
    overtime = false;
    round = 0;
    lastHostFrameAt = 0;
    lastCountdownNum = 3;
    startRound(t, false);
    enter("countdown", TANKS_COUNTDOWN_MS, t);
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
      mode = player.mode === "duel" ? "duel" : "party";
      raceId = idGen();
      hostCustomerId = player.customerId;
      roomCode = mode !== "duel" ? null : player.roomCode ? String(player.roomCode).toUpperCase().slice(0, 4) : makeRoomCode(rand);
      players = [];
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
    }
    if (players.length >= maxPlayers()) return { ok: false, reason: "FULL" };

    const lane = players.length;
    players.push({
      id: player.customerId, name: cleanName(player.name), look: cleanLook(player.look), lane, isBot: player.isBot === true,
      x: 0, y: 0, tx: 0, ty: 0, aim: 0, want: null, drive: false, shots: 0, reloadAt: 0, lastInputAt: 0, power: 0, burst: 0, fireAt: 0, charging: 0, ready: false,
      out: false, score: 0, hits: 0, rank: lane + 1, inputCount: 0, tie: rand(),
    });

    let autoStarted = false;
    if (players.length === maxPlayers()) {
      startCountdownNow(t);
      autoStarted = true;
    } else if (mode === "party" && players.length === 2) {
      autoStart = true;
      phaseEndsAt = t + TANKS_AUTOSTART_MS;
    }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  /**
   * angle: radians the stick points at, or null when released. drive: false only turns the cat to aim.
   * shots: how many times this phone has fired in total, so a lost or repeated packet never adds or drops a shot.
   */
  function input({ customerId, angle, drive, shots } = {}) {
    if (phase !== "racing") return;
    const p = players.find((x) => x.id === customerId);
    if (!p) return;
    const t = now();
    if (angle !== undefined) {
      p.want = isNum(angle) ? wrapAngle(angle) : null;
      p.drive = p.want !== null && Boolean(drive);
      p.lastInputAt = t;
      if (p.want !== null) p.inputCount += 1;
    }
    if (Number.isInteger(shots) && shots !== p.shots) {
      p.shots = shots;
      if (shots > 0 && !mirror) fire(p, t);
    }
  }

  /** Can this cat shoot right now? Its barrel shows it. */
  function loaded(p, t) {
    if (p.out || p.burst > 0 || p.fireAt > 0 || t < p.reloadAt) return false;
    return p.power > 0 || beans.filter((b) => b.lane === p.lane && b.kind === SHOT.bean).length < (mode === "duel" ? 4 : 3);
  }

  /** The end of the barrel, walked out step by step so a cat pressed against a wall cannot shoot through it. */
  function muzzle(p) {
    const dx = Math.cos(p.aim);
    const dy = Math.sin(p.aim);
    let far = 0;
    while (far < 10 && !hitsWall(maze, p.x + dx * (far + 1), p.y + dy * (far + 1), BEAN_RADIUS)) far += 1;
    return { x: p.x + dx * far, y: p.y + dy * far };
  }

  function shoot(p, kind, a, speed, from = muzzle(p)) {
    beans.push({ id: nextBeanId++, lane: p.lane, x: from.x, y: from.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, age: 0, kind });
  }

  function knockOut(p, lane) {
    if (p.out) return;
    p.out = true;
    p.want = null;
    p.burst = 0;
    p.fireAt = 0;
    p.charging = 0;
    const shooter = players[lane];
    if (shooter && shooter !== p) shooter.hits += 1;
    pending.push({ type: "sfx", kind: "catDizzy" });
  }

  function fire(p, t) {
    if (roundState !== "fight" || !loaded(p, t)) return;
    const power = p.power;
    p.power = 0;
    p.reloadAt = t + RELOAD_MS;
    if (CHARGE_MS[power]) { p.charging = power; p.fireAt = t + CHARGE_MS[power]; return; }
    if (power === POWER.gun) { p.burst = PELLETS; p.fireAt = t; return; }
    if (power === POWER.stars) for (let k = 0; k < STARS; k++) shoot(p, SHOT.star, p.aim + (k * TAU) / STARS, STAR_SPEED, p);
    else shoot(p, SHOT.bean, p.aim, BEAN_SPEED);
    pending.push({ type: "sfx", kind: power ? "boost" : "beanShot" });
  }

  function fireLaser(p) {
    const from = muzzle(p);
    const pts = laserPath(maze, from.x, from.y, p.aim);
    beams.push({ id: nextBeanId++, power: POWER.laser, lane: p.lane, l: BEAM_S, pts });
    for (const o of players) {
      for (let k = 0; k + 3 < pts.length; k += 2) {
        // Its own cat is safe until the beam has bounced.
        if ((o !== p || k > 0) && lineGap(o.x, o.y, pts[k], pts[k + 1], pts[k + 2], pts[k + 3]) < TANK_RADIUS + 1) { knockOut(o, p.lane); break; }
      }
    }
  }

  function fireCannon(p) {
    let far = 0;
    const inside = (d) => { const x = p.x + Math.cos(p.aim) * d; const y = p.y + Math.sin(p.aim) * d; return x > maze.left && x < maze.left + maze.width && y > maze.top && y < maze.top + maze.height; };
    while (inside(far)) far += 2;
    const pts = [p.x + Math.cos(p.aim) * 12, p.y + Math.sin(p.aim) * 12, p.x + Math.cos(p.aim) * far, p.y + Math.sin(p.aim) * far];
    beams.push({ id: nextBeanId++, power: POWER.cannon, lane: p.lane, l: BEAM_S, pts });
    for (const o of players) if (o !== p && lineGap(o.x, o.y, ...pts) < TANK_RADIUS + CANNON_HALF) knockOut(o, p.lane);
  }

  /** The rest of a machine-gun burst, and a laser or cannon that has finished charging. */
  function keepFiring(p, t) {
    if (p.out || p.fireAt === 0 || t < p.fireAt) return;
    if (p.burst > 0) {
      p.burst -= 1;
      p.fireAt = p.burst > 0 ? p.fireAt + PELLET_MS : 0;
      p.reloadAt = t + RELOAD_MS;
      shoot(p, SHOT.pellet, p.aim + (p.burst % 3 - 1) * 0.07, PELLET_SPEED);
      pending.push({ type: "sfx", kind: "beanShot" });
      return;
    }
    const charged = p.charging;
    p.fireAt = 0;
    p.charging = 0;
    p.reloadAt = t + RELOAD_MS;
    if (charged === POWER.laser) fireLaser(p);
    else fireCannon(p);
    pending.push({ type: "sfx", kind: "boost" });
  }

  function stepCrates(t) {
    if (nextCrateAt === 0) nextCrateAt = t + FIRST_CRATE_MS;
    if (t >= nextCrateAt) {
      nextCrateAt = t + CRATE_EVERY_MS;
      const free = [];
      for (let r = 0; r < maze.rows; r++) for (let c = 0; c < maze.cols; c++) {
        const at = maze.centre(c, r);
        if (players.every((p) => p.out || Math.hypot(p.x - at.x, p.y - at.y) > 45) && items.every((k) => Math.hypot(k.x - at.x, k.y - at.y) > 50)) free.push(at);
      }
      if (free.length && items.length < (players.length > 2 ? 3 : 2)) items.push({ id: nextBeanId++, ...free[Math.floor(rand() * free.length)], power: pickPower(rand()) });
    }
    items = items.filter((k) => {
      const p = players.find((x) => !x.out && x.power === 0 && x.fireAt === 0 && Math.hypot(x.x - k.x, x.y - k.y) < TANK_RADIUS + 8);
      if (p) { p.power = k.power; pending.push({ type: "sfx", kind: "catchGood" }); }
      return !p;
    });
  }

  function rankPlayers(lastId = null) {
    const ordered = [...players].sort(
      (a, b) => Number(a.id === lastId) - Number(b.id === lastId) || b.score - a.score || b.hits - a.hits || a.tie - b.tie,
    );
    ordered.forEach((p, i) => { p.rank = i + 1; });
    return ordered;
  }

  function finalize(t, ordered) {
    const winner = ordered[0];
    const elapsed = Math.max(5_000, Math.min(120_000, Math.round(t - startedAt)));
    lastWinner = winner ? { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: winner.score } : null;
    beans = [];
    beams = [];
    enter("podium", TANKS_PODIUM_MS, t);
    const payload = {
      raceId,
      game: "tanks",
      mode,
      startedAt: new Date(t - elapsed).toISOString(),
      endedAt: new Date(t).toISOString(),
      totalRacers: players.length,
      winnerName: winner?.name ?? "Cat",
      winnerTimeMs: elapsed,
      winnerCustomerId: winner?.id ?? null,
      entries: ordered.map((p) => ({
        customerId: p.id, rank: p.rank, finishTimeMs: Math.min(60_000, elapsed),
        tapCount: Math.min(300, Math.max(10, p.inputCount)), usedBoost: false,
      })),
    };
    return { payload: humansOnly(payload, players), winner: lastWinner };
  }

  const leaderIsClear = () => {
    const [a, b] = [...players].sort((x, y) => y.score - x.score);
    return !b || a.score > b.score;
  };

  function finishMatch(t, events, lastId = null) {
    events.push({ type: "raceFinished", ...finalize(t, rankPlayers(lastId)) });
  }

  /** Between host frames: keep beans flying and cats gliding, but decide nothing. */
  function glide(dt) {
    if (roundState !== "ready") for (const b of beans) stepBean(maze, b, dt);
    beams = beams.filter((b) => (b.l -= dt) > 0);
    const ease = Math.min(1, dt * 14);
    for (const p of players) {
      if (mirror && p.id === selfId && !p.out && !p.charging && roundState !== "ready") {
        stepTank(maze, p, dt);
        continue;
      }
      p.x += (p.tx - p.x) * ease;
      p.y += (p.ty - p.y) * ease;
    }
  }

  function simulate(t, dt, events) {
    // A round that is already decided gets counted before time is called.
    if (t >= phaseEndsAt && roundState !== "over") {
      if (overtime || leaderIsClear()) { finishMatch(t, events); return; }
      overtime = true;
      phaseEndsAt = t + TANKS_OVERTIME_MS;
    }
    if (roundState === "ready") {
      if (t >= roundStateEndsAt) roundState = "fight";
      return;
    }
    for (const p of players) {
      if (p.out) continue;
      if (p.want !== null && t - p.lastInputAt > INPUT_STALE_MS) { p.want = null; p.drive = false; }
      if (p.fireAt === 0 || p.burst > 0) stepTank(maze, p, dt);
      if (roundState === "fight") keepFiring(p, t);
    }
    beams = beams.filter((b) => (b.l -= dt) > 0);
    if (roundState === "fight") stepCrates(t);
    for (const b of beans) {
      stepBean(maze, b, dt);
      for (const p of players) {
        if (p.out || (p.lane === b.lane && (b.kind !== SHOT.bean || b.age < BEAN_SAFE_S))) continue;
        if (Math.hypot(p.x - b.x, p.y - b.y) > TANK_RADIUS + BEAN_RADIUS) continue;
        knockOut(p, b.lane);
        b.age = Infinity;
        break;
      }
    }
    beans = beans.filter((b) => b.age < SHOT_LIFE_S[b.kind] && b.x > maze.left && b.x < maze.left + maze.width && b.y > maze.top && b.y < maze.top + maze.height);

    if (roundState === "fight") {
      if (alive().length <= 1) {
        // The last cat still has to dodge what is in the air: both going out is a draw.
        roundState = "over";
        roundStateEndsAt = t + ROUND_OVER_MS;
      }
    }
    if (roundState === "over") {
      const [last] = alive();
      roundWinner = last ? last.lane : null;
      if (t >= roundStateEndsAt) {
        if (last) last.score += 1;
        if ((last && last.score >= TANKS_WINS_TO_FINISH) || (overtime && leaderIsClear())) {
          finishMatch(t, events);
          return;
        }
        startRound(t, true);
      }
    }
    rankPlayers();
  }

  function tick(dtMs = 16) {
    const t = now();
    const events = pending;
    pending = [];
    if (phase === "lobby") {
      if (phaseEndsAt > 0 && t >= phaseEndsAt) {
        if (autoStart) { startCountdownNow(t); return events; }
        reset();
        events.push({ type: "lobbyTimeout" }, { type: "idle" });
      }
      return events;
    }
    if (phase === "countdown") {
      const num = Math.ceil(Math.max(0, phaseEndsAt - t) / 1000);
      if (num > 0 && num < lastCountdownNum) { lastCountdownNum = num; events.push({ type: "countdown", value: num }); }
      if (t >= phaseEndsAt) { startedAt = t; enter("racing", TANKS_MATCH_MS, t); events.push({ type: "raceStarted", raceId }); }
      return events;
    }
    if (phase === "racing") {
      const dt = Math.max(0, Math.min(0.1, dtMs / 1000));
      if (mirror) glide(dt);
      else if (lastHostFrameAt > 0) {
        if (t - lastHostFrameAt > TANKS_HOST_LOST_MS) finishMatch(t, events, hostCustomerId ?? players[0]?.id);
        else glide(dt);
      } else simulate(t, dt, events);
      return events;
    }
    if (phase === "podium" && t >= phaseEndsAt) { reset(); events.push({ type: "idle" }); }
    return events;
  }

  function applyHostFrame(frame) {
    if (!frame || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    // A mirroring phone made its own race id; its caller already matches frames to the wall's race.
    if (!mirror && frame.raceId !== raceId) return { finished: false };
    const t = now();
    lastHostFrameAt = t;
    if (phase === "countdown" && frame.phase === "racing") { startedAt = t; enter("racing", TANKS_MATCH_MS, t); }
    if (isNum(frame.remainingMs) && frame.remainingMs >= 0 && frame.phase === phase) phaseEndsAt = t + frame.remainingMs;

    const a = frame.tanks;
    let newRound = false;
    if (a && typeof a === "object") {
      newRound = a.round !== round;
      if (isNum(a.seed)) setMaze(a.seed);
      if (Number.isInteger(a.round)) round = a.round;
      if (["ready", "fight", "over"].includes(a.state)) roundState = a.state;
      roundWinner = Number.isInteger(a.winnerLane) ? a.winnerLane : null;
      if (Array.isArray(a.beans)) {
        const known = new Set(beans.map((b) => b.id));
        beans = a.beans
          .filter((b) => Array.isArray(b) && b.length >= 6 && b.slice(0, 6).every(isNum))
          .slice(0, 80)
          .map(([id, lane, x, y, vx, vy, kind]) => ({ id, lane, x, y, vx: Math.max(-200, Math.min(200, vx)), vy: Math.max(-200, Math.min(200, vy)), age: 0, kind: SHOT_LIFE_S[kind] ? kind : SHOT.bean }));
        if (beans.some((b) => !known.has(b.id))) pending.push({ type: "sfx", kind: "beanShot" });
      }
      const rows = (list, least, most) => (Array.isArray(list) ? list.filter((r) => Array.isArray(r) && r.length >= least && r.length <= 200 && r.every(isNum)).slice(0, most) : []);
      items = rows(a.items, 4, 4).map(([id, x, y, power]) => ({ id, x, y, power }));
      beams = rows(a.beams, 8, 8).map(([id, power, lane, l, ...pts]) => ({ id, power, lane, l: Math.min(BEAM_S, l), pts: pts.map((n) => Math.max(-50, Math.min(500, n))) }));
      rows(a.guns, 3, 4).forEach(([ready, power, charging], i) => { if (players[i]) Object.assign(players[i], { ready: ready === 1, power: POWER_NAMES[power] ? power : 0, charging: CHARGE_MS[charging] ? charging : 0 }); });
    }
    for (const fr of Array.isArray(frame.racers) ? frame.racers : []) {
      const p = players.find((x) => x.id === fr.id);
      if (!p) continue;
      if (isNum(fr.score)) p.score = fr.score;
      if (isNum(fr.hits)) p.hits = fr.hits;
      if (isNum(fr.rank)) p.rank = fr.rank;
      if (typeof fr.out === "boolean") {
        if (fr.out && !p.out) pending.push({ type: "sfx", kind: "catDizzy" });
        p.out = fr.out;
      }
      if (!isNum(fr.x) || !isNum(fr.y)) continue;
      p.tx = fr.x;
      p.ty = fr.y;
      const own = mirror && p.id === selfId && !p.out && roundState !== "ready";
      const gap = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (newRound || gap > 18) { p.x = p.tx; p.y = p.ty; }
      else if (own) {
        // The host is always a moment behind this thumb: correct gently while driving, faster at rest.
        const k = p.want !== null && p.drive ? 0.1 : 0.3;
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
        pushOut(maze, p);
      }
      if (isNum(fr.aim) && (newRound || !own)) p.aim = fr.aim;
      if (newRound) { p.want = null; p.drive = false; }
    }
    if (!mirror && frame.phase === "podium" && phase === "racing") {
      return { finished: true, ...finalize(t, [...players].sort((x, y) => x.rank - y.rank)) };
    }
    return { finished: false };
  }

  /** The host's page reloaded mid-match: carry on from the scores the wall still holds. */
  function resume(state) {
    if (phase !== "countdown" || !state) return;
    const t = now();
    for (const r of state.racers ?? []) {
      const p = players.find((x) => x.id === r.id);
      if (p && isNum(r.score)) p.score = Math.min(TANKS_WINS_TO_FINISH - 1, r.score);
    }
    const left = isNum(state.remainingMs) ? Math.max(1_000, Math.min(TANKS_MATCH_MS, state.remainingMs)) : TANKS_MATCH_MS;
    startedAt = t - (TANKS_MATCH_MS - left);
    enter("racing", left, t);
  }

  function reset() {
    phase = "idle"; mode = "duel"; raceId = null; roomCode = null; hostCustomerId = null; phaseEndsAt = 0; autoStart = false;
    overtime = false; players = []; beans = []; items = []; beams = []; pending = []; maze = null; mazeSeed = 0; round = 0; lastHostFrameAt = 0;
    roundState = "fight"; roundWinner = null;
  }

  function snapshot() {
    const t = now();
    return {
      phase, mode, maxPlayers: maxPlayers(), raceId, roomCode, hostId: hostCustomerId, autoStart,
      remainingMs: phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      tanks: maze
        ? {
            seed: mazeSeed, round, state: roundState, winnerLane: roundState === "over" ? roundWinner : null, overtime,
            beans: beans.map((b) => [b.id, b.lane, round1(b.x), round1(b.y), round1(b.vx), round1(b.vy), b.kind]),
            items: items.map((k) => [k.id, k.x, k.y, k.power]),
            beams: beams.map((b) => [b.id, b.power, b.lane, round1(b.l), ...b.pts.map(round1)]),
            // One row per cat: can it shoot, what it carries, and what it is charging.
            guns: players.map((p) => {
              const own = !mirror && lastHostFrameAt === 0;
              return [Number(own ? loaded(p, t) : p.ready), p.power, p.charging];
            }),
          }
        : null,
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane,
        x: round1(p.x), y: round1(p.y), aim: Math.round(p.aim * 100) / 100, out: p.out, hits: p.hits,
        progress: Math.round((p.score / TANKS_WINS_TO_FINISH) * 100), score: p.score, rank: p.rank,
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
      mode = "party";
      raceId = idGen();
      enter("lobby", LOBBY_IDLE_TIMEOUT_MS, t);
      return { ok: true, raceId, roomCode, alreadyOpen: false };
    },
    closeLobby(customerId) {
      if (phase !== "lobby") return { ok: false, reason: "NOT_IN_LOBBY" };
      if (!customerId || !hostCustomerId || customerId !== hostCustomerId) return { ok: false, reason: "NOT_HOST" };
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

/**
 * A computer cat: walk the maze to the nearest cat, shoot when it is in view. With `rand` it also hesitates, misses
 * a little and sidesteps after a shot; without it, two of them would only ever knock each other out together.
 */
export function tankBotInput(snap, id, memo, rand = null) {
  const me = snap.racers.find((r) => r.id === id);
  if (!me || me.out || !snap.tanks || snap.tanks.state !== "fight") return { customerId: id, angle: null };
  if (memo.seed !== snap.tanks.seed) {
    memo.seed = snap.tanks.seed;
    memo.maze = buildMaze(snap.tanks.seed, snap.racers.length);
  }
  const maze = memo.maze;
  const foe = snap.racers
    .filter((r) => r.id !== id && !r.out)
    .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
  if (!foe) return { customerId: id, angle: null };

  const dist = Math.hypot(foe.x - me.x, foe.y - me.y);
  const power = snap.tanks.guns?.[me.lane]?.[1] ?? 0;
  let clear = true;
  for (let d = 0; d < dist && clear; d += 3) {
    clear = !hitsWall(maze, me.x + ((foe.x - me.x) * d) / dist, me.y + ((foe.y - me.y) * d) / dist, BEAN_RADIUS);
  }
  if (!clear && dist < 110 && (power === POWER.cannon || power === POWER.stars)) clear = true; // these go through walls
  if (clear) {
    let angle = Math.atan2(foe.y - me.y, foe.x - me.x);
    if (rand) {
      if (memo.dodge > 0) {
        memo.dodge -= 1;
        return { customerId: id, angle: memo.side, drive: true, shots: memo.shots ?? 0 };
      }
      memo.miss ??= (rand() - 0.5) * 0.3;
      memo.wait ??= Math.floor(rand() * 5);
      angle = wrapAngle(angle + memo.miss);
      if (memo.wait > 0) {
        memo.wait -= 1;
        return { customerId: id, angle, drive: false, shots: memo.shots ?? 0 };
      }
      if (Math.abs(wrapAngle(angle - me.aim)) < 0.12) {
        memo.side = wrapAngle(angle + (rand() < 0.5 ? 1 : -1) * (Math.PI / 2));
        memo.dodge = 2 + Math.floor(rand() * 4);
        memo.miss = undefined;
        memo.wait = undefined;
      }
    }
    if (Math.abs(wrapAngle(angle - me.aim)) < 0.12) memo.shots = (memo.shots ?? 0) + 1;
    return { customerId: id, angle, drive: dist > 60, shots: memo.shots ?? 0 };
  }

  const cellOf = (p) =>
    Math.max(0, Math.min(maze.rows - 1, Math.floor((p.y - maze.top) / maze.cell))) * maze.cols +
    Math.max(0, Math.min(maze.cols - 1, Math.floor((p.x - maze.left) / maze.cell)));
  // Search from the foe back to me, so the first step found is the way to go.
  const from = cellOf(me);
  // Nothing to shoot at: fetch a crate if one is closer than the other cat.
  const crate = power ? null : (snap.tanks.items ?? []).map(([, x, y]) => ({ x, y, d: Math.hypot(x - me.x, y - me.y) })).filter((k) => k.d < dist).sort((a, b) => a.d - b.d)[0];
  const goal = cellOf(crate ?? foe);
  const cameFrom = new Map([[goal, goal]]);
  const queue = [goal];
  while (queue.length && !cameFrom.has(from)) {
    const cur = queue.shift();
    const c = cur % maze.cols;
    const r = Math.floor(cur / maze.cols);
    const open = [];
    if (c < maze.cols - 1 && !maze.right[r][c]) open.push(cur + 1);
    if (c > 0 && !maze.right[r][c - 1]) open.push(cur - 1);
    if (r < maze.rows - 1 && !maze.below[r][c]) open.push(cur + maze.cols);
    if (r > 0 && !maze.below[r - 1][c]) open.push(cur - maze.cols);
    for (const n of open) if (!cameFrom.has(n)) { cameFrom.set(n, cur); queue.push(n); }
  }
  const step = cameFrom.get(from) ?? from;
  const to = maze.centre(step % maze.cols, Math.floor(step / maze.cols));
  return { customerId: id, angle: Math.atan2(to.y - me.y, to.x - me.x), drive: true, shots: memo.shots ?? 0 };
}
