// Kennko Cat Derby Wall Host: renders the 6-lane pixel track + podium overlay + rotating Leaderboard card.
import { drawCat, COAT_COLOURS, COSMETICS, BARISTA_COSMETICS, BLUE, AMBER, INK } from "./scene/cats.mjs";
import { createDerbyEngine, TRACK_LENGTH } from "./scene/derby.mjs";
import { createRealtimeChannel } from "./derby-realtime.mjs";

const W = 288;
const H = 152;
const LANE_TOP = 30;
const LANE_H = 19;
const START_X = 20;
const FINISH_X = 256;

const CONFETTI_COLORS = [BLUE, AMBER, "#ffffff", "#ff6f91", "#3fae5a"];

// Side-profile 4-legged galloping cat sprites (18x12, facing right ->).
// Frame 0: extended stride (front legs forward, hind legs back).
// Frame 1: gathered stride (all four paws tucked under torso).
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

function lookupCos(key) {
  if (!key) return null;
  return COSMETICS[key] ?? BARISTA_COSMETICS[key] ?? null;
}

function drawRunningCat(ctx, x, y, look, frameIdx) {
  const l = typeof look === "string" ? { coat: look } : look ?? {};
  const pal = COAT_COLOURS[l.coat] ?? COAT_COLOURS.ginger;
  const sprite = RUN_FRAMES[frameIdx & 1];
  const yOff = frameIdx & 1 ? -1 : 0; // slight vertical gallop arc on gathered frame

  for (let r = 0; r < sprite.length; r++) {
    const line = sprite[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === ".") continue;
      ctx.fillStyle = pal[ch] ?? INK;
      ctx.fillRect(x + c, y + yOff + r, 1, 1);
    }
  }

  // Neck cosmetic (e.g. checkered-scarf, bandana) fluttering at the collar
  const neck = lookupCos(l.neck);
  if (neck) {
    const cols = Object.values(neck.colours);
    const c1 = neck.colours.b ?? neck.colours.a ?? cols[0] ?? BLUE;
    const c2 = neck.colours.w ?? neck.colours.d ?? cols[1] ?? "#ffffff";
    const c3 = neck.colours.a ?? c1;
    // Collar band + fluttering tail behind neck
    ctx.fillStyle = c1; ctx.fillRect(x + 9, y + yOff + 6, 4, 2);
    ctx.fillStyle = c2; ctx.fillRect(x + 10, y + yOff + 6, 1, 1); ctx.fillRect(x + 12, y + yOff + 7, 1, 1);
    ctx.fillStyle = c1; ctx.fillRect(x + 6, y + yOff + 5, 3, 1);
    ctx.fillStyle = c3; ctx.fillRect(x + 4 + (frameIdx & 1), y + yOff + 4, 2, 1);
  }

  // Hat cosmetic perched on the side-profile head
  const hat = lookupCos(l.hat);
  if (hat) {
    const headX = x + 7;
    const headY = y + yOff + Math.min(0, hat.dy);
    hat.rows.forEach((line, r) => {
      for (let c = 0; c < line.length; c++) {
        if (line[c] === ".") continue;
        // Scale down wide hats slightly so they sit cleanly on the 8px side head
        if (c > 8) continue;
        ctx.fillStyle = hat.colours[line[c]] ?? INK;
        ctx.fillRect(headX + c, headY + r, 1, 1);
      }
    });
  }

  // Face cosmetic (glasses / sunnies / blush) on the side profile
  const face = lookupCos(l.face);
  if (face) {
    const fc = face.colours.k ?? face.colours.b ?? face.colours.p ?? INK;
    ctx.fillStyle = fc;
    ctx.fillRect(x + 12, y + yOff + 4, 3, 2);
  }
}

function formatSec(ms) {
  return `${(ms / 1000).toFixed(2)}s`;
}

export function createDerbyHost({ canvas, boardEl, sfx, config }) {
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const engine = createDerbyEngine();
  let leaderboard = { todayFastest: [], weeklyChamps: [] };
  let lbTab = 0; // 0 = Today's Fastest, 1 = Weekly Champs
  let lastBroadcast = 0;
  let lastTick = performance.now();
  let confetti = [];
  let raf = 0;

  const channel = createRealtimeChannel({
    supabaseUrl: config?.supabaseUrl,
    anonKey: config?.supabaseAnonKey,
    topic: "derby:shop",
    onBroadcast(event, payload) {
      if (event === "derby_join") {
        const res = engine.join(payload);
        if (res.ok && res.lobbyStarted) sfx?.play("join");
        broadcastState(true);
      } else if (event === "derby_input") {
        engine.input(payload);
      } else if (event === "derby_ping") {
        broadcastState(true);
      }
    },
  });

  function broadcastState(force = false) {
    const now = performance.now();
    if (!force && now - lastBroadcast < 250) return;
    lastBroadcast = now;
    const snap = engine.snapshot();
    channel.send("derby_state", {
      phase: snap.phase,
      raceId: snap.raceId,
      remainingMs: snap.remainingMs,
      winner: snap.winner,
      racers: snap.racers.map((r) => ({
        id: r.id,
        name: r.name,
        lane: r.lane,
        progress: r.progress,
        rank: r.rank,
        boosted: r.boosted,
        usedBoost: r.usedBoost,
        finishedMs: r.finishedMs,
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
    } catch { /* offline: keep last leaderboard */ }
  }

  async function submitRace(payload) {
    if (!payload || !config?.apiUrl || !config?.deviceToken) return;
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
    } catch { /* offline: ignore cleanly */ }
  }

  function renderLeaderboardCard() {
    if (!boardEl) return;
    const snap = engine.snapshot();
    const active = snap.phase !== "idle" && snap.phase !== "cooldown";
    const rows = lbTab === 0 ? leaderboard.todayFastest : leaderboard.weeklyChamps;
    const hasAny = (leaderboard.todayFastest?.length ?? 0) > 0 || (leaderboard.weeklyChamps?.length ?? 0) > 0;
    if (active || !hasAny) {
      boardEl.hidden = true;
      return;
    }
    boardEl.hidden = false;
    const title = lbTab === 0 ? "Cat Derby · Today's Fastest" : "Cat Derby · Weekly Champs";
    const list = rows?.length ? rows : (lbTab === 0 ? leaderboard.weeklyChamps : leaderboard.todayFastest) ?? [];
    const titleEl = boardEl.querySelector("h3");
    const listEl = boardEl.querySelector("ol");
    if (titleEl) titleEl.textContent = title;
    if (listEl) {
      listEl.replaceChildren(
        ...list.slice(0, 3).map((r, i) => {
          const li = document.createElement("li");
          const rank = document.createElement("strong");
          rank.textContent = `#${i + 1}`;
          const name = document.createElement("span");
          name.textContent = r.catName;
          const stat = document.createElement("em");
          stat.textContent = lbTab === 0 && r.bestTimeMs ? formatSec(r.bestTimeMs) : `${r.wins ?? 1}W`;
          li.append(rank, name, stat);
          return li;
        }),
      );
    }
  }

  function spawnConfetti() {
    confetti = Array.from({ length: 40 }, () => ({
      x: Math.random() * W,
      y: -Math.random() * 40,
      vx: (Math.random() - 0.5) * 35,
      vy: 28 + Math.random() * 35,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      size: Math.random() > 0.5 ? 3 : 2,
    }));
  }

  function drawTrack(snap, tSec) {
    ctx.clearRect(0, 0, W, H);
    const active = snap.phase !== "idle" && snap.phase !== "cooldown";
    canvas.hidden = !active;
    if (!active) return;

    // Cream sticker track card over cafe floor
    ctx.fillStyle = "rgba(255, 245, 240, 0.94)";
    ctx.fillRect(6, 6, W - 12, H - 12);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(7, 7, W - 14, H - 14);

    // Header strip
    ctx.fillStyle = BLUE;
    ctx.fillRect(8, 8, W - 16, 18);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 9px monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const headerText =
      snap.phase === "lobby"
        ? `CAT DERBY · SCAN QR TO JOIN! (${snap.racers.length}/6)`
        : snap.phase === "countdown"
          ? `GET READY... ${Math.max(1, Math.ceil(snap.remainingMs / 1000))}!`
          : snap.phase === "racing"
            ? "KENNKO CAT DERBY · TAP FAST!"
            : `FINISH! ${snap.winner?.name ?? "Cat"} WINS!`;
    ctx.fillText(headerText, 14, 17);

    // 6 lanes
    const laneCount = Math.max(4, snap.racers.length);
    for (let i = 0; i < laneCount; i++) {
      const y = LANE_TOP + i * LANE_H;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#eef4ff";
      ctx.fillRect(10, y, W - 20, LANE_H - 1);
      // Distance ticks
      ctx.fillStyle = "rgba(0, 85, 255, 0.16)";
      for (const mark of [0.25, 0.5, 0.75]) {
        ctx.fillRect(Math.round(START_X + (FINISH_X - START_X) * mark), y + 2, 1, LANE_H - 5);
      }
    }

    // Checkered finish line
    for (let y = LANE_TOP; y < LANE_TOP + laneCount * LANE_H; y += 4) {
      for (let x = 0; x < 2; x++) {
        ctx.fillStyle = ((y / 4 + x) | 0) % 2 === 0 ? INK : "#ffffff";
        ctx.fillRect(FINISH_X + x * 4, y, 4, 4);
      }
    }

    // Draw cats in their lanes
    for (const r of snap.racers) {
      const yBase = LANE_TOP + r.lane * LANE_H + 1;
      const x = Math.round(START_X + (FINISH_X - START_X - 14) * (r.progress / TRACK_LENGTH));
      const running = snap.phase === "racing" && r.finishedMs === null;

      // Boost steam trail & dust puffs behind hind paws
      if (r.boosted) {
        ctx.fillStyle = AMBER;
        ctx.fillRect(x - 10, yBase + 6, 8, 4);
        ctx.fillStyle = BLUE;
        ctx.fillRect(x - 14, yBase + 8, 5, 2);
      } else if (running) {
        const puff = Math.floor(tSec * 12 + r.lane) % 3;
        ctx.fillStyle = "rgba(13, 27, 61, 0.22)";
        ctx.fillRect(x - 3 - puff, yBase + 11, 2, 2);
      }

      if (running) {
        const strideHz = r.boosted ? 16 : 11;
        const frameIdx = Math.floor(tSec * strideHz + r.lane) & 1;
        drawRunningCat(ctx, x, yBase + 3, r.look, frameIdx);
      } else {
        drawCat(ctx, x, yBase, r.look);
      }

      // Name label beside/behind cat
      ctx.font = "bold 7px monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = INK;
      ctx.fillText(r.name.slice(0, 10), 12, yBase + 9);
    }

    // Podium overlay banner
    if (snap.phase === "podium") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.fillRect(48, 36, W - 96, 84);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 36, W - 96, 84);

      ctx.fillStyle = AMBER;
      ctx.fillRect(50, 38, W - 100, 16);
      ctx.fillStyle = INK;
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText("PODIUM", W / 2, 46);

      const top3 = [...snap.racers].sort((a, b) => a.rank - b.rank).slice(0, 3);
      top3.forEach((r, i) => {
        const py = 66 + i * 17;
        ctx.textAlign = "left";
        ctx.fillStyle = i === 0 ? BLUE : INK;
        ctx.font = "bold 8px monospace";
        ctx.fillText(`#${i + 1} ${r.name}`, 60, py);
        ctx.textAlign = "right";
        ctx.fillText(r.finishedMs ? formatSec(r.finishedMs) : "—", W - 60, py);
      });

      // Confetti particles
      for (const p of confetti) {
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
    }
  }

  function frame(now) {
    const dtMs = Math.min(100, Math.max(0, now - lastTick));
    lastTick = now;

    const events = engine.tick(dtMs);
    for (const ev of events) {
      if (ev.type === "countdown") sfx?.play("preparing");
      if (ev.type === "raceStarted") sfx?.play("ready");
      if (ev.type === "raceFinished") {
        sfx?.play("done");
        spawnConfetti();
        void submitRace(ev.payload);
      }
      if (ev.type === "cooldownStarted" || ev.type === "idle") {
        renderLeaderboardCard();
      }
    }

    const snap = engine.snapshot();
    if (snap.phase === "podium") {
      const dt = dtMs / 1000;
      for (const p of confetti) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > H) { p.y = -4; p.x = Math.random() * W; }
      }
    }

    drawTrack(snap, now / 1000);
    if (snap.phase !== "idle") broadcastState(events.length > 0);
    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);
  void fetchLeaderboard();
  const lbInterval = setInterval(() => {
    lbTab = 1 - lbTab;
    renderLeaderboardCard();
  }, 10_000);
  const pollInterval = setInterval(() => {
    if (engine.snapshot().phase === "idle") void fetchLeaderboard();
  }, 60_000);

  let demoActive = false;
  let demoTickTimer = null;

  function stopDemoSim() {
    demoActive = false;
    clearInterval(demoTickTimer);
    demoTickTimer = null;
  }

  return {
    /** Barista tapped "Open Lobby" on POS: waits until 6/6 join or barista taps "Start Race". */
    openLobbyFromPos() {
      stopDemoSim();
      const res = engine.openLobby();
      if (res.ok && !res.alreadyOpen) sfx?.play("join");
      broadcastState(true);
      renderLeaderboardCard();
    },
    /** Barista tapped "Start Race" on POS: launches 3-2-1-GO countdown immediately. */
    startRaceFromPos() {
      stopDemoSim();
      const res = engine.startRace();
      if (res.ok) sfx?.play("preparing");
      broadcastState(true);
      renderLeaderboardCard();
    },
    /** Barista tapped "Close Derby" on POS: returns wall to normal cat cafe. */
    cancelFromPos() {
      stopDemoSim();
      engine.reset();
      broadcastState(true);
      renderLeaderboardCard();
    },
    /** Dev/demo helper: starts a live demo race immediately (bypassing cooldown) with simulated taps + boost. */
    startDemo() {
      stopDemoSim();
      engine.reset();
      engine.join({ customerId: "demo-1", name: "Mochi", look: { coat: "ginger", neck: "checkered-scarf" } });
      engine.join({ customerId: "demo-2", name: "Biko", look: { coat: "tuxedo", hat: "beanie" } });
      engine.startRace();
      demoActive = true;
      let ticks = 0;
      demoTickTimer = setInterval(() => {
        const s = engine.snapshot();
        if (s.phase === "racing") {
          ticks++;
          engine.input({ customerId: "demo-1", taps: 1, boost: ticks === 28 });
          engine.input({ customerId: "demo-2", taps: ticks % 2 === 0 ? 1 : 0, boost: ticks === 45 });
        } else if (s.phase === "podium" || s.phase === "cooldown" || s.phase === "idle") {
          if (ticks > 0) stopDemoSim();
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
