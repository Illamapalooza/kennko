// Kennko Arcade projector host: every game in ./scene/arcade-list.mjs.
// Games play locally on players' phones at 60fps for 0ms lag; the Wall smoothly projects them at 60fps on #derby-canvas.
import { BLUE, AMBER } from "./scene/cats.mjs";
import { createDerbyEngine } from "./scene/derby.mjs";
import { WALL_GAMES, isWallGame } from "./scene/arcade-list.mjs";
import { createBotDriver } from "./scene/arcade-bots.mjs";
import { MICRO_IDS, createMicroDuelEngine, isMicroGame } from "./scene/micro-duel.mjs";
import { MICRO_COLORS } from "./scene/micro-render.mjs";
import { TEAM_NAMES, isTeamGame, pointText } from "./scene/micro-games.mjs";
import { createTugOfBrewEngine, createAirHockeyEngine } from "./scene/duel-games.mjs";
import { createCatTanksEngine, tanksView } from "./scene/tanks.mjs";
import { createWildEngine, wildNews } from "./scene/wild.mjs";
import {
  ARCADE_W as W,
  ARCADE_H as H,
  DERBY_TOP,
  DERBY_LANE_H,
  drawArcadeFrame,
  createSnapshotSmoother,
  seededRandom,
} from "./scene/arcade-render.mjs";
import { createRealtimeChannel } from "./derby-realtime.mjs";
import { createTableStage } from "./table-stage.mjs";
import { SIGNED, createChecker } from "./tables/sign.mjs";

const CONFETTI_COLORS = [BLUE, AMBER, "#ffffff", "#ff6f91", "#3fae5a"];

function formatSec(ms) {
  return `${(ms / 1000).toFixed(2)}s`;
}

const gameTitle = (game) => WALL_GAMES[game] ?? WALL_GAMES.derby;

export function createDerbyHost({ canvas, uiEl, boardEl, tableEl, getCafeCats, onCatAction, onLive, sfx, config, theme = "classic" }) {
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  let themeId = theme;
  const isDoom = () => themeId === "doomsday";

  let matchSeed = Math.floor(Math.random() * 1e9) || 1;
  let prng = seededRandom(matchSeed);
  const sharedRand = () => prng();
  const reseed = (next = Math.floor(Math.random() * 1e9) || 1) => {
    matchSeed = next;
    prng = seededRandom(matchSeed);
  };
  const smoother = createSnapshotSmoother();

  const engines = {
    derby: createDerbyEngine(),
    tug: createTugOfBrewEngine({ rand: sharedRand }),
    hockey: createAirHockeyEngine({ rand: sharedRand }),
    tanks: createCatTanksEngine({ rand: sharedRand }),
    wild: createWildEngine({ rand: sharedRand }),
    ...Object.fromEntries(MICRO_IDS.map((id) => [id, createMicroDuelEngine(id, { rand: sharedRand })])),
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
  let demo = null; // computer cats playing by themselves, with no phones

  function stopDemoSim() {
    demo = null;
  }

  function switchGame(nextGame) {
    const valid = isWallGame(nextGame) ? nextGame : "derby";
    if (valid !== activeGame) {
      currentEngine().reset();
      smoother.reset();
      activeGame = valid;
    }
  }

  const checker = createChecker();
  let inbox = Promise.resolve(); // signatures take a moment to check; keep what arrives in order
  const matchHost = () => {
    const snap = currentEngine().snapshot();
    return snap.racers.find((r) => r.id === snap.hostId) ?? snap.racers.find((r) => !r.isBot) ?? null;
  };
  /** What one cat's own phone says, once the signature on it has been checked. */
  function hear(event, payload) {
    if (event === "player_state") {
      // Phone-played Party games stream authoritative per-player state at 10Hz.
      currentEngine().applyRemoteState?.(payload);
    } else if (event === "duel_frame") {
      // Phone-hosted games (2P duels, Cat Tanks) stream authoritative match frames at ~15Hz from Player 1's phone.
      const res = currentEngine().applyHostFrame?.(payload);
      if (res?.finished) {
        sfx?.playArcade?.("win");
        spawnConfetti();
        if (res.payload) void submitRace(res.payload);
        broadcastState(true);
      }
    } else if (event === "derby_input") {
      const res = currentEngine().input(payload);
      if (res?.boostActivated || res?.dashed) sfx?.playArcade?.("boost");
    } else if (event === "derby_start") {
      // Only the cat that opened the lobby may start it before it is full.
      const snap = currentEngine().snapshot();
      if (snap.phase === "lobby" && payload?.customerId && snap.hostId === payload.customerId) {
        if (currentEngine().startRace().ok) sfx?.play("preparing");
        broadcastState(true);
      }
    } else if (event === "derby_close_lobby") {
      const res = currentEngine().closeLobby?.(payload?.customerId);
      if (res?.ok) {
        smoother.reset();
        renderLeaderboardCard();
        broadcastState(true);
      }
    } else if (event === "derby_quit") {
      const res = currentEngine().quit?.(payload?.customerId);
      if (res?.ok) {
        if (res.ended) {
          confetti = [];
          smoother.reset();
          renderLeaderboardCard();
        }
        broadcastState(true);
      }
    }
  }

  const channel = createRealtimeChannel({
    supabaseUrl: config?.supabaseUrl,
    anonKey: config?.supabaseAnonKey,
    topic: "derby:shop",
    onStatus(status) { if (status === "connected") stage?.announce(); },
    onBroadcast(event, payload) {
      if (typeof event === "string" && event.startsWith("table_")) { stage?.receive(event, payload); return; }
      // A party game has the screen: no lobby can open over it.
      if (stage?.busy() && (event === "derby_join" || event === "derby_start")) { broadcastState(true); return; }
      if (SIGNED.has(event)) {
        inbox = inbox.then(async () => {
          const checked = await checker.open(event, payload, event === "duel_frame" ? matchHost()?.id : payload?.customerId);
          if (checked) hear(event, checked);
        }).catch(() => { /* junk on a public channel is normal */ });
        return;
      }
      if (event === "derby_join") {
        const now = currentEngine().snapshot(), id = payload?.customerId;
        if (!checker.join(id, payload?.key, now.phase !== "idle" && now.racers.some((r) => r.id === id))) return;
        if (payload?.game && currentEngine().snapshot().phase === "idle") {
          switchGame(payload.game);
        }
        if (currentEngine().snapshot().phase === "idle") reseed();
        const res = currentEngine().join({ ...payload, isBot: false });
        if (res.ok && res.lobbyStarted) sfx?.play("join");
        broadcastState(true);
      } else if (event === "derby_ping") {
        broadcastState(true);
      } else if (event === "cat_action") {
        onCatAction?.(payload);
      }
    },
  });

  let live = false; // a match, with its title bar, is on screen
  let tableShown = null; // true while a board or party game is being played on the wall, false in its lobby
  const stage = createTableStage({
    el: tableEl,
    send: (event, payload) => channel.send(event, payload),
    wallFree: () => currentEngine().snapshot().phase === "idle",
    sfx,
    // Without its own login the wall hands the result to the players, whose phones save it.
    keepResult: !(config?.apiUrl && config?.deviceToken),
    onResult: (result) => { if (config?.apiUrl && config?.deviceToken) void submitRace(result); else refreshLeaderboardSoon(); },
    onShow(playing) { tableShown = playing; onLive?.(live || playing === true); renderLeaderboardCard(); },
  });

  function broadcastState(force = false) {
    const now = performance.now();
    if (!force && now - lastBroadcast < 220) return;
    lastBroadcast = now;
    const snap = currentEngine().snapshot();
    const firstHuman = snap.racers.find((r) => !r.isBot) ?? null;
    channel.send("derby_state", {
      game: activeGame,
      mode: snap.mode ?? "party",
      maxPlayers: snap.maxPlayers ?? 6,
      roomCode: snap.roomCode ?? null,
      seed: matchSeed,
      hostId: snap.hostId ?? firstHuman?.id ?? null,
      lobbyOwnerId: snap.hostId ?? null,
      autoStart: Boolean(snap.autoStart),
      phase: snap.phase,
      raceId: snap.raceId,
      remainingMs: snap.remainingMs,
      round: snap.round ?? null,
      totalRounds: snap.totalRounds ?? null,
      drink: snap.drink ? { name: snap.drink.name, color: snap.drink.color, foam: snap.drink.foam, targetMin: snap.drink.targetMin, targetMax: snap.drink.targetMax } : null,
      rope: snap.rope ?? null,
      puck: snap.puck ?? null,
      winner: snap.winner,
      racers: snap.racers.map((r) => ({
        id: r.id,
        name: r.name,
        look: r.look,
        lane: r.lane,
        x: r.x,
        y: r.y,
        dir: r.dir,
        facing: r.facing,
        fill: r.fill,
        pouring: Boolean(r.pouring),
        progress: r.progress,
        score: r.score ?? 0,
        rank: r.rank,
        boosted: Boolean(r.boosted),
        usedBoost: Boolean(r.usedBoost),
        dizzy: Boolean(r.dizzy),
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

  function refreshLeaderboardSoon() {
    setTimeout(() => { void fetchLeaderboard(); }, 2000);
    setTimeout(() => { void fetchLeaderboard(); }, 5000);
  }

  async function submitRace(payload) {
    if (!payload) return;
    channel.send("derby_race_result", payload);
    if (!config?.apiUrl || !config?.deviceToken) {
      refreshLeaderboardSoon();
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
    const active = snap.phase !== "idle" || tableShown !== null;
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

  function drawConfetti() {
    for (const p of confetti) {
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
  }

  // ---------- Crisp Vector HTML HUD (Razor-Sharp Text!) ----------
  function renderHud(snap) {
    if (!uiEl) return;
    const active = snap.phase !== "idle";
    if (live !== (active && snap.phase !== "lobby")) {
      live = !live;
      onLive?.(live || tableShown === true);
    }
    uiEl.hidden = !active;
    if (!active) {
      uiEl.replaceChildren();
      return;
    }

    const frag = document.createDocumentFragment();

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
      const remSec = Math.max(0, Math.ceil((snap.remainingMs ?? 0) / 1000));
      const remMin = Math.floor(remSec / 60);
      const remPart = String(remSec % 60).padStart(2, "0");
      const timerNote = remSec > 0 ? ` · ${snap.autoStart ? "Starts" : "Closes"} in ${remMin}:${remPart}` : "";
      hint.textContent = maxP === 2
        ? `Starts at 2 cats, or when the host taps Start${timerNote}`
        : activeGame === "tanks"
          ? `Scan the QR to join · Host can start any time${timerNote}`
          : `Scan the QR to join · Host can start any time${timerNote}`;
      card.append(top, slots, hint);
      frag.append(card);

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

    const head = document.createElement("div");
    head.className = "arcade-head";
    const title = document.createElement("span");
    title.className = "arcade-title";
    title.textContent = gameTitle(activeGame);
    const sub = document.createElement("span");
    sub.className = "arcade-sub";
    if (snap.phase === "countdown") {
      sub.textContent = "Get Ready!";
    } else if (snap.phase === "podium") {
      sub.textContent = `${snap.winner?.name ?? "Cat"} Wins!`;
    } else if (activeGame === "derby") {
      sub.textContent = "Tap Fast + Espresso Boost!";
    } else if (snap.micro) {
      const sides = isTeamGame(activeGame, snap.racers.length)
        ? TEAM_NAMES.map((name, i) => `${name} ${snap.racers[i].score}`)
        : snap.racers.map((r) => `${r.name} ${r.score}`);
      sub.textContent = `${sides.join(" - ")} · First to ${snap.micro.goal}`;
    } else if (activeGame === "wild") {
      const up = snap.racers.find((r) => r.lane === snap.wild?.turn);
      sub.textContent = snap.wild?.stage === "aim" ? `${up?.name ?? "Cat"}'s turn · ${Math.ceil(snap.remainingMs / 1000)}s` : `${up?.name ?? "Cat"} threw`;
    } else if (activeGame === "tug") {
      const team = (side) => snap.racers.filter((r) => r.lane % 2 === side).map((r) => r.name).join(" + ");
      sub.textContent = `${snap.racers.length > 2 ? `${team(0)} vs ${team(1)}` : "Tap Fast!"} · ${Math.ceil(snap.remainingMs / 1000)}s`;
    } else if (activeGame === "hockey") {
      const s0 = snap.racers[0]?.score ?? 0;
      const s1 = snap.racers[1]?.score ?? 0;
      sub.textContent = `${s0} - ${s1} · First to 5`;
    } else if (activeGame === "tanks") {
      const best = Math.max(0, ...snap.racers.map((r) => r.score));
      const leaders = snap.racers.filter((r) => r.score === best);
      const standing = snap.racers.length === 2
        ? snap.racers.map((r) => `${r.name} ${r.score}`).join(" - ")
        : best > 0 && leaders.length === 1 ? `${leaders[0].name} leads ${best}` : "First to 3";
      sub.textContent = `Round ${snap.tanks?.round ?? 1} · ${standing}`;
    }
    head.append(title, sub);
    frag.append(head);

    if (snap.phase !== "podium") {
      if (activeGame === "tanks") {
        // Names only while nobody can move, so they never cover the maze during a fight.
        const state = snap.tanks?.state;
        if (snap.phase === "countdown" || state === "ready") {
          const view = tanksView(snap.racers.length);
          for (const r of snap.racers) {
            const tag = document.createElement("div");
            tag.className = "arcade-tag";
            tag.style.left = `${((r.x / view.w) * 100).toFixed(1)}%`;
            tag.style.top = `${(((r.y - 11) / view.h) * 100).toFixed(1)}%`;
            tag.textContent = r.name;
            frag.append(tag);
          }
        } else if (state === "over") {
          const win = snap.racers.find((r) => r.lane === snap.tanks.winnerLane);
          const pop = document.createElement("div");
          pop.className = `arcade-popup ${win ? "is-good" : "is-bad"}`;
          pop.style.left = "50%";
          pop.style.top = "58%";
          pop.textContent = win ? `${win.name} is the last cat standing!` : "Everyone's dizzy!";
          frag.append(pop);
        }
      } else if (activeGame === "derby") {
        for (const r of snap.racers) {
          const yPct = ((DERBY_TOP + r.lane * DERBY_LANE_H + DERBY_LANE_H * 0.5) / H) * 100;
          const tag = document.createElement("div");
          tag.className = `arcade-tag is-lane${r.rank === 1 && snap.phase === "racing" ? " is-leader" : ""}`;
          tag.style.left = "1.5%";
          tag.style.top = `${yPct.toFixed(1)}%`;
          tag.textContent = r.rank === 1 && snap.phase === "racing" ? `👑 ${r.name}` : r.name;
          frag.append(tag);
        }
      } else if (snap.micro || snap.wild) {
        const news = wildNews(snap);
        if (snap.phase === "countdown") {
          snap.racers.forEach((r, i) => {
            const tag = document.createElement("div");
            tag.className = "arcade-tag";
            const many = snap.racers.length > 2;
            tag.style.left = `${many ? ((i + 0.5) * 100) / snap.racers.length : i === 0 ? 20 : 80}%`;
            tag.style.top = "26%";
            if (many) tag.style.borderColor = MICRO_COLORS[isTeamGame(activeGame, snap.racers.length) ? i % 2 : i];
            tag.textContent = r.name;
            frag.append(tag);
          });
        } else if (news) {
          const pop = document.createElement("div");
          pop.className = `arcade-popup ${news.good ? "is-good" : "is-bad"}`;
          pop.style.left = "50%";
          pop.style.top = "24%";
          pop.textContent = news.text;
          frag.append(pop);
        } else if (snap.micro?.pause > 0 && snap.micro.point !== null) {
          const pop = document.createElement("div");
          pop.className = `arcade-popup ${snap.micro.point !== "draw" ? "is-good" : "is-bad"}`;
          pop.style.left = "50%";
          pop.style.top = "24%";
          pop.textContent = pointText(snap.micro, snap.racers.map((r) => r.name));
          frag.append(pop);
        }
      }
    }

    if (snap.phase === "countdown") {
      const cd = document.createElement("div");
      cd.className = "arcade-count";
      cd.textContent = String(Math.max(1, Math.ceil(snap.remainingMs / 1000)));
      frag.append(cd);
    }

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
        stat.textContent = activeGame === "derby" && r.finishedMs ? formatSec(r.finishedMs) : activeGame === "tanks" ? `${r.score} ${r.score === 1 ? "win" : "wins"}` : activeGame === "wild" ? `${r.score} damage` : `${r.score ?? 0} pts`;
        li.append(rank, name, stat);
        ol.append(li);
      });
      pod.append(h4, ol);
      frag.append(pod);
    }

    uiEl.replaceChildren(frag);
  }

  /** One bad message must never leave the shop's wall frozen: drop that game and keep drawing. */
  function frame(now) {
    try {
      drawFrame(now);
    } catch (err) {
      console.error("[arcade] game stopped:", err);
      demo = null;
      currentEngine().reset();
      smoother.reset();
      canvas.hidden = true;
    }
    raf = requestAnimationFrame(frame);
  }

  function drawFrame(now) {
    const dtMs = Math.min(100, Math.max(0, now - lastTick));
    lastTick = now;

    const eng = currentEngine();
    demo?.step(eng, dtMs);
    const events = eng.tick(dtMs);
    for (const ev of events) {
      if (ev.type === "countdown") sfx?.playArcade?.("countdown");
      if (ev.type === "raceStarted") sfx?.playArcade?.("go");
      if (ev.type === "sfx") sfx?.playArcade?.(ev.kind);
      if (ev.type === "raceFinished") {
        sfx?.playArcade?.("win");
        spawnConfetti();
        if (ev.payload && !demo) void submitRace(ev.payload);
        demo = null;
      }
      if (ev.type === "lobbyTimeout" || ev.type === "idle") {
        renderLeaderboardCard();
      }
    }

    const snap = eng.snapshot();
    const showCanvas = snap.phase === "countdown" || snap.phase === "racing" || snap.phase === "podium";
    canvas.hidden = !showCanvas;

    if (showCanvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const tSec = now / 1000;
      // Cat Tanks and the one-button duels move on between host frames in their own engines.
      canvas.classList.toggle("is-fitted", isMicroGame(activeGame) || activeGame === "wild");
      const smoothSnap = activeGame === "tanks" || snap.micro || snap.wild ? snap : smoother.smooth(snap, dtMs / 1000);
      drawArcadeFrame(ctx, activeGame, smoothSnap, tSec, { doom: isDoom(), audienceCats, wall: true });

      if (snap.phase === "podium") {
        const dt = dtMs / 1000;
        for (const p of confetti) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > H) { p.y = -4; p.x = Math.random() * W; }
        }
        ctx.save();
        ctx.scale(canvas.width / W, canvas.height / H);
        drawConfetti();
        ctx.restore();
      }
    }

    renderHud(snap);
    const forceIdleSync = events.some((ev) => ev.type === "lobbyTimeout" || ev.type === "idle");
    if (snap.phase !== "idle" || forceIdleSync) {
      // A sound alone (every shot in Cat Tanks) must not force an extra broadcast.
      broadcastState(events.some((ev) => ev.type !== "sfx"));
    }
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
      if (stage?.busy()) return; // staff can clear the party game first
      stopDemoSim();
      switchGame(game);
      reseed();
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
      stage?.clear();
      stopDemoSim();
      currentEngine().reset();
      smoother.reset();
      broadcastState(true);
      renderLeaderboardCard();
    },
    openLobbyDemo(game = "derby") {
      stopDemoSim();
      switchGame(game);
      reseed();
      const eng = currentEngine();
      eng.reset();
      eng.join({ customerId: "demo-1", name: "Mochi", look: { coat: "ginger", neck: "checkered-scarf" } });
      eng.join({ customerId: "demo-2", name: "Biko", look: { coat: "tuxedo", hat: "beanie" } });
      sfx?.play("join");
      renderLeaderboardCard();
    },
    /** Steps through the one-button games, each played by computer cats. */
    startDuelDemo(step = 1) {
      const at = MICRO_IDS.indexOf(activeGame);
      this.startDemo(MICRO_IDS[at < 0 ? 0 : (at + step + MICRO_IDS.length) % MICRO_IDS.length]);
    },
    startDemo(game = "derby") {
      stopDemoSim();
      switchGame(game);
      reseed();
      const eng = currentEngine();
      eng.reset();
      smoother.reset();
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
      for (const r of demoRacers) eng.join({ ...r, mode: "party" });
      eng.startRace();

      const driver = createBotDriver(activeGame, demoRacers.map((r) => r.customerId));
      demo = driver;
      renderLeaderboardCard();
    },
    destroy() {
      stopDemoSim();
      cancelAnimationFrame(raf);
      clearInterval(lbInterval);
      clearInterval(pollInterval);
      stage?.destroy();
      channel.close();
    },
  };
}
