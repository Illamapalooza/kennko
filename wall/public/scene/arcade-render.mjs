// Shared pure pixel-art arcade renderer (288x152) used by BOTH the Kennko Wall projector
// AND players' mobile phone screens (zero DOM access; byte-identical copy in apps/web/lib/cafe/scene/arcade-render.mjs).
import { drawFatCat, BLUE, AMBER, INK } from "./cats.mjs";
import { drawMicroFrame } from "./micro-render.mjs";
import { drawWildFrame } from "./wild-render.mjs";
import { drawSmashFrame } from "./smash-render.mjs";
import { TRACK_LENGTH } from "./derby.mjs";
import { buildMaze, laserPath, tanksView, TANKS_WINS_TO_FINISH, POWER, SHOT } from "./tanks.mjs";

export const ARCADE_W = 288;
export const ARCADE_H = 152;
export const DERBY_TOP = 38;
export const DERBY_LANE_H = 18;
export const DERBY_START_X = 30;
export const DERBY_FINISH_X = 258;

const W = ARCADE_W;
const H = ARCADE_H;
const SPECTATOR_COATS = ["ginger", "tuxedo", "white", "calico", "cream", "tabby", "siamese", "black"];

/** Deterministic mulberry32 PRNG so every phone gets the same match from one seed. */
export function seededRandom(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawBrickWall(ctx, x, y, w, h, doom) {
  ctx.fillStyle = doom ? "#10281e" : "#8f4a32";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = doom ? "#0a1c15" : "#6c3320";
  for (let by = y; by < y + h; by += 5) {
    ctx.fillRect(x, by, w, 1);
    const off = (Math.floor((by - y) / 5) % 2) * 6;
    for (let bx = x + off; bx < x + w; bx += 12) ctx.fillRect(bx, by, 1, 5);
  }
  ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.08)" : "rgba(255, 224, 185, 0.14)";
  for (let by = y + 1; by < y + h; by += 10) {
    for (let bx = x + 2; bx < x + w - 4; bx += 24) ctx.fillRect(bx, by, 5, 2);
  }
}

function drawPendantLamp(ctx, cx, topY, doom) {
  ctx.fillStyle = INK;
  ctx.fillRect(cx, topY, 1, 7);
  ctx.fillRect(cx - 4, topY + 7, 9, 4);
  ctx.fillStyle = doom ? "#16a34a" : "#b37943";
  ctx.fillRect(cx - 3, topY + 8, 7, 2);
  ctx.fillStyle = doom ? "#86efac" : "#fff1b8";
  ctx.fillRect(cx - 1, topY + 10, 3, 2);
  ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.10)" : "rgba(255, 226, 148, 0.14)";
  ctx.beginPath();
  ctx.moveTo(cx - 3, topY + 11);
  ctx.lineTo(cx + 4, topY + 11);
  ctx.lineTo(cx + 22, topY + 46);
  ctx.lineTo(cx - 21, topY + 46);
  ctx.closePath();
  ctx.fill();
}

function drawOakCounter(ctx, counterY, doom) {
  ctx.fillStyle = INK;
  ctx.fillRect(0, counterY - 1, W, 1);
  ctx.fillStyle = doom ? "#1f4d36" : "#c78c52";
  ctx.fillRect(0, counterY, W, 4);
  ctx.fillStyle = doom ? "#2f6e4e" : "#dfa76a";
  ctx.fillRect(0, counterY, W, 1);
  ctx.fillStyle = doom ? "#133323" : "#9c6434";
  ctx.fillRect(0, counterY + 3, W, 1);
  ctx.fillStyle = INK;
  ctx.fillRect(0, counterY + 4, W, 1);
  ctx.fillStyle = doom ? "#116638" : BLUE;
  ctx.fillRect(0, counterY + 5, W, H - (counterY + 5));
  ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.14)" : "rgba(255, 255, 255, 0.12)";
  for (let fx = 10; fx < W; fx += 14) ctx.fillRect(fx, counterY + 7, 1, H - counterY - 9);
  ctx.fillStyle = doom ? "#4ade80" : "#003fc0";
  ctx.fillRect(0, counterY + 7, W, 2);
}

function drawCrown(ctx, x, y) {
  ctx.fillStyle = INK;
  ctx.fillRect(x - 1, y + 3, 9, 2);
  ctx.fillStyle = AMBER;
  ctx.fillRect(x, y, 1, 4);
  ctx.fillRect(x + 3, y, 1, 4);
  ctx.fillRect(x + 6, y, 1, 4);
  ctx.fillRect(x, y + 2, 7, 2);
  ctx.fillStyle = "#e63946";
  ctx.fillRect(x + 3, y + 3, 1, 1);
}

function drawSelfMarker(ctx, cx, topY) {
  // Crisp amber pointer triangle above the player's own cat on their phone screen
  ctx.fillStyle = INK;
  ctx.fillRect(cx - 3, topY - 4, 7, 2);
  ctx.fillRect(cx - 2, topY - 2, 5, 2);
  ctx.fillRect(cx - 1, topY, 3, 2);
  ctx.fillStyle = AMBER;
  ctx.fillRect(cx - 2, topY - 3, 5, 1);
  ctx.fillRect(cx - 1, topY - 2, 3, 1);
  ctx.fillRect(cx, topY - 1, 1, 2);
}

function drawItemSprite(ctx, kind, cx, cy) {
  const sp = ITEM_SPRITES[kind] ?? ITEM_SPRITES.bean;
  const ox = Math.round(cx - sp.rows[0].length / 2);
  const oy = Math.round(cy - sp.rows.length / 2);
  for (let r = 0; r < sp.rows.length; r++) {
    const line = sp.rows[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === ".") continue;
      ctx.fillStyle = sp.c[ch] ?? INK;
      ctx.fillRect(ox + c, oy + r, 1, 1);
    }
  }
}

export function drawDerbyCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const audienceCats = opts.audienceCats ?? [];
  const highlightId = opts.highlightId ?? null;
  ctx.fillStyle = doom ? "#0a1f16" : "#f3eadc";
  ctx.fillRect(0, 0, W, H);

  drawBrickWall(ctx, 0, 0, W, 34, doom);
  for (const lx of [52, 144, 236]) drawPendantLamp(ctx, lx, 0, doom);

  ctx.fillStyle = INK;
  ctx.fillRect(0, 14, W, 1);
  for (let bx = 8; bx < W - 8; bx += 14) {
    const sway = Math.floor(tSec * 3 + bx) % 2;
    ctx.fillStyle = (bx / 14) % 2 === 0 ? (doom ? "#16a34a" : BLUE) : (doom ? "#f5c451" : AMBER);
    ctx.fillRect(bx, 15 + sway, 9, 4);
    ctx.fillRect(bx + 2, 19 + sway, 5, 2);
    ctx.fillRect(bx + 4, 21 + sway, 1, 1);
  }

  const racers = snap.racers ?? [];
  const racerNames = new Set(racers.map((r) => (r.name ?? "").toLowerCase()));
  const realSpectators = audienceCats.filter((c) => !racerNames.has((c.name ?? "").toLowerCase()));
  const fallbackSpectators = SPECTATOR_COATS.map((coat, idx) => ({
    look: { coat, ...(idx % 3 === 0 ? { hat: "beanie" } : idx % 4 === 1 ? { face: "sunnies" } : {}) },
  }));
  const crowd = [...realSpectators, ...fallbackSpectators].slice(0, 12);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, 33);
  ctx.clip();
  for (let i = 0; i < crowd.length; i++) {
    const sx = 14 + i * 24;
    const bob = Math.round(Math.abs(Math.sin(tSec * (snap.phase === "racing" ? 7 : 4) + i * 1.15)) * -2);
    drawFatCat(ctx, sx, 38 + bob, crowd[i].look, {
      state: snap.phase === "racing" && (Math.floor(tSec * 3 + i) % 3 === 0) ? "happy" : "idle",
      t: tSec,
      seed: i * 13,
    });
  }
  ctx.restore();

  ctx.fillStyle = INK;
  ctx.fillRect(0, 31, W, 1);
  ctx.fillStyle = doom ? "#1f4d36" : "#c78c52";
  ctx.fillRect(0, 32, W, 4);
  ctx.fillStyle = doom ? "#4ade80" : "#e3b278";
  ctx.fillRect(0, 32, W, 1);
  ctx.fillStyle = doom ? "#143525" : "#8c5a37";
  ctx.fillRect(0, 35, W, 1);
  for (let px = 12; px < W; px += 36) {
    ctx.fillStyle = INK; ctx.fillRect(px, 31, 3, 6);
    ctx.fillStyle = doom ? "#22c55e" : "#a86e3d"; ctx.fillRect(px + 1, 32, 1, 4);
  }
  ctx.fillStyle = INK;
  ctx.fillRect(0, 36, W, 2);

  const laneCount = Math.max(snap.mode === "duel" ? 2 : 4, racers.length);
  for (let i = 0; i < laneCount; i++) {
    const y = DERBY_TOP + i * DERBY_LANE_H;
    ctx.fillStyle = doom
      ? (i % 2 === 0 ? "#132920" : "#0f221a")
      : (i % 2 === 0 ? "#f8f0e2" : "#efe3cf");
    ctx.fillRect(0, y, W, DERBY_LANE_H);
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.06)" : "rgba(140, 90, 55, 0.08)";
    for (let tx = (i % 2) * 12; tx < W; tx += 24) ctx.fillRect(tx, y, 12, DERBY_LANE_H - 1);
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.30)" : "rgba(0, 85, 255, 0.28)";
    for (let dx = 6; dx < W; dx += 12) ctx.fillRect(dx, y + DERBY_LANE_H - 1, 6, 1);
    ctx.fillStyle = doom ? "rgba(245, 196, 81, 0.35)" : "rgba(255, 184, 48, 0.50)";
    for (const m of [0.25, 0.5, 0.75]) {
      const mx = Math.round(DERBY_START_X + (DERBY_FINISH_X - DERBY_START_X) * m);
      ctx.fillRect(mx, y + 2, 2, DERBY_LANE_H - 4);
    }
  }
  const trackBot = DERBY_TOP + laneCount * DERBY_LANE_H;
  if (trackBot < H) {
    ctx.fillStyle = INK; ctx.fillRect(0, trackBot, W, 1);
    ctx.fillStyle = doom ? "#116638" : BLUE;
    ctx.fillRect(0, trackBot + 1, W, H - trackBot - 1);
    ctx.fillStyle = doom ? "#4ade80" : AMBER;
    ctx.fillRect(0, trackBot + 3, W, 2);
  }

  ctx.fillStyle = doom ? "#22c55e" : BLUE;
  ctx.fillRect(DERBY_START_X, DERBY_TOP, 2, laneCount * DERBY_LANE_H);
  for (let y = DERBY_TOP; y < DERBY_TOP + laneCount * DERBY_LANE_H; y += 4) {
    for (let x = 0; x < 3; x++) {
      ctx.fillStyle = ((y / 4 + x) | 0) % 2 === 0 ? INK : "#ffffff";
      ctx.fillRect(DERBY_FINISH_X + x * 4, y, 4, 4);
    }
  }

  const leaderId = snap.phase === "racing" ? racers.find((r) => r.rank === 1)?.id : null;
  for (const r of racers) {
    const footY = DERBY_TOP + r.lane * DERBY_LANE_H + DERBY_LANE_H - 2;
    const cx = Math.round(DERBY_START_X + (DERBY_FINISH_X - DERBY_START_X - 10) * ((r.progress ?? 0) / TRACK_LENGTH));
    const running = snap.phase === "racing" && r.finishedMs === null;
    const winner = snap.phase === "podium" && r.rank === 1;

    ctx.fillStyle = "rgba(26, 35, 64, 0.20)";
    ctx.fillRect(cx - 7, footY - 1, 14, 2);

    if (r.boosted) {
      ctx.fillStyle = doom ? "#4ade80" : AMBER;
      ctx.fillRect(cx - 20, footY - 10, 12, 4);
      ctx.fillStyle = doom ? "#16a34a" : BLUE;
      ctx.fillRect(cx - 26, footY - 8, 8, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 14, footY - 9, 5, 2);
    } else if (running) {
      const puff = Math.floor(tSec * 14 + r.lane) % 3;
      ctx.fillStyle = "rgba(26, 35, 64, 0.22)";
      ctx.fillRect(cx - 11 - puff * 2, footY - 3, 3, 2);
      ctx.fillRect(cx - 15 - puff, footY - 4, 2, 2);
    }

    drawFatCat(ctx, cx, footY, r.look ?? { coat: "ginger" }, {
      state: running ? "walk" : winner ? "happy" : "idle",
      t: running ? tSec * (r.boosted ? 2.1 : 1.45) : tSec,
      seed: r.lane * 7,
      flip: false,
    });

    if (highlightId && r.id === highlightId) {
      drawSelfMarker(ctx, cx, footY - 17);
    } else if (leaderId && r.id === leaderId && (r.progress ?? 0) > 3) {
      drawCrown(ctx, cx - 2, footY - 21);
    }
  }
}

export function drawTugCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const highlightId = opts.highlightId ?? null;
  drawBrickWall(ctx, 0, 0, W, 62, doom);
  ctx.fillStyle = doom ? "#102b1e" : "#f5ede0";
  ctx.fillRect(0, 62, W, 54);
  for (const lx of [76, 144, 212]) drawPendantLamp(ctx, lx, 0, doom);
  drawOakCounter(ctx, 115, doom);

  ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.25)" : "rgba(0, 85, 255, 0.22)";
  ctx.fillRect(W / 2 - 1, 64, 2, 50);
  ctx.fillStyle = doom ? "#22c55e" : AMBER;
  ctx.fillRect(46, 64, 2, 50);
  ctx.fillRect(W - 48, 64, 2, 50);

  const ropeOffset = Math.round(((snap.rope ?? 0) / 100) * 90);
  const centerX = Math.round(W / 2 + ropeOffset);
  const ropeY = 104;

  ctx.fillStyle = doom ? "#f5c451" : "#a86e3d";
  ctx.fillRect(centerX - 74, ropeY, 148, 3);
  ctx.fillStyle = doom ? "#ca8a04" : "#6b4226";
  for (let rx = centerX - 72; rx < centerX + 72; rx += 6) ctx.fillRect(rx, ropeY + 1, 2, 2);
  ctx.fillStyle = INK;
  ctx.fillRect(centerX - 74, ropeY - 1, 148, 1);
  ctx.fillRect(centerX - 74, ropeY + 3, 148, 1);

  const pulse = Math.round(Math.sin(tSec * 8));
  if (doom) {
    ctx.fillStyle = "rgba(74, 222, 128, 0.35)";
    ctx.fillRect(centerX - 9, ropeY - 12 + pulse, 18, 18);
    ctx.fillStyle = INK; ctx.fillRect(centerX - 6, ropeY - 9 + pulse, 12, 12);
    ctx.fillStyle = "#22c55e"; ctx.fillRect(centerX - 5, ropeY - 8 + pulse, 10, 10);
    ctx.fillStyle = "#dcfce7"; ctx.fillRect(centerX - 2, ropeY - 5 + pulse, 4, 4);
  } else {
    ctx.fillStyle = INK; ctx.fillRect(centerX - 6, ropeY - 14 + pulse, 12, 16);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(centerX - 5, ropeY - 13 + pulse, 10, 14);
    ctx.fillStyle = BLUE; ctx.fillRect(centerX - 5, ropeY - 8 + pulse, 10, 6);
    ctx.fillStyle = AMBER; ctx.fillRect(centerX - 1, ropeY - 16 + pulse, 2, 3);
  }

  const pulling = snap.phase === "racing";
  const racers = snap.racers ?? [];
  // Even lanes pull left, odd lanes pull right. In a team game the second pair stands behind the first.
  racers.forEach((p, i) => {
    const left = p.lane % 2 === 0;
    const back = p.lane > 1 ? 24 : 0;
    const x = left ? Math.max(racers.length > 2 ? 34 : 16, centerX - 74) - back : Math.min(W - (racers.length > 2 ? 34 : 16), centerX + 74) + back;
    ctx.fillStyle = "rgba(26, 35, 64, 0.20)"; ctx.fillRect(x - 7, 113, 14, 2);
    if (racers.length > 2) {
      ctx.fillStyle = INK; ctx.fillRect(x - 10, 117, 21, 5);
      ctx.fillStyle = left ? BLUE : AMBER; ctx.fillRect(x - 9, 118, 19, 3);
    }
    drawFatCat(ctx, x, 115, p.look ?? { coat: left ? "ginger" : "tuxedo" }, {
      state: pulling ? "walk" : p.rank === 1 ? "happy" : "idle",
      t: tSec * 1.8,
      seed: i + 1,
      flip: left,
    });
    if (highlightId && p.id === highlightId) drawSelfMarker(ctx, x, 95);
  });
}

export function drawHockeyCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const highlightId = opts.highlightId ?? null;
  ctx.fillStyle = doom ? "#0a1f16" : "#8c5a37";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = doom ? "#143525" : "#b37943";
  ctx.fillRect(3, 22, W - 6, H - 25);
  ctx.fillStyle = INK;
  ctx.fillRect(6, 25, W - 12, H - 31);
  ctx.fillStyle = doom ? "#071811" : "#f7f9ff";
  ctx.fillRect(8, 27, W - 16, H - 35);

  ctx.strokeStyle = doom ? "#22c55e" : BLUE;
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 29, W - 20, H - 39);
  ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.22)" : "rgba(0, 85, 255, 0.16)";
  ctx.fillRect(W / 2 - 1, 29, 2, H - 39);
  ctx.strokeRect(W / 2 - 18, 29 + (H - 39) / 2 - 18, 36, 36);
  ctx.fillStyle = doom ? "rgba(34, 197, 94, 0.22)" : "rgba(0, 85, 255, 0.12)";
  ctx.fillRect(10, Math.round(H / 2 - 18), 10, 36);
  ctx.fillRect(W - 20, Math.round(H / 2 - 18), 10, 36);

  const rinkTop = 30;
  const rinkH = H - 41;
  const racers = snap.racers ?? [];
  const p0 = racers[0];
  const p1 = racers[1];
  const drawPaddle = (p, x, flip) => {
    if (!p) return;
    const py = Math.round(rinkTop + ((p.y ?? 50) / 100) * rinkH);
    ctx.fillStyle = INK; ctx.fillRect(x - 3, py - 14, 6, 28);
    ctx.fillStyle = doom ? (p.lane === 0 ? "#22c55e" : "#f5c451") : (p.lane === 0 ? BLUE : AMBER);
    ctx.fillRect(x - 2, py - 13, 4, 26);
    const catX = flip ? x + 13 : x - 13;
    drawFatCat(ctx, catX, py + 8, p.look ?? { coat: "ginger" }, {
      state: snap.phase === "podium" && p.rank === 1 ? "happy" : "idle",
      t: tSec,
      seed: p.lane * 9,
      flip,
    });
    if (highlightId && p.id === highlightId) drawSelfMarker(ctx, catX, py - 11);
  };
  drawPaddle(p0, 32, false);
  drawPaddle(p1, W - 32, true);

  const puck = snap.puck ?? { x: 50, y: 50 };
  const px = Math.round(12 + (puck.x / 100) * (W - 24));
  const py = Math.round(rinkTop + (puck.y / 100) * rinkH);
  if (doom) {
    ctx.fillStyle = "rgba(74, 222, 128, 0.45)";
    ctx.fillRect(px - 5, py - 5, 10, 10);
    ctx.fillStyle = "#dcfce7";
    ctx.fillRect(px - 2, py - 2, 4, 4);
  } else {
    ctx.fillStyle = INK; ctx.fillRect(px - 4, py - 4, 8, 8);
    ctx.fillStyle = "#6b4226"; ctx.fillRect(px - 3, py - 3, 6, 6);
    ctx.fillStyle = AMBER; ctx.fillRect(px - 1, py - 2, 2, 4);
  }
}

/** One colour per cat, by lane: tank, beans and score pips all share it. */
export const TANK_COLORS = [BLUE, AMBER, "#ff6f91", "#3fae5a"];

let tankMaze = null;
function mazeFor(seed, cats) {
  if (!tankMaze || tankMaze.seed !== seed || tankMaze.cats !== cats) tankMaze = { seed, cats, maze: buildMaze(seed, cats) };
  return tankMaze.maze;
}

function drawBarrel(ctx, x, y, aim, color) {
  const dx = Math.cos(aim);
  const dy = Math.sin(aim);
  ctx.fillStyle = INK;
  for (let d = 5; d <= 13; d++) ctx.fillRect(Math.round(x + dx * d) - 2, Math.round(y + dy * d) - 2, 5, 5);
  ctx.fillStyle = color;
  for (let d = 5; d <= 12; d++) ctx.fillRect(Math.round(x + dx * d) - 1, Math.round(y + dy * d) - 1, 3, 3);
}

/** What a crate holds, also shown at the end of the barrel once a cat has picked it up. */
function drawPower(ctx, x, y, power, color, tSec) {
  const dot = (dx, dy, w, h, fill) => { ctx.fillStyle = fill; ctx.fillRect(x + dx, y + dy, w, h); };
  if (power === POWER.gun) for (const [dx, dy] of [[-3, -2], [1, -2], [-1, 1]]) { dot(dx - 1, dy - 1, 4, 4, INK); dot(dx, dy, 2, 2, AMBER); }
  else if (power === POWER.laser) { dot(-4, -1, 9, 3, INK); dot(-3, 0, 7, 1, "#ff3b4e"); dot(-1, -3, 3, 7, INK); dot(0, -2, 1, 5, "#ff3b4e"); }
  else if (power === POWER.stars) drawStar(ctx, x, y, color, tSec);
  else { dot(-3, -4, 7, 9, INK); dot(-4, -3, 9, 7, INK); dot(-3, -3, 7, 7, color); dot(-2, -2, 2, 2, "#ffffff"); }
}

function drawStar(ctx, x, y, color, tSec) {
  const spin = Math.floor(tSec * 12) % 2 === 0;
  const arms = spin ? [[-4, -1, 9, 3], [-1, -4, 3, 9]] : [[-3, -3, 3, 3], [1, -3, 3, 3], [-3, 1, 3, 3], [1, 1, 3, 3], [-1, -1, 3, 3]];
  ctx.fillStyle = INK;
  for (const [dx, dy, w, h] of arms) ctx.fillRect(x + dx - 1, y + dy - 1, w + 2, h + 2);
  ctx.fillStyle = color;
  for (const [dx, dy, w, h] of arms) ctx.fillRect(x + dx, y + dy, w, h);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, 1, 1);
}

function drawBeam(ctx, x1, y1, x2, y2, layers) {
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
  for (const [size, fill] of layers) {
    ctx.fillStyle = fill;
    for (let k = 0; k <= n; k++) ctx.fillRect(Math.round(x1 + ((x2 - x1) * k) / n - size / 2), Math.round(y1 + ((y2 - y1) * k) / n - size / 2), size, size);
  }
}

export function drawTanksCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const highlightId = opts.highlightId ?? null;
  const racers = snap.racers ?? [];
  const arena = snap.tanks;

  const view = tanksView(racers.length);
  ctx.fillStyle = doom ? "#0a1f16" : "#dfe8ff";
  ctx.fillRect(0, 0, view.w, view.h);
  if (!arena) return;
  const maze = mazeFor(arena.seed, racers.length);

  // Scoreboard: one pip per round won, in the cat's own colour. The wall's title bar hides the top of this band,
  // so there the pips are thin bars tucked under it.
  const zoom = (n) => Math.round((n * view.w) / W); // the scoreboard stays the same size on screen
  const pipY = zoom(opts.wall ? 17 : 7);
  const pipH = zoom(opts.wall ? 6 : 10);
  const pipW = zoom(10);
  const slot = view.w / Math.max(1, racers.length);
  racers.forEach((r, i) => {
    const x = Math.round(slot * (i + 0.5)) - zoom(18);
    for (let k = 0; k < TANKS_WINS_TO_FINISH; k++) {
      ctx.fillStyle = INK;
      ctx.fillRect(x + k * zoom(13), pipY, pipW, pipH);
      ctx.fillStyle = TANK_COLORS[r.lane] ?? BLUE;
      ctx.fillRect(x + k * zoom(13) + 1, pipY + 1, pipW - 2, pipH - 2);
      if (k >= (r.score ?? 0)) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + k * zoom(13) + 2, pipY + 2, pipW - 4, pipH - 4);
      }
    }
    if (r.id === highlightId) {
      ctx.fillStyle = INK;
      ctx.fillRect(x, zoom(19), zoom(36), 2);
    }
  });

  for (let r = 0; r < maze.rows; r++) {
    for (let c = 0; c < maze.cols; c++) {
      ctx.fillStyle = doom ? ((r + c) % 2 ? "#0d2a1d" : "#113324") : (r + c) % 2 ? "#fbf5ea" : "#f3e9d8";
      ctx.fillRect(maze.left + c * maze.cell, maze.top + r * maze.cell, maze.cell, maze.cell);
    }
  }
  ctx.fillStyle = doom ? "rgba(0, 0, 0, 0.35)" : "rgba(26, 35, 64, 0.16)";
  for (const w of maze.walls) ctx.fillRect(w.x, w.y + 2, w.w, w.h);
  ctx.fillStyle = doom ? "#22c55e" : INK;
  for (const w of maze.walls) ctx.fillRect(w.x, w.y, w.w, w.h);

  for (const [id, ix, iy, power] of arena.items ?? []) {
    const y = Math.round(iy + Math.sin(tSec * 4 + id));
    ctx.fillStyle = "rgba(26, 35, 64, 0.2)"; ctx.fillRect(Math.round(ix) - 6, Math.round(iy) + 8, 13, 2);
    ctx.fillStyle = INK; ctx.fillRect(Math.round(ix) - 8, y - 8, 17, 17);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(Math.round(ix) - 7, y - 7, 15, 15);
    drawPower(ctx, Math.round(ix), y, power, BLUE, 0);
  }

  for (const p of [...racers].sort((a, b) => (a.y ?? 0) - (b.y ?? 0))) {
    if (typeof p.x !== "number" || typeof p.y !== "number") continue;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const color = TANK_COLORS[p.lane] ?? BLUE;
    const aim = p.aim ?? 0;
    const awayFromUs = Math.sin(aim) < -0.2;
    if (p.out) {
      drawFatCat(ctx, x, y + 8, p.look ?? { coat: "ginger" }, { state: "sleep_loaf", t: tSec, seed: p.lane });
      ctx.fillStyle = AMBER;
      for (let k = 0; k < 3; k++) {
        const a = tSec * 5 + (k * Math.PI * 2) / 3;
        ctx.fillRect(Math.round(x + Math.cos(a) * 8) - 1, Math.round(y - 9 + Math.sin(a) * 2) - 1, 2, 2);
      }
      continue;
    }
    // Treads under the cat, barrel behind it when it aims up the screen.
    ctx.fillStyle = INK;
    ctx.fillRect(x - 9, y + 3, 19, 7);
    ctx.fillStyle = color;
    ctx.fillRect(x - 8, y + 4, 17, 5);
    ctx.fillStyle = INK;
    for (let k = 0; k < 4; k++) ctx.fillRect(x - 6 + k * 4, y + 7, 2, 2);
    const [ready, power, charging] = arena.guns?.[p.lane] ?? [];
    const gun = () => {
      const by = awayFromUs ? y : y + 1;
      drawBarrel(ctx, x, by, aim, color);
      // A bean waiting at the end of the barrel means this cat can shoot right now.
      if (!ready || snap.phase === "podium") return;
      const [mx, my] = [Math.round(x + Math.cos(aim) * 17), Math.round(by + Math.sin(aim) * 17)];
      if (power) drawPower(ctx, mx, my, power, color, tSec);
      else {
        ctx.fillStyle = INK; ctx.fillRect(mx - 2, my - 2, 5, 5);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(mx - 1, my - 1, 3, 3);
        ctx.fillStyle = color; ctx.fillRect(mx, my, 1, 1);
      }
    };
    if (charging === POWER.laser) {
      // A dotted line along the way the beam will go, bounces included.
      const path = laserPath(maze, x + Math.cos(aim) * 10, y + Math.sin(aim) * 10, aim);
      ctx.fillStyle = "#ff3b4e";
      for (let k = 0; k + 3 < path.length; k += 2) {
        const len = Math.hypot(path[k + 2] - path[k], path[k + 3] - path[k + 1]);
        for (let d = (tSec * 60) % 6; d < len; d += 6) ctx.fillRect(Math.round(path[k] + ((path[k + 2] - path[k]) * d) / len), Math.round(path[k + 1] + ((path[k + 3] - path[k + 1]) * d) / len), 2, 2);
      }
    } else if (charging && Math.floor(tSec * 20) % 2) drawBeam(ctx, x, y, x + Math.cos(aim) * 500, y + Math.sin(aim) * 500, [[1, color]]);
    if (awayFromUs) gun();
    drawFatCat(ctx, x, y + 6, p.look ?? { coat: "ginger" }, {
      state: snap.phase === "podium" && p.rank === 1 ? "happy" : "idle",
      t: tSec,
      seed: p.lane * 7,
      flip: Math.cos(aim) < 0,
    });
    if (!awayFromUs) gun();
    if (highlightId && p.id === highlightId) drawSelfMarker(ctx, x, y - 13);
  }

  for (const [, kind, lane, , ...pts] of arena.beams ?? []) {
    const layers = kind === POWER.cannon ? [[13, INK], [11, TANK_COLORS[lane] ?? BLUE], [5, "#ffffff"]] : [[3, "#ff3b4e"], [1, "#ffffff"]];
    for (let k = 0; k + 3 < pts.length; k += 2) drawBeam(ctx, pts[k], pts[k + 1], pts[k + 2], pts[k + 3], layers);
  }

  for (const [, lane, bx, by, , , kind] of arena.beans ?? []) {
    const x = Math.round(bx);
    const y = Math.round(by);
    if (kind === SHOT.star) { drawStar(ctx, x, y, TANK_COLORS[lane] ?? BLUE, tSec); continue; }
    if (kind === SHOT.pellet) {
      ctx.fillStyle = INK; ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = AMBER; ctx.fillRect(x, y, 1, 1);
      continue;
    }
    ctx.fillStyle = INK;
    ctx.fillRect(x - 2, y - 2, 5, 5);
    ctx.fillStyle = TANK_COLORS[lane] ?? "#6b4226";
    ctx.fillRect(x - 1, y - 1, 3, 3);
  }
}

/** Draws any Arcade game, sizing the canvas for it: 288x152, or larger where more cats need more room. */
export function drawArcadeFrame(ctx, game, snap, tSec, opts = {}) {
  if (snap.micro) {
    const self = (snap.racers ?? []).findIndex((r) => opts.highlightId && r.id === opts.highlightId);
    drawMicroFrame(ctx, snap.micro, (snap.racers ?? []).map((r) => r.look), tSec, { selfLane: self, wall: opts.wall });
    return;
  }
  if (snap.wild) { drawWildFrame(ctx, snap, tSec, opts); return; }
  if (snap.smash) { drawSmashFrame(ctx, snap, tSec, opts); return; }
  const view = game === "tanks" ? tanksView(snap.racers?.length) : { w: W, h: H };
  if (ctx.canvas && ctx.canvas.width !== view.w) { ctx.canvas.width = view.w; ctx.canvas.height = view.h; }
  ctx.imageSmoothingEnabled = false;
  if (game === "tug") drawTugCanvas(ctx, snap, tSec, opts);
  else if (game === "hockey") drawHockeyCanvas(ctx, snap, tSec, opts);
  else if (game === "tanks") drawTanksCanvas(ctx, snap, tSec, opts);
  else drawDerbyCanvas(ctx, snap, tSec, opts);
}

/**
 * 60fps visual smoother for spectator projection (Wall & remote phone players).
 * Smoothly interpolates numeric positions (progress, x, y, fill, rope, puck) between 10-15Hz network snapshots.
 */
export function createSnapshotSmoother() {
  const racerMem = new Map(); // id -> { progress, x, y, fill }
  let ropeMem = null;
  let puckMem = null;
  let lastRaceId = null;

  const lerp = (cur, target, alpha) => (cur == null ? target : cur + (target - cur) * alpha);

  return {
    reset() {
      racerMem.clear();
      ropeMem = null;
      puckMem = null;
      lastRaceId = null;
    },
    smooth(snap, dtSec = 0.016, opts = {}) {
      if (!snap) return snap;
      if (snap.raceId !== lastRaceId || snap.phase === "idle" || snap.phase === "lobby") {
        racerMem.clear();
        for (const r of snap.racers ?? []) {
          racerMem.set(r.id, { progress: r.progress, x: r.x, y: r.y, fill: r.fill });
        }
        ropeMem = snap.rope ?? null;
        puckMem = snap.puck ? { ...snap.puck } : null;
        lastRaceId = snap.raceId ?? null;
        return snap;
      }
      const skipId = opts.skipId ?? null;
      const alpha = Math.min(1, Math.max(0.18, dtSec * 15));
      const racers = (snap.racers ?? []).map((r) => {
        if (skipId && r.id === skipId) {
          racerMem.set(r.id, { progress: r.progress, x: r.x, y: r.y, fill: r.fill });
          return r;
        }
        const prev = racerMem.get(r.id) ?? {};
        const next = {
          progress: typeof r.progress === "number" ? lerp(prev.progress, r.progress, alpha) : r.progress,
          x: typeof r.x === "number" ? lerp(prev.x, r.x, alpha) : r.x,
          y: typeof r.y === "number" ? lerp(prev.y, r.y, alpha) : r.y,
          fill: typeof r.fill === "number" ? lerp(prev.fill, r.fill, alpha) : r.fill,
        };
        racerMem.set(r.id, next);
        return { ...r, ...next };
      });
      let rope = snap.rope;
      if (typeof rope === "number") {
        ropeMem = lerp(ropeMem, rope, alpha);
        rope = ropeMem;
      }
      let puck = snap.puck;
      if (puck && typeof puck.x === "number" && typeof puck.y === "number") {
        // Snap immediately on goal reset (large jump > 35 units), lerp during normal rally
        const jump = puckMem ? Math.hypot(puck.x - puckMem.x, puck.y - puckMem.y) : 999;
        if (jump > 35) puckMem = { x: puck.x, y: puck.y };
        else puckMem = { x: lerp(puckMem.x, puck.x, alpha), y: lerp(puckMem.y, puck.y, alpha) };
        puck = { ...puckMem };
      }
      return { ...snap, racers, rope, puck };
    },
  };
}
