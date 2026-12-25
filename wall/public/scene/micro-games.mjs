// Kennko one-button games: one button per cat. Every game takes two cats; those marked `party` take up to four.
// Every game is { id, title, how, init, step, bot }. Its state is plain JSON, so one phone can referee and send it on.
// grows: lists of trails, where each trail gets longer as the round goes on.
// lists: the numbers each item holds, for lists that start a round empty ("o" is the lane that owns it).
// steers: the button also says which way: 0 right, 1 down, 2 left, 3 up. Its bot() returns that way, or -1 for no press.
// step() returns the lane that scored, "draw", or null. init() also gets the state of the round before, if there was one. Zero DOM/network dependencies.
import { WHY_TEXT, pickleball } from "./pickleball.mjs";
import { PACE_PX, TOP_PACE, TRACKS, trackOf } from "./tracks.mjs";

export const MICRO_POINTS_TO_WIN = 5;
export const MICRO_PARTY_MAX = 4;
/** Rounds with 3 or 4 cats keep someone waiting, so those matches are shorter; so are games with long rounds. */
const LONG_ROUNDS = ["planes", "football", "zoomies"];
export const pointsToWin = (id, cats) => (id === "pickleball" ? 5 : id === "planes" && cats > 2 ? 2 : cats > 2 || LONG_ROUNDS.includes(id) ? 3 : MICRO_POINTS_TO_WIN);
export const MICRO_PAUSE_S = 1.2;
export const MICRO_LIMIT_S = 100;
export const MICRO_OVERTIME_S = 14;

const TAU = Math.PI * 2;
const other = (i) => 1 - i;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const side = (i) => (i === 0 ? 1 : -1); // the way each cat faces
const bothLost = (a, b) => (a && b ? "draw" : a ? 1 : b ? 0 : null);
const seats = (n, make) => Array.from({ length: n }, (_, i) => make(i));
/** Last cat standing: null while two or more are in, the lane of the last one, or "draw" when the last ones went together. */
const lastIn = (out) => {
  const left = out.flatMap((gone, i) => (gone ? [] : [i]));
  return left.length > 1 ? null : left.length === 1 ? left[0] : "draw";
};
/** Starting places dealt afresh every round, so no seat is luckier than another. Always takes three random numbers. */
const deal = (rand) => {
  const d = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
};
const nearestFoe = (s, i, gap) => s.p.map((p, k) => ({ p, k })).filter(({ k }) => k !== i && !s.out[k]).sort((a, b) => gap(a.p) - gap(b.p))[0]?.p;

const WIDE = { w: 360, h: 190 };
/** The picture each game needs. More cats, or slow planes that have to dodge, get more room. All share one shape. */
export function microView(id, cats = 2) {
  if (id === "planes") return cats > 2 ? { w: 432, h: 228 } : WIDE;
  if (id === "zoomies") return WIDE;
  return cats > 2 && (id === "sumo" || id === "longcats") ? WIDE : { w: 288, h: 152 };
}

/** Bean Shootout: cats pace up and down; tap to shoot past the drifting coffee sacks. One bean each in the air at a time. */
const BEAN_SPEED = 115;
const shootout = {
  id: "shootout", title: "Bean Shootout", how: "One bean at a time. Tap to shoot past the sacks.",
  lists: { beans: ["o", "x", "y"] },
  init: (rand) => {
    // Who starts at the top, and which way the sacks drift, is dealt every round: either one alone favours a side.
    const top = rand() < 0.5 ? 0 : 1;
    const drift = rand() < 0.5 ? 1 : -1;
    return {
      y: [0, 1].map((i) => (i === top ? 60 : 116)), v: [0, 1].map((i) => (i === top ? 44 : -44)), cool: [0, 0], beans: [],
      sacks: [116, 144, 172].map((x, k) => ({ x, y: 50 + rand() * 80, v: (k % 2 ? -drift : drift) * (16 + rand() * 14), hp: 2 })),
    };
  },
  step(s, dt, inp) {
    for (const i of [0, 1]) {
      s.y[i] += s.v[i] * dt;
      if (s.y[i] < 44 || s.y[i] > 136) { s.y[i] = clamp(s.y[i], 44, 136); s.v[i] = -s.v[i]; }
      s.cool[i] = Math.max(0, s.cool[i] - dt);
      if (inp[i].pressed && s.cool[i] === 0 && !s.beans.some((b) => b.o === i)) { s.cool[i] = 0.25; s.beans.push({ o: i, x: i ? 250 : 38, y: s.y[i] }); }
    }
    for (const k of s.sacks) { k.y += k.v * dt; if (k.y < 42 || k.y > 138) { k.y = clamp(k.y, 42, 138); k.v = -k.v; } }
    const hit = [false, false];
    s.beans = s.beans.filter((b) => {
      b.x += side(b.o) * BEAN_SPEED * dt;
      const sack = s.sacks.find((k) => k.hp > 0 && Math.abs(k.x - b.x) < 9 && Math.abs(k.y - b.y) < 11);
      if (sack) { sack.hp -= 1; return false; }
      const t = other(b.o);
      if (Math.abs((t ? 264 : 24) - b.x) < 8 && Math.abs(s.y[t] - b.y) < 9) { hit[t] = true; return false; }
      return b.x > 0 && b.x < 288;
    });
    return bothLost(hit[0], hit[1]);
  },
  bot: (s, i, rand) => rand() < (Math.abs(s.y[0] - s.y[1]) < 26 ? 0.12 : 0.012),
};

/** Croissant Toss: tap to jump off a floating platform, tap again in the air to throw. */
const toss = {
  id: "toss", title: "Croissant Toss", how: "Tap to jump. Tap again in the air to throw.",
  lists: { shots: ["o", "x", "y", "vy"] },
  init: (rand) => ({ t: 0, ph: [rand() * TAU, rand() * TAU], y: [128, 128], vy: [0, 0], air: [false, false], thrown: [false, false], shots: [] }),
  floor: (s, i) => 126 + Math.sin(s.t * 1.7 + s.ph[i]) * 14,
  step(s, dt, inp) {
    s.t += dt;
    for (const i of [0, 1]) {
      const floor = toss.floor(s, i);
      if (inp[i].pressed) {
        if (!s.air[i]) { s.air[i] = true; s.thrown[i] = false; s.vy[i] = -178; }
        else if (!s.thrown[i]) { s.thrown[i] = true; s.shots.push({ o: i, x: i ? 230 : 58, y: s.y[i] - 9, vy: -26 }); }
      }
      if (s.air[i]) {
        s.vy[i] += 330 * dt;
        s.y[i] += s.vy[i] * dt;
        if (s.vy[i] > 0 && s.y[i] >= floor) s.air[i] = false;
      }
      if (!s.air[i]) s.y[i] = floor;
    }
    const hit = [false, false];
    s.shots = s.shots.filter((b) => {
      b.x += side(b.o) * 135 * dt;
      b.vy += 45 * dt;
      b.y += b.vy * dt;
      const t = other(b.o);
      if (Math.abs((t ? 244 : 44) - b.x) < 9 && Math.abs(s.y[t] - 8 - b.y) < 10) { hit[t] = true; return false; }
      return b.x > -8 && b.x < 296 && b.y < 156;
    });
    return bothLost(hit[0], hit[1]);
  },
  bot: (s, i, rand) => {
    const danger = s.shots.some((b) => b.o !== i && Math.abs(b.x - (i ? 244 : 44)) < 55);
    return rand() < (!s.air[i] ? (danger ? 0.12 : 0.025) : s.thrown[i] ? 0 : 0.09);
  },
};

/**
 * Paper Planes: every plane spins while it floats; tap to dash the way it points. Planes push each other when they bump. Nobody can shoot until they fly into a bubble.
 * Each bubble holds one item: three shots, a paper ball that rolls on from where the bubble was, or a ring of shots.
 */
export const PLANE_TUNING = { dash: 88, spin: 2.2, shot: 58, shotLasts: 5, ball: 42, bump: 1.1, bubbleEvery: 5 };
export const BUBBLES_MAX = 3;
export const ITEM = { shots: 0, ball: 1, ring: 2 };
export const BALL_ARMS_S = 1.2; // the thrower is safe from its own ball for this long
const RING_SHOTS = 10;
const DRIFTING = 22; // slower than this, a plane has stopped dashing and spins again
const SKY_TOP = 28;
const skyOf = (cats) => { const v = microView("planes", cats); return { w: v.w, h: v.h - SKY_TOP }; };
const planes = {
  id: "planes", title: "Paper Planes", how: "Tap to dash where you point. Grab bubbles, bump planes.", party: true,
  lists: { beans: ["o", "x", "y", "a", "l"], bubbles: ["x", "y", "a", "k"], balls: ["o", "x", "y", "a", "l", "t"] },
  init(rand, n = 2) {
    const sky = skyOf(n);
    const d = deal(rand);
    const corners = [[0.15, 0.22, 0], [0.85, 0.78, Math.PI], [0.85, 0.22, Math.PI / 2], [0.15, 0.78, -Math.PI / 2]];
    const start = n === 2
      ? [[0.15, 0.3 + rand() * 0.4, 0], [0.85, 0.3 + rand() * 0.4, Math.PI]]
      : d.map((k) => corners[k]);
    return {
      next: 1, out: seats(n, () => false), beans: [], bubbles: [], balls: [],
      p: seats(n, (i) => ({ x: start[i][0] * sky.w, y: SKY_TOP + start[i][1] * sky.h, a: start[i][2], vx: 0, vy: 0, ammo: 0, c: 0 })),
    };
  },
  /** The shortest way from one spot to another: the sky wraps round at every edge. */
  toward(s, from, to) {
    const sky = skyOf(s.p.length);
    const near = (d, size) => d - size * Math.round(d / size);
    return [near(to.x - from.x, sky.w), near(to.y - from.y, sky.h)];
  },
  step(s, dt, inp, rand) {
    const T = PLANE_TUNING;
    const sky = skyOf(s.p.length);
    const fly = (o, a, v) => {
      o.x = (o.x + Math.cos(a) * v * dt + sky.w) % sky.w;
      o.y = SKY_TOP + ((o.y + Math.sin(a) * v * dt - SKY_TOP + sky.h) % sky.h);
    };
    const gap = (a, b) => Math.hypot(...planes.toward(s, a, b));
    const shoot = (i, p, a) => s.beans.push({ o: i, x: p.x + Math.cos(a) * 11, y: p.y + Math.sin(a) * 11, a, l: T.shotLasts });

    s.next -= dt;
    if (s.next <= 0) {
      s.next = T.bubbleEvery;
      // Always draw the same number of random values, so every screen stays in step.
      const b = { x: rand() * sky.w, y: SKY_TOP + rand() * sky.h, a: rand() * TAU, k: Math.floor(rand() * 3) };
      if (s.bubbles.length < BUBBLES_MAX) s.bubbles.push(b);
    }
    for (const b of s.bubbles) fly(b, b.a, 5);

    s.p.forEach((p, i) => {
      if (s.out[i]) return;
      if (Math.hypot(p.vx, p.vy) < DRIFTING) p.a += T.spin * dt;
      if (inp[i].pressed) { p.vx = Math.cos(p.a) * T.dash; p.vy = Math.sin(p.a) * T.dash; }
      const slow = Math.exp(-1.4 * dt);
      p.vx *= slow; p.vy *= slow;
      fly(p, Math.atan2(p.vy, p.vx), Math.hypot(p.vx, p.vy));
      p.c = Math.max(0, p.c - dt);
      if (p.ammo > 0 && p.c === 0) { p.ammo -= 1; p.c = 0.3; shoot(i, p, p.a); }
      const got = s.bubbles.findIndex((b) => gap(p, b) < 15);
      if (got < 0) return;
      const [b] = s.bubbles.splice(got, 1);
      if (b.k === ITEM.shots) { p.ammo = 3; p.c = 0.15; }
      else if (b.k === ITEM.ball) s.balls.push({ o: i, x: b.x, y: b.y, a: p.vx || p.vy ? Math.atan2(p.vy, p.vx) : p.a, l: 8, t: 0 });
      else for (let k = 0; k < RING_SHOTS; k++) shoot(i, p, p.a + (k * TAU) / RING_SHOTS);
    });

    // Bumping: the faster plane hands its speed over, and neither can sit on top of the other.
    s.p.forEach((a, i) => s.p.forEach((b, k) => {
      if (k <= i || s.out[i] || s.out[k]) return;
      const [dx, dy] = planes.toward(s, a, b);
      const d = Math.hypot(dx, dy) || 1;
      if (d >= 19) return;
      const [nx, ny] = [dx / d, dy / d];
      const over = (19 - d) / 2 / dt;
      fly(a, Math.atan2(-ny, -nx), over);
      fly(b, Math.atan2(ny, nx), over);
      const push = Math.max(0, (a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * T.bump;
      a.vx -= nx * push; a.vy -= ny * push; b.vx += nx * push; b.vy += ny * push;
    }));

    const hit = seats(s.p.length, () => false);
    s.beans = s.beans.filter((b) => {
      fly(b, b.a, T.shot);
      b.l -= dt;
      const t = s.p.findIndex((p, i) => i !== b.o && !s.out[i] && gap(p, b) < 9);
      if (t >= 0) hit[t] = true;
      return t < 0 && b.l > 0;
    });
    // An asteroid stays until the round ends. Its l never runs down: walls not updated yet still ask for the number.
    for (const b of s.balls) {
      fly(b, b.a, T.ball);
      b.t += dt;
      s.p.forEach((p, i) => { if (!s.out[i] && (i !== b.o || b.t > BALL_ARMS_S) && gap(p, b) < 16) hit[i] = true; });
    }
    if (!hit.some(Boolean)) return null;
    hit.forEach((h, i) => { if (h) s.out[i] = true; });
    return lastIn(s.out);
  },
  bot(s, i, rand) {
    const me = s.p[i];
    const gap = (o) => Math.hypot(...planes.toward(s, me, o));
    const points = (dx, dy, tight) => Math.cos(Math.atan2(dy, dx) - me.a) > tight;
    const threat = [...s.balls.filter((b) => b.o !== i || b.t > 0.8), ...s.beans.filter((b) => b.o !== i)].find((b) => gap(b) < 38);
    if (threat) { const [dx, dy] = planes.toward(s, threat, me); return points(dx, dy, 0.3) && rand() < 0.3; }
    if (Math.hypot(me.vx, me.vy) > 55) return false;
    const foe = nearestFoe(s, i, gap);
    const goal = [...s.bubbles].sort((a, b) => gap(a) - gap(b))[0] ?? (foe && gap(foe) > 90 ? foe : null);
    if (!goal) return false;
    const [dx, dy] = planes.toward(s, me, goal);
    return points(dx, dy, 0.95) && rand() < 0.3;
  },
};

/** Cup Football: cats spin on the spot; tap to dash the way they point and knock the ball in. */
const football = {
  id: "football", title: "Cat Football", how: "Your cat spins. Tap to dash that way.",
  init: (rand) => ({
    p: [{ x: 70, y: 88, vx: 0, vy: 0, a: 0 }, { x: 218, y: 88, vx: 0, vy: 0, a: Math.PI }],
    b: { x: 144, y: 88, vx: 0, vy: (rand() - 0.5) * 30 },
    stuck: 0,
  }),
  step(s, dt, inp) {
    const ball = s.b;
    const move = (o, r, drag) => {
      o.x += o.vx * dt; o.y += o.vy * dt;
      const k = Math.exp(-drag * dt); o.vx *= k; o.vy *= k;
      if (o.y < 32 + r) { o.y = 32 + r; o.vy = Math.abs(o.vy) * 0.8; }
      if (o.y > 146 - r) { o.y = 146 - r; o.vy = -Math.abs(o.vy) * 0.8; }
      const inGoal = o === ball && Math.abs(o.y - 89) < 30;
      if (!inGoal && o.x < 14 + r) { o.x = 14 + r; o.vx = Math.abs(o.vx) * 0.8; }
      if (!inGoal && o.x > 274 - r) { o.x = 274 - r; o.vx = -Math.abs(o.vx) * 0.8; }
    };
    s.p.forEach((p, i) => {
      if (Math.hypot(p.vx, p.vy) < 26) p.a += 3.8 * side(i) * dt;
      if (inp[i].pressed) { p.vx = Math.cos(p.a) * 185; p.vy = Math.sin(p.a) * 185; }
      move(p, 8, 2.6);
    });
    move(ball, 5, 1.5);
    for (const p of s.p) {
      const dx = ball.x - p.x;
      const dy = ball.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d >= 13) continue;
      ball.x = p.x + (dx / d) * 13;
      ball.y = p.y + (dy / d) * 13;
      const push = (p.vx - ball.vx) * (dx / d) + (p.vy - ball.vy) * (dy / d);
      if (push > 0) { ball.vx += (dx / d) * push * 1.15; ball.vy += (dy / d) * push * 1.15; }
    }
    // A ball pinned in a corner would stay there for the whole match, so after a while it is dropped in the middle.
    const cornered = Math.abs(ball.x - 144) > 100 && Math.abs(ball.y - 89) > 30;
    s.stuck = cornered ? s.stuck + dt : 0;
    if (s.stuck > 3) { Object.assign(ball, { x: 144, y: 88, vx: 0, vy: ball.y > 89 ? 18 : -18 }); s.stuck = 0; }
    return ball.x < 10 ? 1 : ball.x > 278 ? 0 : null;
  },
  bot(s, i, rand) {
    const p = s.p[i];
    const behind = (s.b.x - p.x) * side(i) > 4;
    const want = Math.atan2(s.b.y - p.y, behind ? s.b.x - p.x : -side(i) * 60);
    return Math.cos(want - p.a) > 0.95 && rand() < 0.35;
  },
};

/** Rocket Cats: two cats each fly their own lane through the same rocks; three or four share one tall sky, side by side. */
export const ROCKET_X = 60;
const rockets = {
  id: "rockets", title: "Rocket Cats", how: "Hold to fly up. Outlast the other cats.", party: true,
  lists: { rocks: ["x", "y", "r", "v"] },
  init: (rand, n = 2) => {
    const d = deal(rand);
    return { t: 0, h: n > 2 ? 124 : 60, y: seats(n, (i) => (n > 2 ? 20 + d[i] * 28 : 30)), v: seats(n, () => 0), out: seats(n, () => false), next: 0.6, rocks: [] };
  },
  step(s, dt, inp, rand) {
    s.t += dt;
    s.next -= dt;
    if (s.next <= 0) {
      s.next = Math.max(0.42, 1 - s.t * 0.05) * (s.h > 60 ? 0.55 : 1);
      s.rocks.push({ x: 300, y: 7 + rand() * (s.h - 14), r: 5 + rand() * 4, v: 95 + Math.min(110, s.t * 9) + rand() * 24 });
    }
    s.rocks = s.rocks.filter((r) => (r.x -= r.v * dt) > -14);
    s.y.forEach((_, i) => {
      if (s.out[i]) return;
      s.v[i] = clamp(s.v[i] + (inp[i].down ? -210 : 170) * dt, -80, 80);
      s.y[i] += s.v[i] * dt;
      if (s.y[i] < 7 || s.y[i] > s.h - 7) { s.y[i] = clamp(s.y[i], 7, s.h - 7); s.v[i] = 0; }
      if (s.rocks.some((r) => Math.hypot(r.x - ROCKET_X, r.y - s.y[i]) < r.r + 6)) s.out[i] = true;
    });
    return lastIn(s.out);
  },
  bot(s, i, rand) {
    const x = ROCKET_X;
    const near = s.rocks.filter((k) => k.x > x - 8 && k.x < x + 90 && (s.h === 60 || Math.abs(k.y - s.y[i]) < 30)).sort((a, b) => a.x - b.x)[0];
    const goal = !near ? s.h / 2 : s.h === 60 ? (near.y > 30 ? near.y - 24 : near.y + 24)
      : near.y > s.y[i] ? (near.y < 34 ? near.y + 24 : near.y - 24) : (near.y > s.h - 34 ? near.y - 24 : near.y + 24);
    return s.y[i] + s.v[i] * 0.16 > goal + (rand() - 0.5) * 16;
  },
};

/** Long Cats: every cat keeps stretching; tap to turn right and make the other one crash. */
export const longGrid = (cats) => (cats > 2 ? { cols: 43, rows: 18 } : { cols: 34, rows: 14 });
const LONG_STARTS = [[4, 4, 0], [38, 13, 2], [38, 4, 1], [4, 13, 3]];
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const longCells = (s) => new Set(s.body.flat().map(([x, y]) => y * 64 + x));
const longFree = (s, cells, x, y) => { const g = longGrid(s.body.length); return x >= 0 && y >= 0 && x < g.cols && y < g.rows && !cells.has(y * 64 + x); };
const longcats = {
  grows: ["body"], id: "longcats", title: "Long Cats", how: "Slide or tap an arrow to turn. Do not bump into anyone.", party: true, steers: true,
  init: (rand, n = 2) => {
    const d = deal(rand);
    const at = n > 2 ? d.map((k) => LONG_STARTS[k]) : [[4, 4, 0], [29, 9, 2]];
    return { c: 0.6, d: seats(n, (i) => at[i][2]), turn: seats(n, () => -1), then: seats(n, () => -1), // the next two turns, -1 for none
      out: seats(n, () => false), body: seats(n, (i) => [[at[i][0], at[i][1]]]) };
  },
  step(s, dt, inp) {
    // Two quick turns, such as up then back the other way, both count.
    inp.forEach(({ pressed, dir }, i) => { if (!pressed || !(dir >= 0)) return; if (s.turn[i] < 0) s.turn[i] = dir; else if (s.turn[i] !== dir) s.then[i] = dir; });
    s.c -= dt;
    if (s.c > 0) return null;
    s.c = 0.11;
    const cells = longCells(s);
    const heads = s.body.map((body, i) => {
      if (s.out[i]) return null;
      while (s.turn[i] >= 0) {
        const way = s.turn[i];
        s.turn[i] = s.then[i]; s.then[i] = -1;
        if (way % 2 !== s.d[i] % 2) { s.d[i] = way; break; } // a cat cannot turn straight back into itself
      }
      const [hx, hy] = body[body.length - 1];
      return [hx + DIRS[s.d[i]][0], hy + DIRS[s.d[i]][1]];
    });
    // Out: into a wall or a body, or two heads into the same square.
    const dead = heads.map((h, i) => h && (!longFree(s, cells, h[0], h[1]) || heads.some((o, k) => o && k !== i && o[0] === h[0] && o[1] === h[1])));
    heads.forEach((h, i) => { if (dead[i]) s.out[i] = true; else if (h) s.body[i].push(h); });
    return lastIn(s.out);
  },
  bot(s, i, rand) {
    if (s.turn[i] >= 0) return -1;
    const cells = longCells(s);
    const [x, y] = s.body[i][s.body[i].length - 1];
    const room = (d) => { let n = 0; while (n < 12 && longFree(s, cells, x + DIRS[d][0] * (n + 1), y + DIRS[d][1] * (n + 1))) n++; return n; };
    const ahead = room(s.d[i]);
    const [best, space] = [1, 3].map((k) => (s.d[i] + k) % 4).map((d) => [d, room(d)]).sort((a, b) => b[1] - a[1] || rand() - 0.5)[0];
    return (ahead < 2 && space > ahead) || (space > ahead && rand() < 0.03) ? best : -1;
  },
};

/** Zoomies Cup: hold to run, let go for the red corners or spin out. Every round is on another track. */
const zoomies = {
  id: "zoomies", title: "Zoomies Cup", how: "Hold to run. Let go in red corners or spin out.", party: true,
  init: (rand, n = 2, last = null) => {
    const start = Math.floor(rand() * TRACKS.length);
    // u counts laps; 0..1 is one time round. The tracks are taken in turn, so none comes back before all have been seen.
    return { map: last ? (last.map + 1) % TRACKS.length : start, u: seats(n, () => 0), v: seats(n, () => 0), slip: seats(n, () => 0), spin: seats(n, () => 0) };
  },
  step(s, dt, inp) {
    const track = trackOf(s.map);
    for (const i of s.u.keys()) {
      if (s.spin[i] > 0) { s.spin[i] = Math.max(0, s.spin[i] - dt); continue; }
      s.v[i] = clamp(s.v[i] + (inp[i].down ? 0.26 : -0.34) * dt, 0, TOP_PACE);
      const over = s.v[i] - track.pace(s.u[i]);
      s.slip[i] = over > 0 ? s.slip[i] + over * dt * 40 : Math.max(0, s.slip[i] - dt * 2);
      if (s.slip[i] > 1) { s.slip[i] = 0; s.v[i] = 0; s.spin[i] = 1; continue; }
      s.u[i] += (s.v[i] * PACE_PX * dt) / track.length;
    }
    const best = Math.max(...s.u);
    if (best < track.laps) return null;
    return s.u.filter((u) => u === best).length > 1 ? "draw" : s.u.indexOf(best);
  },
  bot(s, i, rand) {
    const track = trackOf(s.map);
    const ahead = [0, 0.15, 0.3, 0.45].map((t) => track.pace(s.u[i] + (s.v[i] * PACE_PX * t) / track.length));
    return s.v[i] < Math.min(...ahead) - 0.012 + rand() * 0.05;
  },
};

/** Robo Vac Sumo: vacuums spin until you hold; then they charge. Knock the others off the rug. */
export const rugFor = (cats) => (cats > 2 ? { x: 180, y: 107, r: 74, start: 42, shrink: 3.4, least: 15 } : { x: 144, y: 89, r: 57, start: 32, shrink: 1.8, least: 24 });
const sumo = {
  id: "sumo", title: "Robo Vac Sumo", how: "Hold to charge. Knock them off the rug.", party: true,
  init: (rand, n = 2) => {
    const rug = rugFor(n);
    return {
      p: seats(n, (i) => {
        const at = Math.PI + (i * TAU) / n;
        return { x: rug.x + Math.cos(at) * rug.start, y: rug.y + Math.sin(at) * rug.start, vx: 0, vy: 0, a: rand() * TAU };
      }),
      out: seats(n, () => false),
      hit: { x: 0, y: 0, l: 0 }, r: rug.r, // the rug rolls up as the round goes on, so nobody can hide in the middle
    };
  },
  step(s, dt, inp) {
    const rug = rugFor(s.p.length);
    s.hit.l = Math.max(0, s.hit.l - dt);
    s.r = Math.max(rug.least, s.r - rug.shrink * dt);
    s.p.forEach((p, i) => {
      if (s.out[i]) return;
      if (inp[i].down) { p.vx += Math.cos(p.a) * 250 * dt; p.vy += Math.sin(p.a) * 250 * dt; }
      else p.a += 3.4 * side(i % 2) * dt;
      const k = Math.exp(-1.9 * dt); p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt;
    });
    s.p.forEach((a, i) => s.p.forEach((b, j) => {
      if (j <= i || s.out[i] || s.out[j]) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d >= 20) return;
      const nx = dx / d;
      const ny = dy / d;
      const hit = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      const over = (20 - d) / 2;
      a.x -= nx * over; a.y -= ny * over; b.x += nx * over; b.y += ny * over;
      if (hit > 0) {
        const push = hit + 26;
        a.vx -= nx * push; a.vy -= ny * push; b.vx += nx * push; b.vy += ny * push;
        s.hit = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, l: 0.15 };
      }
    }));
    s.p.forEach((p, i) => { if (Math.hypot(p.x - rug.x, p.y - rug.y) > s.r) s.out[i] = true; });
    return lastIn(s.out);
  },
  bot(s, i) {
    const rug = rugFor(s.p.length);
    const p = s.p[i];
    const f = nearestFoe(s, i, (o) => Math.hypot(o.x - p.x, o.y - p.y)) ?? rug;
    const nextOut = Math.hypot(p.x + p.vx * 0.35 - rug.x, p.y + p.vy * 0.35 - rug.y) > s.r - 8;
    const at = nextOut ? Math.atan2(rug.y - p.y, rug.x - p.x) : Math.atan2(f.y - p.y, f.x - p.x);
    return Math.cos(at - p.a) > 0.93;
  },
};

export const MICRO_GAMES = [shootout, toss, planes, football, rockets, longcats, zoomies, sumo, pickleball];

/** How many cats a game takes at most. */
export const microMax = (id) => (MICRO_GAMES.find((g) => g.id === id)?.party ? MICRO_PARTY_MAX : 2);

/** In a team game with four cats, lanes 0 and 2 play lanes 1 and 3. */
export const isTeamGame = (id, cats) => cats > 2 && Boolean(MICRO_GAMES.find((g) => g.id === id)?.teams);
export const TEAM_NAMES = ["Blue team", "Yellow team"];
/** What to announce after a point, or null. names are the cats' names by lane. */
export function pointText(m, names) {
  if (!(m.pause > 0) || m.point === null) return null;
  if (m.point === "draw") return "No one left, no point!";
  const who = isTeamGame(m.id, names.length) ? TEAM_NAMES[m.point % 2] : names[m.point];
  const why = m.id === "pickleball" ? WHY_TEXT[m.state.why] : "";
  return `${why ? `${why} ` : ""}Point to ${who}!`;
}

/** Runs one match: rounds, the pause after each point, first to pointsToWin(), and a time limit so it always ends. */
export function createMicroMatch(id, rand = Math.random, cats = 2) {
  const game = MICRO_GAMES.find((g) => g.id === id);
  if (!game) throw new Error(`Unknown one-button game: ${id}`);
  if (cats < 2 || cats > microMax(id)) throw new Error(`${id} cannot be played by ${cats} cats`);
  if (game.teams && cats === 3) throw new Error(`${id} needs even teams`);
  const together = (a, b) => (isTeamGame(id, cats) ? a % 2 === b % 2 : a === b);
  const goal = pointsToWin(id, cats);
  const was = seats(cats, () => false);
  const m = { id, state: game.init(rand, cats), score: seats(cats, () => 0), pause: 0, point: null, left: MICRO_LIMIT_S, winner: null };
  return {
    game,
    match: m,
    goal,
    /** buttons: for each cat true or false, or { down, dir } in a game that steers. */
    step(dt, buttons) {
      if (m.winner !== null) return m;
      const on = was.map((_, i) => Boolean(buttons[i]?.down ?? buttons[i]));
      const inp = was.map((held, i) => ({ down: on[i], pressed: on[i] && !held, dir: buttons[i]?.dir ?? -1 }));
      on.forEach((x, i) => { was[i] = x; });
      m.left = Math.max(0, m.left - dt);
      if (m.left === 0) m.over = (m.over ?? 0) + dt;
      if (m.pause > 0) {
        m.pause -= dt;
        if (m.pause <= 0) { m.pause = 0; m.point = null; m.state = game.init(rand, cats, m.state); }
        return m;
      }
      const res = game.step(m.state, Math.min(dt, 0.04), inp, rand);
      if (res !== null) {
        if (res !== "draw") m.score.forEach((_, i) => { if (together(i, res)) m.score[i] += 1; });
        m.pause = MICRO_PAUSE_S;
        m.point = res;
      }
      const best = Math.max(...m.score);
      const leaders = m.score.flatMap((n, i) => (n === best ? [i] : []));
      // Level when time runs out: the next point wins, with a final cut-off for idle cats.
      if (best >= goal || (m.left === 0 && leaders.every((i) => together(i, leaders[0])))) m.winner = leaders[0];
      else if ((m.over ?? 0) > MICRO_OVERTIME_S) m.winner = leaders[Math.floor(rand() * leaders.length)];
      return m;
    },
  };
}
