// Pixel art for Cat Smash, shared by the wall and phones. Zero DOM access.
import { drawFatCat, AMBER, BLUE, INK } from "./cats.mjs";
import { MICRO_COLORS } from "./micro-render.mjs";
import { SMASH_ACT, SMASH_ITEM, SMASH_STOCKS, SMASH_VIEW, smashStageOf } from "./smash.mjs";

const { w: W, h: H } = SMASH_VIEW;

function rect(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function box(ctx, x, y, w, h, fill) {
  rect(ctx, x, y, w, h, INK);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, fill);
}

function dmgColor(dmg) {
  if (dmg >= 140) return "#dc2626";
  if (dmg >= 90) return "#f97316";
  if (dmg >= 45) return "#d97706";
  return INK;
}

function drawStageItem(ctx, x, y, kind, tSec) {
  const rx = Math.round(x);
  const ry = Math.round(y + Math.sin(tSec * 5 + x));
  if (kind === SMASH_ITEM.bomb) {
    // Croissant bomb with lit fuse
    box(ctx, rx - 5, ry - 3, 11, 7, "#d98a3b");
    rect(ctx, rx - 3, ry - 2, 7, 2, "#f6c177");
    rect(ctx, rx, ry - 5, 2, 2, Math.floor(tSec * 14) % 2 ? "#ef4444" : AMBER);
    return;
  }
  if (kind === SMASH_ITEM.hammer) {
    // Golden Latte Whisk / Hammer
    rect(ctx, rx - 1, ry - 1, 3, 7, INK);
    rect(ctx, rx, ry, 1, 5, "#92400e");
    box(ctx, rx - 5, ry - 6, 11, 6, AMBER);
    rect(ctx, rx - 3, ry - 5, 7, 2, "#fef08a");
    return;
  }
  if (kind === SMASH_ITEM.heal) {
    // Matcha Heal Cup
    box(ctx, rx - 4, ry - 4, 9, 9, "#ffffff");
    rect(ctx, rx - 3, ry - 2, 7, 5, "#4ade80");
    rect(ctx, rx - 2, ry - 1, 5, 1, "#ffffff");
    rect(ctx, rx, ry - 3, 1, 5, "#ffffff");
  }
}

function drawPlatform(ctx, plat, doom) {
  if (plat.solid) {
    // Café counter block: crisp ink outline, warm oak/tile top, shaded base
    rect(ctx, plat.x, plat.y, plat.w, plat.h, INK);
    rect(ctx, plat.x + 1, plat.y + 1, plat.w - 2, 5, doom ? "#22c55e" : "#ffffff");
    rect(ctx, plat.x + 1, plat.y + 6, plat.w - 2, plat.h - 7, doom ? "#14532d" : "#c78c52");
    rect(ctx, plat.x + 1, plat.y + plat.h - 4, plat.w - 2, 3, doom ? "#0f3d20" : "#a36d39");
    // Kennko blue stripe along the counter front
    rect(ctx, plat.x + 4, plat.y + 8, plat.w - 8, 3, doom ? "#34d399" : BLUE);
    return;
  }
  // Soft drop-through café shelf
  rect(ctx, plat.x, plat.y, plat.w, plat.h, INK);
  rect(ctx, plat.x + 1, plat.y + 1, plat.w - 2, plat.h - 2, doom ? "#34d399" : AMBER);
  rect(ctx, plat.x + 2, plat.y + 1, plat.w - 4, 1, "#fffbeb");
}

function drawActionFx(ctx, x, y, facing, act, actT, color, tSec) {
  if (act === SMASH_ACT.none || actT <= 0) return;
  if (act === SMASH_ACT.jab || act === SMASH_ACT.air) {
    // Crisp crescent paw slash
    const sx = x + facing * 12;
    const sy = y - 10;
    rect(ctx, sx - 2, sy - 5, 4, 10, INK);
    rect(ctx, sx - 1, sy - 4, 2, 8, "#ffffff");
    rect(ctx, sx + facing * 2, sy - 2, 2, 4, color);
    return;
  }
  if (act === SMASH_ACT.smash || act === SMASH_ACT.hammer) {
    // Big comic smash arc!
    const big = act === SMASH_ACT.hammer;
    const sx = x + facing * (big ? 16 : 13);
    const sy = y - 11;
    const r = big ? 9 : 6;
    rect(ctx, sx - r, sy - r, r * 2, r * 2, INK);
    rect(ctx, sx - r + 1, sy - r + 1, r * 2 - 2, r * 2 - 2, big ? AMBER : color);
    rect(ctx, sx - 2, sy - 2, 4, 4, "#ffffff");
    return;
  }
  if (act === SMASH_ACT.upB) {
    // Espresso Rocket flames below cat!
    const flick = Math.floor(tSec * 28) % 2;
    rect(ctx, x - 5, y + 1, 10, 8, flick ? AMBER : "#f97316");
    rect(ctx, x - 3, y + 1, 6, 5, "#ffffff");
    rect(ctx, x - 6, y + 7, 4, 4, "#e2e8f0");
    rect(ctx, x + 2, y + 8, 4, 4, "#e2e8f0");
  }
}

function drawSelfArrow(ctx, x, y, tSec) {
  const top = Math.round(y + Math.sin(tSec * 7));
  for (let k = 0; k < 4; k++) rect(ctx, x - 3 + k, top + k, 7 - k * 2, 1, INK);
  for (let k = 0; k < 2; k++) rect(ctx, x - 1 + k, top + 1 + k, 3 - k * 2, 1, AMBER);
}

export function drawSmashFrame(ctx, snap, tSec, { highlightId = null, wall = false, doom = false } = {}) {
  if (ctx.canvas && (ctx.canvas.width !== W || ctx.canvas.height !== H)) {
    ctx.canvas.width = W;
    ctx.canvas.height = H;
  }
  ctx.imageSmoothingEnabled = false;

  const sm = snap.smash;
  const stage = smashStageOf(sm?.stage ?? 0);

  ctx.save();
  if (sm?.shake > 0) {
    const mag = Math.min(4, Math.ceil(sm.shake * 14));
    ctx.translate(Math.round(Math.sin(tSec * 90) * mag), Math.round(Math.cos(tSec * 110) * mag));
  }

  // 1) Bright layered café sky & drifting clouds
  rect(ctx, 0, 0, W, H, doom ? "#0a1e15" : stage.sky[0]);
  rect(ctx, 0, Math.round(H * 0.56), W, H, doom ? "#0e291d" : stage.sky[1]);
  const cloudCol = doom ? "rgba(52,211,153,0.12)" : "#ffffff";
  for (const [cx0, cy, spd, cw] of [[0.1, 36, 4, 38], [0.5, 52, 3, 46], [0.85, 28, 5, 32]]) {
    const cx = ((cx0 * W + tSec * spd) % (W + 60)) - 50;
    rect(ctx, cx, cy, cw, 7, cloudCol);
    rect(ctx, cx + 6, cy - 4, cw - 12, 5, cloudCol);
  }

  // 2) Platforms
  for (const plat of stage.platforms) drawPlatform(ctx, plat, doom);

  // 3) Stage items
  for (const [, ix, iy, kind] of sm?.items ?? []) {
    drawStageItem(ctx, ix, iy, kind, tSec);
  }

  // 4) KO Blast Beam from screen edge!
  if (sm?.ko) {
    const [kx, ky, klane, kt] = sm.ko;
    const beamCol = MICRO_COLORS[klane] ?? AMBER;
    const w = Math.max(4, Math.round(kt * 32));
    ctx.save();
    ctx.translate(kx, ky);
    const ang = Math.atan2(H / 2 - ky, W / 2 - kx);
    ctx.rotate(ang);
    rect(ctx, -10, -w, 120, w * 2, beamCol);
    rect(ctx, -10, -Math.round(w * 0.45), 110, Math.max(2, Math.round(w * 0.9)), "#ffffff");
    ctx.restore();
  }

  // 5) Fighters
  const racers = snap.racers ?? [];
  for (const r of racers) {
    if (r.out || typeof r.x !== "number" || typeof r.y !== "number") continue;
    const row = sm?.cats?.[r.lane] ?? [];
    const [dmg = 0, , facing = 1, grounded = 1, act = 0, actT = 0, invulnT = 0, stunT = 0, item = 0] = row;
    const x = Math.round(r.x);
    const y = Math.round(r.y);
    const color = MICRO_COLORS[r.lane] ?? BLUE;

    // Blink softly during spawn invulnerability
    if (invulnT > 0 && Math.floor(tSec * 16) % 2 === 0) {
      // Spawn saucer under cat
      if (y < 70) box(ctx, x - 11, y, 22, 4, "#ffffff");
      continue;
    }

    // Smoke trail while launched in hitstun at medium-high %
    if (stunT > 0 && dmg >= 50) {
      rect(ctx, x - 3, y - 10, 6, 6, dmg >= 100 ? AMBER : "#ffffff");
    }

    // Spawn saucer while dropping in
    if (invulnT > 0.8 && y < 80) box(ctx, x - 11, y, 22, 4, "#ffffff");

    // Color ring / feet shadow on ground
    if (grounded) rect(ctx, x - 7, y - 1, 15, 2, color);

    drawFatCat(ctx, stunT > 0 ? x + Math.round(Math.sin(tSec * 55)) : x, y, r.look ?? { coat: "ginger" }, {
      state: stunT > 0 ? "sleep_loaf" : snap.phase === "podium" && r.rank === 1 ? "happy" : grounded ? "walk" : "idle",
      t: tSec,
      seed: r.lane * 5,
      flip: facing < 0,
    });

    // Held item icon floating next to paw
    if (item === SMASH_ITEM.hammer || item === SMASH_ITEM.bomb) {
      drawStageItem(ctx, x + facing * 10, y - 10, item, tSec);
    }

    // Attack / Special visual arc
    drawActionFx(ctx, x, y, facing, act, actT, color, tSec);

    if (highlightId && r.id === highlightId) drawSelfArrow(ctx, x, y - 26, tSec);
  }

  // 6) Projectiles (Hot Espresso Cups & Croissant Bombs)
  for (const [, kind, lane, sx, sy] of sm?.shots ?? []) {
    const rx = Math.round(sx);
    const ry = Math.round(sy);
    if (kind === 2) {
      drawStageItem(ctx, rx, ry, SMASH_ITEM.bomb, tSec);
    } else {
      box(ctx, rx - 4, ry - 4, 8, 7, "#ffffff");
      rect(ctx, rx - 3, ry - 3, 6, 3, MICRO_COLORS[lane] ?? "#5c3416");
      rect(ctx, rx - 1, ry - 6, 2, 2, "#f8fafc");
    }
  }

  // 7) Impact sparks
  for (const [sx, sy, st, big] of sm?.sparks ?? []) {
    const rad = Math.max(2, Math.round((big ? 11 : 6) * (st / 0.25)));
    rect(ctx, sx - rad, sy - 1, rad * 2, 2, big ? AMBER : "#ffffff");
    rect(ctx, sx - 1, sy - rad, 2, rad * 2, big ? AMBER : "#ffffff");
    rect(ctx, sx - 2, sy - 2, 4, 4, "#ffffff");
  }

  ctx.restore();

  // 8) Classic Smash Bros bottom HUD cards (% damage + stock dots)
  const count = racers.length;
  if (count === 0) return;
  const cardW = Math.min(76, Math.floor((W - 12 - (count - 1) * 6) / count));
  const totalW = count * cardW + (count - 1) * 6;
  const startX = Math.floor((W - totalW) / 2);
  const cardY = H - 23;

  racers.forEach((r, i) => {
    const cx = startX + i * (cardW + 6);
    const row = sm?.cats?.[r.lane] ?? [];
    const dmg = row[0] ?? r.progress ?? 0;
    const stocks = row[1] ?? r.hits ?? 0;
    const color = MICRO_COLORS[r.lane] ?? BLUE;
    const isMe = highlightId && r.id === highlightId;

    box(ctx, cx, cardY, cardW, 20, r.out ? "#e2e8f0" : "#ffffff");
    rect(ctx, cx + 1, cardY + 1, cardW - 2, 3, color);
    if (isMe && !wall) rect(ctx, cx, cardY - 2, cardW, 2, AMBER);

    // Stock pips (left side)
    for (let s = 0; s < SMASH_STOCKS; s++) {
      rect(ctx, cx + 4 + s * 6, cardY + 13, 4, 4, s < stocks ? color : "#cbd5e1");
    }

    // Crisp damage % text (right-aligned)
    ctx.save();
    ctx.font = "900 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = r.out ? "#94a3b8" : dmgColor(dmg);
    ctx.fillText(r.out ? "KO" : `${dmg}%`, cx + cardW - 4, cardY + 12);
    ctx.restore();
  });
}
