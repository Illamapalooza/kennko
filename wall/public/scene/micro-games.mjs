// Kennko one-button duels: two cats, one button each, first to 5.
// Every game is { id, title, how, init, step, bot }. Its state is plain JSON, so one phone can referee and send it on.
// step() returns the lane that scored (0 or 1), "draw", or null. Zero DOM/network dependencies.
export const MICRO_POINTS_TO_WIN = 5;
export const MICRO_PAUSE_S = 1.2;
export const MICRO_LIMIT_S = 100;
export const MICRO_OVERTIME_S = 14;

const TAU = Math.PI * 2;
const other = (i) => 1 - i;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const side = (i) => (i === 0 ? 1 : -1); // the way each cat faces
const bothLost = (a, b) => (a && b ? "draw" : a ? 1 : b ? 0 : null);

/** Bean Shootout: cats pace up and down; tap to shoot past the drifting coffee sacks. */
const shootout = {
  id: "shootout", title: "Bean Shootout", how: "Tap to shoot. Coffee sacks block beans.",
  init: (rand) => ({
    y: [60, 116], v: [44, -44], cool: [0, 0], beans: [],
    sacks: [116, 144, 172].map((x, k) => ({ x, y: 48 + rand() * 80, v: (k % 2 ? -1 : 1) * (16 + rand() * 14), hp: 2 })),
  }),
  step(s, dt, inp) {
    for (const i of [0, 1]) {
      s.y[i] += s.v[i] * dt;
      if (s.y[i] < 44 || s.y[i] > 136) { s.y[i] = clamp(s.y[i], 44, 136); s.v[i] = -s.v[i]; }
      s.cool[i] = Math.max(0, s.cool[i] - dt);
      if (inp[i].pressed && s.cool[i] === 0) { s.cool[i] = 0.55; s.beans.push({ o: i, x: i ? 250 : 38, y: s.y[i] }); }
    }
    for (const k of s.sacks) { k.y += k.v * dt; if (k.y < 42 || k.y > 138) { k.y = clamp(k.y, 42, 138); k.v = -k.v; } }
    const hit = [false, false];
    s.beans = s.beans.filter((b) => {
      b.x += side(b.o) * 185 * dt;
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

/** Paper Planes: planes never stop and drop beans ahead by themselves; hold to turn. */
const planes = {
  id: "planes", title: "Paper Planes", how: "Hold to turn. Your plane shoots by itself.",
  init: (rand) => ({
    p: [{ x: 40, y: 45 + rand() * 90, a: 0, c: 0.9 }, { x: 248, y: 45 + rand() * 90, a: Math.PI, c: 0.9 }],
    beans: [],
  }),
  step(s, dt, inp) {
    const wrap = (o) => { o.x = (o.x + 288) % 288; o.y = 28 + ((o.y - 28 + 122) % 122); };
    s.p.forEach((p, i) => {
      if (inp[i].down) p.a += 3.3 * dt;
      p.x += Math.cos(p.a) * 58 * dt;
      p.y += Math.sin(p.a) * 58 * dt;
      wrap(p);
      p.c -= dt;
      if (p.c <= 0) { p.c = 0.6; s.beans.push({ o: i, x: p.x + Math.cos(p.a) * 11, y: p.y + Math.sin(p.a) * 11, a: p.a, l: 0.95 }); }
    });
    const hit = [false, false];
    s.beans = s.beans.filter((b) => {
      b.x += Math.cos(b.a) * 165 * dt;
      b.y += Math.sin(b.a) * 165 * dt;
      wrap(b);
      b.l -= dt;
      const t = other(b.o);
      if (Math.hypot(s.p[t].x - b.x, s.p[t].y - b.y) < 11) { hit[t] = true; return false; }
      return b.l > 0;
    });
    return bothLost(hit[0], hit[1]);
  },
  bot(s, i, rand) {
    const me = s.p[i];
    const foe = s.p[other(i)];
    // The sky wraps round, so chase whichever copy of the other plane is nearest.
    const near = (d, size) => d - size * Math.round(d / size);
    const d = Math.atan2(near(foe.y - me.y, 122), near(foe.x - me.x, 288)) - me.a + (rand() - 0.5) * 0.7;
    const off = d - TAU * Math.floor(d / TAU);
    return off > 0.2 && off < TAU - 0.35;
  },
};

/** Cup Football: cats spin on the spot; tap to dash the way they point and knock the ball in. */
const football = {
  id: "football", title: "Cat Football", how: "Your cat spins. Tap to dash that way.",
  init: (rand) => ({
    p: [{ x: 70, y: 88, vx: 0, vy: 0, a: 0 }, { x: 218, y: 88, vx: 0, vy: 0, a: Math.PI }],
    b: { x: 144, y: 88, vx: 0, vy: (rand() - 0.5) * 30 },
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
    move(ball, 5, 0.45);
    for (const p of s.p) {
      const dx = ball.x - p.x;
      const dy = ball.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d >= 13) continue;
      ball.x = p.x + (dx / d) * 13;
      ball.y = p.y + (dy / d) * 13;
      const push = (p.vx - ball.vx) * (dx / d) + (p.vy - ball.vy) * (dy / d);
      if (push > 0) { ball.vx += (dx / d) * push * 1.6; ball.vy += (dy / d) * push * 1.6; }
    }
    return ball.x < 10 ? 1 : ball.x > 278 ? 0 : null;
  },
  bot(s, i, rand) {
    const p = s.p[i];
    const behind = (s.b.x - p.x) * side(i) > 4;
    const want = Math.atan2(s.b.y - p.y, behind ? s.b.x - p.x : -side(i) * 60);
    return Math.cos(want - p.a) > 0.95 && rand() < 0.35;
  },
};

/** Rocket Cats: each cat flies its own lane through the same asteroids; hold for thrust. */
const rockets = {
  id: "rockets", title: "Rocket Cats", how: "Hold to fly up. Outlast the other cat.",
  init: () => ({ t: 0, y: [30, 30], v: [0, 0], next: 0.6, rocks: [] }), // y is 0..60 inside each cat's own lane
  step(s, dt, inp, rand) {
    s.t += dt;
    s.next -= dt;
    if (s.next <= 0) {
      s.next = Math.max(0.42, 1 - s.t * 0.05);
      s.rocks.push({ x: 300, y: 7 + rand() * 46, r: 5 + rand() * 4, v: 95 + Math.min(110, s.t * 9) + rand() * 24 });
    }
    s.rocks = s.rocks.filter((r) => (r.x -= r.v * dt) > -14);
    const dead = [0, 1].map((i) => {
      s.v[i] = clamp(s.v[i] + (inp[i].down ? -210 : 170) * dt, -80, 80);
      s.y[i] += s.v[i] * dt;
      if (s.y[i] < 7 || s.y[i] > 53) { s.y[i] = clamp(s.y[i], 7, 53); s.v[i] = 0; }
      return s.rocks.some((r) => Math.hypot(r.x - 60, r.y - s.y[i]) < r.r + 6);
    });
    return bothLost(dead[0], dead[1]);
  },
  bot(s, i, rand) {
    const r = s.rocks.filter((k) => k.x > 52 && k.x < 150).sort((a, b) => a.x - b.x)[0];
    const goal = !r ? 30 : r.y > 30 ? r.y - 24 : r.y + 24;
    return s.y[i] + s.v[i] * 0.16 > goal + (rand() - 0.5) * 16;
  },
};

/** Treat Snatch: swipe the fish as it drops, but never the cactus. */
const snatch = {
  id: "snatch", title: "Treat Snatch", how: "Tap to grab the fish. Never grab the cactus.", keepsGoing: true,
  init: () => ({ item: null, wait: 0.9, swipe: [0, 0], got: null }),
  step(s, dt, inp, rand) {
    for (const i of [0, 1]) {
      s.swipe[i] = Math.max(0, s.swipe[i] - dt);
      if (inp[i].pressed && s.swipe[i] === 0) s.swipe[i] = 0.62;
    }
    if (s.got && (s.got.l -= dt) <= 0) s.got = null;
    if (!s.item) {
      s.wait -= dt;
      if (s.wait <= 0) s.item = { bad: rand() < 0.3, y: 30, v: 60 + rand() * 110 };
      return null;
    }
    s.item.y += s.item.v * dt;
    // A swipe only grabs during its first moments; the rest is the paw coming back.
    const reach = [0, 1].filter((i) => s.swipe[i] > 0.46 && Math.abs(s.item.y - 112) < 10);
    if (reach.length) {
      const i = reach.length === 2 ? (s.swipe[0] === s.swipe[1] ? Number(rand() < 0.5) : Number(s.swipe[1] < s.swipe[0])) : reach[0];
      const point = s.item.bad ? other(i) : i;
      s.got = { by: i, bad: s.item.bad, l: 0.7 };
      s.item = null;
      s.wait = 0.8 + rand() * 0.9;
      return point;
    }
    if (s.item.y > 142) { s.item = null; s.wait = 0.5 + rand() * 0.9; }
    return null;
  },
  bot: (s, i, rand) => Boolean(s.item) && Math.abs(s.item.y + s.item.v * 0.04 - 112) < 9 && rand() < (s.item.bad ? 0.02 : 0.22),
};

/** Plank Duel: cats shuffle in and out of range; lunge to push the other off, but a miss leaves you open. */
const plank = {
  id: "plank", title: "Plank Duel", how: "Tap to lunge. Push them off, but do not miss.",
  init: (rand) => ({ t: rand() * 6, x: [116, 172], lunge: [0, 0], stun: [0, 0], clash: 0 }),
  step(s, dt, inp) {
    s.t += dt;
    s.clash = Math.max(0, s.clash - dt);
    const fresh = [false, false];
    for (const i of [0, 1]) {
      s.lunge[i] = Math.max(0, s.lunge[i] - dt);
      s.stun[i] = Math.max(0, s.stun[i] - dt);
      if (s.stun[i] === 0 && s.lunge[i] === 0) {
        s.x[i] += side(i) * Math.sin(s.t * (i ? 2.9 : 3.3) + i) * 26 * dt;
        if (inp[i].pressed) { s.lunge[i] = 0.2; fresh[i] = true; }
      }
    }
    const gap = s.x[1] - s.x[0];
    if (gap < 20) { const p = (20 - gap) / 2; s.x[0] -= p; s.x[1] += p; }
    if (gap > 72) { const p = (gap - 72) / 2; s.x[0] += p; s.x[1] -= p; }
    const near = s.x[1] - s.x[0] < 44;
    if ((fresh[0] || fresh[1]) && near && (s.lunge[0] > 0.08 && s.lunge[1] > 0.08)) {
      s.x[0] -= 9; s.x[1] += 9; s.clash = 0.25; s.stun = [0.25, 0.25];
    } else {
      for (const i of [0, 1]) {
        if (!fresh[i]) continue;
        const o = other(i);
        if (near) {
          s.x[o] += side(i) * (s.stun[o] > 0 ? 38 : 26);
          s.x[i] += side(i) * 16;
          s.stun[o] = 0.3;
        } else { s.x[i] += side(i) * 8; s.stun[i] = 0.75; }
      }
    }
    return bothLost(s.x[0] < 78, s.x[1] > 210);
  },
  bot: (s, i, rand) => rand() < (s.x[1] - s.x[0] < 42 ? 0.1 : 0.006),
};

/** Long Cats: every cat keeps stretching; tap to turn right and make the other one crash. */
export const LONG_COLS = 34;
export const LONG_ROWS = 14;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const longCells = (s) => new Set(s.body.flat().map(([x, y]) => y * LONG_COLS + x));
const longFree = (cells, x, y) => x >= 0 && y >= 0 && x < LONG_COLS && y < LONG_ROWS && !cells.has(y * LONG_COLS + x);
const longcats = {
  id: "longcats", title: "Long Cats", how: "Tap to turn right. Do not bump into anyone.",
  init: () => ({ c: 0.6, d: [0, 2], turn: [0, 0], body: [[[4, 4]], [[29, 9]]] }),
  step(s, dt, inp) {
    for (const i of [0, 1]) if (inp[i].pressed) s.turn[i] = Math.min(2, s.turn[i] + 1);
    s.c -= dt;
    if (s.c > 0) return null;
    s.c = 0.11;
    const cells = longCells(s);
    const heads = [0, 1].map((i) => {
      if (s.turn[i] > 0) { s.turn[i] -= 1; s.d[i] = (s.d[i] + 1) % 4; }
      const [hx, hy] = s.body[i][s.body[i].length - 1];
      return [hx + DIRS[s.d[i]][0], hy + DIRS[s.d[i]][1]];
    });
    const dead = heads.map(([x, y]) => !longFree(cells, x, y));
    if (heads[0][0] === heads[1][0] && heads[0][1] === heads[1][1]) return "draw";
    heads.forEach((h, i) => { if (!dead[i]) s.body[i].push(h); });
    return bothLost(dead[0], dead[1]);
  },
  bot(s, i, rand) {
    if (s.turn[i] > 0) return false;
    const cells = longCells(s);
    const [x, y] = s.body[i][s.body[i].length - 1];
    const room = (d) => { let n = 0; while (n < 12 && longFree(cells, x + DIRS[d][0] * (n + 1), y + DIRS[d][1] * (n + 1))) n++; return n; };
    const ahead = room(s.d[i]);
    const right = room((s.d[i] + 1) % 4);
    return (ahead < 2 && right > 0) || (right > ahead && rand() < 0.03);
  },
};

/** Zoomies Cup: hold to run, let go for the corners or spin out. */
export const LAPS = 3;
export const inCorner = (u) => { const f = u - Math.floor(u); return (f > 0.3 && f < 0.5) || f > 0.8; };
const zoomies = {
  id: "zoomies", title: "Zoomies Cup", how: "Hold to run. Let go in corners or spin out.",
  init: () => ({ u: [0, 0], v: [0, 0], slip: [0, 0], spin: [0, 0] }), // u counts laps; 0..1 is one time round
  step(s, dt, inp) {
    for (const i of [0, 1]) {
      if (s.spin[i] > 0) { s.spin[i] = Math.max(0, s.spin[i] - dt); continue; }
      s.v[i] = clamp(s.v[i] + (inp[i].down ? 0.26 : -0.34) * dt, 0, 0.4);
      s.slip[i] = inCorner(s.u[i]) && s.v[i] > 0.235 ? s.slip[i] + (s.v[i] - 0.235) * dt * 40 : Math.max(0, s.slip[i] - dt * 2);
      if (s.slip[i] > 1) { s.slip[i] = 0; s.v[i] = 0; s.spin[i] = 1; continue; }
      s.u[i] += s.v[i] * dt;
    }
    const done = s.u.map((u) => u >= LAPS);
    return done[0] && done[1] ? (s.u[0] === s.u[1] ? "draw" : Number(s.u[1] > s.u[0])) : done[0] ? 0 : done[1] ? 1 : null;
  },
  bot(s, i, rand) {
    const soon = inCorner(s.u[i] + s.v[i] * 0.35) || inCorner(s.u[i]);
    return s.v[i] < (soon ? 0.225 + rand() * 0.045 : 0.4);
  },
};

/** Robo Vac Sumo: vacuums spin until you hold; then they charge. Knock the other off the rug. */
export const RUG = { x: 144, y: 89, r: 57 };
const sumo = {
  id: "sumo", title: "Robo Vac Sumo", how: "Hold to charge. Knock them off the rug.",
  init: (rand) => ({
    p: [{ x: 112, y: 89, vx: 0, vy: 0, a: rand() * TAU }, { x: 176, y: 89, vx: 0, vy: 0, a: rand() * TAU }],
    bump: 0, r: RUG.r, // the rug rolls up as the round goes on, so nobody can hide in the middle
  }),
  step(s, dt, inp) {
    s.bump = Math.max(0, s.bump - dt);
    s.r = Math.max(24, s.r - 1.8 * dt);
    s.p.forEach((p, i) => {
      if (inp[i].down) { p.vx += Math.cos(p.a) * 250 * dt; p.vy += Math.sin(p.a) * 250 * dt; }
      else p.a += 3.4 * side(i) * dt;
      const k = Math.exp(-1.9 * dt); p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt;
    });
    const [a, b] = s.p;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < 20) {
      const nx = dx / d;
      const ny = dy / d;
      const hit = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      const over = (20 - d) / 2;
      a.x -= nx * over; a.y -= ny * over; b.x += nx * over; b.y += ny * over;
      if (hit > 0) {
        const j = hit + 26;
        a.vx -= nx * j; a.vy -= ny * j; b.vx += nx * j; b.vy += ny * j;
        s.bump = 0.15;
      }
    }
    const off = s.p.map((p) => Math.hypot(p.x - RUG.x, p.y - RUG.y) > s.r);
    return bothLost(off[0], off[1]);
  },
  bot(s, i) {
    const p = s.p[i];
    const f = s.p[other(i)];
    const nextOut = Math.hypot(p.x + p.vx * 0.35 - RUG.x, p.y + p.vy * 0.35 - RUG.y) > s.r - 8;
    const at = nextOut ? Math.atan2(RUG.y - p.y, RUG.x - p.x) : Math.atan2(f.y - p.y, f.x - p.x);
    return Math.cos(at - p.a) > 0.93;
  },
};

/**
 * Quick Paw: wait for the bell, then be first. Tapping early gives the point away.
 * `at` is the time a cat's own screen showed when it tapped, so a slower connection does not lose the point:
 * after the first tap the referee waits `grace` seconds for the other one, then compares the two.
 */
const quickpaw = {
  id: "quickpaw", title: "Quick Paw", how: "Wait for the bell, then tap first.",
  init: (rand) => {
    const bell = 1.6 + rand() * 3;
    return { t: 0, bell, fake: rand() < 0.45 ? bell * (0.35 + rand() * 0.3) : -9, claim: [null, null], wait: 0, struck: null, early: false };
  },
  step(s, dt, inp, rand, grace = 0) {
    s.t += dt;
    for (const i of [0, 1]) if (inp[i].pressed && s.claim[i] === null) s.claim[i] = inp[i].at ?? s.t;
    const [a, b] = s.claim;
    if (a === null && b === null) return s.t > s.bell + 4 ? "draw" : null;
    s.wait += dt;
    if ((a === null || b === null) && s.wait < grace) return null;
    const early = [a !== null && a < s.bell, b !== null && b < s.bell];
    if (early[0] && early[1]) return "draw";
    s.early = early[0] || early[1];
    if (s.early) s.struck = early[0] ? 1 : 0;
    else if (a !== null && b !== null) s.struck = a === b ? Number(rand() < 0.5) : Number(b < a);
    else s.struck = a !== null ? 0 : 1;
    return s.struck;
  },
  // Screens that only watch keep the clock going and leave the decision to the referee.
  glide: (s, dt) => { if (s.struck === null) s.t += dt; },
  bot: (s, i, rand) => (s.t > s.bell + 0.16 ? rand() < 0.14 : Math.abs(s.t - s.fake - 0.15) < 0.1 && rand() < 0.02),
};

export const MICRO_GAMES = [shootout, toss, planes, football, rockets, snatch, plank, longcats, zoomies, sumo, quickpaw];

/** Runs one match: rounds, the pause after each point, first to 5, and a time limit so it always ends. */
export function createMicroMatch(id, rand = Math.random, grace = 0) {
  const game = MICRO_GAMES.find((g) => g.id === id);
  if (!game) throw new Error(`Unknown one-button game: ${id}`);
  const was = [false, false];
  const m = { id, state: game.init(rand), score: [0, 0], pause: 0, point: null, left: MICRO_LIMIT_S, winner: null };
  return {
    game,
    match: m,
    step(dt, down, at = []) {
      if (m.winner !== null) return m;
      const inp = [0, 1].map((i) => ({ down: Boolean(down[i]), pressed: Boolean(down[i]) && !was[i], at: at[i] }));
      was[0] = Boolean(down[0]);
      was[1] = Boolean(down[1]);
      m.left = Math.max(0, m.left - dt);
      if (m.left === 0) m.over = (m.over ?? 0) + dt;
      if (m.pause > 0) {
        m.pause -= dt;
        if (m.pause <= 0) { m.pause = 0; m.point = null; m.state = game.init(rand); }
        return m;
      }
      const res = game.step(m.state, Math.min(dt, 0.04), inp, rand, grace);
      if (res !== null) {
        if (res !== "draw") m.score[res] += 1;
        if (!game.keepsGoing) { m.pause = MICRO_PAUSE_S; m.point = res; }
      }
      const [a, b] = m.score;
      // Level when time runs out: the next point wins, with a final cut-off for two idle cats.
      if (Math.max(a, b) >= MICRO_POINTS_TO_WIN || (m.left === 0 && a !== b)) m.winner = a > b ? 0 : 1;
      else if ((m.over ?? 0) > MICRO_OVERTIME_S) m.winner = Number(rand() < 0.5);
      return m;
    },
  };
}
