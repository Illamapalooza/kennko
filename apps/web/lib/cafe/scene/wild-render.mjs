// Pixel art for Wild Paws, shared by the wall and the phones. Zero DOM access.
import { drawFatCat, AMBER, INK } from "./cats.mjs";
import { MICRO_COLORS } from "./micro-render.mjs";
import { WILD_HP, WILD_TOP, CLOSE_UP, aimLine, closeUpAt, createHillsCache, wildView } from "./wild.mjs";

const hillsNow = createHillsCache();

function rect(ctx, x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function box(ctx, x, y, w, h, fill) { rect(ctx, x, y, w, h, INK); rect(ctx, x + 1, y + 1, w - 2, h - 2, fill); }
function disc(ctx, cx, cy, r, fill) {
  ctx.fillStyle = fill;
  for (let y = -Math.round(r); y <= r; y++) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
    ctx.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2 + 1, 1);
  }
}
function muffin(ctx, x, y) {
  box(ctx, x - 4, y - 1, 9, 6, "#4d94ff");
  box(ctx, x - 5, y - 5, 11, 6, "#c78c52");
  rect(ctx, x - 2, y - 4, 2, 1, INK); rect(ctx, x + 2, y - 3, 2, 1, INK);
}

/** closeUp: a phone sees only the ground around its own cat, so distances have to be judged from the wall. */
export function drawWildFrame(ctx, snap, tSec, { highlightId = null, wall = false, closeUp = false } = {}) {
  const w = snap.wild;
  const { w: W, h: H } = wildView(w.cats.length);
  const mine = closeUp ? snap.racers.find((r) => r.id === highlightId) : null;
  const outW = mine ? CLOSE_UP.w * CLOSE_UP.scale : W;
  const outH = mine ? CLOSE_UP.h * CLOSE_UP.scale + WILD_TOP : H;
  if (ctx.canvas && (ctx.canvas.width !== outW || ctx.canvas.height !== outH)) { ctx.canvas.width = outW; ctx.canvas.height = outH; }
  ctx.imageSmoothingEnabled = false;
  if (mine) {
    const cam = closeUpAt(mine, w.cats.length);
    ctx.save();
    ctx.translate(0, WILD_TOP);
    ctx.scale(CLOSE_UP.scale, CLOSE_UP.scale);
    ctx.translate(-cam.x, -cam.y);
    drawField(ctx, snap, tSec, highlightId, W, H, true);
    ctx.restore();
  } else drawField(ctx, snap, tSec, highlightId, W, H, false);

  rect(ctx, 0, 0, outW, WILD_TOP - 1, "#dfe8ff");
  rect(ctx, 0, WILD_TOP - 1, outW, 1, INK);
  if (wall) return;
  const slot = outW / w.cats.length;
  snap.racers.forEach((r, i) => {
    box(ctx, i * slot + 8, 7, slot - 16, 10, "#ffffff");
    rect(ctx, i * slot + 9, 8, ((slot - 18) * r.progress) / WILD_HP, 8, MICRO_COLORS[r.lane]);
    if (w.turn === r.lane && snap.phase !== "podium") rect(ctx, i * slot + 8, 19, slot - 16, 2, INK);
  });
}

function drawField(ctx, snap, tSec, highlightId, W, H, close) {
  const w = snap.wild;
  rect(ctx, 0, 0, W, H, "#cfe3ff");
  for (const [x, y, v] of [[0.1, 44, 4], [0.45, 60, 3], [0.8, 40, 5]]) {
    const cx = ((x * W + tSec * v) % (W + 50)) - 40;
    rect(ctx, cx, y, 34, 7, "#ffffff"); rect(ctx, cx + 7, y - 4, 18, 5, "#ffffff");
  }

  const hills = hillsNow(w);
  for (let x = 0; x < W; x++) {
    const y = Math.round(hills[x]);
    rect(ctx, x, y, 1, H - y, "#c78c52");
    rect(ctx, x, y + 14, 1, H - y, "#b67b43");
    rect(ctx, x, y, 1, 5, "#7fce8b");
    rect(ctx, x, y - 1, 1, 1, INK);
  }

  const over = snap.phase === "podium";
  snap.racers.forEach((r) => {
    const x = Math.round(r.x);
    const y = Math.round(r.y);
    const color = MICRO_COLORS[r.lane];
    const theirTurn = !over && w.stage === "aim" && w.turn === r.lane && snap.phase === "racing";
    const hurt = w.stage === "boom" && w.boom?.hurt.some(([lane]) => lane === r.lane);
    drawFatCat(ctx, hurt ? x + Math.round(Math.sin(tSec * 60)) : x, y, r.look ?? { coat: "ginger" }, {
      state: r.out ? "sleep_loaf" : over && r.rank === 1 ? "happy" : r.walking ? "walk" : "idle", t: tSec, seed: r.lane * 5, flip: r.walking ? r.walking < 0 : Math.cos(r.aim ?? 0) < 0,
    });
    if (r.out) return;
    box(ctx, x - 11, y - 29, 23, 5, "#ffffff");
    rect(ctx, x - 10, y - 28, (21 * r.progress) / WILD_HP, 3, color);
    if (theirTurn) {
      box(ctx, x - 11, y - 25, 23, 4, "#ffffff");
      rect(ctx, x - 10, y - 24, 21 * (r.stamina ?? 1), 2, AMBER);
      const top = y - 38 + Math.round(Math.sin(tSec * 6));
      for (let k = 0; k < 5; k++) rect(ctx, x - 4 + k, top + k, 9 - k * 2, 1, INK);
      for (let k = 0; k < 3; k++) rect(ctx, x - 2 + k, top + 1 + k, 5 - k * 2, 1, AMBER);
    }
    // Only your own phone shows your aim, never the wall. It is thin while you wait for your turn.
    if (close && r.id === highlightId && !over && snap.phase === "racing") {
      const { x: ax, y: ay, len } = aimLine(r, r.aim, r.power);
      const line = (size, fill) => { for (let d = 0; d <= len; d++) rect(ctx, ax + Math.cos(r.aim) * d - size / 2, ay + Math.sin(r.aim) * d - size / 2, size, size, fill); };
      if (theirTurn) line(5, INK);
      line(theirTurn ? 3 : 2, color);
    }
  });

  if (w.shot) {
    const [, x, y] = w.shot;
    if (y > WILD_TOP || close) muffin(ctx, x, y);
    else for (let k = 0; k < 4; k++) rect(ctx, x - k, WILD_TOP + 4 + k, k * 2 + 1, 1, INK); // above the picture: show where it is
  }
  if (w.stage === "boom" && w.boom && w.boom.x > 0 && w.boom.x < W) {
    const age = 1.6 - w.left;
    if (age < 0.45) { const r = 8 + age * 50; disc(ctx, w.boom.x, w.boom.y, r + 1, INK); disc(ctx, w.boom.x, w.boom.y, r, AMBER); disc(ctx, w.boom.x, w.boom.y, r * 0.6, "#ffffff"); }
    for (let k = 0; k < 9; k++) {
      const a = k * 0.7 + 3.4;
      rect(ctx, w.boom.x + Math.cos(a) * 60 * age, w.boom.y + Math.sin(a) * 60 * age + 90 * age * age, 2, 2, k % 2 ? "#c78c52" : "#4d94ff");
    }
  }
}
