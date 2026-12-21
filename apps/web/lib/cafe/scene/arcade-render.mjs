// Shared pure pixel-art arcade renderer (288x152) used by BOTH the Kennko Wall projector
// AND players' mobile phone screens (zero DOM access; byte-identical copy in apps/web/lib/cafe/scene/arcade-render.mjs).
import { drawFatCat, BLUE, AMBER, INK } from "./cats.mjs";
import { TRACK_LENGTH } from "./derby.mjs";

export const ARCADE_W = 288;
export const ARCADE_H = 152;
export const DERBY_TOP = 38;
export const DERBY_LANE_H = 18;
export const DERBY_START_X = 30;
export const DERBY_FINISH_X = 258;

const W = ARCADE_W;
const H = ARCADE_H;
const SPECTATOR_COATS = ["ginger", "tuxedo", "white", "calico", "cream", "tabby", "siamese", "black"];

/** Deterministic mulberry32 PRNG so every phone spawns identical Bean Catch treats & Pour drinks from one seed. */
export function seededRandom(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pixel-art falling items for Bean Catch (8x8)
const ITEM_SPRITES = {
  bean: {
    c: { o: INK, b: "#6b3e26", l: "#9c623e", h: "#c48b5c" },
    rows: ["..oooo..", ".obbbbo.", "obbhobbo", "obbobblo", "obboobbo", "obbbobbo", ".obbbbo.", "..oooo.."],
  },
  matcha: {
    c: { o: INK, g: "#3fa34d", l: "#72d67d", w: "#e8ffe8" },
    rows: ["..oooo..", ".ogllgo.", "ogwllggo", "oggggggo", "oggggggo", "oooooooo", "..oooo.."],
  },
  cup: {
    c: { o: INK, b: BLUE, a: AMBER, w: "#ffffff" },
    rows: ["....oo..", "...oao..", ".oooooo.", "oowwwwoo", "ooaaaaoo", ".obbbbo.", ".obbbbo.", "..oooo.."],
  },
  spill: {
    c: { o: INK, r: "#e63946", i: "#74c0fc", w: "#ffffff" },
    rows: ["...oo...", "..oiio..", ".oiwwio.", "oiiiiiio", "orriirro", ".orrrro.", "..oooo.."],
  },
};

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

export function drawCatchCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const highlightId = opts.highlightId ?? null;
  ctx.fillStyle = doom ? "#071a12" : "#dbeafe";
  ctx.fillRect(0, 0, W, 72);
  ctx.fillStyle = doom ? "#0e2b1d" : "#fef3e2";
  ctx.fillRect(0, 52, W, 72);

  ctx.fillStyle = doom ? "#113a25" : "#4a8b4f";
  for (let bx = 0; bx < W; bx += 22) {
    ctx.fillRect(bx, 74 + ((bx / 22) % 2) * 3, 24, 24);
    ctx.fillStyle = doom ? "#1b593a" : "#62a964";
    ctx.fillRect(bx + 3, 76 + ((bx / 22) % 2) * 3, 14, 8);
    ctx.fillStyle = doom ? "#113a25" : "#4a8b4f";
  }
  ctx.fillStyle = doom ? "#1f3a2e" : "#8c5a37";
  ctx.fillRect(0, 92, W, 32);
  ctx.fillStyle = doom ? "#142920" : "#6b4226";
  for (let fx = 0; fx < W; fx += 14) ctx.fillRect(fx, 92, 1, 32);
  ctx.fillRect(0, 92, W, 1);
  ctx.fillRect(0, 102, W, 2);

  for (let ax = 0; ax < W; ax += 18) {
    const even = (ax / 18) % 2 === 0;
    ctx.fillStyle = even ? (doom ? "#15803d" : BLUE) : (doom ? "#111f19" : "#fff9f0");
    ctx.fillRect(ax, 20, 18, 12);
    ctx.fillRect(ax + 2, 32, 14, 2);
    ctx.fillStyle = INK;
    ctx.fillRect(ax, 34, 18, 1);
  }
  for (let bx = 18; bx < W - 10; bx += 36) {
    ctx.fillStyle = doom ? "#4ade80" : AMBER;
    ctx.fillRect(bx, 35, 3, 3);
    ctx.fillStyle = "#fff9d6";
    ctx.fillRect(bx + 1, 35, 1, 2);
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.14)" : "rgba(255, 214, 112, 0.16)";
    ctx.fillRect(bx - 4, 34, 11, 10);
  }

  const floorY = 124;
  ctx.fillStyle = INK;
  ctx.fillRect(0, floorY - 1, W, 2);
  for (let fy = floorY; fy < H; fy += 8) {
    for (let fx = 0; fx < W; fx += 12) {
      ctx.fillStyle = doom
        ? ((((fx / 12) | 0) + ((fy / 8) | 0)) % 2 === 0 ? "#183326" : "#11241b")
        : ((((fx / 12) | 0) + ((fy / 8) | 0)) % 2 === 0 ? "#e7d8c3" : "#f5ecdf");
      ctx.fillRect(fx, fy, 12, 8);
    }
  }

  for (const it of snap.items ?? []) {
    const ix = Math.round((it.x / 100) * (W - 24) + 12);
    const iy = Math.round(36 + (it.y / 100) * (floorY - 36));
    drawItemSprite(ctx, it.kind, ix, iy);
  }

  for (const r of snap.racers ?? []) {
    const cx = Math.round(((r.x ?? 50) / 100) * (W - 28) + 14);
    const footY = floorY + 2;
    const moving = snap.phase === "racing" && (r.dir ?? 0) !== 0;

    ctx.fillStyle = "rgba(26, 35, 64, 0.20)";
    ctx.fillRect(cx - 7, footY - 1, 14, 2);

    if (r.boosted) {
      ctx.fillStyle = doom ? "#4ade80" : AMBER;
      ctx.fillRect((r.facing ?? 1) > 0 ? cx - 16 : cx + 9, footY - 9, 7, 4);
    }

    drawFatCat(ctx, cx, footY, r.look ?? { coat: "ginger" }, {
      state: moving ? "walk" : r.boosted ? "happy" : "idle",
      t: moving ? tSec * (r.boosted ? 2.0 : 1.5) : tSec,
      seed: r.lane * 5,
      flip: (r.facing ?? 1) < 0,
    });

    if (highlightId && r.id === highlightId) {
      drawSelfMarker(ctx, cx, footY - 19);
    }

    if (r.dizzy) {
      const spin = Math.round(Math.sin(tSec * 18) * 4);
      ctx.fillStyle = AMBER;
      ctx.fillRect(cx - 2 + spin, footY - 19, 2, 2);
      ctx.fillRect(cx + 2 - spin, footY - 18, 2, 2);
    }
  }
}

export function drawPourCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const highlightId = opts.highlightId ?? null;
  drawBrickWall(ctx, 0, 0, W, 50, doom);
  ctx.fillStyle = doom ? "#0d2219" : "#f7f1e7";
  ctx.fillRect(0, 50, W, 68);
  ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.10)" : "rgba(26, 35, 64, 0.08)";
  for (let ty = 50; ty < 118; ty += 9) {
    ctx.fillRect(0, ty, W, 1);
    const off = (Math.floor((ty - 50) / 9) % 2) * 9;
    for (let tx = off; tx < W; tx += 18) ctx.fillRect(tx, ty, 1, 9);
  }
  ctx.fillStyle = INK; ctx.fillRect(62, 43, 42, 4); ctx.fillRect(184, 43, 42, 4);
  ctx.fillStyle = doom ? "#22573d" : "#b37943"; ctx.fillRect(63, 44, 40, 2); ctx.fillRect(185, 44, 40, 2);
  for (const [bx, col] of [[68, BLUE], [79, AMBER], [90, "#6b4226"], [190, AMBER], [201, BLUE], [212, "#3fae5a"]]) {
    ctx.fillStyle = INK; ctx.fillRect(bx, 35, 8, 8);
    ctx.fillStyle = doom ? "#16a34a" : col; ctx.fillRect(bx + 1, 36, 6, 6);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(bx + 2, 38, 4, 2);
  }
  for (const lx of [72, 144, 216]) drawPendantLamp(ctx, lx, 0, doom);

  const counterY = 118;
  drawOakCounter(ctx, counterY, doom);

  const racers = snap.racers ?? [];
  const count = Math.max(1, racers.length);
  const slotW = (W - 20) / count;
  const drink = snap.drink ?? { color: "#c98b54", foam: "#fff6e8", targetMin: 64, targetMax: 78 };

  for (let i = 0; i < racers.length; i++) {
    const r = racers[i];
    const cx = Math.round(10 + slotW * (i + 0.5));
    const cupW = 24;
    const cupH = 54;
    const cupX = Math.round(cx - cupW / 2 - 5);
    const cupY = counterY - cupH;

    ctx.fillStyle = INK;
    ctx.fillRect(cx - 10, 26, 12, 10);
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(cx - 9, 27, 10, 8);
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(cx - 8, 28, 3, 6);
    ctx.fillStyle = AMBER;
    ctx.fillRect(cx - 6, 36, 4, 3);

    if (r.pouring) {
      const wobble = Math.round(Math.sin(tSec * 28 + i));
      ctx.fillStyle = drink.color ?? "#c98b54";
      ctx.fillRect(cx - 5 + wobble, 39, 3, cupY + cupH - 39);
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.fillRect(cupX, cupY, cupW, cupH);

    const fillPct = Math.min(100, Math.max(0, r.fill ?? 0));
    const liqH = Math.round((cupH - 4) * (fillPct / 100));
    if (liqH > 0) {
      const liqY = cupY + cupH - 2 - liqH;
      ctx.fillStyle = drink.color ?? "#c98b54";
      ctx.fillRect(cupX + 2, liqY, cupW - 4, liqH);
      ctx.fillStyle = drink.foam ?? "#fff6e8";
      ctx.fillRect(cupX + 2, liqY, cupW - 4, Math.min(4, liqH));
      if (liqH > 8) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
        ctx.fillRect(cupX + 5, liqY + 3, 5, 4);
        ctx.fillRect(cupX + 13, liqY + 4, 5, 4);
      }
    }

    const tTop = Math.round(cupY + cupH - 2 - (cupH - 4) * (drink.targetMax / 100));
    const tBot = Math.round(cupY + cupH - 2 - (cupH - 4) * (drink.targetMin / 100));
    ctx.fillStyle = "rgba(63, 174, 90, 0.35)";
    ctx.fillRect(cupX + 1, tTop, cupW - 2, Math.max(3, tBot - tTop));
    ctx.fillStyle = "#2b9348";
    ctx.fillRect(cupX - 2, tTop, cupW + 4, 1);
    ctx.fillRect(cupX - 2, tBot, cupW + 4, 1);

    if (r.roundResult === "OVERFLOW!") {
      ctx.fillStyle = drink.color ?? "#c98b54";
      ctx.fillRect(cupX - 4, cupY + 1, 4, 12);
      ctx.fillRect(cupX + cupW, cupY + 2, 4, 10);
    }

    ctx.strokeStyle = highlightId && r.id === highlightId ? AMBER : INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(cupX, cupY, cupW, cupH);

    const catState = r.roundResult === "PERFECT!" ? "happy" : r.pouring ? "barista_pour" : "idle";
    drawFatCat(ctx, cupX + cupW + 10, counterY, r.look ?? { coat: "ginger" }, {
      state: catState,
      apron: false,
      t: tSec,
      seed: i * 11,
    });
    if (highlightId && r.id === highlightId) {
      drawSelfMarker(ctx, cupX + Math.floor(cupW / 2), cupY - 4);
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
  const p0 = racers[0];
  const p1 = racers[1];
  if (p0) {
    const p0x = Math.max(16, centerX - 74);
    ctx.fillStyle = "rgba(26, 35, 64, 0.20)"; ctx.fillRect(p0x - 7, 113, 14, 2);
    drawFatCat(ctx, p0x, 115, p0.look ?? { coat: "ginger" }, {
      state: pulling ? "walk" : p0.rank === 1 ? "happy" : "idle",
      t: tSec * 1.8,
      seed: 1,
      flip: true,
    });
    if (highlightId && p0.id === highlightId) drawSelfMarker(ctx, p0x, 95);
  }
  if (p1) {
    const p1x = Math.min(W - 16, centerX + 74);
    ctx.fillStyle = "rgba(26, 35, 64, 0.20)"; ctx.fillRect(p1x - 7, 113, 14, 2);
    drawFatCat(ctx, p1x, 115, p1.look ?? { coat: "tuxedo" }, {
      state: pulling ? "walk" : p1.rank === 1 ? "happy" : "idle",
      t: tSec * 1.8,
      seed: 2,
      flip: false,
    });
    if (highlightId && p1.id === highlightId) drawSelfMarker(ctx, p1x, 95);
  }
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

export function drawTwinCanvas(ctx, snap, tSec, opts = {}) {
  const doom = Boolean(opts.doom);
  const highlightId = opts.highlightId ?? null;
  drawBrickWall(ctx, 0, 0, W, 56, doom);
  ctx.fillStyle = doom ? "#0d2219" : "#f7f1e7";
  ctx.fillRect(0, 56, W, 46);
  ctx.fillStyle = INK; ctx.fillRect(114, 24, 60, 26);
  ctx.fillStyle = doom ? "#082015" : "#252b3b"; ctx.fillRect(116, 26, 56, 22);
  ctx.fillStyle = doom ? "#4ade80" : "#fff5e0";
  ctx.fillRect(122, 31, 20, 2); ctx.fillRect(122, 36, 36, 1); ctx.fillRect(122, 40, 28, 1); ctx.fillRect(122, 44, 32, 1);
  for (const lx of [68, 220]) drawPendantLamp(ctx, lx, 0, doom);

  ctx.fillStyle = INK; ctx.fillRect(18, 76, 26, 25);
  ctx.fillStyle = "#8d97b3"; ctx.fillRect(19, 77, 24, 23);
  ctx.fillStyle = "#cfd8eb"; ctx.fillRect(21, 79, 20, 7);
  ctx.fillStyle = AMBER; ctx.fillRect(28, 81, 4, 2);
  for (const [sx, col] of [[246, AMBER], [256, BLUE], [266, "#ff6f91"]]) {
    ctx.fillStyle = INK; ctx.fillRect(sx, 85, 6, 16);
    ctx.fillStyle = doom ? "#22c55e" : col; ctx.fillRect(sx + 1, 88, 4, 12);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(sx + 2, 86, 2, 2);
  }

  const racers = snap.racers ?? [];
  const p0 = racers[0];
  const p1 = racers[1];
  if (p0) {
    drawFatCat(ctx, 72, 102, p0.look ?? { coat: "ginger" }, {
      state: snap.step === "brew" ? "barista_pour" : "barista_idle",
      apron: true,
      t: tSec,
      seed: 1,
      flip: false,
    });
    if (highlightId && p0.id === highlightId) drawSelfMarker(ctx, 72, 82);
  }
  if (p1) {
    drawFatCat(ctx, 214, 102, p1.look ?? { coat: "tuxedo" }, {
      state: snap.step === "finish" ? "barista_pour" : "barista_idle",
      apron: true,
      t: tSec,
      seed: 2,
      flip: true,
    });
    if (highlightId && p1.id === highlightId) drawSelfMarker(ctx, 214, 82);
  }

  drawOakCounter(ctx, 101, doom);

  const cupX = snap.step === "brew" ? 96 : 182;
  ctx.fillStyle = INK; ctx.fillRect(cupX, 88, 12, 14);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(cupX + 1, 89, 10, 12);
  ctx.fillStyle = snap.step === "finish" ? (doom ? "#22c55e" : AMBER) : "#8a572a";
  ctx.fillRect(cupX + 2, 93, 8, 7);
}

/** Dispatch helper that renders any of the 6 Kennko arcade games onto a 288x152 canvas context. */
export function drawArcadeFrame(ctx, game, snap, tSec, opts = {}) {
  ctx.imageSmoothingEnabled = false;
  if (game === "catch") drawCatchCanvas(ctx, snap, tSec, opts);
  else if (game === "pour") drawPourCanvas(ctx, snap, tSec, opts);
  else if (game === "tug") drawTugCanvas(ctx, snap, tSec, opts);
  else if (game === "hockey") drawHockeyCanvas(ctx, snap, tSec, opts);
  else if (game === "twin") drawTwinCanvas(ctx, snap, tSec, opts);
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
