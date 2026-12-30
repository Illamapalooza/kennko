// The wall: listens for order changes, drives the scene and the board, plays sound effects.
import { createScene, W, H } from "./scene/scene.mjs";
import { THEME_IDS, resolveTheme } from "./scene/themes.mjs";
import { boardView, deliveryView, itemsLabel, clockOffset, qrCell, sceneEvents } from "./scene/logic.mjs";
import { createCafeSimulation } from "./scene/simulation.mjs";
import { createDerbyHost } from "./derby-overlay.mjs";
import { createSfx } from "./sfx.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; };

let boot = { volume: 0.5, boardSize: 5, padUrls: [], ambient: true, theme: "classic" };
let opened = false;
// Optional URL override (?theme=doomsday, ?sim=1) or hotkey override for previewing themes & filming promos.
const urlParams = new URLSearchParams(location.search);
const urlThemeParam = urlParams.get("theme");
const urlSimParam = urlParams.get("sim");
const urlPlayerParam = urlParams.get("playerUrl");
let themeOverride = urlThemeParam && THEME_IDS.includes(urlThemeParam) ? urlThemeParam : null;
let activeTheme = resolveTheme(themeOverride ?? boot.theme).id;
let sim = null;
let lastLiveFrame = null;
let currentWallTv = null;
let loadedTvKey = null;
let lastTvQueueKey = null;
let lastTvMuted = null;
let lastTvShuffle = null;
let lastTvSkipNonce = null;
let lastTvPaused = false;
// Visitors' end times are on the till's clock; the projector may be another PC with its own idea of the time.
// Offset = the till's time when the feed was sent - this browser's time when it arrived.
let tillOffset = 0;
const scene = createScene($("scene"), $("tags"), { clock: () => Date.now() + tillOffset, theme: activeTheme });
document.documentElement.dataset.theme = activeTheme;

function renderThemeCollab(themeId) {
  const elCollab = $("theme-collab");
  if (!elCollab) return;
  const badge = resolveTheme(themeId).badge;
  elCollab.hidden = !badge;
  elCollab.textContent = badge || "";
}
renderThemeCollab(activeTheme);

function syncSimControls() {
  const wrap = $("sim-controls");
  const toggle = $("sim-toggle");
  const btnClassic = $("sim-theme-classic");
  const btnDoom = $("sim-theme-doomsday");
  const btnDerby = $("sim-derby");
  if (!wrap || !toggle || !btnClassic || !btnDoom) return;
  const active = Boolean(sim);
  wrap.classList.toggle("is-active", active);
  toggle.classList.toggle("is-on", active);
  toggle.textContent = active ? "Stop sim" : "Simulate";
  btnClassic.hidden = !active;
  btnDoom.hidden = !active;
  if (btnDerby) btnDerby.hidden = !active;
  btnClassic.classList.toggle("is-on", active && activeTheme === "classic");
  btnDoom.classList.toggle("is-on", active && activeTheme === "doomsday");
}

function applyTheme(nextId) {
  const id = resolveTheme(themeOverride ?? nextId ?? boot.theme).id;
  if (id === activeTheme) {
    syncSimControls();
    return;
  }
  activeTheme = id;
  document.documentElement.dataset.theme = id;
  renderThemeCollab(id);
  derby?.setTheme?.(id);
  scene.setTheme(id);
  syncSimControls();
}

function applySimSnapshot(snap) {
  const simState = {
    theme: snap.theme,
    baristas: snap.baristas,
    baristaCats: snap.baristaCats,
    orders: snap.orders,
  };
  const simVisit = { tillNow: snap.now, visitors: snap.visitors, checkin: null };
  applyFrame(simState, simVisit, true);
}

function startSimulation(preferredTheme) {
  if (preferredTheme && THEME_IDS.includes(preferredTheme)) {
    themeOverride = preferredTheme;
    applyTheme(preferredTheme);
  }
  if (sim) {
    sim.setTheme(activeTheme);
    syncSimControls();
    return;
  }
  document.body.classList.remove("ambient");
  scene.setAmbient(false);
  known = null;
  prevScene = null;
  sim = createCafeSimulation({
    theme: activeTheme,
    onUpdate: (snap) => applySimSnapshot(snap),
  });
  syncWallTv();
  sim.start();
  syncSimControls();
  fit();
}

function stopSimulation() {
  if (!sim) return;
  sim.stop();
  sim = null;
  derby?.cancelFromPos?.();
  themeOverride = urlThemeParam && THEME_IDS.includes(urlThemeParam) ? urlThemeParam : null;
  document.body.classList.toggle("ambient", Boolean(boot.ambient));
  scene.setAmbient(boot.ambient);
  known = null;
  prevScene = null;
  applyTheme(boot.theme);
  if (lastLiveFrame) {
    applyFrame(lastLiveFrame.state, lastLiveFrame.visit, false);
  }
  syncSimControls();
  fit();
}

$("sim-toggle")?.addEventListener("click", () => {
  if (sim) stopSimulation();
  else startSimulation();
});
$("sim-theme-classic")?.addEventListener("click", () => {
  themeOverride = "classic";
  applyTheme("classic");
  sim?.setTheme("classic");
});
$("sim-theme-doomsday")?.addEventListener("click", () => {
  themeOverride = "doomsday";
  applyTheme("doomsday");
  sim?.setTheme("doomsday");
});
$("sim-derby")?.addEventListener("click", () => {
  initDerby(true);
  derby?.setTheme?.(activeTheme);
  derby?.startDemo("derby");
});
syncSimControls();

// ---------- layout ----------
function fit() {
  const px = Math.max(1, Math.min(innerWidth / W, innerHeight / H));
  document.documentElement.style.setProperty("--px", `${px}px`);
}
addEventListener("resize", fit);
fit();

const clockFormat = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
function tickClock() { $("clock").textContent = clockFormat.format(new Date()); }
tickClock();
setInterval(tickClock, 5000);

// ---------- sound ----------
let actx = null;
let sfx = createSfx(null);
let derby = null;

function initDerby(force = false) {
  if (derby || (boot.ambient && !force && !sim)) return;
  const canvas = $("derby-canvas");
  if (!canvas) return;
  derby = createDerbyHost({
    canvas,
    uiEl: $("derby-ui"),
    boardEl: $("derby-board"),
    tableEl: $("table-stage"),
    getCafeCats: () => scene.cats(),
    onCatAction: (payload) => scene.triggerCatAction(payload),
    onLive: setInGame,
    sfx: { play: (k) => sfx.play(k), playArcade: (k) => sfx.playArcade(k) },
    config: boot.derby ?? null,
    theme: activeTheme,
  });
}

function bell() {
  sfx.play("ready");
}

// What the customer was told: "W3" for an online order, else the counter number.
const shownNumber = (order) => order.label ?? String(order.id);

function isDerbyVisible() {
  const dc = $("derby-canvas");
  const du = $("derby-ui");
  const ts = $("table-stage");
  return Boolean((dc && !dc.hidden) || (du && !du.hidden) || (ts && !ts.hidden));
}

function tvPlayerOrigin() {
  const raw = (urlPlayerParam || boot.derby?.webUrl || "https://kennkokape.com").trim();
  return raw.replace(/\/+$/, "");
}

function postTvMessage(msg) {
  const frame = $("wall-tv-frame");
  try {
    frame?.contentWindow?.postMessage(msg, "*");
  } catch {
    /* ignore cross-origin transient */
  }
}

function syncWallTv(nextTv = currentWallTv) {
  currentWallTv = nextTv ?? null;
  const wrap = $("wall-tv");
  const frame = $("wall-tv-frame");
  if (!wrap || !frame) return;

  const hasMedia = Boolean(currentWallTv?.enabled && (currentWallTv.videoId || currentWallTv.playlistId || currentWallTv.queue?.length));
  const derbyActive = isDerbyVisible() || Boolean(document.getElementById("commander-screen"));
  const show = hasMedia && !sim && !derbyActive;

  if (!hasMedia || sim) {
    wrap.hidden = true;
    if (loadedTvKey !== null) {
      frame.src = "about:blank";
      loadedTvKey = null;
      lastTvQueueKey = null;
      lastTvMuted = null;
      lastTvShuffle = null;
      lastTvSkipNonce = null;
      lastTvPaused = false;
    }
    document.body.classList.remove("tv-active", "tv-full");
    scene.setPaused?.(false);
    return;
  }

  const queue = Array.isArray(currentWallTv.queue) ? currentWallTv.queue : [];
  const queueKey = queue.join(",");
  const key = `${currentWallTv.videoId ?? ""}:${currentWallTv.playlistId ?? ""}`;
  if (key !== loadedTvKey) {
    const qs = new URLSearchParams();
    if (currentWallTv.videoId) qs.set("v", currentWallTv.videoId);
    if (currentWallTv.playlistId) qs.set("list", currentWallTv.playlistId);
    if (queue.length > 0 && !currentWallTv.playlistId) qs.set("queue", queueKey);
    qs.set("muted", currentWallTv.muted ? "1" : "0");
    if (currentWallTv.shuffle) qs.set("shuffle", "1");
    frame.src = `${tvPlayerOrigin()}/wall-player?${qs.toString()}`;
    loadedTvKey = key;
    lastTvQueueKey = queueKey;
    lastTvMuted = Boolean(currentWallTv.muted);
    lastTvShuffle = Boolean(currentWallTv.shuffle);
    lastTvSkipNonce = currentWallTv.skipNonce ?? 0;
    lastTvPaused = false;
  } else {
    if (queueKey !== lastTvQueueKey && !currentWallTv.playlistId) {
      lastTvQueueKey = queueKey;
      postTvMessage({ type: "wall-tv-queue", queue });
    }
    if (lastTvMuted !== Boolean(currentWallTv.muted)) {
      lastTvMuted = Boolean(currentWallTv.muted);
      postTvMessage({ type: "wall-tv-mute", muted: lastTvMuted });
    }
    if (lastTvShuffle !== Boolean(currentWallTv.shuffle)) {
      lastTvShuffle = Boolean(currentWallTv.shuffle);
      postTvMessage({ type: "wall-tv-shuffle", shuffle: lastTvShuffle });
    }
    const nextSkip = currentWallTv.skipNonce ?? 0;
    if (lastTvSkipNonce !== null && nextSkip > lastTvSkipNonce && currentWallTv.skipDir) {
      lastTvSkipNonce = nextSkip;
      postTvMessage({ type: "wall-tv-skip", dir: currentWallTv.skipDir });
    }
  }

  wrap.hidden = !show;
  document.body.classList.toggle("tv-active", show);
  document.body.classList.toggle("tv-full", show && currentWallTv.layout !== "stage");
  scene.setPaused?.(show);

  const shouldPause = !show;
  if (shouldPause !== lastTvPaused) {
    lastTvPaused = shouldPause;
    postTvMessage({ type: "wall-tv-pause", paused: shouldPause });
  }
}

// Auto-hide/pause Wall TV whenever a multiplayer Wall arcade game opens, and restore once it finishes.
const derbyObserver = new MutationObserver(() => syncWallTv());
for (const elId of ["derby-canvas", "derby-ui"]) {
  const node = $(elId);
  if (node) derbyObserver.observe(node, { attributes: true, attributeFilter: ["hidden"] });
}

// ---------- ready banner ----------
const banners = [];
let bannerBusy = false;
function showBanner() {
  if (bannerBusy) return;
  const order = banners.shift();
  if (!order) return;
  bannerBusy = true;
  $("banner-number").textContent = shownNumber(order);
  $("banner-name").textContent = order.name ? `for ${order.name}` : "";
  $("banner").hidden = false;
  if (loadedTvKey) postTvMessage({ type: "wall-tv-duck", ducked: true });
  bell();
  setTimeout(() => {
    $("banner").hidden = true;
    bannerBusy = false;
    if (loadedTvKey && banners.length === 0) postTvMessage({ type: "wall-tv-duck", ducked: false });
    showBanner();
  }, 5000);
}

// ---------- board ----------
function row(order, fresh) {
  const li = el("li", null, fresh ? "fresh" : "");
  const text = el("div");
  const drinks = itemsLabel(order.items);
  if (order.name) text.append(el("b", order.name), el("small", drinks));
  else text.append(el("b", drinks));
  li.append(el("strong", shownNumber(order)), text);
  return li;
}

const DELIVERY_STAGE = {
  placed: "Queued",
  preparing: "Preparing",
  ready: "Ready",
  out_for_delivery: "Out for delivery",
};

let inGame = false;
/** A match has the screen: the order strip moves out of its way, and the check-in QR would cover a corner of it. */
function setInGame(on) {
  inGame = on;
  placeDeliveries();
  renderQr();
}

/** During a match the strip moves up beside the logo, because the game's own title bar takes its usual place. */
function placeDeliveries() {
  const box = $("deliveries");
  if (inGame) document.querySelector(".bar").insertBefore(box, $("sim-controls"));
  else $("stage").prepend(box);
  countHiddenDeliveries();
}

/** Up there is one row only: say how many orders did not fit. */
function countHiddenDeliveries() {
  const chips = [...$("b-deliveries").children];
  const hidden = chips.filter((li) => li.offsetTop > chips[0].offsetTop).length;
  $("m-deliveries").textContent = inGame && hidden ? `+${hidden} more` : "";
}

function renderDeliveries(orders) {
  const box = $("deliveries");
  const list = deliveryView(orders);
  box.hidden = list.length === 0;
  if (list.length === 0) {
    $("b-deliveries").replaceChildren();
    return;
  }
  $("b-deliveries").replaceChildren(
    ...list.slice(0, 6).map((o) => {
      const li = document.createElement("li");
      const stage = DELIVERY_STAGE[o.prepStatus] ?? (o.status === "preparing" ? "Preparing" : o.status === "serving" ? "Ready" : "Queued");
      li.append(el("strong", shownNumber(o)));
      if (o.name) li.append(el("span", o.name));
      li.append(el("em", stage));
      return li;
    }),
  );
  countHiddenDeliveries();
}

function renderBoard(state, freshIds) {
  const closed = state.baristas === 0;
  $("board").classList.toggle("is-closed", closed);
  $("closed").hidden = !closed;
  const view = boardView(state.orders, boot.boardSize);
  $("b-preparing").replaceChildren(...view.preparing.shown.map((o) => row(o, false)));
  $("b-serving").replaceChildren(...view.serving.shown.map((o) => row(o, freshIds.has(o.id))));
  $("m-preparing").textContent = view.preparing.more ? `+${view.preparing.more} more` : "";
  $("m-serving").textContent = view.serving.more ? `+${view.serving.more} more` : "";
  const chips = view.queued.shown.map((o) => el("span", shownNumber(o)));
  if (view.queued.more) chips.push(el("span", `+${view.queued.more}`));
  $("b-queued").replaceChildren(...chips);
  renderDeliveries(state.orders);
  fit();
}

// ---------- live state ----------
let known = null; // order id -> status, from the previous snapshot
let qrModules = null;
function renderQr() {
  const card = $("checkin-card");
  const show = Boolean(qrModules) && !inGame;
  card.hidden = !show;
  document.body.classList.toggle("has-qr", show);
  if (!show) return;
  const n = qrModules.length;
  const cell = qrCell(n, Math.min(innerHeight * 0.14, innerWidth * 0.1));
  const size = (n + 8) * cell; // 4-module quiet zone on every side, whole pixels per module
  const canvas = $("checkin");
  canvas.width = size; canvas.height = size;
  canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
  const g = canvas.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, size, size);
  g.fillStyle = "#0d1b3d";
  qrModules.forEach((row, y) => { for (let x = 0; x < n; x++) if (row[x] === "1") g.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell); });
}
let qrKey = "";
function setCheckin(checkin) {
  const key = checkin ? checkin.modules.join("") : "";
  if (key === qrKey) return;
  qrKey = key;
  qrModules = checkin ? checkin.modules : null;
  renderQr();
}
addEventListener("resize", renderQr);

let prevScene = null;
let lastDerbyCmdId = null;
function apply(state, visit) {
  lastLiveFrame = { state, visit };
  if (sim) return;
  applyFrame(state, visit, false);
}

function applyFrame(state, visit, isSim) {
  tillOffset = clockOffset(visit?.tillNow, Date.now());
  const cmd = isSim ? null : state?.derbyCommand ?? null;
  if (cmd && typeof cmd.id === "number" && cmd.id > 0) {
    if (lastDerbyCmdId === null) {
      lastDerbyCmdId = cmd.id;
    } else if (cmd.id > lastDerbyCmdId) {
      lastDerbyCmdId = cmd.id;
      initDerby();
      if (cmd.action === "open") derby?.openLobbyFromPos(cmd.game);
      else if (cmd.action === "start") derby?.startRaceFromPos(cmd.game);
      else if (cmd.action === "cancel") derby?.cancelFromPos();
    }
  }
  const showBoard = isSim || !boot.ambient;
  const fresh = new Set();
  if (known && showBoard) {
    for (const o of state.orders) {
      if (o.status === "serving" && known.get(o.id) !== "serving") { fresh.add(o.id); banners.push(o); }
    }
  }
  const visitors = visit?.visitors ?? [];
  for (const kind of sceneEvents(prevScene, { orders: state.orders, visitors })) {
    if (kind !== "ready") sfx.play(kind);
  }
  prevScene = { orders: state.orders, visitors };
  if (state.theme) applyTheme(state.theme);
  if (!isSim && state && Object.prototype.hasOwnProperty.call(state, "wallTv")) {
    syncWallTv(state.wallTv);
  }
  scene.sync(state.orders, state.baristas, known === null, visitors, state.baristaCats ?? []);
  derby?.setAudience(visitors, state.baristaCats ?? []);
  setCheckin(!showBoard || isSim ? null : visit?.checkin ?? null);
  known = new Map(state.orders.map((o) => [o.id, o.status]));
  if (showBoard) renderBoard(state, fresh);
  if (banners.length > 4) banners.splice(0, banners.length - 4);
  showBanner();
}

function listen(sourceUrl = "/api/events") {
  const source = typeof sourceUrl === "string" ? new EventSource(sourceUrl) : sourceUrl;
  source.onmessage = (e) => {
    $("link").hidden = true;
    let data;
    try { data = JSON.parse(e.data); } catch { return; }
    apply(data.state, data.visit);
  };
  source.onerror = () => { $("link").hidden = false; };
  return source;
}

// ---------- start ----------
function open() {
  if (opened) return;
  opened = true;
  $("start").hidden = true;
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; }
  sfx = createSfx(actx);
  document.documentElement.requestFullscreen?.().catch(() => { /* fullscreen is a nicety */ });
  fit();
}
$("open").addEventListener("click", open);

let demoState = { jumps: 0, attacks: 0, specials: 0 };
const demoKeys = new Set();
function pushDemoInput() {
  if (derby?.demoGame?.() !== "smash") return;
  const l = demoKeys.has("ArrowLeft") || demoKeys.has("KeyA");
  const r = demoKeys.has("ArrowRight") || demoKeys.has("KeyD");
  const dir = l === r ? 0 : l ? -1 : 1;
  derby.demoInput({ move: dir, jumps: demoState.jumps, attacks: demoState.attacks, specials: demoState.specials });
}

addEventListener("keydown", (e) => {
  // Numeric room codes and IP addresses must never trigger game shortcuts.
  if ($("kennko-wall-settings") || e.target?.isContentEditable || e.target?.matches?.("input, textarea, select")) return;
  if (e.metaKey || e.ctrlKey || e.altKey || $("commander-screen")) return;
  if (!opened && e.key === "6") {
    opened = true;
    const startOverlay = $("start");
    if (startOverlay) startOverlay.hidden = true;
  }
  if (!opened) return;
  if (derby?.demoGame?.() === "smash") {
    const playCodes = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "Space", "KeyA", "KeyD", "KeyW", "KeyE", "KeyJ", "KeyK", "KeyZ", "KeyX", "KeyF"]);
    if (playCodes.has(e.code)) {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(e.code)) e.preventDefault();
      const first = !demoKeys.has(e.code);
      demoKeys.add(e.code);
      if (first) {
        if (e.code === "ArrowUp" || e.code === "KeyW" || e.code === "Space") demoState.jumps += 1;
        if (e.code === "KeyJ" || e.code === "KeyZ" || e.code === "KeyF") demoState.attacks += 1;
        if (e.code === "KeyK" || e.code === "KeyX" || e.code === "KeyE") demoState.specials += 1;
      }
      pushDemoInput();
      return;
    }
  }
  const key = e.key.toLowerCase();
  if (key === "m") { sfx.muted = !sfx.muted; }
  else if (key === "d" || key === "1") { initDerby(); derby?.startDemo("derby"); }
  else if (key === "2") { initDerby(); derby?.startDuelDemo(1); }
  else if (key === "3") { initDerby(); derby?.startDuelDemo(-1); }
  else if (key === "4") { initDerby(); derby?.startDemo("tanks"); }
  else if (key === "6") { initDerby(); demoState = { jumps: 0, attacks: 0, specials: 0 }; derby?.startDemo("smash"); }
  else if (key === "l") { initDerby(); derby?.openLobbyDemo(); }
  else if (key === "s") {
    if (sim) stopSimulation();
    else startSimulation();
  }
  else if (key === "t") {
    const idx = THEME_IDS.indexOf(activeTheme);
    themeOverride = THEME_IDS[(idx + 1) % THEME_IDS.length];
    applyTheme(themeOverride);
    sim?.setTheme(themeOverride);
  }
  else if (key === "f") {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
});
addEventListener("keyup", (e) => {
  if (!demoKeys.has(e.code)) return;
  demoKeys.delete(e.code);
  pushDemoInput();
});
document.addEventListener("fullscreenchange", fit);

async function start() {
  if (window.Capacitor?.isNativePlatform?.()) {
    const { bootApp } = await import("./app/boot.mjs");
    bootApp({
      apply,
      setBoot: (next) => {
        boot = { ...boot, ...next };
        if (boot.theme) applyTheme(boot.theme);
        document.body.classList.toggle("ambient", Boolean(boot.ambient));
        scene.setAmbient(boot.ambient);
        initDerby();
        fit();
      },
      setTheme: (nextTheme) => applyTheme(nextTheme),
      setSfxMuted: (m) => { sfx.muted = Boolean(m); },
      setLink: (show, text) => {
        const pill = $("link");
        pill.hidden = !show;
        if (text) pill.textContent = text;
      },
    });
    return;
  }
  try { boot = { ...boot, ...(await (await fetch("/api/bootstrap")).json()) }; } catch { /* keep defaults; events will retry */ }
  applyTheme(boot.theme);
  document.body.classList.toggle("ambient", Boolean(boot.ambient));
  scene.setAmbient(boot.ambient);
  initDerby();
  fit();
  const hint = $("pad-hint");
  if (boot.ambient) { /* no pad in visuals-only mode */ } else if (boot.pos) {
    hint.append("Orders come from the till.");
  } else if (boot.padUrls?.length) {
    hint.append("Order pad for the counter tablet: ", el("b", boot.padUrls[0]));
  } else hint.textContent = "No wifi found. The order pad only works on this computer for now.";
  hint.append(el("br"), "Keys: S simulate · T theme · M mute · F full screen");
  const urlDemoParam = new URLSearchParams(location.search).get("demo");
  if (urlDemoParam === "smash" || urlDemoParam === "tanks" || urlDemoParam === "derby") {
    opened = true;
    const startOverlay = $("start");
    if (startOverlay) startOverlay.hidden = true;
    initDerby(true);
    demoState = { jumps: 0, attacks: 0, specials: 0 };
    derby?.startDemo(urlDemoParam);
  }
  if (urlSimParam === "1" || urlSimParam === "true") startSimulation(themeOverride ?? activeTheme);
  listen();
}
start();

// Offline copy of the scene's files. Needs https or localhost, so on a plain LAN address the page simply runs without it.
if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});

import { macOrigin } from "./app/commander.mjs";

// A local Mac host can hand the wall a public spectator ID. Never frame a host or phone URL.
if (location.origin === "http://localhost:4455") {
  const match = /^#tabletop=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.exec(location.hash);
  if (match) showTable("http://127.0.0.1:8792", "/watch/" + match[1], false);
}
if (location.origin === "http://localhost") {
  let pairing = 0;
  function followRoom(origin, watch) {
    const current = ++pairing;
    const mac = new URL(origin);
    let last = 0;
    async function check() {
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 4000);
      try {
        const response = await fetch(origin + watch + "/ready", {
          signal: abort.signal, credentials: "omit", redirect: "error", cache: "no-store"
        });
        if (current !== pairing) return;
        if (response.status === 404) {
          derby?.setCommanderHost(null);
          return;
        }
        if (!response.ok) throw Error("Room unavailable");
        const state = await response.json();
        if (current !== pairing) return;
        const table = state.table;
        derby?.setCommanderHost(["8793", "8803"].includes(mac.port) && (state.open || table) ? mac.hostname : null,
          table ? { port: Number(mac.port), id: table.id, online: table.online, free: table.free, markers: table.markers, open: state.open } : null);
        if ((state.open || table) && state.request > last) {
          last = state.request;
          if (!$("commander-screen") && !derby?.wallBusy?.() && !isDerbyVisible()) showTable(origin, watch, true);
        }
      } catch {
        if (current === pairing) derby?.setCommanderHost(null);
      } finally {
        clearTimeout(timeout);
      }
      if (current === pairing) setTimeout(check, 1250);
    }
    check();
  }
  addEventListener("kennko-show-table", event => {
    const { address, watch } = event.detail;
    const origin = macOrigin(address);
    if (!origin || !/^\/watch\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(watch)) return;
    if ($("commander-screen") || isDerbyVisible() || derby?.wallBusy?.()) return;
    followRoom(origin, watch);
    if (!event.detail.wait) showTable(origin, watch, true);
    event.preventDefault();
  });
}
function showTable(origin, watch, cafe) {
  const stage = document.createElement("div");
  stage.id = "commander-screen";
  stage.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fffaf1";
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.title = "Kennko Tabletop public battlefield";
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText = "border:0;width:100%;height:100%";
  function fit() {
    const scale = Math.min(innerWidth / 1470, innerHeight / 1000);
    frame.style.cssText = "position:absolute;border:0;left:50%;top:50%;width:" +
      innerWidth/scale + "px;height:" + innerHeight/scale + "px;transform:translate(-50%,-50%) scale(" + scale + ")";
  }
  if (cafe) {
    fit();
    addEventListener("resize", fit);
  }
  const exit = document.createElement("button");
  exit.textContent = "Back to café";
  exit.style.cssText = "position:absolute;right:12px;bottom:12px;background:#0055ff;color:white;border:0;border-radius:14px;padding:10px 16px";
  let heartbeat = Date.now();
  function back() {
    clearInterval(timer);
    removeEventListener("message", receive);
    removeEventListener("resize", fit);
    stage.remove();
    if (!opened) open();
    if (!cafe) history.replaceState(null, "", location.pathname + location.search);
    syncWallTv();
  }
  function receive(event) {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    if (event.data === "kennko-table-live") heartbeat = Date.now();
    if (event.data === "kennko-table-ended") back();
  }
  const timer = setInterval(() => {
    if (isDerbyVisible() || Date.now() - heartbeat > 15000) back();
  }, 1000);
  addEventListener("message", receive);
  exit.onclick = back;
  frame.src = origin + watch + (cafe ? "?cafe-wall" : "?wall");
  stage.append(frame, exit);
  document.body.append(stage);
  syncWallTv();
  if (cafe) exit.focus();
}
