// Kennko Wall Arcade Host (Cat Derby, Bean Catch, Perfect Pour).
// Pixel art renders on #derby-canvas (288x152); ALL text, name tags, badges, countdowns, and podiums
// render as razor-sharp HTML vector stickers inside #derby-ui (zero blurry canvas fillText!).
import { drawCat, COAT_COLOURS, COSMETICS, BARISTA_COSMETICS, BLUE, AMBER, INK } from "./scene/cats.mjs";
import { createDerbyEngine, TRACK_LENGTH } from "./scene/derby.mjs";
import { createBeanCatchEngine, createPerfectPourEngine } from "./scene/arcade.mjs";
import { createTugOfBrewEngine, createAirHockeyEngine, createTwinBaristasEngine } from "./scene/duel-games.mjs";
import { createRealtimeChannel } from "./derby-realtime.mjs";

const W = 288;
const H = 152;
const DERBY_TOP = 38;
const DERBY_LANE_H = 18;
const DERBY_START_X = 30;
const DERBY_FINISH_X = 258;

const CONFETTI_COLORS = [BLUE, AMBER, "#ffffff", "#ff6f91", "#3fae5a"];
const SPECTATOR_COATS = ["ginger", "tuxedo", "white", "calico", "cream", "tabby", "siamese", "black"];

// Side-profile 4-legged galloping cat sprites (18x12, facing right ->).
const RUN_FRAMES = [
  [
    "..........oo..oo..",
    ".........ofpoofpo.",
    ".........offffffo.",
    "........oocffffko.",
    ".ooo....offffefwo.",
    "offfooooffffffwpo.",
    ".oofffdfdffffffo..",
    "..offfffffffffo...",
    "..offfaaaaaaffo...",
    ".oofoo.....oofoo..",
    "ofoo.........oofo.",
    "oo.............oo.",
  ],
  [
    "..........oo..oo..",
    ".........ofpoofpo.",
    ".........offffffo.",
    "oo......oocffffko.",
    ".ofo....offffefwo.",
    "..ofooooffffffwpo.",
    "..offfdfdffffffo..",
    "..offfffffffffo...",
    "...offaaaaaaffo...",
    "....oofo..oofo....",
    ".....oofooofo.....",
    "......oo..oo......",
  ],
];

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

function lookupCos(key) {
  if (!key) return null;
  return COSMETICS[key] ?? BARISTA_COSMETICS[key] ?? null;
}

function drawRunningCat(ctx, x, y, look, frameIdx, flip = false) {
  const l = typeof look === "string" ? { coat: look } : look ?? {};
  const pal = COAT_COLOURS[l.coat] ?? COAT_COLOURS.ginger;
  const sprite = RUN_FRAMES[frameIdx & 1];
  const sw = sprite[0].length;
  const yOff = frameIdx & 1 ? -1 : 0;
  const px = (c) => x + (flip ? sw - 1 - c : c);

  for (let r = 0; r < sprite.length; r++) {
    const line = sprite[r];
    for (let c = 0; c < sw; c++) {
      const ch = line[c];
      if (ch === ".") continue;
      ctx.fillStyle = pal[ch] ?? INK;
      ctx.fillRect(px(c), y + yOff + r, 1, 1);
    }
  }

  const neck = lookupCos(l.neck);
  if (neck) {
    const cols = Object.values(neck.colours);
    const c1 = neck.colours.b ?? neck.colours.a ?? cols[0] ?? BLUE;
    const c2 = neck.colours.w ?? neck.colours.d ?? cols[1] ?? "#ffffff";
    const c3 = neck.colours.a ?? c1;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fillRect(px(9 + i), y + yOff + 6, 1, 2);
    }
    ctx.fillStyle = c1; ctx.fillRect(px(7), y + yOff + 5, 2, 1);
    ctx.fillStyle = c3; ctx.fillRect(px(5 + (frameIdx & 1)), y + yOff + 4, 2, 1);
  }

  const hat = lookupCos(l.hat);
  if (hat) {
    const headY = y + yOff + Math.min(0, hat.dy);
    hat.rows.forEach((line, r) => {
      for (let c = 0; c < Math.min(line.length, 9); c++) {
        if (line[c] === ".") continue;
        ctx.fillStyle = hat.colours[line[c]] ?? INK;
        ctx.fillRect(px(7 + c), headY + r, 1, 1);
      }
    });
  }

  const face = lookupCos(l.face);
  if (face) {
    ctx.fillStyle = face.colours.k ?? face.colours.b ?? face.colours.p ?? INK;
    ctx.fillRect(px(13), y + yOff + 4, 2, 2);
  }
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

function formatSec(ms) {
  return `${(ms / 1000).toFixed(2)}s`;
}

function gameTitle(game) {
  if (game === "catch") return "Bean Catch";
  if (game === "pour") return "Perfect Pour";
  if (game === "tug") return "Tug-of-Brew";
  if (game === "hockey") return "Cafe Air Hockey";
  if (game === "twin") return "Twin Baristas";
  return "Kennko Cat Derby";
}

export function createDerbyHost({ canvas, uiEl, boardEl, getCafeCats, sfx, config, theme = "classic" }) {
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  let themeId = theme;
  const isDoom = () => themeId === "doomsday";

  const engines = {
    derby: createDerbyEngine(),
    catch: createBeanCatchEngine(),
    pour: createPerfectPourEngine(),
    tug: createTugOfBrewEngine(),
    hockey: createAirHockeyEngine(),
    twin: createTwinBaristasEngine(),
  };
  let activeGame = "derby";
  const currentEngine = () => engines[activeGame];

  let leaderboard = {
    todayLeaders: [],
    weeklyChamps: [],
  };
  let audienceCats = []; // real checked-in visitors + barista cats from the cafe
  let lbTab = 0;
  let lastBroadcast = 0;
  let lastTick = performance.now();
  let confetti = [];
  let raf = 0;
  let demoTimer = null;

  function stopDemoSim() {
    clearInterval(demoTimer);
    demoTimer = null;
  }

  function switchGame(nextGame) {
    const valid = ["derby", "catch", "pour", "tug", "hockey", "twin"].includes(nextGame) ? nextGame : "derby";
    if (valid !== activeGame) {
      currentEngine().reset();
      activeGame = valid;
    }
  }

  const channel = createRealtimeChannel({
    supabaseUrl: config?.supabaseUrl,
    anonKey: config?.supabaseAnonKey,
    topic: "derby:shop",
    onBroadcast(event, payload) {
      if (event === "derby_join") {
        if (payload?.game && currentEngine().snapshot().phase === "idle") {
          switchGame(payload.game);
        }
        const res = currentEngine().join(payload);
        if (res.ok && res.lobbyStarted) sfx?.play("join");
        broadcastState(true);
      } else if (event === "derby_input") {
        const res = currentEngine().input(payload);
        if (res?.boostActivated || res?.dashed) sfx?.playArcade?.("boost");
        if (res?.result === "PERFECT!") sfx?.playArcade?.("pourPerfect");
        else if (res?.result === "GREAT!") sfx?.playArcade?.("pourGreat");
        else if (res?.result === "OVERFLOW!") sfx?.playArcade?.("pourOverflow");
      } else if (event === "derby_ping") {
        broadcastState(true);
      }
    },
  });

  function broadcastState(force = false) {
    const now = performance.now();
    if (!force && now - lastBroadcast < 220) return;
    lastBroadcast = now;
    const snap = currentEngine().snapshot();
    channel.send("derby_state", {
      game: activeGame,
      mode: snap.mode ?? "party",
      maxPlayers: snap.maxPlayers ?? 6,
      roomCode: snap.roomCode ?? null,
      phase: snap.phase,
      raceId: snap.raceId,
      remainingMs: snap.remainingMs,
      round: snap.round ?? null,
      totalRounds: snap.totalRounds ?? null,
      drink: snap.drink ? { name: snap.drink.name, targetMin: snap.drink.targetMin, targetMax: snap.drink.targetMax } : null,
      rope: snap.rope ?? null,
      ticket: snap.ticket ?? null,
      step: snap.step ?? null,
      teamScore: snap.teamScore ?? null,
      combo: snap.combo ?? null,
      ordersDone: snap.ordersDone ?? null,
      winner: snap.winner,
      racers: snap.racers.map((r) => ({
        id: r.id,
        name: r.name,
        lane: r.lane,
        progress: r.progress,
        score: r.score ?? 0,
        rank: r.rank,
        boosted: Boolean(r.boosted),
        usedBoost: Boolean(r.usedBoost),
        locked: Boolean(r.locked),
        roundResult: r.roundResult ?? null,
        finishedMs: r.finishedMs ?? null,
        isBot: r.isBot,
      })),
    });
  }

  async function fetchLeaderboard() {
    if (!config?.apiUrl) return;
    try {
      const res = await fetch(`${config.apiUrl.replace(/\/+$/, "")}/v1/derby/leaderboard`);
      if (res.ok) {
        leaderboard = await res.json();
        renderLeaderboardCard();
      }
    } catch { /* offline */ }
  }

  async function submitRace(payload) {
    if (!payload) return;
    // Broadcast result so participating checked-in phones can record it via their verified session.
    channel.send("derby_race_result", payload);
    if (!config?.apiUrl || !config?.deviceToken) {
      setTimeout(() => { void fetchLeaderboard(); }, 2000);
      setTimeout(() => { void fetchLeaderboard(); }, 5000);
      return;
    }
    try {
      const res = await fetch(`${config.apiUrl.replace(/\/+$/, "")}/v1/derby/races`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.deviceToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.leaderboard) {
          leaderboard = data.leaderboard;
          renderLeaderboardCard();
        }
        if (Array.isArray(data.rewards)) {
          channel.send("derby_rewards", { raceId: payload.raceId, rewards: data.rewards });
        }
      }
    } catch { /* offline */ }
  }

  function renderLeaderboardCard() {
    if (!boardEl) return;
    const snap = currentEngine().snapshot();
    const active = snap.phase !== "idle" && snap.phase !== "cooldown";
    const todayRows = leaderboard.todayLeaders ?? leaderboard.todayFastest ?? [];
    const weekRows = leaderboard.weeklyChamps ?? [];
    const hasAny = todayRows.length > 0 || weekRows.length > 0;
    if (active || !hasAny) {
      boardEl.hidden = true;
      return;
    }
    boardEl.hidden = false;
    const isToday = lbTab === 0;
    const title = isToday ? "🏆 TODAY" : "🏆 WEEKLY";
    const list = (isToday ? todayRows : weekRows).length ? (isToday ? todayRows : weekRows) : (isToday ? weekRows : todayRows);
    const titleEl = boardEl.querySelector("h3");
    const listEl = boardEl.querySelector("ol");
    if (titleEl) titleEl.textContent = title;
    if (listEl) {
      listEl.replaceChildren(
        ...list.slice(0, 3).map((r, i) => {
          const li = document.createElement("li");
          const rank = document.createElement("strong");
          rank.textContent = i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉";
          const name = document.createElement("span");
          name.textContent = r.catName;
          const stat = document.createElement("em");
          const pts = typeof r.arcadePoints === "number" ? `${r.arcadePoints} pts` : r.bestTimeMs ? formatSec(r.bestTimeMs) : `${r.wins ?? 1}W`;
          stat.textContent = pts;
          li.append(rank, name, stat);
          return li;
        }),
      );
    }
  }

  function spawnConfetti() {
    confetti = Array.from({ length: 48 }, () => ({
      x: Math.random() * W,
      y: -Math.random() * 40,
      vx: (Math.random() - 0.5) * 40,
      vy: 30 + Math.random() * 40,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      size: Math.random() > 0.45 ? 3 : 2,
    }));
  }

  // ---------- Pixel-Art Game Renderers (NO canvas text!) ----------
  function drawDerbyCanvas(snap, tSec) {
    const doom = isDoom();
    // Rich cafe stadium backdrop (Latverian emerald in Doomsday theme)
    ctx.fillStyle = doom ? "#0a1f16" : "#fff5f0";
    ctx.fillRect(0, 0, W, H);

    // Top spectator gallery behind wooden railing
    ctx.fillStyle = doom ? "#0d2b1e" : "#dce9ff";
    ctx.fillRect(0, 0, W, 34);
    // Festive bunting pennants
    for (let bx = 8; bx < W - 8; bx += 14) {
      ctx.fillStyle = (bx / 14) % 2 === 0 ? (doom ? "#16a34a" : BLUE) : (doom ? "#f5c451" : AMBER);
      ctx.fillRect(bx, 18, 9, 4);
      ctx.fillRect(bx + 2, 22, 5, 2);
      ctx.fillRect(bx + 4, 24, 1, 1);
    }
    // Cheering audience behind the wooden railing: real non-racing cafe visitors & baristas first!
    const racerNames = new Set(snap.racers.map((r) => (r.name ?? "").toLowerCase()));
    const realSpectators = audienceCats.filter((c) => !racerNames.has((c.name ?? "").toLowerCase()));
    const fallbackSpectators = SPECTATOR_COATS.map((coat, idx) => ({
      look: { coat, ...(idx % 3 === 0 ? { hat: "beanie" } : idx % 4 === 1 ? { face: "sunnies" } : {}) },
    }));
    const crowd = [...realSpectators, ...fallbackSpectators].slice(0, 12);
    for (let i = 0; i < crowd.length; i++) {
      const sx = 8 + i * 23;
      const bob = Math.round(Math.abs(Math.sin(tSec * (snap.phase === "racing" ? 7 : 4) + i * 1.15)) * -2);
      drawCat(ctx, sx, 22 + bob, crowd[i].look, { rows: 10 });
    }
    // Cafe wooden railing
    ctx.fillStyle = "#8c5a37";
    ctx.fillRect(0, 32, W, 4);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 31, W, 1);
    ctx.fillRect(0, 36, W, 1);

    // Warm wood/cafe racetrack lanes (or Latverian steel lanes in Doomsday)
    const laneCount = Math.max(snap.mode === "duel" ? 2 : 4, snap.racers.length);
    for (let i = 0; i < laneCount; i++) {
      const y = DERBY_TOP + i * DERBY_LANE_H;
      ctx.fillStyle = doom
        ? (i % 2 === 0 ? "#132920" : "#0f221a")
        : (i % 2 === 0 ? "#fff9f0" : "#eef4ff");
      ctx.fillRect(0, y, W, DERBY_LANE_H);
      // Lane divider dashes
      ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.25)" : "rgba(0, 85, 255, 0.22)";
      for (let dx = 6; dx < W; dx += 12) {
        ctx.fillRect(dx, y + DERBY_LANE_H - 1, 6, 1);
      }
      // Distance markers (25m, 50m, 75m)
      ctx.fillStyle = "rgba(255, 184, 48, 0.45)";
      for (const m of [0.25, 0.5, 0.75]) {
        const mx = Math.round(DERBY_START_X + (DERBY_FINISH_X - DERBY_START_X) * m);
        ctx.fillRect(mx, y + 2, 2, DERBY_LANE_H - 4);
      }
    }

    // Start line (blue/white) & Checkered Finish line
    ctx.fillStyle = BLUE;
    ctx.fillRect(DERBY_START_X, DERBY_TOP, 2, laneCount * DERBY_LANE_H);
    for (let y = DERBY_TOP; y < DERBY_TOP + laneCount * DERBY_LANE_H; y += 4) {
      for (let x = 0; x < 3; x++) {
        ctx.fillStyle = ((y / 4 + x) | 0) % 2 === 0 ? INK : "#ffffff";
        ctx.fillRect(DERBY_FINISH_X + x * 4, y, 4, 4);
      }
    }

    // Racers
    const leaderId = snap.phase === "racing" ? snap.racers.find((r) => r.rank === 1)?.id : null;
    for (const r of snap.racers) {
      const yBase = DERBY_TOP + r.lane * DERBY_LANE_H + 1;
      const x = Math.round(DERBY_START_X + (DERBY_FINISH_X - DERBY_START_X - 16) * (r.progress / TRACK_LENGTH));
      const running = snap.phase === "racing" && r.finishedMs === null;

      if (r.boosted) {
        // Blazing Espresso Boost speed lines & amber/blue trail
        ctx.fillStyle = AMBER;
        ctx.fillRect(x - 14, yBase + 6, 12, 4);
        ctx.fillStyle = BLUE;
        ctx.fillRect(x - 20, yBase + 8, 8, 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - 8, yBase + 7, 5, 2);
      } else if (running) {
        const puff = Math.floor(tSec * 14 + r.lane) % 3;
        ctx.fillStyle = "rgba(13, 27, 61, 0.25)";
        ctx.fillRect(x - 4 - puff * 2, yBase + 12, 3, 2);
        ctx.fillRect(x - 8 - puff, yBase + 11, 2, 2);
      }

      if (running) {
        const strideHz = r.boosted ? 16 : 11;
        const frameIdx = Math.floor(tSec * strideHz + r.lane) & 1;
        drawRunningCat(ctx, x, yBase + 3, r.look, frameIdx, false);
      } else {
        drawCat(ctx, x, yBase, r.look);
      }

      if (leaderId && r.id === leaderId && r.progress > 3) {
        drawCrown(ctx, x + 6, yBase - 4);
      }
    }
  }

  function drawCatchCanvas(snap, tSec) {
    const doom = isDoom();
    // Backdrop
    ctx.fillStyle = doom ? "#0a1f16" : "#fff8f0";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.08)" : "rgba(0, 85, 255, 0.06)";
    for (let gx = 0; gx < W; gx += 16) ctx.fillRect(gx, 0, 1, H);
    for (let gy = 0; gy < H; gy += 16) ctx.fillRect(0, gy, W, 1);

    // Striped awning along top
    for (let ax = 0; ax < W; ax += 18) {
      ctx.fillStyle = (ax / 18) % 2 === 0 ? (doom ? "#15803d" : BLUE) : (doom ? "#11181c" : "#ffffff");
      ctx.fillRect(ax, 22, 18, 10);
      ctx.fillStyle = INK;
      ctx.fillRect(ax, 32, 18, 1);
    }

    // Checkered cafe floor at bottom
    const floorY = 124;
    ctx.fillStyle = INK;
    ctx.fillRect(0, floorY - 1, W, 2);
    for (let fy = floorY; fy < H; fy += 8) {
      for (let fx = 0; fx < W; fx += 12) {
        ctx.fillStyle = doom
          ? ((((fx / 12) | 0) + ((fy / 8) | 0)) % 2 === 0 ? "#183326" : "#11241b")
          : ((((fx / 12) | 0) + ((fy / 8) | 0)) % 2 === 0 ? "#ffe8cc" : "#fff5e6");
        ctx.fillRect(fx, fy, 12, 8);
      }
    }

    // Falling treats
    for (const it of snap.items ?? []) {
      const ix = Math.round((it.x / 100) * (W - 24) + 12);
      const iy = Math.round(34 + (it.y / 100) * (floorY - 34));
      drawItemSprite(ctx, it.kind, ix, iy);
    }

    // Player cats running left/right along the floor
    for (const r of snap.racers) {
      const rx = Math.round((r.x / 100) * (W - 28) + 6);
      const ry = floorY - 11;
      const moving = snap.phase === "racing" && r.dir !== 0;

      if (r.boosted) {
        ctx.fillStyle = AMBER;
        ctx.fillRect(r.facing > 0 ? rx - 8 : rx + 18, ry + 5, 7, 4);
      }

      if (moving) {
        const frameIdx = Math.floor(tSec * (r.boosted ? 16 : 12) + r.lane) & 1;
        drawRunningCat(ctx, rx, ry, r.look, frameIdx, r.facing < 0);
      } else {
        drawCat(ctx, rx + 2, ry - 4, r.look, { flip: r.facing < 0 });
      }

      if (r.dizzy) {
        const spin = Math.round(Math.sin(tSec * 18) * 3);
        ctx.fillStyle = AMBER;
        ctx.fillRect(rx + 6 + spin, ry - 4, 2, 2);
        ctx.fillRect(rx + 10 - spin, ry - 3, 2, 2);
      }
    }
  }

  function drawPourCanvas(snap, tSec) {
    const doom = isDoom();
    // Subway-tile espresso bar backsplash
    ctx.fillStyle = doom ? "#0d2219" : "#fff9f2";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.1)" : "rgba(13, 27, 61, 0.08)";
    for (let ty = 24; ty < 118; ty += 10) {
      ctx.fillRect(0, ty, W, 1);
      const off = ((ty / 10) % 2) * 10;
      for (let tx = off; tx < W; tx += 20) ctx.fillRect(tx, ty, 1, 10);
    }

    // Espresso bar counter
    const counterY = 118;
    ctx.fillStyle = doom ? "#116638" : BLUE;
    ctx.fillRect(0, counterY, W, H - counterY);
    ctx.fillStyle = doom ? "#4ade80" : "#003fc0";
    ctx.fillRect(0, counterY + 4, W, 3);
    ctx.fillStyle = INK;
    ctx.fillRect(0, counterY - 1, W, 2);

    const count = Math.max(1, snap.racers.length);
    const slotW = (W - 20) / count;
    const drink = snap.drink ?? { color: "#c98b54", foam: "#fff6e8", targetMin: 64, targetMax: 78 };

    for (let i = 0; i < snap.racers.length; i++) {
      const r = snap.racers[i];
      const cx = Math.round(10 + slotW * (i + 0.5));
      const cupW = 24;
      const cupH = 54;
      const cupX = Math.round(cx - cupW / 2 - 4);
      const cupY = counterY - cupH;

      // Overhead espresso spout
      ctx.fillStyle = "#4b5563";
      ctx.fillRect(cx - 8, 28, 8, 7);
      ctx.fillStyle = AMBER;
      ctx.fillRect(cx - 6, 35, 4, 3);
      ctx.fillStyle = INK;
      ctx.fillRect(cx - 9, 27, 10, 1);

      // Animated pouring stream
      if (r.pouring) {
        const wobble = Math.round(Math.sin(tSec * 28 + i));
        ctx.fillStyle = drink.color;
        ctx.fillRect(cx - 5 + wobble, 38, 3, cupY + cupH - 38);
      }

      // Clear iced-coffee cup body
      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
      ctx.fillRect(cupX, cupY, cupW, cupH);

      // Liquid fill
      const fillPct = Math.min(100, Math.max(0, r.fill ?? 0));
      const liqH = Math.round((cupH - 4) * (fillPct / 100));
      if (liqH > 0) {
        const liqY = cupY + cupH - 2 - liqH;
        ctx.fillStyle = drink.color;
        ctx.fillRect(cupX + 2, liqY, cupW - 4, liqH);
        // Foam layer on top
        ctx.fillStyle = drink.foam;
        ctx.fillRect(cupX + 2, liqY, cupW - 4, Math.min(4, liqH));
        // Floating ice cubes
        if (liqH > 8) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
          ctx.fillRect(cupX + 5, liqY + 3, 5, 4);
          ctx.fillRect(cupX + 13, liqY + 4, 5, 4);
        }
      }

      // Target sweet-spot zone markers (glowing amber/green band)
      const tTop = Math.round(cupY + cupH - 2 - (cupH - 4) * (drink.targetMax / 100));
      const tBot = Math.round(cupY + cupH - 2 - (cupH - 4) * (drink.targetMin / 100));
      ctx.fillStyle = "rgba(63, 174, 90, 0.35)";
      ctx.fillRect(cupX + 1, tTop, cupW - 2, Math.max(3, tBot - tTop));
      ctx.fillStyle = "#2b9348";
      ctx.fillRect(cupX - 2, tTop, cupW + 4, 1);
      ctx.fillRect(cupX - 2, tBot, cupW + 4, 1);

      // Overflow splash
      if (r.roundResult === "OVERFLOW!") {
        ctx.fillStyle = drink.color;
        ctx.fillRect(cupX - 4, cupY + 1, 4, 12);
        ctx.fillRect(cupX + cupW, cupY + 2, 4, 10);
      }

      // Cup outline
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(cupX, cupY, cupW, cupH);

      // Customer's pixel cat standing proudly beside their cup!
      drawCat(ctx, cupX + cupW + 1, counterY - 16, r.look);
    }
  }

  function drawTugCanvas(snap, tSec) {
    const doom = isDoom();
    ctx.fillStyle = doom ? "#091b14" : "#fff5f0";
    ctx.fillRect(0, 0, W, H);
    // Countertop arena
    ctx.fillStyle = doom ? "#143525" : "#dce9ff";
    ctx.fillRect(0, 24, W, 92);
    ctx.fillStyle = doom ? "#116638" : BLUE;
    ctx.fillRect(0, 116, W, 36);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 115, W, 2);

    // Center line & win zones
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.25)" : "rgba(0, 85, 255, 0.2)";
    ctx.fillRect(W / 2 - 1, 34, 2, 80);
    ctx.fillStyle = doom ? "#22c55e" : AMBER;
    ctx.fillRect(46, 34, 2, 80);
    ctx.fillRect(W - 48, 34, 2, 80);

    const ropeOffset = Math.round(((snap.rope ?? 0) / 100) * 90);
    const centerX = Math.round(W / 2 + ropeOffset);
    const ropeY = 92;

    // Tug rope
    ctx.fillStyle = doom ? "#f5c451" : "#8a572a";
    ctx.fillRect(centerX - 72, ropeY, 144, 3);
    ctx.fillStyle = INK;
    ctx.fillRect(centerX - 72, ropeY - 1, 144, 1);
    ctx.fillRect(centerX - 72, ropeY + 3, 144, 1);

    // Center prize: glowing Doomsday Multiverse Relic OR giant Kennko Iced Latte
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
    }

    // Two rival cats pulling on opposite ends
    const bob = Math.floor(tSec * 10) % 2;
    const p0 = snap.racers[0];
    const p1 = snap.racers[1];
    if (p0) drawCat(ctx, Math.max(8, centerX - 80), ropeY - 10 - bob, p0.look, { flip: true });
    if (p1) drawCat(ctx, Math.min(W - 22, centerX + 66), ropeY - 10 - (1 - bob), p1.look, { flip: false });
  }

  function drawHockeyCanvas(snap, tSec) {
    const doom = isDoom();
    ctx.fillStyle = doom ? "#071811" : "#eef6ff";
    ctx.fillRect(0, 0, W, H);
    // Rink border & center circle
    ctx.strokeStyle = doom ? "#22c55e" : BLUE;
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 26, W - 16, H - 34);
    ctx.fillStyle = doom ? "rgba(74, 222, 128, 0.2)" : "rgba(0, 85, 255, 0.15)";
    ctx.fillRect(W / 2 - 1, 26, 2, H - 34);
    ctx.strokeRect(W / 2 - 18, 26 + (H - 34) / 2 - 18, 36, 36);

    const rinkTop = 28;
    const rinkH = H - 38;
    const p0 = snap.racers[0];
    const p1 = snap.racers[1];
    const drawPaddle = (p, x, flip) => {
      if (!p) return;
      const py = Math.round(rinkTop + ((p.y ?? 50) / 100) * rinkH);
      ctx.fillStyle = INK; ctx.fillRect(x - 3, py - 14, 6, 28);
      ctx.fillStyle = doom ? (p.lane === 0 ? "#22c55e" : "#f5c451") : (p.lane === 0 ? BLUE : AMBER);
      ctx.fillRect(x - 2, py - 13, 4, 26);
      drawCat(ctx, flip ? x + 4 : x - 18, py - 8, p.look, { flip });
    };
    drawPaddle(p0, 28, false);
    drawPaddle(p1, W - 28, true);

    // Puck (glowing emerald orb in Doomsday, coffee bean puck in Classic)
    const puck = snap.puck ?? { x: 50, y: 50 };
    const px = Math.round(10 + (puck.x / 100) * (W - 20));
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
    void tSec;
  }

  function drawTwinCanvas(snap, tSec) {
    const doom = isDoom();
    ctx.fillStyle = doom ? "#0b2218" : "#fff8f0";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = doom ? "#116638" : BLUE;
    ctx.fillRect(0, 102, W, 50);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 101, W, 2);

    // Station 1 (Brewer, left) & Station 2 (Finisher, right)
    const p0 = snap.racers[0];
    const p1 = snap.racers[1];
    const bob = Math.floor(tSec * 6) % 2;
    if (p0) drawCat(ctx, 64, 86 - (snap.step === "brew" ? bob : 0), p0.look, { flip: false });
    if (p1) drawCat(ctx, 204, 86 - (snap.step === "finish" ? bob : 0), p1.look, { flip: true });

    // Active cup sliding from Brewer (x=96) to Finisher (x=184)
    const cupX = snap.step === "brew" ? 96 : 182;
    ctx.fillStyle = INK; ctx.fillRect(cupX, 88, 12, 14);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(cupX + 1, 89, 10, 12);
    ctx.fillStyle = snap.step === "finish" ? (doom ? "#22c55e" : AMBER) : "#8a572a";
    ctx.fillRect(cupX + 2, 93, 8, 7);
  }

  function drawConfetti() {
    for (const p of confetti) {
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
  }

  // ---------- Crisp Vector HTML HUD (Razor-Sharp Text!) ----------
  function renderHud(snap) {
    if (!uiEl) return;
    const active = snap.phase !== "idle" && snap.phase !== "cooldown";
    uiEl.hidden = !active;
    if (!active) {
      uiEl.replaceChildren();
      return;
    }

    const frag = document.createDocumentFragment();

    // Non-intrusive Lobby mode: keep the cozy live cat cafe visible!
    // Show a compact top-center Lobby card + over-head callout on the starter cat + green checkmarks on joined cats.
    if (snap.phase === "lobby") {
      const card = document.createElement("div");
      card.className = "arcade-lobby-card";
      const top = document.createElement("div");
      top.className = "arcade-lobby-top";
      const tEl = document.createElement("span");
      tEl.className = "arcade-lobby-title";
      tEl.textContent = `🏁 ${gameTitle(activeGame)} Lobby`;
      const maxP = snap.maxPlayers ?? 6;
      const cEl = document.createElement("span");
      cEl.className = "arcade-lobby-count";
      cEl.textContent = snap.roomCode ? `Code ${snap.roomCode} · ${snap.racers.length}/${maxP}` : `${snap.racers.length}/${maxP}`;
      top.append(tEl, cEl);

      const slots = document.createElement("div");
      slots.className = "arcade-lobby-slots";
      for (let i = 0; i < maxP; i++) {
        const r = snap.racers[i];
        const s = document.createElement("span");
        s.className = r ? "arcade-slot is-joined" : "arcade-slot";
        s.textContent = r ? `✓ ${r.name}` : `Slot ${i + 1}`;
        slots.append(s);
      }

      const hint = document.createElement("div");
      hint.className = "arcade-lobby-hint";
      hint.textContent = maxP === 2
        ? "2P Duel · Auto-starts when Player 2 joins!"
        : "Scan QR to join · Starts at 6/6 or from POS";
      card.append(top, slots, hint);
      frag.append(card);

      // Float popovers directly over the heads of cats currently standing in the cafe!
      const cafe = getCafeCats?.();
      const cafeCats = [...(cafe?.visitors ?? []), ...(cafe?.customers ?? [])].filter((c) => c.phase === "in" && c.name);
      snap.racers.forEach((r, idx) => {
        const match = cafeCats.find((c) => c.name.toLowerCase() === r.name.toLowerCase());
        if (!match) return;
        const pop = document.createElement("div");
        pop.className = idx === 0 ? "arcade-cat-pop" : "arcade-cat-pop is-check";
        pop.style.left = `${((match.x / W) * 100).toFixed(1)}%`;
        pop.style.top = `${(((match.y - 16) / H) * 100).toFixed(1)}%`;
        pop.textContent = idx === 0 ? `🏁 Let's play ${gameTitle(activeGame)}!` : "✓ Joined!";
        frag.append(pop);
      });

      uiEl.replaceChildren(frag);
      return;
    }

    // 1. Crisp Header Pill Bar (countdown / racing / podium)
    const head = document.createElement("div");
    head.className = "arcade-head";
    const title = document.createElement("span");
    title.className = "arcade-title";
    title.textContent = gameTitle(activeGame);
    const sub = document.createElement("span");
    sub.className = "arcade-sub";
    if (snap.phase === "lobby") {
      sub.textContent = `Scan QR to Join · ${snap.racers.length}/6`;
    } else if (snap.phase === "countdown") {
      sub.textContent = "Get Ready!";
    } else if (snap.phase === "podium") {
      sub.textContent = `${snap.winner?.name ?? "Cat"} Wins!`;
    } else if (activeGame === "derby") {
      sub.textContent = "Tap Fast + Espresso Boost!";
    } else if (activeGame === "catch") {
      sub.textContent = `Time ${Math.ceil(snap.remainingMs / 1000)}s`;
    } else if (activeGame === "pour") {
      sub.textContent = `${snap.drink?.name ?? "Drink"} · ${snap.round}/${snap.totalRounds}`;
    } else if (activeGame === "tug") {
      sub.textContent = `Tap Fast! · ${Math.ceil(snap.remainingMs / 1000)}s`;
    } else if (activeGame === "hockey") {
      const s0 = snap.racers[0]?.score ?? 0;
      const s1 = snap.racers[1]?.score ?? 0;
      sub.textContent = `${s0} - ${s1} · First to 5`;
    } else if (activeGame === "twin") {
      sub.textContent = `${snap.ticket?.name ?? "Order"} · Team ${snap.teamScore ?? 0}/${snap.targetScore ?? 500} pts`;
    }
    head.append(title, sub);
    frag.append(head);

    // 2. Crisp Floating Cat Name + Score Pills
    if (snap.phase !== "podium") {
      if (activeGame === "derby") {
        for (const r of snap.racers) {
          const yPct = ((DERBY_TOP + r.lane * DERBY_LANE_H + DERBY_LANE_H * 0.5) / H) * 100;
          const tag = document.createElement("div");
          tag.className = `arcade-tag is-lane${r.rank === 1 && snap.phase === "racing" ? " is-leader" : ""}`;
          tag.style.left = "1.5%";
          tag.style.top = `${yPct.toFixed(1)}%`;
          tag.textContent = r.rank === 1 && snap.phase === "racing" ? `👑 ${r.name}` : r.name;
          frag.append(tag);
        }
      } else if (activeGame === "catch") {
        for (const r of snap.racers) {
          const xPct = (((r.x / 100) * (W - 28) + 15) / W) * 100;
          const tag = document.createElement("div");
          tag.className = `arcade-tag${r.rank === 1 && r.score > 0 ? " is-leader" : ""}`;
          tag.style.left = `${xPct.toFixed(1)}%`;
          tag.style.top = "72%";
          const sc = document.createElement("em");
          sc.textContent = `${r.score}`;
          tag.append(r.name, " ", sc);
          frag.append(tag);
        }
        for (const pop of snap.popups ?? []) {
          const el = document.createElement("div");
          el.className = `arcade-popup ${pop.good ? "is-good" : "is-bad"}`;
          el.style.left = `${pop.x}%`;
          el.style.top = `${Math.max(25, Math.min(72, pop.y * 0.72))}%`;
          el.textContent = pop.text;
          frag.append(el);
        }
      } else if (activeGame === "pour") {
        const count = Math.max(1, snap.racers.length);
        const slotW = (W - 20) / count;
        snap.racers.forEach((r, i) => {
          const cxPct = ((10 + slotW * (i + 0.5)) / W) * 100;
          const tag = document.createElement("div");
          tag.className = `arcade-tag${r.rank === 1 && r.score > 0 ? " is-leader" : ""}`;
          tag.style.left = `${cxPct.toFixed(1)}%`;
          tag.style.top = "95%";
          const sc = document.createElement("em");
          sc.textContent = `${r.score}pts`;
          tag.append(r.name, " ", sc);
          frag.append(tag);

          if (r.roundResult) {
            const pop = document.createElement("div");
            pop.className = `arcade-popup ${r.roundResult === "OVERFLOW!" ? "is-bad" : "is-good"}`;
            pop.style.left = `${cxPct.toFixed(1)}%`;
            pop.style.top = "38%";
            pop.textContent = r.roundResult;
            frag.append(pop);
          }
        });
      }
    }

    // 3. Giant Crisp Countdown Number
    if (snap.phase === "countdown") {
      const cd = document.createElement("div");
      cd.className = "arcade-count";
      cd.textContent = String(Math.max(1, Math.ceil(snap.remainingMs / 1000)));
      frag.append(cd);
    }

    // 4. Crisp Kennko Sticker Podium
    if (snap.phase === "podium") {
      const pod = document.createElement("div");
      pod.className = "arcade-podium";
      const h4 = document.createElement("h4");
      h4.textContent = `🏆 ${gameTitle(activeGame)} Podium`;
      const ol = document.createElement("ol");
      const top3 = [...snap.racers].sort((a, b) => a.rank - b.rank).slice(0, 3);
      top3.forEach((r, idx) => {
        const li = document.createElement("li");
        if (idx === 0) li.className = "is-first";
        const rank = document.createElement("strong");
        rank.textContent = idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉";
        const name = document.createElement("span");
        name.textContent = r.name;
        const stat = document.createElement("em");
        stat.textContent = activeGame === "derby" && r.finishedMs ? formatSec(r.finishedMs) : `${r.score ?? 0} pts`;
        li.append(rank, name, stat);
        ol.append(li);
      });
      pod.append(h4, ol);
      frag.append(pod);
    }

    uiEl.replaceChildren(frag);
  }

  function frame(now) {
    const dtMs = Math.min(100, Math.max(0, now - lastTick));
    lastTick = now;

    const eng = currentEngine();
    const events = eng.tick(dtMs);
    for (const ev of events) {
      if (ev.type === "countdown") sfx?.playArcade?.("countdown");
      if (ev.type === "raceStarted") sfx?.playArcade?.("go");
      if (ev.type === "sfx") sfx?.playArcade?.(ev.kind);
      if (ev.type === "raceFinished") {
        sfx?.playArcade?.("win");
        spawnConfetti();
        if (ev.payload) void submitRace(ev.payload);
      }
      if (ev.type === "cooldownStarted" || ev.type === "idle") {
        renderLeaderboardCard();
      }
    }

    const snap = eng.snapshot();
    const showCanvas = snap.phase === "countdown" || snap.phase === "racing" || snap.phase === "podium";
    canvas.hidden = !showCanvas;

    if (showCanvas) {
      ctx.clearRect(0, 0, W, H);
      const tSec = now / 1000;
      if (activeGame === "catch") drawCatchCanvas(snap, tSec);
      else if (activeGame === "pour") drawPourCanvas(snap, tSec);
      else if (activeGame === "tug") drawTugCanvas(snap, tSec);
      else if (activeGame === "hockey") drawHockeyCanvas(snap, tSec);
      else if (activeGame === "twin") drawTwinCanvas(snap, tSec);
      else drawDerbyCanvas(snap, tSec);

      if (snap.phase === "podium") {
        const dt = dtMs / 1000;
        for (const p of confetti) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > H) { p.y = -4; p.x = Math.random() * W; }
        }
        drawConfetti();
      }
    }

    renderHud(snap);
    if (snap.phase !== "idle") broadcastState(events.length > 0);
    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);
  renderLeaderboardCard();
  void fetchLeaderboard();
  const lbInterval = setInterval(() => {
    lbTab = 1 - lbTab;
    renderLeaderboardCard();
  }, 10_000);
  const pollInterval = setInterval(() => {
    if (currentEngine().snapshot().phase === "idle") void fetchLeaderboard();
  }, 60_000);

  return {
    setTheme(next) {
      themeId = typeof next === "string" && next ? next : "classic";
    },
    setAudience(visitors = [], baristaCats = []) {
      const seen = new Set();
      const next = [];
      for (const c of [...visitors, ...baristaCats]) {
        if (!c || !c.look) continue;
        const k = (c.name ?? "").toLowerCase() || JSON.stringify(c.look);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ name: c.name ?? "", look: c.look });
      }
      audienceCats = next;
    },
    openLobbyFromPos(game = "derby") {
      stopDemoSim();
      switchGame(game);
      const res = currentEngine().openLobby();
      if (res.ok && !res.alreadyOpen) sfx?.play("join");
      broadcastState(true);
      renderLeaderboardCard();
    },
    startRaceFromPos(game) {
      stopDemoSim();
      if (game && currentEngine().snapshot().phase === "idle") switchGame(game);
      const res = currentEngine().startRace();
      if (res.ok) sfx?.play("preparing");
      broadcastState(true);
      renderLeaderboardCard();
    },
    cancelFromPos() {
      stopDemoSim();
      currentEngine().reset();
      broadcastState(true);
      renderLeaderboardCard();
    },
    openLobbyDemo(game = "derby") {
      stopDemoSim();
      switchGame(game);
      const eng = currentEngine();
      eng.reset();
      eng.join({ customerId: "demo-1", name: "Mochi", look: { coat: "ginger", neck: "checkered-scarf" } });
      eng.join({ customerId: "demo-2", name: "Biko", look: { coat: "tuxedo", hat: "beanie" } });
      sfx?.play("join");
      renderLeaderboardCard();
    },
    startDemo(game = "derby") {
      stopDemoSim();
      switchGame(game);
      const eng = currentEngine();
      eng.reset();
      const demoRacers = themeId === "doomsday"
        ? [
            { customerId: "demo-1", name: "Iron Cat", look: { coat: "ginger", hat: "iron-helm" } },
            { customerId: "demo-2", name: "Spidey", look: { coat: "tabby", face: "spidey-mask" } },
            { customerId: "demo-3", name: "Wolverine", look: { coat: "tuxedo", hat: "wolverine-mask", held: "wolverine-claws" } },
            { customerId: "demo-4", name: "Doctor Doom", look: { coat: "black", hat: "doom-hood", face: "doom-mask", neck: "doom-cloak" } },
          ]
        : [
            { customerId: "demo-1", name: "Mochi", look: { coat: "ginger", neck: "checkered-scarf" } },
            { customerId: "demo-2", name: "Biko", look: { coat: "tuxedo", hat: "beanie" } },
            { customerId: "demo-3", name: "Yuzu", look: { coat: "calico", hat: "flower-crown" } },
            { customerId: "demo-4", name: "Nori", look: { coat: "cream", face: "round-glasses", neck: "bow-tie" } },
          ];
      for (const r of demoRacers) eng.join(r);
      eng.startRace();

      let ticks = 0;
      demoTimer = setInterval(() => {
        const s = eng.snapshot();
        if (s.phase !== "racing") {
          if (ticks > 0 && (s.phase === "podium" || s.phase === "cooldown" || s.phase === "idle")) stopDemoSim();
          return;
        }
        ticks++;
        if (activeGame === "derby") {
          for (let i = 0; i < demoRacers.length; i++) {
            const id = demoRacers[i].customerId;
            const tap = (ticks + i) % (i % 2 === 0 ? 2 : 3) !== 0 ? 1 : 0;
            const boost = ticks === 18 + i * 9;
            const res = eng.input({ customerId: id, taps: tap, boost });
            if (res?.boostActivated) sfx?.playArcade?.("boost");
          }
        } else if (activeGame === "catch") {
          const r1 = eng.input({ customerId: "demo-1", dir: Math.sin(ticks / 7) > 0 ? 1 : -1, dash: ticks % 30 === 0 });
          eng.input({ customerId: "demo-2", dir: Math.cos(ticks / 9) > 0 ? 1 : -1, dash: false });
          if (r1?.dashed) sfx?.playArcade?.("boost");
        } else if (activeGame === "pour") {
          const m = s.racers.find((r) => r.id === "demo-1");
          const b = s.racers.find((r) => r.id === "demo-2");
          if (m && !m.locked) {
            const rm = eng.input({ customerId: "demo-1", pouring: (m.fill ?? 0) < (s.drink?.targetMin ?? 65) + 5 });
            if (rm?.result === "PERFECT!") sfx?.playArcade?.("pourPerfect");
            else if (rm?.result === "GREAT!") sfx?.playArcade?.("pourGreat");
          }
          if (b && !b.locked) {
            const rb = eng.input({ customerId: "demo-2", pouring: (b.fill ?? 0) < (s.drink?.targetMin ?? 65) - 4 });
            if (rb?.result === "PERFECT!") sfx?.playArcade?.("pourPerfect");
            else if (rb?.result === "GREAT!") sfx?.playArcade?.("pourGreat");
          }
        }
      }, 120);
      renderLeaderboardCard();
    },
    destroy() {
      stopDemoSim();
      cancelAnimationFrame(raf);
      clearInterval(lbInterval);
      clearInterval(pollInterval);
      channel.close();
    },
  };
}
