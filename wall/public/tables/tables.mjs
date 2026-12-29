// The board and party game tables. The wall is the referee: it holds every state, plays the rules and works out each
// phone's own screen. Phones only send taps. No page code and no network here, so tests can play whole evenings.
import { BOARD_GAMES, cat, range, shuffle } from "./board-games.mjs";
import { PARTY_GAMES } from "./party-games.mjs";
import { catpoly } from "./catpoly.mjs";
import { guided } from "./guide.mjs";
import { messOf } from "../scene/cats.mjs";

export const TABLE_GAMES = [...BOARD_GAMES, ...PARTY_GAMES, catpoly].map(guided);
export const tableGame = (id) => TABLE_GAMES.find((g) => g.id === id);
export const TABLES_MAX = 8;
const LOBBY_MS = 5 * 60e3, OVER_MS = 90e3, GONE_MS = 3 * 60e3, MIN_SAVED_MS = 20e3;
/** A Game Night table waits much longer for its phones. After QUIET_MS the others may let the computer play for a cat. */
const LONG_MS = 25 * 60e3, QUIET_MS = 45e3, KEEP_EVERY_MS = 4000;
const goneAfter = (g) => (g.kind === "night" ? LONG_MS : GONE_MS);
const ROBOTS = [["Robo Ube", { coat: "calico" }], ["Robo Taho", { coat: "cream" }], ["Robo Biko", { coat: "tuxedo" }], ["Robo Mochi", { coat: "white" }], ["Robo Turon", { coat: "ginger" }]];

/** Names go into the page's markup, so nothing that could be markup is left in them. */
export const cleanName = (raw) => (String(raw ?? "").replace(/[<>&"`\\]/g, "").replace(/'/g, "’").replace(/\s+/g, " ").trim().slice(0, 16) || "Cat");

/** Hats and coats are drawn by name; anything else a phone sends is dropped. */
const cleanLook = (raw) => ({ ...Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).filter(([k, v]) => /^[a-z]{2,12}$/i.test(k) && typeof v === "string" && /^[a-z0-9-]{1,40}$/i.test(v)).slice(0, 10)), ...(messOf(raw) && { mess: raw.mess }) });

const INTS = ["sq", "i", "c", "pick", "q"], FLAGS = ["mix", "ok", "skip", "buzz"], TEXTS = { text: 40, guess: 60, h: 12, g: 5 };
/** Only the fields a phone may send, in the types the games expect. A full move ("m") is for computer players only. */
export function cleanAction(raw) {
  const a = {}; if (!raw || typeof raw !== "object" || Array.isArray(raw)) return a;
  for (const k of INTS) if (Number.isInteger(raw[k]) && raw[k] >= 0 && raw[k] < 100_000) a[k] = raw[k];
  for (const k of FLAGS) if (raw[k]) a[k] = 1;
  for (const [k, n] of Object.entries(TEXTS)) if (typeof raw[k] === "string") a[k] = raw[k].slice(0, n);
  if (Number.isInteger(raw.v)) a.v = raw.v; else if (typeof raw.v === "string") a.v = raw.v.slice(0, 80); else if (a.h === "drawn" && Array.isArray(raw.v)) a.v = raw.v;
  return a;
}

const BW = { sea: "116cqh", memory: "96cqh" };
const clockOf = (t) => {
  const s = t.s, g = t.g; if (!s || s.over || s.guide !== undefined || s.setup || s.paused) return null;
  if (!g.hosted) return g.clock?.(s) ?? null;
  return s.left > 0 && ["go", "talk", "night", "vote"].includes(s.ph) ? s.left : null;
};
/** What everyone in the shop may see. */
export function wallHtml(t) {
  const { g, s } = t;
  if (t.phase === "lobby") {
    const host = t.owner, on = t.players.map((p, i) => `<span>${cat(i)}<b>${p.name}</b><small>${p.id === host.id && g.hosted ? "host" : ""}</small></span>`).join("");
    return `<div class="wl"><div class="wh"><b>${g.title}</b><span>${t.players.length} of ${g.n.at(-1)} cats</span></div><div class="party"><h3>Join on your phone</h3><p>Open the Arcade, tap ${{ board: "Board games", party: "Party games", night: "Game Night" }[g.kind]}, then Join. ${host.name} starts the game${t.players.length < g.n[0] ? ` with ${g.n[0]} or more cats` : ""}.</p><div class="crowd">${on}</div></div></div>`;
  }
  if (s.guide !== undefined) return g.guideWall(s);
  if (g.wall) return `<div class="wl"><div class="wh"><b>${g.title}</b><span class="clk" hidden></span></div>${g.wall(s)}</div>`;
  const w = s.over ? [] : g.who(s), list = range(s.n ?? 2).map((p) => `<div class="p${p}${w.includes(p) ? " turn" : ""}">${cat(p)}<b>${s.names[p]}</b><em>${g.score ? g.score(s, p) : ""}</em></div>`).join("");
  return `<div class="wl"><div class="wh"><b>${g.title}</b><span>${s.over ?? g.say(s)}</span></div><div class="wb"><div class="brd" style="--bw:${BW[g.id] ?? "78cqh"}">${g.board(s, null)}</div><div class="ppls">${list}</div></div></div>`;
}

export function createTables({ now = () => Date.now(), newId = () => crypto.randomUUID(), wallFree = () => true, onResult, onSound, keep = null, collections = null } = {}) {
  let tables = [], shown = null, keptAt = 0, kept = ""; // shown: the id of the table on the wall
  const isOwner = (t, id) => t.owner.id === id;
  const tableOf = (id) => tables.find((t) => isOwner(t, id) || t.players.some((p) => p.id === id && !p.robot));
  const onWall = () => tables.find((t) => t.id === shown) ?? null;
  /** A party game that is only on phones makes no noise in the shop. */
  const ding = (t, k) => { if (!t.g.hosted || shown === t.id) onSound?.(k); };
  const drop = (t) => { tables = tables.filter((x) => x !== t); if (shown === t.id) shown = null; };
  /** Computer cats that will sit down when the table starts. The owner can change it for games that say how many to fill. */
  const botsOf = (t) => (t.g.fill ? Math.min(t.g.n.at(-1) - t.players.length, t.bots ?? Math.max(0, t.g.fill - t.players.length)) : 0);
  const quiet = (t, p) => t.phase === "play" && t.g.kind === "night" && !t.players[p].robot && !t.players[p].left && now() - (t.seen[t.players[p].id] ?? 0) > QUIET_MS;
  const seatOf = (t, id) => t.players.findIndex((p) => p.id === id && !p.robot);

  function open(who, m) {
    const g = tableGame(m.game);
    if (!g) return "That game is not on this wall yet.";
    if (tableOf(who.id)) return null;
    if (tables.length >= TABLES_MAX) return "Every table is taken. Try again in a few minutes.";
    const plays = !g.hosted || m.plays === true;
    const t = { id: newId(), g, phase: "lobby", owner: who, plays, players: plays ? [who] : [], s: null, cool: 0, at: now(), seen: { [who.id]: now() }, acts: {} };
    tables.push(t);
    if (g.hosted && !onWall() && wallFree()) shown = t.id; // a party game takes a free wall, and is played on phones alone when it is not
    ding(t, "join");
    return null;
  }
  function join(who, m) {
    const t = tables.find((x) => x.id === m.table);
    if (!t || t.phase !== "lobby") return "That table is not open any more.";
    if (tableOf(who.id)) return null;
    if (t.players.length >= t.g.n.at(-1)) return "That table is full.";
    t.players.push(who); t.seen[who.id] = now(); t.at = now(); ding(t, "join");
    return null;
  }
  function start(t) {
    const { g } = t;
    if (t.phase !== "lobby") return null;
    if (g.hosted && t.players.length < g.n[0]) return `${g.title} needs ${g.n[0]} or more players.`;
    const seats = shuffle(t.players), size = Math.max(g.n[0], seats.length + botsOf(t));
    if (!g.hosted) for (let k = 0; seats.length < size; k++) seats.push({ id: `robot-${k}`, name: ROBOTS[k][0], look: ROBOTS[k][1], robot: true });
    t.players = g.fill ? shuffle(seats) : seats; deal(t);
    return null;
  }
  const bookKey = player => "kennko.catbattle.v1."+player.id;
  // The wall keeps progress by customer, never by shuffled seat or display name.
  function saveBook(t,s,p) {
    if(t.players[p].robot || t.players[p].left)return;
    try {
      (collections ?? globalThis.localStorage).setItem(bookKey(t.players[p]), JSON.stringify(s.books[p]));
      s.unsaved[p]=false;
    } catch { s.unsaved[p]=true; }
  }
  // Keep the current month on this wall only. Send ranks, never customer IDs, to clients.
  function standings(t,s,update=false) {
    const month=s.calendar.month;
    const key="kennko.catbattle.standings.v1";
    try {
      const store=collections ?? globalThis.localStorage;
      const existing=JSON.parse(store.getItem(key)||"null");
      const rows=new Map(existing?.month===month && Array.isArray(existing.rows)?existing.rows:[]);
      t.players.forEach((player,p)=>{
        if(!player.robot && !player.left && s.books[p].games)rows.set(player.id,s.books[p].points);
      });
      if(update)store.setItem(key,JSON.stringify({month,rows:[...rows]}));
      const values=[...rows.values()];
      s.ranks=s.books.map(book=>1+values.filter(n=>n>book.points).length);
    } catch { s.ranks=null; }
  }
  function deal(t) {
    const { g } = t;
    t.s = g.init(t.players.length, t.plays);
    if(g.id==="catbattle")t.players.forEach((player,p)=>{
      if(!player.robot)g.load(t.s,p,()=> (collections ?? globalThis.localStorage).getItem(bookKey(player)));
    });
    if(g.id==="catbattle")standings(t,t.s);
    Object.assign(t.s, { names: t.players.map((p) => p.name), boss: g.hosted ? "H" : t.players.findIndex((p) => p.id === t.owner.id) });
    Object.assign(t, { phase: "play", cool: 1200, at: now(), acts: {}, began: null, saved: false, quit: null, cover: {} });
    ding(t, "go");
  }
  function act(t, seat, raw) {
    if (t.phase === "lobby") return;
    const { g } = t;
    let a = cleanAction(raw);
    const side = seat !== "H" && Boolean(g.may?.(t.s, seat, a)); // reading the board or preparing a trade never holds up a turn
    if (!side && !a.g && seat !== "H" && !g.who(t.s).includes(seat)) {
      if (g.id !== "taboo" || !a.buzz) return;
      a = { buzz: 1 }; // the one thing a cat may do out of turn, and nothing else may ride along with it
    }
    apply(t, seat, a, side);
  }
  /** A move is played on a copy, so one that fails leaves the game as it was. */
  function apply(t, seat, a, side = false) {
    const next = structuredClone(t.s), before = t.s;
    try { t.g.act(next, seat, a); } catch (err) { console.warn("[tables] move refused", t.g.id, err?.message); return; }
    if (!a.g && seat !== "H" && !t.players[seat].robot && !t.players[seat].left) t.acts[seat] = (t.acts[seat] ?? 0) + 1;
    if(t.g.id==="catbattle") {
      if(!before.ready[seat] && next.ready[seat])saveBook(t,next,seat);
      if(!before.over && next.over){
        next.books.forEach((_,p)=>saveBook(t,next,p));
        standings(t,next,true);
      }
    }
    if ((before.setup && !next.setup) || (t.g.id === "catbattle" && before.draft && !next.draft)) { t.began = null; t.saved = false; t.acts = {}; t.phase = "play"; }
    if (next.setup) t.phase = "play";
    t.s = next; if (!side) t.cool = t.g.pace?.(next) ?? 700 + Math.random() * 500; t.at = now();
  }
  function leave(t, id) {
    const seat = seatOf(t, id), own = isOwner(t, id);
    if (t.phase === "lobby") { if (own) drop(t); else t.players.splice(seat, 1); return; }
    if (t.g.hosted ? own : t.players.every((p) => p.robot || p.left || p.id === id)) { drop(t); return; }
    if (seat < 0) return;
    t.players[seat] = { ...t.players[seat], id: `left-${seat}`, left: true };
    const here = t.players.filter((p) => !p.left && !p.robot);
    if (own && !t.g.hosted) { t.owner = here[0] ?? t.owner; t.s.boss = t.players.indexOf(t.owner); } // the table passes to someone still at it
    if (t.phase !== "play") return;
    if (t.g.hosted) { if (here.length < Math.min(3, t.g.n[0])) finish(t, "Too many cats left, so the game stops here."); }
    else if (t.players.length === 2) { t.s.winner = 1 - seat; finish(t, `${t.s.names[seat]} left, so ${t.s.names[1 - seat]} wins!`); }
  }
  function finish(t, text) { delete t.s.guide; t.s.setup = false; t.s.paused = false; t.quit = t.g.hosted; t.s.over = text; }

  function save(t) {
    t.saved = true; ding(t, "win");
    const long = now() - (t.began ?? now());
    t.short = !t.quit && long < MIN_SAVED_MS;
    if (t.quit || t.short) return;
    const ranks = t.g.ranks(t.s), people = t.players.flatMap((p, i) => (p.robot || p.left ? [] : [{ p, i }]));
    if (!people.length) return;
    const first = people.find(({ i }) => ranks[i] === 1), ms = Math.min(120_000, Math.max(5000, Math.round(long)));
    onResult?.({
      raceId: newId(), game: t.g.id, mode: people.length === 1 ? "solo" : t.players.length === 2 ? "duel" : "party",
      startedAt: new Date(t.began).toISOString(), endedAt: new Date(now()).toISOString(), totalRacers: t.players.length,
      winnerName: (first ?? people[0]).p.name, winnerTimeMs: ms, winnerCustomerId: first?.p.id ?? null,
      // Ten taps is what the API asks of anyone who should earn points; one real move here is taking part.
      entries: people.map(({ p, i }) => ({ customerId: p.id, rank: ranks[i], finishTimeMs: Math.min(60_000, ms), tapCount: t.acts[i] ? Math.min(300, Math.max(10, t.acts[i])) : 0, usedBoost: false })),
    }, t.id);
  }

  /** Games on phones outlive a restart of the wall: what is on each table is kept on this device. */
  function keepTables() {
    if (!keep || now() - keptAt < KEEP_EVERY_MS) return;
    keptAt = now();
    const json = JSON.stringify(tables.filter((t) => !t.g.hosted && t.phase === "play").map(({ g, ...t }) => ({ ...t, game: g.id })));
    if (json !== kept) { kept = json; keep.set(json); }
  }
  function bringBack() {
    try {
      for (const { game, ...t } of JSON.parse(keep?.get() || "[]")) {
        const g = tableGame(game), last = Math.max(...Object.values(t.seen));
        if (!g || g.hosted || t.phase !== "play" || !(now() - last < goneAfter(g))) continue;
        if (t.s.guide === undefined && g.phone) t.players.forEach((_, p) => g.phone(t.s, p)); // one kept by an older wall that no longer fits throws here and is left behind
        tables.push({ ...t, g });
      }
    } catch (err) { console.warn("[tables] kept games not opened", err?.message); }
  }
  bringBack();

  return {
    /** A message whose sender the caller has already checked. Returns text to show that phone when it was refused. */
    message(who, m) {
      who = { id: who.id, name: cleanName(who.name), look: cleanLook(who.look) };
      const t = tableOf(who.id);
      if (t) t.seen[who.id] = now();
      if (m.t === "open") return open(who, m);
      if (m.t === "join") return join(who, m);
      if (!t) return null;
      const own = isOwner(t, who.id), seat = seatOf(t, who.id);
      if (seat >= 0 && t.cover?.[seat]) delete t.cover[seat]; // the phone is back, so its cat plays for itself again
      if (m.t === "leave") leave(t, who.id);
      else if (m.t === "start" && own) return start(t);
      else if (m.t === "bots" && own && t.g.fill && t.phase === "lobby" && (m.v === 1 || m.v === -1)) t.bots = Math.max(0, Math.min(t.g.n.at(-1) - t.players.length, botsOf(t) + m.v));
      else if (m.t === "cover" && seat >= 0 && Number.isInteger(m.seat) && t.players[m.seat] && quiet(t, m.seat)) t.cover[m.seat] = true;
      else if (m.t === "plays" && own && t.g.hosted && t.phase === "lobby") {
        if (t.plays && seat >= 0) t.players.splice(seat, 1); else if (!t.plays && t.players.length < t.g.n.at(-1)) t.players.unshift(t.owner); else return null;
        t.plays = !t.plays;
      } else if (m.t === "again" && own && !t.g.hosted && t.phase === "over") {
        t.players = t.players.filter((p) => !p.left && !p.robot); t.phase = "lobby"; t.at = now(); return t.players.length >= t.g.n[0] || t.hadRobot ? start(t) : null;
      } else if (m.t === "show" && own) {
        if (shown === t.id) shown = null; else if (onWall() || !wallFree()) return "The wall is busy with another game."; else shown = t.id;
      } else if (m.t === "act") act(t, m.host === true && own && t.g.hosted ? "H" : seat, m.a);
      return null;
    },
    tick(dt) {
      const at = now();
      for (const t of [...tables]) {
        const last = Math.max(...Object.values(t.seen));
        if (at - last > goneAfter(t.g) || (t.phase === "lobby" && at - t.at > LOBBY_MS) || (t.phase === "over" && at - t.at > OVER_MS)) { drop(t); continue; }
        if (t.g.hosted && at - (t.seen[t.owner.id] ?? 0) > GONE_MS) { drop(t); continue; }
        if (t.phase !== "play") continue;
        const { g, s } = t;
        try {
          g.tick?.(s, dt);
          if (t.began === null && s.guide === undefined && !s.setup && !(g.id === "catbattle" && s.draft)) t.began = at;
          const who = s.over ? [] : g.who(s);
          if (!s.over && who.length) {
            const auto = who.filter((p) => { const x = t.players[p]; return x.robot || x.left || t.cover?.[p]; }); // never for a phone that only went dark while people talk: the host has Next step
            if (auto.length && (t.cool -= dt) <= 0) { const p = auto[Math.floor(Math.random() * auto.length)], n = t.acts[p]; apply(t, p, g.bot(s, p)); if (n === undefined) delete t.acts[p]; else t.acts[p] = n; }
          }
        } catch (err) { console.error("[tables] game stopped", g.id, err); drop(t); continue; }
        if (t.s.over && !t.saved) { t.hadRobot = t.players.some((p) => p.robot); t.phase = "over"; t.at = at; save(t); }
      }
      keepTables();
    },
    /** The games anyone in the shop may see or join. No ids of people. */
    list: () => tables.map((t) => ({ id: t.id, game: t.g.id, phase: t.phase, host: t.owner.name, players: t.players.length, max: t.g.n.at(-1) })),
    /** Staff can clear the wall from the till: a party game ends, a board game goes on on its phones. */
    clearWall() { const t = onWall(); if (t?.g.hosted) drop(t); shown = null; },
    /** The table on the wall now, if any. */
    onWall,
    clock: clockOf,
    members: () => tables.flatMap((t) => [...new Set([t.owner.id, ...t.players.filter((p) => !p.robot && !p.left).map((p) => p.id)])].map((id) => [id, t])),
    /** One phone's own screen. Everything secret in it belongs to that person. */
    view(t, id) {
      const { g, s } = t, own = isOwner(t, id), seat = seatOf(t, id), base = {
        table: t.id, game: g.id, title: g.title, kind: g.kind, phase: t.phase, own, seat, hosting: own && g.hosted, plays: t.plays,
        players: t.players.map((p) => ({ name: p.name, look: p.look })), host: t.owner.name, min: g.n[0], max: g.n.at(-1), shown: shown === t.id,
        wall: shown === t.id ? "here" : onWall() || !wallFree() ? "taken" : "free",
      };
      if (t.phase === "lobby") return g.fill ? { ...base, bots: botsOf(t) } : base;
      const still = range(t.players.length).filter((p) => p !== seat && quiet(t, p)).map((p) => ({ seat: p, name: t.players[p].name, covered: Boolean(t.cover?.[p]) }));
      const guide = s.guide !== undefined, over = Boolean(s.over), me = seat >= 0 ? seat : null;
      const mine = me === null ? "" : guide ? "" : g.phone ? g.phone(s, me) : g.board(s, me) + (g.extra ? g.extra(s, me) : "") + (over ? `<p class="lbl">${s.over}</p>` : `<p class="say">${g.say(s)}</p>`);
      const ctl = guide ? g.guidePhone(s, own && g.hosted ? "H" : me) : own && g.hosted ? g.hostPhone(s) : "";
      // Off the wall, what everyone may see goes to each phone instead.
      const all = g.hosted && shown !== t.id && !guide && (!s.setup || g.wallSetup) ? g.wall(s) : "";
      return { ...base, html: mine, control: ctl, ...(all ? { all } : {}), over, short: over && Boolean(t.short), setup: Boolean(s.setup), ...(still.length ? { quiet: still } : {}), turn: !over && !guide && me !== null && g.who(s).includes(me) };
    },
    reset() { tables = []; shown = null; },
  };
}
