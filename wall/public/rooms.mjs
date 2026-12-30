// The quick games. Several can run at once, each in its own room with its own live channel, so a phone only hears its own
// match. The first game takes the wall; the others are played on phones alone. The wall is still what opens a room, starts
// the match and saves its result, shown or not. No page code here, so tests can run a whole evening.
import { createDerbyEngine } from "./scene/derby.mjs";
import { WALL_GAMES, isWallGame } from "./scene/arcade-list.mjs";
import { MICRO_IDS, createMicroDuelEngine } from "./scene/micro-duel.mjs";
import { createTugOfBrewEngine, createAirHockeyEngine } from "./scene/duel-games.mjs";
import { createCatTanksEngine } from "./scene/tanks.mjs";
import { createWildEngine } from "./scene/wild.mjs";
import { createSmashEngine } from "./scene/smash.mjs";
import { seededRandom } from "./scene/arcade-render.mjs";
import { SIGNED, createChecker } from "./tables/sign.mjs";

export const ROOMS_MAX = 6;
const STATE_EVERY_MS = 220, LIST_EVERY_MS = 10_000, LIST_GAP_MS = 250;
/** A room nobody sees on the wall is only refereed, so it needs far fewer steps and frames. */
const HIDDEN_STEP_MS = 100, HIDDEN_FRAME_MS = 250;
/** No room outlives these, whatever its phones say, so a stuck or tampered one cannot hold a place all evening. */
const LOBBY_MAX_MS = 20 * 60e3, MATCH_MAX_MS = 6 * 60e3; // the longest game, Wild Paws, calls time after four minutes

function makeEngine(game, opts) {
  if (game === "tanks") return createCatTanksEngine(opts);
  if (game === "wild") return createWildEngine(opts);
  if (game === "smash") return createSmashEngine(opts);
  if (game === "tug") return createTugOfBrewEngine(opts);
  if (game === "hockey") return createAirHockeyEngine(opts);
  return MICRO_IDS.includes(game) ? createMicroDuelEngine(game, opts) : createDerbyEngine(opts);
}

/**
 * send(event, payload): the shop's shared channel. openLine(id, { onBroadcast, onOpen }): one room's own channel.
 * otherOnWall(): the title of a table that has the screen, or null. onEvent(room, event): something happened in a room.
 */
export function createRooms({ send, openLine, otherOnWall = () => null, commanderHost = () => null, commanderTable = () => null, onEvent, onResult, now = () => Date.now(), newId = () => crypto.randomUUID() }) {
  const rooms = new Map(), checker = createChecker();
  let shown = null; // the room on the wall
  let demo = null; // computer cats playing by themselves; it gives way to any real game
  let inbox = Promise.resolve(); // signatures take a moment to check; keep what arrives in order
  let listed = "", listedAt = -Infinity, asked = true;

  const roomOf = (cat) => [...rooms.values()].find((r) => r.engine.snapshot().racers.some((x) => !x.isBot && x.id === cat));
  const hostOf = (snap) => snap.racers.find((r) => r.id === snap.hostId) ?? snap.racers.find((r) => !r.isBot) ?? null;
  const wallFree = () => !shown && !otherOnWall();

  function make(game, line) {
    const seed = Math.floor(Math.random() * 1e9) || 1, id = newId();
    const room = { id, game, seed, engine: makeEngine(game, { rand: seededRandom(seed), now }), line: null, stateAt: -Infinity, owed: 0, since: now(), playing: false, frames: new Map() };
    room.line = line ?? openLine(id, { onBroadcast: (event, payload) => hear(room, event, payload), onOpen: () => sendState(room, true) });
    return room;
  }
  function open(game) {
    const room = make(game);
    rooms.set(room.id, room);
    if (wallFree()) shown = room;
    return room;
  }
  function drop(room) {
    if (room === demo) { demo = null; return; }
    if (!rooms.delete(room.id)) return;
    if (shown === room) shown = null;
    room.line.close();
    asked = true;
  }

  function sendState(room, force = false) {
    const at = now();
    if (room === demo || (!force && at - room.stateAt < STATE_EVERY_MS)) return;
    room.stateAt = at;
    const snap = room.engine.snapshot(), { drink } = snap;
    room.line.send("derby_state", {
      room: room.id, game: room.game, seed: room.seed, mode: snap.mode ?? "party", maxPlayers: snap.maxPlayers ?? 6, roomCode: snap.roomCode ?? null,
      hostId: snap.hostId ?? hostOf(snap)?.id ?? null, lobbyOwnerId: snap.hostId ?? null, autoStart: Boolean(snap.autoStart),
      phase: snap.phase, raceId: snap.raceId, remainingMs: snap.remainingMs, round: snap.round ?? null, totalRounds: snap.totalRounds ?? null,
      drink: drink ? { name: drink.name, color: drink.color, foam: drink.foam, targetMin: drink.targetMin, targetMax: drink.targetMax } : null,
      rope: snap.rope ?? null, puck: snap.puck ?? null, winner: snap.winner,
      racers: snap.racers.map((r) => ({
        id: r.id, name: r.name, look: r.look, lane: r.lane, x: r.x, y: r.y, dir: r.dir, facing: r.facing, fill: r.fill, pouring: Boolean(r.pouring),
        progress: r.progress, score: r.score ?? 0, rank: r.rank, boosted: Boolean(r.boosted), usedBoost: Boolean(r.usedBoost), dizzy: Boolean(r.dizzy),
        locked: Boolean(r.locked), roundResult: r.roundResult ?? null, finishedMs: r.finishedMs ?? null, isBot: r.isBot,
      })),
    });
  }

  /** What every phone needs to pick a game: the rooms, who is in them, and what has the wall. */
  function list() {
    return {
      ...(commanderTable() ? { commanderTable: commanderTable() } : {}),
      ...(commanderHost() ? { commanderHost: commanderHost() } : {}),
      max: ROOMS_MAX, wall: shown ? WALL_GAMES[shown.game] : otherOnWall(),
      rooms: [...rooms.values()].map((r) => {
        const snap = r.engine.snapshot();
        return {
          id: r.id, game: r.game, mode: snap.mode ?? "party", phase: snap.phase, code: snap.roomCode ?? null, host: hostOf(snap)?.name ?? null,
          cats: snap.racers.filter((x) => !x.isBot).map((x) => x.id), players: snap.racers.length, max: snap.maxPlayers ?? 6, wall: r === shown,
        };
      }),
    };
  }
  function sendList() {
    const at = now(), age = at - listedAt;
    if (age < LIST_GAP_MS) return; // many phones ask at once: one answer a moment later is enough
    const body = list(), json = JSON.stringify(body);
    if (json === listed && !asked && age < LIST_EVERY_MS) return;
    asked = false; listed = json; listedAt = at;
    send("derby_rooms", body);
  }

  function join(p) {
    const id = p?.customerId;
    if (typeof id !== "string" || !id || !p.rooms) return; // a page from before rooms has to be opened again
    asked = true;
    const had = roomOf(id);
    if (!checker.join(id, p.key, Boolean(had)) || had) return;
    const code = typeof p.roomCode === "string" ? p.roomCode.toUpperCase() : null;
    let room = p.room ? rooms.get(p.room) : null;
    if (!p.room && code) room = [...rooms.values()].find((r) => { const s = r.engine.snapshot(); return s.phase === "lobby" && s.roomCode === code; });
    if (!room) {
      if (p.room || !isWallGame(p.game) || rooms.size >= ROOMS_MAX) return;
      room = open(p.game);
    }
    const res = room.engine.join({ ...p, roomCode: p.room ? undefined : p.roomCode, isBot: false });
    if (room.engine.snapshot().phase === "idle") { drop(room); return; }
    if (res.ok && !res.alreadyJoined) onEvent?.(room, { type: res.lobbyStarted ? "opened" : "joined" });
    sendState(room, true);
  }

  /** What one cat's own phone says, once the signature on it has been checked. */
  function act(room, event, p) {
    const { engine } = room, snap = engine.snapshot(), host = Boolean(p.customerId) && snap.hostId === p.customerId;
    if (event === "player_state") engine.applyRemoteState?.(p); // in Cat Derby every phone runs its own cat
    else if (event === "duel_frame") { // in every other game one phone referees
      const res = engine.applyHostFrame?.(p);
      if (res?.finished) finished(room, res.payload);
    } else if (event === "derby_input") {
      const res = engine.input(p);
      if (res?.boostActivated || res?.dashed) onEvent?.(room, { type: "sfx", kind: "boost" });
    } else if (event === "derby_start") {
      if (snap.phase !== "lobby" || !host) return; // only the cat that opened the lobby may start it before it is full
      if (engine.startRace().ok) onEvent?.(room, { type: "started" });
      sendState(room, true);
    } else if (event === "derby_show") {
      if (hostOf(snap)?.id !== p.customerId) return;
      if (shown === room) shown = null; else if (wallFree()) shown = room;
      asked = true;
    } else if (event === "derby_close_lobby" || event === "derby_quit") {
      const res = event === "derby_quit" ? engine.quit?.(p.customerId) : engine.closeLobby?.(p.customerId);
      if (res?.ok) sendState(room, true);
      if (engine.snapshot().phase === "idle") drop(room);
    }
  }
  function finished(room, payload) {
    onEvent?.(room, { type: "raceFinished" });
    if (payload && room !== demo) onResult?.(payload);
    sendState(room, true);
  }

  const tooSoon = (room, slot) => now() - (room.frames.get(slot) ?? -Infinity) < HIDDEN_FRAME_MS;
  function hear(room, event, p) {
    if (rooms.get(room.id) !== room) return;
    if (event === "derby_ping") { sendState(room, true); return; }
    if (!SIGNED.has(event) || !p || typeof p !== "object") return;
    if (event !== "duel_frame" && !room.engine.snapshot().racers.some((r) => !r.isBot && r.id === p.customerId)) return; // not in this game
    let slot = null; // off the wall, one message per sender in a while is enough
    if (room !== shown && (event === "duel_frame" ? p.phase !== "podium" : event === "player_state" && p.finishedMs == null)) {
      slot = event === "duel_frame" ? "" : p.customerId;
      if (tooSoon(room, slot)) return;
    }
    inbox = inbox.then(async () => {
      const checked = await checker.open(event, p, event === "duel_frame" ? hostOf(room.engine.snapshot())?.id : p.customerId);
      if (!checked || rooms.get(room.id) !== room) return;
      if (slot !== null && tooSoon(room, slot)) return;
      if (slot !== null) room.frames.set(slot, now()); // only a real message uses up the turn, so a forged one cannot
      act(room, event, checked);
    }).catch(() => { /* junk on a public channel is normal */ });
  }

  function step(room, dt) {
    const { engine } = room;
    room.driver?.step(engine, dt);
    for (const ev of engine.tick(dt)) {
      if (ev.type === "raceFinished") { room.driver = null; finished(room, ev.payload); continue; }
      onEvent?.(room, ev);
      if (ev.type !== "sfx") sendState(room, true); // a sound alone (every shot in Cat Tanks) must not force an extra broadcast
    }
    const playing = engine.snapshot().phase !== "lobby";
    if (playing !== room.playing) { room.playing = playing; room.since = now(); }
    if (room !== demo && now() - room.since > (playing ? MATCH_MAX_MS : LOBBY_MAX_MS)) engine.reset();
    if (engine.snapshot().phase === "idle") { sendState(room, true); drop(room); } else sendState(room);
  }

  return {
    receive(event, payload) {
      if (event === "derby_join") join(payload);
      else if (event === "derby_ping") asked = true;
    },
    tick(dt) {
      for (const room of [...rooms.values(), ...(demo ? [demo] : [])]) {
        room.owed += dt;
        if (room !== shown && room !== demo && room.owed < HIDDEN_STEP_MS) continue;
        const due = room.owed; room.owed = 0;
        // One bad message must never stop the others, or the shop's wall: drop that game.
        try { step(room, due); } catch (err) { console.error("[arcade] game stopped:", room.game, err); drop(room); }
      }
      sendList();
    },
    /** The room to draw. */
    screen: () => shown ?? (otherOnWall() ? null : demo),
    /** False while a real game has the wall. */
    free: () => !shown,
    title: (room) => WALL_GAMES[room.game],
    list, drop,
    /** The channel is (back) up: whatever was sent before may have reached nobody. */
    announce() { asked = true; for (const r of rooms.values()) sendState(r, true); },
    /** Staff open a lobby from the till. It is for the wall, so it waits until the wall is free. */
    openFromTill(game) {
      if (!wallFree()) return null;
      const room = open(isWallGame(game) ? game : "derby");
      room.engine.openLobby(); asked = true; onEvent?.(room, { type: "opened" });
      return room;
    },
    startFromTill() {
      if (!shown || !shown.engine.startRace().ok) return;
      onEvent?.(shown, { type: "started" }); sendState(shown, true);
    },
    clearFromTill() {
      if (!shown) return;
      shown.engine.reset(); sendState(shown, true); drop(shown);
    },
    /** Computer cats, for showing a game off with no phones. makeDriver: null leaves them in the lobby. */
    startDemo(game, cats, makeDriver) {
      demo = make(isWallGame(game) ? game : "derby", { send() {}, close() {} });
      demo.cats = cats;
      demo.makeDriver = makeDriver;
      demo.human = false;
      for (const c of cats) demo.engine.join({ ...c, mode: "party" });
      if (makeDriver) { demo.engine.startRace(); demo.driver = makeDriver(demo.game, cats.map((c) => c.customerId)); }
    },
    demoInput(payload) {
      if (!demo || !demo.cats?.length) return;
      if (!demo.human && demo.makeDriver) {
        demo.human = true;
        demo.driver = demo.makeDriver(demo.game, demo.cats.slice(1).map((c) => c.customerId));
      }
      demo.engine.input({ customerId: demo.cats[0].customerId, ...payload });
    },
    demoHuman: () => Boolean(demo?.human),
    stopDemo() { demo = null; },
    demoGame: () => demo?.game ?? null,
    settled: () => inbox,
    destroy() { for (const r of [...rooms.values()]) drop(r); demo = null; },
  };
}
