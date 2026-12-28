// Cat Smash: 2 to 4 cat platform fighter with % damage knockback, 3 stocks, double-jump, Up-B recovery, and cafe items.
// Zero DOM/network dependencies. Player 1's phone referees; the wall and other phones mirror its frames.
import { cleanLook, cleanName, defaultId, makeRoomCode, LOBBY_IDLE_TIMEOUT_MS, humansOnly, startEarly } from "./duel-games.mjs";

export const SMASH_COUNTDOWN_MS = 3_000;
export const SMASH_PODIUM_MS = 8_000;
export const SMASH_AUTOSTART_MS = 25_000;
export const SMASH_MATCH_MS = 100_000;
export const SMASH_OVERTIME_MS = 20_000;
export const SMASH_HOST_LOST_MS = 6_000;
export const SMASH_STOCKS = 3;

export const SMASH_VIEW = { w: 360, h: 190 };
export const smashView = () => SMASH_VIEW;

export const SMASH_ITEM = { none: 0, bomb: 1, hammer: 2, heal: 3 };
export const SMASH_ITEM_NAMES = ["", "Croissant Bomb", "Golden Whisk", "Matcha Heal"];
export const SMASH_ITEM_ICONS = ["", "🥐", "🔨", "🍵"];

export const SMASH_STAGES = [
  {
    id: 0,
    name: "Kennko Counter",
    sky: ["#cfe5ff", "#eef5ff"],
    spawns: [[120, 128], [240, 128], [156, 90], [204, 90]],
    platforms: [
      { x: 64, y: 136, w: 232, h: 18, solid: true },
      { x: 82, y: 98, w: 60, h: 5, solid: false },
      { x: 218, y: 98, w: 60, h: 5, solid: false },
      { x: 150, y: 66, w: 60, h: 5, solid: false },
    ],
  },
  {
    id: 1,
    name: "Pour-Over Plaza",
    sky: ["#fde6c8", "#fff7eb"],
    spawns: [[112, 128], [248, 128], [156, 128], [204, 128]],
    platforms: [
      { x: 56, y: 136, w: 248, h: 18, solid: true },
      { x: 24, y: 106, w: 36, h: 5, solid: false },
      { x: 300, y: 106, w: 36, h: 5, solid: false },
    ],
  },
  {
    id: 2,
    name: "Roastery Rooftop",
    sky: ["#d8dcff", "#f3f4ff"],
    spawns: [[96, 130], [264, 130], [160, 100], [200, 100]],
    platforms: [
      { x: 46, y: 138, w: 106, h: 16, solid: true },
      { x: 208, y: 138, w: 106, h: 16, solid: true },
      { x: 136, y: 106, w: 88, h: 5, solid: false },
      { x: 146, y: 72, w: 68, h: 5, solid: false },
    ],
  },
];

export const smashStageOf = (id) => SMASH_STAGES[Math.abs(Math.trunc(id || 0)) % SMASH_STAGES.length] ?? SMASH_STAGES[0];

const GRAVITY = 390;
const MAX_FALL = 230;
const RUN_SPEED = 98;
const GROUND_ACCEL = 740;
const AIR_ACCEL = 350;
const GROUND_DRAG = 620;
const AIR_DRAG = 110;
const JUMP_VY = -168;
const DOUBLE_JUMP_VY = -152;
const UP_B_VY = -196;
const UP_B_VX = 56;
const CAT_HW = 7;
const CAT_H = 16;
const BLAST = { left: -28, right: 388, top: -32, bottom: 208 };
const INVULN_S = 1.8;
const ATK_CD_S = 0.28;
const SMASH_CD_S = 0.42;
const SPEC_CD_S = 1.25;
const CUP_SPEED = 175;
const BOMB_VX = 128;
const BOMB_VY = -110;
const ITEM_FIRST_S = 6;
const ITEM_EVERY_S = 9.5;
const INPUT_STALE_MS = 1_200;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const r1 = (n) => Math.round(n * 10) / 10;
const isNum = (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e6;

// Animation action codes sent in snapshot so renderers show crisp melee arcs & specials
export const SMASH_ACT = { none: 0, jab: 1, smash: 2, air: 3, upB: 4, cup: 5, hammer: 6 };

export function createSmashEngine(opts = {}) {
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
  let overtime = false;
  let startedAt = 0;
  let lastCountdownNum = 0;
  let players = [];
  let lastWinner = null;
  let lastHostFrameAt = 0;
  let pending = [];

  let stageId = 0;
  let stage = SMASH_STAGES[0];
  let shots = []; // [{ id, kind: 1=cup|2=bomb, lane, x, y, vx, vy, age }]
  let items = []; // [{ id, x, y, kind }]
  let sparks = []; // [{ x, y, t, big }]
  let koFx = null; // { x, y, lane, t }
  let hitstop = 0;
  let shake = 0;
  let nextItemIn = ITEM_FIRST_S;
  let nextEntityId = 1;
  let outOrder = 0;
  let banner = null;

  const maxPlayers = () => (mode === "duel" ? 2 : 4);
  const enter = (next, dur, t) => { phase = next; phaseEndsAt = dur > 0 ? t + dur : 0; };
  const watching = () => mirror || lastHostFrameAt > 0;
  const alive = () => players.filter((p) => !p.out);

  function setStage(id) {
    stageId = Math.abs(Math.trunc(id || 0)) % SMASH_STAGES.length;
    stage = smashStageOf(stageId);
  }

  function setupFighters() {
    shots = [];
    items = [];
    sparks = [];
    koFx = null;
    hitstop = 0;
    shake = 0;
    nextItemIn = ITEM_FIRST_S;
    outOrder = 0;
    overtime = false;
    banner = null;
    for (const p of players) {
      const sp = stage.spawns[p.lane % stage.spawns.length];
      Object.assign(p, {
        x: sp[0], y: sp[1], tx: sp[0], ty: sp[1],
        vx: 0, vy: 0,
        facing: sp[0] > SMASH_VIEW.w / 2 ? -1 : 1,
        grounded: true,
        jumpsLeft: 2, usedUpB: false,
        dmg: 0, stocks: SMASH_STOCKS, kos: 0, out: false, outAt: 0,
        item: SMASH_ITEM.none,
        invulnT: 0.6, stunT: 0, atkCd: 0, specCd: 0,
        act: SMASH_ACT.none, actT: 0,
        lastHitBy: -1, lastHitAt: 0,
        move: 0, jumps: 0, attacks: 0, specials: 0, inputCount: 0, lastInputAt: 0,
        rank: p.lane + 1, score: 0,
      });
    }
  }

  function startCountdownNow(t) {
    autoStart = false;
    lastHostFrameAt = 0;
    lastCountdownNum = 3;
    setStage(opts.stageId ?? Math.floor(rand() * SMASH_STAGES.length));
    setupFighters();
    enter("countdown", SMASH_COUNTDOWN_MS, t);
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
      id: player.customerId, name: cleanName(player.name), look: cleanLook(player.look), lane, isBot: player.isBot === true,
      x: 180, y: 120, tx: 180, ty: 120, vx: 0, vy: 0, facing: 1, grounded: true,
      jumpsLeft: 2, usedUpB: false, dmg: 0, stocks: SMASH_STOCKS, kos: 0, out: false, outAt: 0,
      item: SMASH_ITEM.none, invulnT: 0, stunT: 0, atkCd: 0, specCd: 0, act: SMASH_ACT.none, actT: 0,
      lastHitBy: -1, lastHitAt: 0, move: 0, jumps: 0, attacks: 0, specials: 0, inputCount: 0, lastInputAt: 0,
      rank: lane + 1, score: 0,
    });
    const autoStarted = players.length === maxPlayers();
    if (autoStarted) startCountdownNow(t);
    else if (players.length === 2) { autoStart = true; phaseEndsAt = t + SMASH_AUTOSTART_MS; }
    return { ok: true, raceId, roomCode, lane, alreadyJoined: false, lobbyStarted: lane === 0, autoStarted };
  }

  function applyHit(attacker, target, { dmg, baseKB, kbScale, angle, dir, big = false }, t) {
    if (target.out || target.invulnT > 0) return false;
    target.dmg = Math.min(300, target.dmg + dmg);
    const force = baseKB + (target.dmg / 100) * kbScale;
    const d = dir || (target.x >= attacker.x ? 1 : -1);
    target.vx = d * Math.cos(angle) * force;
    target.vy = Math.sin(angle) * force;
    target.grounded = false;
    target.stunT = clamp(0.14 + (target.dmg / 100) * 0.24, 0.14, 0.65);
    target.lastHitBy = attacker.lane;
    target.lastHitAt = t;
    sparks.push({ x: r1((attacker.x + target.x) / 2), y: r1(target.y - 8), t: 0.24, big: big || target.dmg >= 90 });
    hitstop = Math.max(hitstop, big || target.dmg >= 100 ? 0.075 : 0.035);
    shake = Math.max(shake, big || target.dmg >= 100 ? 0.2 : 0.09);
    pending.push({ type: "sfx", kind: big || target.dmg >= 90 ? "boost" : "beanShot" });
    return true;
  }

  function doJump(p) {
    if (p.out || p.stunT > 0 || p.jumpsLeft <= 0) return;
    const first = p.grounded;
    p.vy = first ? JUMP_VY : DOUBLE_JUMP_VY;
    p.grounded = false;
    p.jumpsLeft = first ? 1 : 0;
    if (!first) sparks.push({ x: r1(p.x), y: r1(p.y), t: 0.2, big: false });
    pending.push({ type: "sfx", kind: "catchGood" });
  }

  function doAttack(p, t) {
    if (p.out || p.stunT > 0 || p.atkCd > 0) return;
    let spec;
    if (p.item === SMASH_ITEM.hammer) {
      p.item = SMASH_ITEM.none;
      p.act = SMASH_ACT.hammer;
      p.actT = 0.28;
      p.atkCd = SMASH_CD_S;
      spec = { reach: 29, dmg: 30, baseKB: 132, kbScale: 168, angle: -0.48, big: true };
    } else if (!p.grounded) {
      p.act = SMASH_ACT.air;
      p.actT = 0.2;
      p.atkCd = ATK_CD_S;
      spec = { reach: 21, dmg: 13, baseKB: 74, kbScale: 108, angle: -0.35, big: false };
    } else if (Math.abs(p.vx) > 45) {
      p.act = SMASH_ACT.smash;
      p.actT = 0.24;
      p.atkCd = SMASH_CD_S;
      p.vx = p.facing * 125;
      spec = { reach: 24, dmg: 18, baseKB: 92, kbScale: 136, angle: -0.56, big: true };
    } else {
      p.act = SMASH_ACT.jab;
      p.actT = 0.16;
      p.atkCd = ATK_CD_S;
      spec = { reach: 20, dmg: 10, baseKB: 56, kbScale: 86, angle: -0.4, big: false };
    }

    const hx = p.x + p.facing * (spec.reach * 0.55);
    const hy = p.y - 8;
    let landed = false;
    for (const o of players) {
      if (o === p || o.out) continue;
      if (Math.hypot(o.x - hx, (o.y - 8) - hy) <= spec.reach * 0.72 + CAT_HW) {
        if (applyHit(p, o, { ...spec, dir: p.facing }, t)) landed = true;
      }
    }
    if (!landed) pending.push({ type: "sfx", kind: "beanShot" });
  }

  function doSpecial(p, t) {
    if (p.out || p.stunT > 0) return;

    // Carrying Croissant Bomb: lob it forward!
    if (p.item === SMASH_ITEM.bomb) {
      p.item = SMASH_ITEM.none;
      p.act = SMASH_ACT.cup;
      p.actT = 0.22;
      shots.push({
        id: nextEntityId++,
        kind: 2,
        lane: p.lane,
        x: p.x + p.facing * 10,
        y: p.y - 10,
        vx: p.facing * BOMB_VX,
        vy: BOMB_VY,
        age: 0,
      });
      pending.push({ type: "sfx", kind: "beanShot" });
      return;
    }

    // Airborne Up-B Espresso Rocket recovery!
    if (!p.grounded) {
      if (p.usedUpB) return;
      p.usedUpB = true;
      p.vy = UP_B_VY;
      p.vx = (p.move !== 0 ? p.move : p.facing) * UP_B_VX;
      if (p.move !== 0) p.facing = p.move;
      p.act = SMASH_ACT.upB;
      p.actT = 0.32;
      p.atkCd = 0.26;
      sparks.push({ x: r1(p.x), y: r1(p.y), t: 0.25, big: true });
      for (const o of players) {
        if (o === p || o.out) continue;
        if (Math.hypot(o.x - p.x, o.y - p.y) <= 24) {
          applyHit(p, o, { dmg: 12, baseKB: 82, kbScale: 105, angle: -1.1, dir: o.x >= p.x ? 1 : -1 }, t);
        }
      }
      pending.push({ type: "sfx", kind: "boost" });
      return;
    }

    // Grounded Hot Espresso Cup projectile!
    if (p.specCd > 0) return;
    p.specCd = SPEC_CD_S;
    p.act = SMASH_ACT.cup;
    p.actT = 0.2;
    shots.push({
      id: nextEntityId++,
      kind: 1,
      lane: p.lane,
      x: p.x + p.facing * 11,
      y: p.y - 9,
      vx: p.facing * CUP_SPEED,
      vy: 0,
      age: 0,
    });
    pending.push({ type: "sfx", kind: "beanShot" });
  }

  /**
   * move: -1 | 0 | 1, jumps / attacks / specials: monotonic edge counters so lost packets never drop or duplicate taps.
   */
  function input({ customerId, move, jumps, attacks, specials } = {}) {
    if (phase !== "racing") return;
    const p = players.find((x) => x.id === customerId);
    if (!p || p.out) return;
    const t = now();
    if (move === -1 || move === 0 || move === 1) {
      if (move !== p.move) p.inputCount += 1;
      p.move = move;
      if (move !== 0 && p.stunT === 0) p.facing = move;
      p.lastInputAt = t;
    }
    if (Number.isInteger(jumps) && jumps > p.jumps) {
      p.jumps = jumps;
      p.inputCount += 1;
      if (!watching() || (mirror && p.id === selfId)) doJump(p);
    }
    if (Number.isInteger(attacks) && attacks > p.attacks) {
      p.attacks = attacks;
      p.inputCount += 1;
      if (!watching()) doAttack(p, t);
    }
    if (Number.isInteger(specials) && specials > p.specials) {
      p.specials = specials;
      p.inputCount += 1;
      if (!watching()) doSpecial(p, t);
    }
  }

  function stepFighter(p, dt) {
    if (p.out) return;
    if (p.invulnT > 0) p.invulnT = Math.max(0, p.invulnT - dt);
    if (p.stunT > 0) p.stunT = Math.max(0, p.stunT - dt);
    if (p.atkCd > 0) p.atkCd = Math.max(0, p.atkCd - dt);
    if (p.specCd > 0) p.specCd = Math.max(0, p.specCd - dt);
    if (p.actT > 0) {
      p.actT = Math.max(0, p.actT - dt);
      if (p.actT === 0) p.act = SMASH_ACT.none;
    }

    if (p.stunT === 0) {
      if (p.move !== 0) {
        p.facing = p.move;
        const accel = p.grounded ? GROUND_ACCEL : AIR_ACCEL;
        p.vx += p.move * accel * dt;
        const cap = RUN_SPEED;
        if (Math.abs(p.vx) > cap && Math.sign(p.vx) === p.move) {
          p.vx = Math.sign(p.vx) * Math.max(cap, Math.abs(p.vx) - AIR_DRAG * 2 * dt);
        } else {
          p.vx = clamp(p.vx, -cap, cap);
        }
      } else {
        const drag = p.grounded ? GROUND_DRAG : AIR_DRAG;
        if (Math.abs(p.vx) <= drag * dt) p.vx = 0;
        else p.vx -= Math.sign(p.vx) * drag * dt;
      }
    } else {
      // Air resistance on high-speed knockback launch
      p.vx *= Math.exp(-1.1 * dt);
    }

    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.grounded = false;

    // Platform collisions (top landing + solid sides/underside)
    for (const plat of stage.platforms) {
      const withinX = p.x + CAT_HW > plat.x && p.x - CAT_HW < plat.x + plat.w;
      if (withinX && p.vy >= 0 && prevY <= plat.y + 3 && p.y >= plat.y) {
        p.y = plat.y;
        p.vy = 0;
        p.grounded = true;
        p.jumpsLeft = 2;
        p.usedUpB = false;
      } else if (plat.solid && p.y > plat.y + 2 && p.y - CAT_H < plat.y + plat.h) {
        if (p.x + CAT_HW > plat.x && p.x < plat.x + plat.w / 2 && p.vx > 0) {
          p.x = plat.x - CAT_HW;
          p.vx = 0;
        } else if (p.x - CAT_HW < plat.x + plat.w && p.x > plat.x + plat.w / 2 && p.vx < 0) {
          p.x = plat.x + plat.w + CAT_HW;
          p.vx = 0;
        }
      }
    }
  }

  function handleKO(p, t) {
    koFx = {
      x: clamp(r1(p.x), 8, SMASH_VIEW.w - 8),
      y: clamp(r1(p.y), 14, SMASH_VIEW.h - 14),
      lane: p.lane,
      t: 0.65,
    };
    shake = 0.3;
    pending.push({ type: "sfx", kind: "catDizzy" });
    if (p.lastHitBy >= 0 && p.lastHitBy !== p.lane && t - p.lastHitAt <= 6_500) {
      const killer = players[p.lastHitBy];
      if (killer) {
        killer.kos += 1;
        killer.score = killer.kos;
      }
    }
    p.stocks = Math.max(0, p.stocks - 1);
    if (p.stocks <= 0) {
      p.out = true;
      p.outAt = ++outOrder;
      banner = { text: `${p.name} KO'd!`, left: 1.6 };
      return;
    }
    // Respawn on top saucer
    p.x = SMASH_VIEW.w / 2 + (p.lane - 1.5) * 14;
    p.y = 40;
    p.vx = 0;
    p.vy = 0;
    p.dmg = 0;
    p.stunT = 0;
    p.invulnT = INVULN_S;
    p.jumpsLeft = 2;
    p.usedUpB = false;
    p.lastHitBy = -1;
    p.item = SMASH_ITEM.none;
  }

  function rankPlayers(lastId = null) {
    const ordered = [...players].sort((a, b) =>
      Number(a.id === lastId) - Number(b.id === lastId) ||
      Number(a.out) - Number(b.out) ||
      b.stocks - a.stocks ||
      b.outAt - a.outAt ||
      (a.out ? 0 : a.dmg - b.dmg) ||
      b.kos - a.kos ||
      a.lane - b.lane,
    );
    ordered.forEach((p, i) => { p.rank = i + 1; });
    return ordered;
  }

  const leaderIsClear = () => {
    const [a, b] = rankPlayers();
    return !b || a.stocks !== b.stocks || a.dmg !== b.dmg || a.kos !== b.kos;
  };

  function finalize(t, ordered) {
    const winner = ordered[0];
    const elapsed = clamp(Math.round(t - startedAt), 5_000, 120_000);
    lastWinner = winner ? { id: winner.id, name: winner.name, look: winner.look, isBot: winner.isBot, score: winner.kos } : null;
    shots = [];
    enter("podium", SMASH_PODIUM_MS, t);
    const payload = {
      raceId,
      game: "smash",
      mode,
      startedAt: new Date(t - elapsed).toISOString(),
      endedAt: new Date(t).toISOString(),
      totalRacers: players.length,
      winnerName: winner?.name ?? "Cat",
      winnerTimeMs: elapsed,
      winnerCustomerId: winner?.id ?? null,
      entries: ordered.map((p) => ({
        customerId: p.id,
        rank: p.rank,
        finishTimeMs: Math.min(60_000, elapsed),
        tapCount: Math.min(300, Math.max(10, p.inputCount || 10)),
        usedBoost: false,
      })),
    };
    return { payload: humansOnly(payload, players), winner: lastWinner };
  }

  function finishMatch(t, events, lastId = null) {
    events.push({ type: "raceFinished", ...finalize(t, rankPlayers(lastId)) });
  }

  function glide(dt) {
    const ease = Math.min(1, dt * 16);
    sparks = sparks.filter((s) => (s.t -= dt) > 0);
    if (koFx) { koFx.t -= dt; if (koFx.t <= 0) koFx = null; }
    if (shake > 0) shake = Math.max(0, shake - dt);
    for (const s of shots) {
      if (s.kind === 2) s.vy += GRAVITY * 0.85 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.age += dt;
    }
    for (const p of players) {
      if (p.out) continue;
      if (mirror && p.id === selfId) {
        stepFighter(p, dt);
        continue;
      }
      p.x += (p.tx - p.x) * ease;
      p.y += (p.ty - p.y) * ease;
      if (p.actT > 0) {
        p.actT = Math.max(0, p.actT - dt);
        if (p.actT === 0) p.act = SMASH_ACT.none;
      }
    }
  }

  function simulate(t, dt, events) {
    if (banner) { banner.left -= dt; if (banner.left <= 0) banner = null; }
    sparks = sparks.filter((s) => (s.t -= dt) > 0);
    if (koFx) { koFx.t -= dt; if (koFx.t <= 0) koFx = null; }
    if (shake > 0) shake = Math.max(0, shake - dt);

    if (hitstop > 0) {
      if (dt <= hitstop) {
        hitstop -= dt;
        return;
      }
      dt -= hitstop;
      hitstop = 0;
    }

    if (t >= phaseEndsAt) {
      if (overtime || leaderIsClear()) { finishMatch(t, events); return; }
      overtime = true;
      phaseEndsAt = t + SMASH_OVERTIME_MS;
      banner = { text: "Sudden Death!", left: 2.0 };
      for (const p of alive()) p.dmg = Math.max(p.dmg, 150);
    }

    // Spawn stage items on platforms
    nextItemIn -= dt;
    if (nextItemIn <= 0) {
      nextItemIn = ITEM_EVERY_S;
      if (items.length < 2) {
        const plat = stage.platforms[Math.floor(rand() * stage.platforms.length)];
        const ix = plat.x + 12 + rand() * Math.max(4, plat.w - 24);
        const roll = rand();
        const kind = roll < 0.36 ? SMASH_ITEM.bomb : roll < 0.72 ? SMASH_ITEM.hammer : SMASH_ITEM.heal;
        items.push({ id: nextEntityId++, x: r1(ix), y: plat.y - 7, kind });
      }
    }

    // Step fighters + check blast zones + item pickups
    for (const p of players) {
      if (p.out) continue;
      if (p.move !== 0 && t - p.lastInputAt > INPUT_STALE_MS) p.move = 0;
      stepFighter(p, dt);

      // Item pickups
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        if (Math.hypot(p.x - it.x, (p.y - 8) - it.y) > 13) continue;
        if (it.kind === SMASH_ITEM.heal) {
          p.dmg = Math.max(0, p.dmg - 35);
          sparks.push({ x: r1(p.x), y: r1(p.y - 10), t: 0.3, big: false });
          pending.push({ type: "sfx", kind: "catchGood" });
          items.splice(i, 1);
          break;
        } else if (p.item === SMASH_ITEM.none) {
          p.item = it.kind;
          pending.push({ type: "sfx", kind: "catchGood" });
          items.splice(i, 1);
          break;
        }
      }

      // Blast zone KO check
      if (p.x < BLAST.left || p.x > BLAST.right || p.y < BLAST.top || p.y > BLAST.bottom) {
        handleKO(p, t);
      }
    }

    // Step projectiles (Hot Espresso Cups & Croissant Bombs)
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.age += dt;
      if (s.kind === 2) s.vy += GRAVITY * 0.85 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      let boom = s.age > 2.4 || s.x < -15 || s.x > SMASH_VIEW.w + 15 || s.y > SMASH_VIEW.h + 20;
      const attacker = players[s.lane];

      // Bomb explodes on solid platforms too
      if (!boom && s.kind === 2) {
        for (const plat of stage.platforms) {
          if (s.x >= plat.x && s.x <= plat.x + plat.w && s.y >= plat.y && s.y <= plat.y + plat.h + 4) {
            boom = true;
            break;
          }
        }
      }

      if (!boom && attacker) {
        for (const o of players) {
          if (o.out || o.lane === s.lane) continue;
          if (Math.hypot(o.x - s.x, (o.y - 8) - s.y) < 12) {
            if (s.kind === 1) {
              applyHit(attacker, o, { dmg: 12, baseKB: 64, kbScale: 92, angle: -0.42, dir: Math.sign(s.vx) || 1 }, t);
            }
            boom = true;
            break;
          }
        }
      }

      if (boom) {
        if (s.kind === 2 && attacker) {
          sparks.push({ x: r1(s.x), y: r1(s.y), t: 0.35, big: true });
          for (const o of players) {
            if (o.out || o.lane === s.lane) continue;
            if (Math.hypot(o.x - s.x, (o.y - 8) - s.y) < 34) {
              applyHit(attacker, o, { dmg: 26, baseKB: 122, kbScale: 152, angle: -0.65, dir: o.x >= s.x ? 1 : -1, big: true }, t);
            }
          }
        }
        shots.splice(i, 1);
      }
    }

    rankPlayers();
    if (alive().length <= 1) {
      finishMatch(t, events);
    }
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
      if (t >= phaseEndsAt) { startedAt = t; enter("racing", SMASH_MATCH_MS, t); events.push({ type: "raceStarted", raceId }); }
      return events;
    }
    if (phase === "racing") {
      const dt = Math.max(0, Math.min(0.08, dtMs / 1000));
      if (mirror) glide(dt);
      else if (lastHostFrameAt > 0) {
        if (t - lastHostFrameAt > SMASH_HOST_LOST_MS) finishMatch(t, events, hostCustomerId ?? players[0]?.id);
        else glide(dt);
      } else simulate(t, dt, events);
      return events;
    }
    if (phase === "podium" && t >= phaseEndsAt) { reset(); events.push({ type: "idle" }); }
    return events;
  }

  function applyHostFrame(frame) {
    if (!frame || (phase !== "racing" && phase !== "countdown")) return { finished: false };
    if (!mirror && frame.raceId !== raceId) return { finished: false };
    const t = now();
    lastHostFrameAt = t;
    if (phase === "countdown" && frame.phase === "racing") { startedAt = t; enter("racing", SMASH_MATCH_MS, t); }
    if (isNum(frame.remainingMs) && frame.remainingMs >= 0 && frame.phase === phase) phaseEndsAt = t + frame.remainingMs;

    const sm = frame.smash;
    if (sm && typeof sm === "object") {
      if (Number.isInteger(sm.stage) && sm.stage !== stageId) setStage(sm.stage);
      if (isNum(sm.shake)) shake = clamp(sm.shake, 0, 0.5);
      if (Array.isArray(sm.shots)) {
        const known = new Set(shots.map((s) => s.id));
        shots = sm.shots
          .filter((r) => Array.isArray(r) && r.length >= 7 && r.slice(0, 7).every(isNum))
          .slice(0, 16)
          .map(([id, kind, lane, x, y, vx, vy]) => ({ id, kind, lane, x, y, vx: clamp(vx, -250, 250), vy: clamp(vy, -250, 250), age: 0 }));
        if (shots.some((s) => !known.has(s.id))) pending.push({ type: "sfx", kind: "beanShot" });
      }
      if (Array.isArray(sm.items)) {
        items = sm.items
          .filter((r) => Array.isArray(r) && r.length >= 4 && r.slice(0, 4).every(isNum))
          .slice(0, 4)
          .map(([id, x, y, kind]) => ({ id, x, y, kind }));
      }
      if (Array.isArray(sm.sparks)) {
        sparks = sm.sparks
          .filter((r) => Array.isArray(r) && r.length >= 4 && r.slice(0, 4).every(isNum))
          .slice(0, 12)
          .map(([x, y, st, big]) => ({ x, y, t: clamp(st, 0, 0.6), big: big === 1 }));
      }
      if (Array.isArray(sm.ko) && sm.ko.length >= 4 && sm.ko.slice(0, 4).every(isNum)) {
        const [kx, ky, klane, kt] = sm.ko;
        if (!koFx) pending.push({ type: "sfx", kind: "catDizzy" });
        koFx = { x: kx, y: ky, lane: klane, t: clamp(kt, 0, 1) };
      } else {
        koFx = null;
      }
      if (Array.isArray(sm.cats)) {
        sm.cats.forEach((row, i) => {
          const p = players[i];
          if (!p || !Array.isArray(row) || row.length < 9) return;
          const [dmg, stocks, facing, grounded, act, actT, invulnT, stunT, item] = row;
          if (isNum(dmg)) p.dmg = clamp(Math.round(dmg), 0, 300);
          if (Number.isInteger(stocks)) p.stocks = clamp(stocks, 0, SMASH_STOCKS);
          if (facing === -1 || facing === 1) p.facing = facing;
          p.grounded = grounded === 1;
          if (Number.isInteger(act)) p.act = act;
          if (isNum(actT)) p.actT = clamp(actT, 0, 1);
          if (isNum(invulnT)) p.invulnT = clamp(invulnT, 0, 3);
          if (isNum(stunT)) p.stunT = clamp(stunT, 0, 2);
          if (Number.isInteger(item) && SMASH_ITEM_NAMES[item] !== undefined) p.item = item;
        });
      }
      banner = typeof sm.banner === "string" && sm.banner ? { text: sm.banner.slice(0, 40), left: 0.5 } : null;
    }

    for (const fr of Array.isArray(frame.racers) ? frame.racers : []) {
      const p = players.find((x) => x.id === fr.id);
      if (!p) continue;
      if (isNum(fr.score)) { p.score = fr.score; p.kos = fr.score; }
      if (isNum(fr.rank)) p.rank = fr.rank;
      if (typeof fr.out === "boolean") p.out = fr.out;
      if (!isNum(fr.x) || !isNum(fr.y)) continue;
      p.tx = fr.x;
      p.ty = fr.y;
      const own = mirror && p.id === selfId && !p.out;
      const gap = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (gap > 26 || p.stunT > 0) { p.x = p.tx; p.y = p.ty; }
      else if (own) {
        p.x += (p.tx - p.x) * 0.2;
        p.y += (p.ty - p.y) * 0.2;
      }
    }

    if (!mirror && frame.phase === "podium" && phase === "racing") {
      return { finished: true, ...finalize(t, [...players].sort((x, y) => x.rank - y.rank)) };
    }
    return { finished: false };
  }

  function resume(state) {
    if (phase !== "countdown" || !state) return;
    const t = now();
    const left = isNum(state.remainingMs) ? clamp(state.remainingMs, 1_000, SMASH_MATCH_MS) : SMASH_MATCH_MS;
    startedAt = t - (SMASH_MATCH_MS - left);
    enter("racing", left, t);
  }

  function reset() {
    phase = "idle"; mode = "duel"; raceId = null; roomCode = null; hostCustomerId = null;
    phaseEndsAt = 0; autoStart = false; overtime = false; startedAt = 0; lastHostFrameAt = 0;
    players = []; shots = []; items = []; sparks = []; koFx = null; hitstop = 0; shake = 0; pending = []; banner = null;
  }

  function snapshot() {
    const t = now();
    return {
      phase, mode, maxPlayers: maxPlayers(), raceId, roomCode, hostId: hostCustomerId, autoStart,
      remainingMs: phaseEndsAt > 0 ? Math.max(0, phaseEndsAt - t) : 0,
      winner: lastWinner,
      smash: {
        stage: stageId,
        stageName: stage.name,
        overtime,
        shake: r1(shake),
        shots: shots.map((s) => [s.id, s.kind, s.lane, r1(s.x), r1(s.y), r1(s.vx), r1(s.vy)]),
        items: items.map((it) => [it.id, it.x, it.y, it.kind]),
        sparks: sparks.map((s) => [s.x, s.y, r1(s.t), Number(s.big)]),
        ko: koFx ? [koFx.x, koFx.y, koFx.lane, r1(koFx.t)] : null,
        cats: players.map((p) => [p.dmg, p.stocks, p.facing, Number(p.grounded), p.act, r1(p.actT), r1(p.invulnT), r1(p.stunT), p.item]),
        banner: banner?.text ?? null,
      },
      racers: players.map((p) => ({
        id: p.id, name: p.name, look: p.look, isBot: p.isBot, lane: p.lane,
        x: r1(p.x), y: r1(p.y),
        facing: p.facing,
        out: p.out,
        progress: p.dmg, // % damage carried cleanly in progress for HUD/standings
        score: p.kos, // KOs
        hits: p.stocks, // remaining stocks carried in hits
        rank: p.rank,
        boosted: p.item !== SMASH_ITEM.none,
        usedBoost: false,
        finishedMs: null,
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
      if (res.ok && phase === "lobby") startCountdownNow(now());
      return res;
    },
    input, applyHostFrame, resume, tick, snapshot, reset,
  };
}

/** Smart platform-fighter AI: recovers with jumps + Up-B when off-stage, hunts foes or items, and attacks/fires specials. */
export function smashBotInput(snap, id, memo, rand = Math.random) {
  const me = snap.racers.find((r) => r.id === id);
  if (!me || me.out || !snap.smash) {
    return { customerId: id, move: 0, jumps: memo.jumps ?? 0, attacks: memo.attacks ?? 0, specials: memo.specials ?? 0 };
  }
  const stage = smashStageOf(snap.smash.stage);
  const row = snap.smash.cats?.[me.lane] ?? [];
  const grounded = row[3] === 1;
  const item = row[8] ?? 0;

  let jumps = memo.jumps ?? 0;
  let attacks = memo.attacks ?? 0;
  let specials = memo.specials ?? 0;

  // 1) Priority #1: off-stage recovery back toward center!
  const overSolid = stage.platforms.some((pl) => me.x >= pl.x + 6 && me.x <= pl.x + pl.w - 6 && me.y <= pl.y + 8);
  if (!overSolid) {
    const move = me.x < SMASH_VIEW.w / 2 ? 1 : -1;
    if (!grounded && me.y > 120) {
      if (me.y > 144) specials += 1; // Up-B recovery!
      else jumps += 1;
    } else if (!grounded && me.y > 95 && rand() < 0.35) {
      jumps += 1;
    }
    memo.jumps = jumps; memo.attacks = attacks; memo.specials = specials;
    return { customerId: id, move, jumps, attacks, specials };
  }

  // 2) Pick target: nearby stage item if empty-handed, else nearest rival
  const foe = snap.racers
    .filter((r) => r.id !== id && !r.out)
    .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
  if (!foe) return { customerId: id, move: 0, jumps, attacks, specials };

  const pickup = (item === 0 ? snap.smash.items ?? [] : [])
    .map(([, x, y]) => ({ x, y, d: Math.hypot(x - me.x, y - me.y) }))
    .filter((it) => it.d < 65)
    .sort((a, b) => a.d - b.d)[0];

  const target = pickup ?? foe;
  const dx = target.x - me.x;
  const dy = target.y - me.y;
  const dist = Math.hypot(foe.x - me.x, foe.y - me.y);

  const move = Math.abs(dx) < 8 ? 0 : Math.sign(dx);

  // Jump up toward elevated platform/foe
  if (dy < -18 && rand() < 0.35) jumps += 1;
  // Use Croissant Bomb if carrying one
  if (item === SMASH_ITEM.bomb && dist < 120 && Math.abs(foe.y - me.y) < 35 && Math.sign(foe.x - me.x) === (me.facing ?? 1)) {
    specials += 1;
  } else if (dist < 26 && Math.abs(foe.y - me.y) < 20) {
    // Close combat!
    if (rand() < 0.72) attacks += 1;
  } else if (grounded && dist > 45 && dist < 135 && Math.abs(foe.y - me.y) < 16 && Math.sign(foe.x - me.x) === (me.facing ?? 1) && rand() < 0.16) {
    // Grounded Espresso Cup projectile
    specials += 1;
  }

  memo.jumps = jumps;
  memo.attacks = attacks;
  memo.specials = specials;
  return { customerId: id, move, jumps, attacks, specials };
}
