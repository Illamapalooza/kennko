// The board games: pure rules and the markup for the wall (me === null) and for one phone. Only the wall runs these.
// Every state carries names (already cleaned by tables.mjs) and boss, the seat of whoever opened the table.
export const rnd = (n) => Math.floor(Math.random() * n);
export const pick = (a) => a[rnd(a.length)];
export const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export const range = (n) => Array.from({ length: n }, (_, i) => i);
export const act = (a) => `data-a='${JSON.stringify(a)}'`;
export const cat = (p) => `<i class="cat" style="--k:var(--cat${p})"></i>`;
const win = (s, w, text) => { s.over = text ?? `${s.names[w]} wins!`; s.winner = w; };
const cell = (on, a, cls, inner, label) => (on ? `<button class="${cls}" ${act(a)} aria-label="${label}">${inner}</button>` : `<span class="${cls}">${inner}</span>`);
const grid = (cols, rows, cls, body) => `<div class="bd ${cls}" style="--c:${cols};--r:${rows}">${body}</div>`;
const turnSay = (s) => `${s.names[s.t]}'s turn`;

// ---------- Dama ---------- flying kings, men also capture backwards, longest capture is required, mirrored board.
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const on8 = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
function jumps(b, sq, pc, from, taken) {
  const out = [];
  for (const [dr, dc] of DIAG) {
    let r = Math.floor(sq / 8) + dr, c = (sq % 8) + dc;
    const empty = (i) => !b[i] || i === from;
    if (pc.k) while (on8(r, c) && empty(r * 8 + c)) { r += dr; c += dc; }
    if (!on8(r, c)) continue;
    const hit = r * 8 + c;
    if (empty(hit) || b[hit].o === pc.o || taken.includes(hit)) continue;
    r += dr; c += dc;
    while (on8(r, c) && empty(r * 8 + c)) {
      const to = r * 8 + c, more = jumps(b, to, pc, from, [...taken, hit]);
      if (more.length) out.push(...more.map((m) => ({ path: [to, ...m.path], caps: m.caps }))); else out.push({ path: [to], caps: [...taken, hit] });
      if (!pc.k) break;
      r += dr; c += dc;
    }
  }
  return out;
}
export function damaMoves(b, o) {
  const caps = [], quiet = [];
  b.forEach((pc, sq) => {
    if (!pc || pc.o !== o) return;
    for (const j of jumps(b, sq, pc, sq, [])) caps.push({ from: sq, ...j });
    if (caps.length) return;
    for (const [dr, dc] of DIAG) {
      if (!pc.k && dr !== (o ? 1 : -1)) continue;
      for (let r = Math.floor(sq / 8) + dr, c = (sq % 8) + dc; on8(r, c) && !b[r * 8 + c]; r += dr, c += dc) { quiet.push({ from: sq, path: [r * 8 + c], caps: [] }); if (!pc.k) break; }
    }
  });
  const most = Math.max(0, ...caps.map((m) => m.caps.length));
  return caps.length ? caps.filter((m) => m.caps.length === most) : quiet;
}
export function damaDo(b, m) {
  const d = [...b], pc = d[m.from], to = m.path.at(-1);
  d[m.from] = null; for (const c of m.caps) d[c] = null;
  d[to] = Math.floor(to / 8) === (pc.o ? 7 : 0) ? { o: pc.o, k: true } : pc;
  return d;
}
const damaVal = (b, o) => b.reduce((n, pc) => n + (pc ? (pc.o === o ? 1 : -1) * (pc.k ? 3.5 : 1) : 0), 0);
const damaBest = (b, o, d) => { const ms = damaMoves(b, o); if (!ms.length) return -99; if (!d) return damaVal(b, o); return Math.max(...ms.map((m) => -damaBest(damaDo(b, m), 1 - o, d - 1))); };
const tapMove = (s, sq, moves, own) => { // tap a piece, then where it goes
  if (own(sq)) { s.sel = s.sel === sq ? null : sq; return null; }
  return moves.find((m) => m.from === s.sel && m.path.at(-1) === sq) ?? null;
};
const dama = {
  id: "dama", title: "Dama", n: [2], time: "5 to 10 min", how: "Move diagonally and jump to capture. You must take the longest capture. Reach the far side to become a flying king.",
  init: () => ({ t: 0, sel: null, last: [], quiet: 0, b: range(64).map((i) => { const r = Math.floor(i / 8), c = i % 8; return (r + c) % 2 ? null : r < 3 ? { o: 1 } : r > 4 ? { o: 0 } : null; }) }),
  who: (s) => [s.t],
  act(s, p, a) {
    const m = a.m ?? tapMove(s, a.sq, damaMoves(s.b, p), (i) => s.b[i]?.o === p); if (!m) return;
    s.quiet = m.caps.length || !s.b[m.from].k ? 0 : s.quiet + 1;
    s.b = damaDo(s.b, m); s.last = [m.from, ...m.path]; s.sel = null; s.t = 1 - p;
    if (!damaMoves(s.b, s.t).length) win(s, p); else if (s.quiet >= 40) s.over = "Nobody can finish it. It's a draw!";
  },
  bot(s, p) { const v = damaMoves(s.b, p).map((m) => [-damaBest(damaDo(s.b, m), 1 - p, 3) + Math.random() * 0.3, m]); return { m: v.sort((a, b) => b[0] - a[0])[0][1] }; },
  board(s, me) {
    const mine = me === s.t && !s.over, ms = mine ? damaMoves(s.b, me) : [];
    const can = new Set(ms.map((m) => m.from)), to = new Set(ms.filter((m) => m.from === s.sel).map((m) => m.path.at(-1)));
    return grid(8, 8, "chk", (me === 1 ? range(64).reverse() : range(64)).map((i) => {
      const pc = s.b[i], dark = (Math.floor(i / 8) + i) % 2 === 0;
      return cell(can.has(i) || to.has(i), { sq: i }, `sq${dark ? " dk" : ""}${s.last.includes(i) ? " last" : ""}${s.sel === i ? " sel" : ""}${can.has(i) && s.sel === null ? " can" : ""}${to.has(i) ? " to" : ""}`, pc ? `<i class="man p${pc.o}${pc.k ? " king" : ""}">${cat(pc.o)}</i>` : "", pc ? "Your piece" : "Move here");
    }).join(""));
  },
  score: (s, i) => `${s.b.filter((x) => x?.o === i).length} left`,
  say: (s) => (damaMoves(s.b, s.t)[0]?.caps.length ? `${s.names[s.t]} must capture` : turnSay(s)),
};

// ---------- Chess ---------- capitals are player 1's pieces and move up the board.
const side = (x) => (x ? (x === x.toUpperCase() ? 0 : 1) : null);
const RAYS = { R: [[0, 1], [0, -1], [1, 0], [-1, 0]], B: DIAG, N: [[1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]] };
RAYS.Q = RAYS.K = [...RAYS.R, ...RAYS.B];
const attacked = (b, sq, by) => {
  const r0 = Math.floor(sq / 8), c0 = sq % 8, is = (r, c, k) => on8(r, c) && b[r * 8 + c] && side(b[r * 8 + c]) === by && k.includes(b[r * 8 + c].toUpperCase());
  const d = by ? -1 : 1;
  if (is(r0 + d, c0 - 1, "P") || is(r0 + d, c0 + 1, "P")) return true;
  if (RAYS.N.some(([r, c]) => is(r0 + r, c0 + c, "N")) || RAYS.K.some(([r, c]) => is(r0 + r, c0 + c, "K"))) return true;
  for (const [set, k] of [[RAYS.R, "RQ"], [RAYS.B, "BQ"]]) for (const [dr, dc] of set) for (let r = r0 + dr, c = c0 + dc; on8(r, c); r += dr, c += dc) if (b[r * 8 + c]) { if (is(r, c, k)) return true; break; }
  return false;
};
export const inCheck = (g, o) => attacked(g.b, g.b.indexOf(o ? "k" : "K"), 1 - o);
export function chessDo(g, m) {
  const b = [...g.b], pc = b[m.from], o = side(pc), to = m.path[0], P = pc.toUpperCase() === "P";
  b[to] = m.pr ? (o ? m.pr.toLowerCase() : m.pr) : pc; b[m.from] = null;
  if (P && to === g.ep) b[to + (o ? -8 : 8)] = null;
  if (pc.toUpperCase() === "K" && Math.abs(to - m.from) === 2) { const [x, y] = to > m.from ? [to + 1, to - 1] : [to - 2, to + 1]; b[y] = b[x]; b[x] = null; }
  const lost = { 60: "KQ", 63: "K", 56: "Q", 4: "kq", 7: "k", 0: "q" };
  const cr = [...g.cr].filter((x) => ![m.from, to].some((i) => lost[i]?.includes(x))).join("");
  return { b, cr, t: 1 - o, ep: P && Math.abs(to - m.from) === 16 ? (to + m.from) / 2 : -1, half: P || g.b[to] ? 0 : (g.half ?? 0) + 1 };
}
export function chessMoves(g) {
  const o = g.t, out = [];
  g.b.forEach((pc, sq) => {
    if (side(pc) !== o) return;
    const K = pc.toUpperCase(), r0 = Math.floor(sq / 8), c0 = sq % 8, add = (to, pr) => out.push({ from: sq, path: [to], pr });
    if (K === "P") {
      const d = o ? 1 : -1, put = (to) => (r0 + d === (o ? 7 : 0) ? ["Q", "R", "B", "N"].forEach((x) => add(to, x)) : add(to));
      if (!g.b[sq + 8 * d]) { put(sq + 8 * d); if (r0 === (o ? 1 : 6) && !g.b[sq + 16 * d]) add(sq + 16 * d); }
      for (const dc of [-1, 1]) if (on8(r0 + d, c0 + dc)) { const to = (r0 + d) * 8 + c0 + dc; if (side(g.b[to]) === 1 - o || to === g.ep) put(to); }
      return;
    }
    for (const [dr, dc] of RAYS[K]) for (let r = r0 + dr, c = c0 + dc; on8(r, c); r += dr, c += dc) { const to = r * 8 + c; if (side(g.b[to]) !== o) add(to); if (g.b[to] || "NK".includes(K)) break; }
    if (K === "K" && !attacked(g.b, sq, 1 - o)) for (const [f, d, need] of [["K", 1, [1, 2]], ["Q", -1, [-1, -2, -3]]])
      if (g.cr.includes(o ? f.toLowerCase() : f) && need.every((k) => !g.b[sq + k]) && !attacked(g.b, sq + d, 1 - o)) add(sq + 2 * d);
  });
  return out.filter((m) => !inCheck(chessDo(g, m), o));
}
const VAL = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 0 };
const chessVal = (g) => g.b.reduce((n, pc, i) => (pc ? n + (side(pc) === g.t ? 1 : -1) * (VAL[pc.toUpperCase()] + (3.5 - Math.abs(3.5 - (i % 8)) + 3.5 - Math.abs(3.5 - Math.floor(i / 8))) * (pc.toUpperCase() === "K" ? -0.03 : 0.04)) : n), 0);
const chessBest = (g, d, a, z) => {
  const ms = chessMoves(g); if (!ms.length) return inCheck(g, g.t) ? -999 - d : 0;
  if (!d) return chessVal(g);
  for (const m of ms.sort((x, y) => (g.b[y.path[0]] ? 1 : 0) - (g.b[x.path[0]] ? 1 : 0))) { a = Math.max(a, -chessBest(chessDo(g, m), d - 1, -z, -a)); if (a >= z) break; }
  return a;
};
const GLYPH = { K: "♚\uFE0E", Q: "♛\uFE0E", R: "♜\uFE0E", B: "♝\uFE0E", N: "♞\uFE0E", P: "♟\uFE0E" }; // FE0E: a drawn piece, never the emoji
export const CHESS0 = () => ({ b: [..."rnbqkbnrpppppppp"].concat(Array(32).fill(null), [..."PPPPPPPPRNBQKBNR"]), cr: "KQkq", t: 0, ep: -1, half: 0 });
const chess = {
  id: "chess", title: "Chess", n: [2], time: "10 min or more", how: "The full rules, with castling and en passant. Pawns become queens.",
  init: () => ({ ...CHESS0(), sel: null, last: [], seen: {} }),
  who: (s) => [s.t],
  act(s, p, a) {
    const ms = chessMoves(s), m = a.m ?? tapMove(s, a.sq, ms, (i) => side(s.b[i]) === p); if (!m) return;
    Object.assign(s, chessDo(s, m), { sel: null, last: [m.from, m.path[0]] });
    const key = s.b.map((x) => x ?? ".").join("") + s.t + s.cr + s.ep; s.seen[key] = (s.seen[key] ?? 0) + 1;
    if (!chessMoves(s).length) { if (inCheck(s, s.t)) win(s, p, `Checkmate! ${s.names[p]} wins!`); else s.over = "No legal moves. It's a draw!"; }
    else if (s.seen[key] >= 3 || s.half >= 100 || s.b.filter((x) => x && !"Kk".includes(x)).every((x, _, l) => l.length < 2 && "NnBb".includes(x))) s.over = "Neither side can finish it. It's a draw!";
  },
  bot(s) { const v = chessMoves(s).map((m) => [-chessBest(chessDo(s, m), 1, -1e4, 1e4) + Math.random() * 0.15, m]); return { m: v.sort((a, b) => b[0] - a[0])[0][1] }; },
  board(s, me) {
    const ms = me === s.t && !s.over ? chessMoves(s) : [], can = new Set(ms.map((m) => m.from)), to = new Set(ms.filter((m) => m.from === s.sel).map((m) => m.path[0]));
    return grid(8, 8, "chk", (me === 1 ? range(64).reverse() : range(64)).map((i) => cell(can.has(i) || to.has(i), { sq: i },
      `sq${(Math.floor(i / 8) + i) % 2 ? " dk" : ""}${s.last.includes(i) ? " last" : ""}${s.sel === i ? " sel" : ""}${to.has(i) ? " to" : ""}`, s.b[i] ? `<i class="pc s${side(s.b[i])}">${GLYPH[s.b[i].toUpperCase()]}\uFE0E</i>` : "", `${"abcdefgh"[i % 8]}${8 - Math.floor(i / 8)}`)).join(""));
  },
  say: (s) => (inCheck(s, s.t) ? `${s.names[s.t]} is in check!` : turnSay(s)),
};

// ---------- Sea Battle ----------
const FLEET = [4, 3, 3, 2];
export function placeFleet() {
  for (;;) {
    const sea = Array(64).fill(-1);
    const ok = FLEET.every((len, id) => { for (let t = 0; t < 60; t++) { const v = rnd(2), r = rnd(v ? 9 - len : 8), c = rnd(v ? 8 : 9 - len), cs = range(len).map((k) => (r + (v ? k : 0)) * 8 + c + (v ? 0 : k)); if (cs.every((i) => sea[i] < 0)) { cs.forEach((i) => { sea[i] = id; }); return true; } } return false; });
    if (ok) return sea;
  }
}
const sunk = (s, q, id) => s.sea[q].every((x, i) => x !== id || s.shot[1 - q][i]);
const sea = {
  id: "sea", title: "Sea Battle", n: [2], time: "5 to 8 min", how: "Hide your boats on your phone, then guess where the other fleet is. A hit shoots again.",
  init: () => ({ t: 0, ready: [false, false], sea: [placeFleet(), placeFleet()], shot: [Array(64).fill(0), Array(64).fill(0)], last: -1, note: "" }),
  who: (s) => (s.ready.every(Boolean) ? [s.t] : [0, 1].filter((p) => !s.ready[p])),
  act(s, p, a) {
    if (!s.ready[p]) { if (a.mix) s.sea[p] = placeFleet(); else if (a.ok) s.ready[p] = true; }
    else if (s.ready.every(Boolean) && p === s.t && s.shot[p][a.i] === 0) {
      s.shot[p][a.i] = 1; s.last = a.i; const id = s.sea[1 - p][a.i];
      if (id < 0) { s.note = `${s.names[p]} missed`; s.t = 1 - p; } else { s.note = sunk(s, 1 - p, id) ? `${s.names[p]} sank a boat of ${FLEET[id]}!` : `${s.names[p]} hit!`; if (FLEET.every((_, k) => sunk(s, 1 - p, k))) win(s, p); }
    }
  },
  bot(s, p) {
    if (!s.ready[p]) return { ok: 1 };
    const free = range(64).filter((i) => !s.shot[p][i]), hot = range(64).filter((i) => s.shot[p][i] && s.sea[1 - p][i] >= 0 && !sunk(s, 1 - p, s.sea[1 - p][i]));
    const near = free.filter((i) => hot.some((h) => (Math.abs(h - i) === 8) || (Math.abs(h - i) === 1 && Math.floor(h / 8) === Math.floor(i / 8))));
    return { i: pick(near.length ? near : free.filter((i) => (Math.floor(i / 8) + i) % 2 === 0).concat(free.length < 34 ? free : [])) };
  },
  sheet: (s, q, boats, tap) => grid(8, 8, "sea", range(64).map((i) => { const id = s.sea[q][i], hit = s.shot[1 - q][i], show = boats || (hit && id >= 0) || s.over; return cell(tap && !hit, { i }, `wv${show && id >= 0 ? " boat" : ""}${hit ? (id >= 0 ? " hit" : " miss") : ""}${hit && id >= 0 && sunk(s, q, id) ? " sunk" : ""}`, "", `Row ${Math.floor(i / 8) + 1}, column ${(i % 8) + 1}`); }).join("")),
  board(s, me) {
    if (me === null) return `<div class="two">${[0, 1].map((q) => `<div>${sea.sheet(s, q, false, false)}<p>${s.names[q]}'s sea</p></div>`).join("")}</div>`;
    if (!s.ready[me]) return `${sea.sheet(s, me, true, false)}<div class="row"><button ${act({ mix: 1 })}>Move boats</button><button class="go" ${act({ ok: 1 })}>Ready</button></div>`;
    return `<p class="lbl">${s.names[1 - me]}'s sea</p>${sea.sheet(s, 1 - me, false, s.ready.every(Boolean) && s.t === me && !s.over)}<p class="lbl">Your boats</p><div class="small">${sea.sheet(s, me, true, false)}</div>`;
  },
  score: (s, i) => `${FLEET.filter((_, k) => !sunk(s, i, k)).length} boats`,
  say: (s) => (!s.ready.every(Boolean) ? "Hide your boats" : s.note || turnSay(s)),
};

// ---------- Memory Match ----------
const memory = {
  id: "memory", title: "Memory Match", n: [2, 3, 4], def: 3, time: "3 to 4 min", how: "Flip two cards. Find a pair to keep it and go again.",
  init: (n) => ({ n, t: 0, c: shuffle(range(20).map((i) => i >> 1)), got: Array(20).fill(-1), up: [], wait: 0, known: {}, note: "" }),
  who: (s) => (s.wait > 0 ? [] : [s.t]),
  act(s, p, a) {
    if (s.got[a.i] !== -1 || s.up.includes(a.i)) return;
    s.up.push(a.i); if (Math.random() < 0.6) s.known[a.i] = s.c[a.i];
    if (s.up.length < 2) return;
    const [x, y] = s.up;
    if (s.c[x] !== s.c[y]) { s.wait = 1300; s.note = "Not a pair"; return; }
    s.got[x] = s.got[y] = p; s.up = []; s.note = `${s.names[p]} found a pair`;
    if (s.got.every((g) => g >= 0)) { const n = range(s.n).map((q) => s.got.filter((g) => g === q).length / 2), top = Math.max(...n), w = n.flatMap((x, i) => (x === top ? [i] : [])); if (w.length > 1) s.over = `${w.map((i) => s.names[i]).join(" and ")} share the win!`; else win(s, w[0]); }
  },
  tick(s, dt) { if (s.wait > 0 && (s.wait -= dt) <= 0) { s.up = []; s.t = (s.t + 1) % s.n; s.note = ""; } },
  bot(s) {
    const free = range(20).filter((i) => s.got[i] < 0 && !s.up.includes(i)), mem = free.filter((i) => s.known[i] !== undefined);
    if (s.up.length) return { i: mem.find((i) => s.known[i] === s.c[s.up[0]]) ?? pick(free) };
    return { i: mem.find((i) => mem.some((j) => j !== i && s.known[j] === s.known[i])) ?? pick(free) };
  },
  board: (s, me) => grid(5, 4, "mem", s.c.map((c, i) => { const g = s.got[i], up = s.up.includes(i); return cell(me === s.t && g < 0 && !up && s.wait <= 0 && !s.over, { i }, `card${up ? " up" : ""}${g >= 0 ? ` up p${g}` : ""}`, up || g >= 0 ? `<i class="cat" style="--k:var(--face${c})"></i>` : "", `Card ${i + 1}`); }).join("")),
  score: (s, i) => s.got.filter((g) => g === i).length / 2,
  say: (s) => s.note || turnSay(s),
};

/** 1 for the winner, 2 for the rest. A draw is 2 for everyone: no winner, no winning points. */
const duelRanks = (s) => [0, 1].map((p) => (s.winner === p ? 1 : 2));
const byScore = (g) => (s) => { const n = range(s.n).map((p) => g.score(s, p)); return n.map((x) => 1 + new Set(n.filter((y) => y > x)).size); };
Object.assign(memory, { ranks: byScore(memory) });

import { battle } from "./cat-battle.mjs";
import { coffeeShift } from "./coffee-shift.mjs";
export const BOARD_GAMES = [dama, chess, sea, memory, coffeeShift(shuffle), battle].map((g) => ({ ranks: duelRanks, ...g, kind: "board" }));
