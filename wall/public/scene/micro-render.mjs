// Pixel art for the one-button duels (288x152), shared by the wall and the phones. Zero DOM access.
import { drawFatCat, BLUE, AMBER, INK } from "./cats.mjs";
import { MICRO_POINTS_TO_WIN, LONG_COLS, LONG_ROWS, RUG, inCorner } from "./micro-games.mjs";

const W = 288;
const H = 152;
const TOP = 25;
const COLORS = [BLUE, AMBER];
const CREAM = "#fbf5ea";
const TILE = "#f3e9d8";

function box(ctx, x, y, w, h, fill) {
  ctx.fillStyle = INK;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, w - 2, h - 2);
}
function rect(ctx, x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
function disc(ctx, cx, cy, r, fill, squash = 1) {
  ctx.fillStyle = fill;
  const ry = Math.round(r * squash);
  for (let y = -ry; y <= ry; y++) {
    const half = Math.floor(r * Math.sqrt(Math.max(0, 1 - (y / (ry || 1)) ** 2)));
    ctx.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2 + 1, 1);
  }
}
function floor(ctx, a = CREAM, b = TILE) {
  for (let y = TOP; y < H; y += 16) for (let x = 0; x < W; x += 16) rect(ctx, x, y, 16, 16, ((x + (y - TOP)) / 16) % 2 ? a : b);
}
function bean(ctx, x, y, color) { box(ctx, x - 3, y - 2, 6, 5, color); }
function dots(ctx, x, y, a, from, n, color) {
  for (let k = 0; k < n; k++) box(ctx, x + Math.cos(a) * (from + k * 5) - 1, y + Math.sin(a) * (from + k * 5) - 1, 4, 4, color);
}

const DRAW = {
  shootout(ctx, s, cat) {
    floor(ctx, "#fff3d6", "#ffeabf");
    for (const x of [24, 264]) rect(ctx, x - 1, 34, 3, 114, "#e6c98f");
    for (const k of s.sacks) {
      if (k.hp <= 0) continue;
      box(ctx, k.x - 8, k.y - 10, 17, 21, "#c78c52");
      rect(ctx, k.x - 4, k.y - 13, 9, 4, INK);
      rect(ctx, k.x - 3, k.y - 12, 7, 2, "#9c6434");
      for (let n = 0; n < k.hp; n++) rect(ctx, k.x - 5 + n * 4, k.y - 1, 3, 4, "#6b3e26");
    }
    for (const i of [0, 1]) {
      cat(i, i ? 264 : 24, s.y[i] + 9);
      box(ctx, i ? 244 : 35, s.y[i] - 2, 10, 5, COLORS[i]);
    }
    for (const b of s.beans) bean(ctx, b.x, b.y, COLORS[b.o]);
  },
  toss(ctx, s, cat, t) {
    rect(ctx, 0, TOP, W, H, "#cfe3ff");
    for (const [x, y] of [[30, 44], [120, 58], [210, 40]]) {
      const cx = ((x + t * 5) % 330) - 30;
      rect(ctx, cx, y, 30, 6, "#ffffff"); rect(ctx, cx + 6, y - 4, 16, 5, "#ffffff");
    }
    for (const i of [0, 1]) {
      const x = i ? 244 : 44;
      const y = 126 + Math.sin(s.t * 1.7 + s.ph[i]) * 14;
      box(ctx, x - 20, y, 41, 7, COLORS[i]);
      box(ctx, x - 14, y + 6, 29, 5, "#ffffff");
      cat(i, x, s.y[i]);
      if (s.air[i] && !s.thrown[i]) crescent(ctx, x + (i ? -14 : 14), s.y[i] - 9);
    }
    for (const b of s.shots) crescent(ctx, b.x, b.y);
  },
  planes(ctx, s, cat) {
    rect(ctx, 0, TOP, W, H, "#d9e8ff");
    for (const [x, y] of [[50, 50], [160, 90], [230, 46], [90, 126]]) { rect(ctx, x, y, 34, 7, "#ffffff"); rect(ctx, x + 7, y - 4, 18, 5, "#ffffff"); }
    s.p.forEach((p, i) => {
      const dx = Math.cos(p.a);
      const dy = Math.sin(p.a);
      const pts = [];
      for (let k = -9; k <= 12; k++) pts.push([k, Math.max(1, Math.round((12 - k) * 0.42))]);
      for (const grow of [1, 0]) {
        ctx.fillStyle = grow ? INK : "#ffffff";
        for (const [k, w] of pts) for (let n = -w; n <= w; n++) ctx.fillRect(Math.round(p.x + dx * k - dy * n) - grow, Math.round(p.y + dy * k + dx * n) - grow, 1 + grow * 2, 1 + grow * 2);
      }
      ctx.fillStyle = COLORS[i];
      for (let k = -9; k <= 11; k++) ctx.fillRect(Math.round(p.x + dx * k) - 1, Math.round(p.y + dy * k) - 1, 3, 3);
      cat(i, p.x, p.y + 5, { flip: dx < 0 });
    });
    for (const b of s.beans) bean(ctx, b.x, b.y, COLORS[b.o]);
  },
  football(ctx, s, cat) {
    rect(ctx, 0, TOP, W, H, "#7fce8b");
    for (let x = 14; x < 274; x += 40) rect(ctx, x, 32, 20, 114, "#74c381");
    for (const [x, y, w, h] of [[14, 31, 260, 2], [14, 145, 260, 2], [14, 31, 2, 116], [272, 31, 2, 116], [143, 31, 2, 116]]) rect(ctx, x, y, w, h, "#ffffff");
    box(ctx, 2, 57, 14, 64, "#a9c4ff"); box(ctx, 272, 57, 14, 64, "#ffe0a3");
    s.p.forEach((p, i) => { dots(ctx, p.x, p.y, p.a, 13, 3, COLORS[i]); disc(ctx, p.x, p.y + 8, 9, "rgba(26,35,64,.2)", 0.4); cat(i, p.x, p.y + 8, { flip: Math.cos(p.a) < 0 }); });
    disc(ctx, s.b.x, s.b.y, 5, INK); disc(ctx, s.b.x, s.b.y, 4, "#ffffff"); rect(ctx, s.b.x - 1, s.b.y - 1, 3, 3, INK);
  },
  rockets(ctx, s, cat, t) {
    for (const i of [0, 1]) {
      const y0 = TOP + 1 + i * 63;
      rect(ctx, 0, y0, W, 62, i ? "#ffedc7" : "#dbe6ff");
      for (let k = 0; k < 14; k++) rect(ctx, (((k * 53 - t * 20) % W) + W) % W, y0 + 4 + ((k * 17) % 54), 2, 2, "#ffffff");
      for (const r of s.rocks) {
        disc(ctx, r.x, y0 + 1 + r.y, r.r + 1, INK); disc(ctx, r.x, y0 + 1 + r.y, r.r, "#9c6434");
        rect(ctx, r.x - 2, y0 - 1 + r.y, 3, 2, "#6b3e26");
      }
      const y = y0 + 1 + s.y[i];
      if (s.v[i] < 0) { rect(ctx, 58, y + 9, 5, 5, "#ff5964"); rect(ctx, 59, y + 13, 3, 4, AMBER); }
      cat(i, 60, y + 7, { flip: false });
      box(ctx, 50, y + 4, 21, 7, COLORS[i]);
    }
    rect(ctx, 0, TOP + 63, W, 2, INK);
  },
  snatch(ctx, s, cat) {
    floor(ctx);
    box(ctx, 128, TOP - 1, 33, 10, "#ffffff");
    rect(ctx, 0, 138, W, 14, INK); rect(ctx, 0, 139, W, 13, "#c78c52");
    rect(ctx, 134, 111, 21, 2, "#d8c9ac");
    for (const i of [0, 1]) {
      const x = i ? 194 : 94;
      cat(i, x, 139);
      const out = s.swipe[i] > 0.46 ? 36 : s.swipe[i] > 0 ? Math.round(s.swipe[i] * 40) : 0;
      if (out > 0) { box(ctx, i ? x - 8 - out : x + 8, 109, out + 1, 6, COLORS[i]); box(ctx, i ? x - 13 - out : x + 7 + out, 107, 9, 10, "#ffffff"); }
    }
    if (s.item) (s.item.bad ? cactus : fish)(ctx, 144, s.item.y);
    if (s.got) (s.got.bad ? cactus : fish)(ctx, s.got.by ? 194 : 94, 108);
  },
  plank(ctx, s, cat, t) {
    rect(ctx, 0, TOP, W, H, "#cfe3ff");
    for (let y = 122; y < H; y += 8) for (let x = -8; x < W; x += 16) rect(ctx, x + ((y + Math.floor(t * 8)) % 16), y, 10, 3, "#ffffff");
    rect(ctx, 0, 132, W, 20, BLUE);
    for (let x = -16; x < W; x += 24) rect(ctx, x + (Math.floor(t * 10) % 24), 137, 12, 2, "#4d94ff");
    box(ctx, 76, 104, 137, 8, "#c78c52");
    for (let x = 96; x < 210; x += 24) rect(ctx, x, 105, 1, 6, "#9c6434");
    for (const x of [92, 190]) box(ctx, x, 111, 7, 24, "#9c6434");
    for (const i of [0, 1]) {
      const f = i ? -1 : 1;
      const reach = s.lunge[i] > 0 ? 9 : 0;
      cat(i, s.x[i], 105);
      const x = s.x[i] + f * (9 + reach);
      box(ctx, i ? x - 15 : x, 94, 16, 4, "#ffffff");
      box(ctx, x - 1, 92, 4, 8, COLORS[i]);
      if (s.stun[i] > 0) for (let k = 0; k < 3; k++) rect(ctx, s.x[i] - 6 + k * 6, 82 + ((k + Math.floor(t * 8)) % 2) * 2, 2, 2, AMBER);
    }
    if (s.clash > 0) { const x = (s.x[0] + s.x[1]) / 2; box(ctx, x - 5, 88, 11, 11, AMBER); }
  },
  longcats(ctx, s, cat) {
    const at = (c) => 8 + c * 8;
    const down = (r) => 32 + r * 8;
    rect(ctx, 0, TOP, W, H, "#dfe8ff");
    box(ctx, 6, 30, LONG_COLS * 8 + 4, LONG_ROWS * 8 + 4, CREAM);
    for (let r = 0; r < LONG_ROWS; r++) for (let c = r % 2; c < LONG_COLS; c += 2) rect(ctx, at(c), down(r), 8, 8, TILE);
    const furs = [["#f39a3d", "#d97a1e"], ["#3a4362", "#ffffff"]];
    s.body.forEach((b, i) => {
      for (const [c, r] of b) rect(ctx, at(c) - 1, down(r) - 1, 10, 10, INK);
      b.forEach(([c, r], k) => { rect(ctx, at(c), down(r), 8, 8, furs[i][0]); if (k % 2) rect(ctx, at(c) + 2, down(r) + 2, 4, 4, furs[i][1]); });
    });
    s.body.forEach((b, i) => { const [c, r] = b[b.length - 1]; cat(i, at(c) + 4, down(r) + 12, { flip: s.d[i] === 2 }); });
  },
  zoomies(ctx, s, cat) {
    rect(ctx, 0, TOP, W, H, "#a8dcb0");
    const pos = (u, r) => {
      const f = u - Math.floor(u);
      if (f <= 0.3) return [84 + (f / 0.3) * 120, 89 + r];
      if (f <= 0.5) { const a = Math.PI / 2 - ((f - 0.3) / 0.2) * Math.PI; return [204 + Math.cos(a) * r, 89 + Math.sin(a) * r]; }
      if (f <= 0.8) return [204 - ((f - 0.5) / 0.3) * 120, 89 - r];
      const a = -Math.PI / 2 - ((f - 0.8) / 0.2) * Math.PI;
      return [84 + Math.cos(a) * r, 89 + Math.sin(a) * r];
    };
    for (const [w, col] of [[18, INK], [17, "#fbf5ea"]]) for (let u = 0; u < 1; u += 0.004) { const [x, y] = pos(u, 38); disc(ctx, x, y, w, col); }
    for (let u = 0; u < 1; u += 0.02) { const [x, y] = pos(u, 38); rect(ctx, x - 1, y - 1, 3, 2, inCorner(u) ? "#ff5964" : "#d8c9ac"); }
    for (let k = 0; k < 9; k++) for (let n = 0; n < 2; n++) rect(ctx, 84 + n * 4, 109 + k * 4, 4, 4, (k + n) % 2 ? INK : "#ffffff");
    for (const i of [1, 0]) {
      const [x, y] = pos(s.u[i], i ? 45 : 31);
      const f = s.u[i] - Math.floor(s.u[i]);
      const spin = s.spin[i] > 0;
      disc(ctx, x, y + 5, 10, COLORS[i], 0.4);
      cat(i, x + (s.slip[i] > 0.3 ? Math.round(Math.sin(s.slip[i] * 60)) : 0), y + 6, { flip: spin ? Math.floor(s.spin[i] * 10) % 2 === 0 : f > 0.4 && f < 0.9, state: s.v[i] > 0.02 && !spin ? "walk" : "idle" });
    }
    s.u.forEach((u, i) => { for (let k = 0; k < 3; k++) box(ctx, 126 + k * 12, 80 + i * 11, 9, 8, Math.floor(u) > k ? COLORS[i] : "#ffffff"); });
  },
  sumo(ctx, s, cat) {
    floor(ctx, "#d3b48c", "#caa97e");
    disc(ctx, RUG.x, RUG.y + 3, s.r + 2, "rgba(26,35,64,.25)");
    disc(ctx, RUG.x, RUG.y, s.r + 2, INK); disc(ctx, RUG.x, RUG.y, s.r, BLUE); disc(ctx, RUG.x, RUG.y, s.r - 5, "#eef4ff"); disc(ctx, RUG.x, RUG.y, 20, "#cddcff");
    s.p.forEach((p, i) => {
      dots(ctx, p.x, p.y + 2, p.a, 14, 2, COLORS[i]);
      disc(ctx, p.x, p.y + 4, 11, INK, 0.75); disc(ctx, p.x, p.y + 3, 10, COLORS[i], 0.75);
      cat(i, p.x, p.y + 4, { flip: Math.cos(p.a) < 0 });
    });
    if (s.bump > 0) box(ctx, (s.p[0].x + s.p[1].x) / 2 - 4, (s.p[0].y + s.p[1].y) / 2 - 12, 9, 9, AMBER);
  },
  quickpaw(ctx, s, cat, t) {
    rect(ctx, 0, TOP, W, H, "#ffe6df");
    disc(ctx, 144, 74, 34, "#ff8f7a");
    rect(ctx, 0, 128, W, 24, INK); rect(ctx, 0, 129, W, 23, "#9bcf8f");
    for (const x of [10, 22, 266, 278]) { rect(ctx, x, TOP, 5, 104, INK); rect(ctx, x + 1, TOP, 3, 104, "#5fae6b"); }
    const ring = s.t >= s.bell && !s.early;
    const fake = !ring && s.t > s.fake && s.t < s.fake + 0.4;
    const shake = ring && s.struck === null ? Math.round(Math.sin(t * 50) * 2) : 0;
    if (ring) box(ctx, 118, 34, 53, 48, AMBER);
    if (fake) { box(ctx, 134, 48, 21, 19, "#ffffff"); fish(ctx, 144, 57); } else {
      box(ctx, 136 + shake, 46, 17, 18, ring ? "#ffffff" : "#d8c9ac");
      box(ctx, 131 + shake, 62, 27, 5, ring ? "#ffffff" : "#d8c9ac");
      box(ctx, 142 + shake, 66, 5, 5, INK);
    }
    for (const i of [0, 1]) {
      const x = s.struck === i ? (i ? 116 : 172) : i ? 214 : 74;
      cat(i, x, 131);
      box(ctx, i ? x - 24 : x + 9, 119, 16, 3, "#ffffff");
    }
    if (s.struck !== null) for (let k = 0; k < 90; k++) rect(ctx, 99 + k, 124 - Math.round(k * 0.18), 1, 2, "#ffffff");
  },
};

function crescent(ctx, x, y) {
  box(ctx, x - 5, y - 3, 11, 6, "#e8a24a");
  rect(ctx, x - 2, y + 1, 5, 2, INK);
  rect(ctx, x - 2, y - 2, 1, 3, "#b97325"); rect(ctx, x + 2, y - 2, 1, 3, "#b97325");
}
function fish(ctx, x, y) {
  box(ctx, x - 8, y - 4, 13, 9, "#4d94ff"); box(ctx, x + 4, y - 6, 5, 13, "#4d94ff");
  rect(ctx, x - 6, y - 2, 2, 2, "#ffffff");
}
function cactus(ctx, x, y) {
  box(ctx, x - 3, y - 9, 8, 15, "#3fae5a"); box(ctx, x - 8, y - 5, 6, 7, "#3fae5a"); box(ctx, x + 4, y - 6, 6, 7, "#3fae5a");
  box(ctx, x - 5, y + 4, 12, 6, "#ff5964");
}

/**
 * m is a match from createMicroMatch(); looks are the two cats' coats and cosmetics. selfLane marks this phone's cat.
 * The wall shows the score in its own title bar, so there the strip along the top stays plain.
 */
export function drawMicroFrame(ctx, m, looks, tSec, { selfLane = -1, wall = false } = {}) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);
  const cat = (i, x, y, o = {}) => {
    const settled = m.winner !== null ? m.winner : m.point;
    const mood = settled === null ? null : settled === i ? "happy" : settled === "draw" ? null : "sleep_loaf";
    drawFatCat(ctx, x, y, looks[i], { t: tSec, seed: i * 5, flip: i === 1, state: "idle", ...o, ...(mood ? { state: mood } : {}) });
    if (i === selfLane) {
      const top = Math.max(TOP + 1, Math.round(y) - 23);
      for (let k = 0; k < 4; k++) rect(ctx, x - 3 + k, top + k, 7 - k * 2, 1, INK);
    }
  };
  ctx.save();
  ctx.beginPath(); ctx.rect(0, TOP, W, H - TOP); ctx.clip();
  DRAW[m.id](ctx, m.state, cat, tSec);
  ctx.restore();
  rect(ctx, 0, 0, W, TOP - 1, "#dfe8ff");
  rect(ctx, 0, TOP - 1, W, 1, INK);
  if (wall) return;
  for (const i of [0, 1]) {
    for (let k = 0; k < MICRO_POINTS_TO_WIN; k++) {
      const x = i ? 271 - k * 13 : 7 + k * 13;
      box(ctx, x, 7, 10, 10, COLORS[i]);
      if (k >= m.score[i]) rect(ctx, x + 3, 10, 4, 4, "#ffffff");
    }
  }
}
