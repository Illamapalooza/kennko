// Pixel art for the one-button games (288x152, or larger: see microView), shared by the wall and the phones. Zero DOM access.
import { drawFatCat, BLUE, AMBER, INK } from "./cats.mjs";
import { BALL_ARMS_S, ITEM, longGrid, microView, pointsToWin, ROCKET_X, isTeamGame, rugFor } from "./micro-games.mjs";
import { COURT, WHY, shotFor, teamOf } from "./pickleball.mjs";
import { TOP_PACE, trackOf } from "./tracks.mjs";

const W = 288; // the usual picture; games with a larger one read theirs from microView()
const H = 152;
const TOP = 25;
export const MICRO_COLORS = [BLUE, AMBER, "#ff6f91", "#3fae5a"];
const COLORS = MICRO_COLORS;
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
function floor(ctx, a = CREAM, b = TILE, w = W, h = H) {
  for (let y = TOP; y < h; y += 16) for (let x = 0; x < w; x += 16) rect(ctx, x, y, 16, 16, ((x + (y - TOP)) / 16) % 2 ? a : b);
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
  planes(ctx, s, cat, t) {
    const { w, h } = microView("planes", s.p.length);
    rect(ctx, 0, TOP, w, h, "#d9e8ff");
    for (const [x, y] of [[0.14, 0.24], [0.52, 0.55], [0.8, 0.22], [0.3, 0.86], [0.86, 0.8]]) {
      rect(ctx, x * w, y * h + 8, 34, 7, "#ffffff"); rect(ctx, x * w + 7, y * h + 4, 18, 5, "#ffffff");
    }
    for (const b of s.bubbles) {
      const y = b.y + Math.sin(t * 2 + b.x) * 1.5;
      disc(ctx, b.x, y, 10, INK); disc(ctx, b.x, y, 9, "#ffffff"); disc(ctx, b.x, y, 8, "#bfe3ff");
      item(ctx, b.x, y, b.k);
      rect(ctx, b.x - 5, y - 6, 3, 2, "#ffffff");
    }
    for (const b of s.balls) {
      // It blinks while it still cannot hurt the cat that threw it.
      const soon = b.t < BALL_ARMS_S && Math.floor(b.t * 8) % 2 === 0;
      disc(ctx, b.x, b.y, 9, soon ? COLORS[b.o] : INK); disc(ctx, b.x, b.y, 8, "#ffffff");
      const r = b.t * 3;
      for (let k = 0; k < 4; k++) rect(ctx, b.x + Math.cos(r + k * 1.7) * 4 - 1, b.y + Math.sin(r + k * 1.7) * 4 - 1, 4, 2, "#c4cde0");
    }
    s.p.forEach((p, i) => {
      if (s.out[i]) return;
      const dx = Math.cos(p.a);
      const dy = Math.sin(p.a);
      const pts = [];
      for (let k = -9; k <= 12; k++) pts.push([k, Math.max(1, Math.round((12 - k) * 0.42))]);
      for (const grow of [1, 0]) {
        ctx.fillStyle = grow ? INK : "#ffffff";
        for (const [k, w2] of pts) for (let n = -w2; n <= w2; n++) ctx.fillRect(Math.round(p.x + dx * k - dy * n) - grow, Math.round(p.y + dy * k + dx * n) - grow, 1 + grow * 2, 1 + grow * 2);
      }
      ctx.fillStyle = COLORS[i];
      for (let k = -9; k <= 11; k++) ctx.fillRect(Math.round(p.x + dx * k) - 1, Math.round(p.y + dy * k) - 1, 3, 3);
      cat(i, p.x, p.y + 5, { flip: dx < 0 });
      for (let k = 0; k < p.ammo; k++) bean(ctx, p.x - 7 + k * 7, p.y + 15, COLORS[i]);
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
    const rock = (x, y, r) => { disc(ctx, x, y, r + 1, INK); disc(ctx, x, y, r, "#9c6434"); rect(ctx, x - 2, y - 2, 3, 2, "#6b3e26"); };
    const ship = (i, x, y) => {
      if (!s.out[i] && s.v[i] < 0) { rect(ctx, x - 2, y + 9, 5, 5, "#ff5964"); rect(ctx, x - 1, y + 13, 3, 4, AMBER); }
      cat(i, x, y + 7, { flip: false });
      box(ctx, x - 10, y + 4, 21, 7, COLORS[i]);
    };
    const stars = (y0, h) => { for (let k = 0; k < h / 4.4; k++) rect(ctx, (((k * 53 - t * 20) % W) + W) % W, y0 + 4 + ((k * 17) % (h - 8)), 2, 2, "#ffffff"); };
    if (s.y.length > 2) {
      rect(ctx, 0, TOP, W, H, "#dbe6ff");
      stars(TOP, 126);
      for (const r of s.rocks) rock(r.x, TOP + 1 + r.y, r.r);
      s.y.forEach((y, i) => { if (!s.out[i]) ship(i, ROCKET_X, TOP + 1 + y); });
      return;
    }
    for (const i of [0, 1]) {
      const y0 = TOP + 1 + i * 63;
      rect(ctx, 0, y0, W, 62, i ? "#ffedc7" : "#dbe6ff");
      stars(y0, 62);
      for (const r of s.rocks) rock(r.x, y0 + 1 + r.y, r.r);
      ship(i, ROCKET_X, y0 + 1 + s.y[i]);
    }
    rect(ctx, 0, TOP + 63, W, 2, INK);
  },
  longcats(ctx, s, cat) {
    const { w, h } = microView("longcats", s.body.length);
    const { cols, rows } = longGrid(s.body.length);
    const at = (c) => 8 + c * 8;
    const down = (r) => 32 + r * 8;
    rect(ctx, 0, TOP, w, h, "#dfe8ff");
    box(ctx, 6, 30, cols * 8 + 4, rows * 8 + 4, CREAM);
    for (let r = 0; r < rows; r++) for (let c = r % 2; c < cols; c += 2) rect(ctx, at(c), down(r), 8, 8, TILE);
    // With more than two cats, fur in the player's colour is the only way to tell who is who.
    const furs = s.body.length > 2 ? COLORS.map((c) => [c, "#ffffff"]) : [["#f39a3d", "#d97a1e"], ["#3a4362", "#ffffff"]];
    s.body.forEach((b, i) => {
      for (const [c, r] of b) rect(ctx, at(c) - 1, down(r) - 1, 10, 10, INK);
      b.forEach(([c, r], k) => { rect(ctx, at(c), down(r), 8, 8, furs[i][0]); if (k % 2) rect(ctx, at(c) + 2, down(r) + 2, 4, 4, furs[i][1]); });
    });
    s.body.forEach((b, i) => { const [c, r] = b[b.length - 1]; cat(i, at(c) + 4, down(r) + 12, { flip: s.d[i] === 2, ...(s.out[i] ? { state: "sleep_loaf" } : {}) }); });
  },
  zoomies(ctx, s, cat) {
    const cats = s.u.length;
    const { w, h } = microView("zoomies", cats);
    const track = trackOf(s.map);
    const [ground, tuft] = track.ground;
    rect(ctx, 0, TOP, w, h, ground);
    for (let k = 0; k < 90; k++) rect(ctx, (k * 73) % w, TOP + 4 + ((k * 47) % (h - TOP - 8)), 3, 2, tuft);
    const half = 16;
    for (const [size, col] of [[half + 1, INK], [half, CREAM]]) for (const p of track.points) disc(ctx, p.x, p.y, size, col);
    // The middle line: red where you have to slow down, darker red for the tightest bends.
    track.points.forEach((p, k) => { if (k % 3 === 0) rect(ctx, p.x - 1, p.y - 1, 3, 3, p.pace < 0.2 ? "#d92f45" : p.pace < TOP_PACE - 0.06 ? "#ff8a93" : "#d8c9ac"); });
    const at = track.points[0];
    for (let k = -half; k < half; k += 4) for (let n = 0; n < 2; n++) rect(ctx, at.x - at.dy * k + at.dx * n * 4 - 2, at.y + at.dx * k + at.dy * n * 4 - 2, 4, 4, (k / 4 + n) % 2 ? INK : "#ffffff");
    const [bx, by] = track.board;
    const [bw, bh] = [track.laps * 8 + 5, cats * 8 + 5];
    box(ctx, bx - bw / 2, by - bh / 2, bw, bh, "#ffffff");
    s.u.forEach((u, i) => { for (let k = 0; k < track.laps; k++) box(ctx, Math.round(bx - bw / 2) + 3 + k * 8, Math.round(by - bh / 2) + 3 + i * 8, 7, 7, Math.floor(u) > k ? COLORS[i] : "#ffffff"); });
    // Nearest the camera last, so a cat in front is never hidden.
    const cars = s.u.map((u, i) => ({ i, p: track.at(u, (i - (cats - 1) / 2) * (cats > 2 ? 7 : 12)) })).sort((a, b) => a.p.y - b.p.y);
    for (const { i, p } of cars) {
      const spin = s.spin[i] > 0;
      disc(ctx, p.x, p.y + 5, 10, INK, 0.45); disc(ctx, p.x, p.y + 5, 9, COLORS[i], 0.4);
      cat(i, p.x + (s.slip[i] > 0.3 ? Math.round(Math.sin(s.slip[i] * 60)) : 0), p.y + 6, { flip: spin ? Math.floor(s.spin[i] * 10) % 2 === 0 : p.dx < 0, state: s.v[i] > 0.02 && !spin ? "walk" : "idle" });
    }
  },
  sumo(ctx, s, cat) {
    const rug = rugFor(s.p.length);
    const { w, h } = microView("sumo", s.p.length);
    floor(ctx, "#d3b48c", "#caa97e", w, h);
    disc(ctx, rug.x, rug.y + 3, s.r + 2, "rgba(26,35,64,.25)");
    disc(ctx, rug.x, rug.y, s.r + 2, INK); disc(ctx, rug.x, rug.y, s.r, BLUE); disc(ctx, rug.x, rug.y, s.r - 5, "#eef4ff"); disc(ctx, rug.x, rug.y, 20, "#cddcff");
    s.p.forEach((p, i) => {
      if (!s.out[i]) dots(ctx, p.x, p.y + 2, p.a, 14, 2, COLORS[i]);
      disc(ctx, p.x, p.y + 4, 11, INK, 0.75); disc(ctx, p.x, p.y + 3, 10, COLORS[i], 0.75);
      cat(i, p.x, p.y + 4, { flip: Math.cos(p.a) < 0, ...(s.out[i] ? { state: "sleep_loaf" } : {}) });
    });
    if (s.hit.l > 0) box(ctx, s.hit.x - 4, s.hit.y - 12, 9, 9, AMBER);
  },
  pickleball(ctx, s, cat) {
    const { left, right, net, ground, tape, kitchen } = COURT;
    rect(ctx, 0, TOP, W, H, "#cfe3ff");
    for (let x = 0; x < W; x += 12) { rect(ctx, x, 62, 1, 50, "#a9c3ee"); rect(ctx, x, 62 + (x % 48), 12, 1, "#a9c3ee"); }
    rect(ctx, 0, 61, W, 2, "#7f9fd6");
    rect(ctx, 0, 112, W, 40, "#7fce8b");
    rect(ctx, left - 6, 122, right - left + 12, 25, INK);
    rect(ctx, left - 5, 123, right - left + 10, 23, BLUE);
    // The kitchen turns pink when someone volleys in it.
    rect(ctx, net - kitchen, 123, kitchen * 2, 23, s.why === WHY.kitchen ? "#ff8fa8" : AMBER);
    for (const x of [left, net - kitchen, net + kitchen - 1, right]) rect(ctx, x, 123, 2, 23, "#ffffff");
    rect(ctx, left, 134, net - kitchen - left, 1, "#ffffff"); rect(ctx, net + kitchen, 134, right - net - kitchen, 1, "#ffffff");

    const b = s.b;
    rect(ctx, b.x - 4, ground + 2, 9, 2, "rgba(26,35,64,.35)");
    s.x.forEach((x, i) => {
      const team = teamOf(i);
      const face = team === 0 ? 1 : -1;
      cat(i, x, ground + 3, { flip: team === 1 });
      const swing = s.live[i] > 0 || (s.swing[i] > 0.22 && s.swing[i] <= 0.4);
      const [px, py] = swing ? [x + face * 15, ground - 15] : [x + face * 11, ground - 7];
      rect(ctx, px - face * 4 - 1, py + 3, 3, 4, INK);
      box(ctx, px - 4, py - 5, 9, 10, COLORS[team]);
    });
    box(ctx, net - 1, tape, 3, ground - tape + 8, "#ffffff");
    rect(ctx, net - 2, tape - 1, 5, 3, INK); rect(ctx, net - 1, tape, 3, 1, "#ffffff");
    // The ball gets a white ring while a tap would be a good shot.
    const good = s.x.some((_, i) => ["drop", "drive", "smash"].includes(shotFor(s, i)));
    if (good) disc(ctx, b.x, b.y - 3, 6, "#ffffff");
    disc(ctx, b.x, b.y - 3, 4, INK); disc(ctx, b.x, b.y - 3, 3, "#d8f24a");
    rect(ctx, b.x - 1, b.y - 4, 1, 1, INK); rect(ctx, b.x + 1, b.y - 2, 1, 1, INK);
  },
};

function crescent(ctx, x, y) {
  box(ctx, x - 5, y - 3, 11, 6, "#e8a24a");
  rect(ctx, x - 2, y + 1, 5, 2, INK);
  rect(ctx, x - 2, y - 2, 1, 3, "#b97325"); rect(ctx, x + 2, y - 2, 1, 3, "#b97325");
}
/** What a Paper Planes bubble holds. */
function item(ctx, x, y, kind) {
  if (kind === ITEM.shots) for (let k = -1; k < 2; k++) bean(ctx, x + k * 5, y + k * k * 2, AMBER);
  else if (kind === ITEM.ball) { disc(ctx, x, y, 5, INK); disc(ctx, x, y, 4, "#ffffff"); rect(ctx, x - 2, y - 1, 3, 1, "#9fabc4"); rect(ctx, x, y + 1, 3, 1, "#9fabc4"); }
  else for (let k = 0; k < 8; k++) rect(ctx, x + Math.cos((k * Math.PI) / 4) * 5 - 1, y + Math.sin((k * Math.PI) / 4) * 5 - 1, 3, 3, "#ff5964");
}
function fish(ctx, x, y) {
  box(ctx, x - 8, y - 4, 13, 9, "#4d94ff"); box(ctx, x + 4, y - 6, 5, 13, "#4d94ff");
  rect(ctx, x - 6, y - 2, 2, 2, "#ffffff");
}
/**
 * Sizes the canvas for the game. m is a match from createMicroMatch(); looks are the cats' coats and cosmetics. selfLane marks this phone's cat.
 * The wall shows the score in its own title bar, so there the strip along the top stays plain.
 */
export function drawMicroFrame(ctx, m, looks, tSec, { selfLane = -1, wall = false } = {}) {
  const cats = m.score.length;
  const view = microView(m.id, cats);
  if (ctx.canvas && ctx.canvas.width !== view.w) { ctx.canvas.width = view.w; ctx.canvas.height = view.h; }
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, view.w, view.h);
  const teams = isTeamGame(m.id, cats);
  const cat = (i, x, y, o = {}) => {
    const settled = m.winner !== null ? m.winner : m.point;
    const mood = settled === null ? null : settled === i || (teams && settled % 2 === i % 2) ? "happy" : settled === "draw" ? null : "sleep_loaf";
    drawFatCat(ctx, x, y, looks[i], { t: tSec, seed: i * 5, flip: i === 1, state: "idle", ...o, ...(mood ? { state: mood } : {}) });
    if (i === selfLane) {
      const top = Math.max(TOP + 1, Math.round(y) - 23);
      for (let k = 0; k < 4; k++) rect(ctx, x - 3 + k, top + k, 7 - k * 2, 1, INK);
    }
  };
  ctx.save();
  ctx.beginPath(); ctx.rect(0, TOP, view.w, view.h - TOP); ctx.clip();
  DRAW[m.id](ctx, m.state, cat, tSec);
  ctx.restore();
  rect(ctx, 0, 0, view.w, TOP - 1, "#dfe8ff");
  rect(ctx, 0, TOP - 1, view.w, 1, INK);
  if (wall) return;
  const goal = pointsToWin(m.id, cats);
  const rows = teams ? 2 : cats;
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < goal; k++) {
      const x = rows === 2 ? (i ? view.w - 17 - k * 13 : 7 + k * 13) : ((i + 0.5) * view.w) / cats - (goal * 13) / 2 + k * 13;
      box(ctx, x, 7, 10, 10, COLORS[i]);
      if (k >= m.score[i]) rect(ctx, x + 3, 10, 4, 4, "#ffffff");
    }
  }
}
