import test from "node:test";
import assert from "node:assert/strict";
import { BUILD, FUNDS, GROUPS, LUCKS, PEN, RENTS, SPACES, dealOk, rentOf, catpoly as g, worth } from "../public/tables/catpoly.mjs";
import { cleanAction, createTables } from "../public/tables/tables.mjs";

/** A game past the first question, with what the test needs changed. */
const game = (n, patch = {}) => { const s = g.init(n); Object.assign(s, { names: ["Mochi", "Biko", "Ube", "Taho", "Turon", "Suman"].slice(0, n), boss: 0, ph: "roll" }, patch); return s; };
const own = (s, p, list) => list.forEach((i) => { s.own[i] = p; });
/** Rolls exactly these dice. */
function roll(s, a, b) { const real = Math.random, next = [a, b]; Math.random = () => (next.length ? (next.shift() - 0.5) / 6 : real()); try { g.act(s, s.t, { h: "roll" }); } finally { Math.random = real; } }
const total = (s) => s.cash.reduce((a, b) => a + b, 0);

test("the board has what a full game needs", () => {
  const n = (t) => SPACES.filter((s) => s.t === t).length;
  assert.deepEqual([SPACES.length, n("land"), n("ride"), n("util"), n("tax"), n("luck"), n("fund")], [40, 22, 4, 2, 2, 3, 3]);
  assert.deepEqual(GROUPS.map((x) => x.length), [2, 3, 3, 3, 3, 3, 3, 2]);
  assert.deepEqual([LUCKS.length, FUNDS.length], [16, 16]);
  for (const r of RENTS.filter(Boolean)) assert.deepEqual([...r].sort((a, b) => a - b), r, "each table costs visitors more");
});

test("buy a place, and the next cat to stop there pays rent", () => {
  const s = game(2);
  roll(s, 2, 4); assert.equal(s.ph, "buy"); g.act(s, 0, { h: "buy" });
  assert.equal(s.own[6], 0); assert.equal(s.cash[0], 1600 - SPACES[6].price); assert.equal(s.ph, "end");
  g.act(s, 0, { h: "done" }); assert.equal(s.t, 1);
  roll(s, 2, 4); assert.equal(s.cash[1], 1600 - RENTS[6][0]); assert.equal(total(s), 3200 - SPACES[6].price);
});

test("a whole colour doubles the bare rent, rides and stations grow, and a mortgaged place earns nothing", () => {
  const s = game(2); own(s, 0, [17, 18]); s.own[19] = 1;
  assert.equal(rentOf(s, 17), RENTS[17][0]);
  own(s, 0, GROUPS[3]); assert.equal(rentOf(s, GROUPS[3][0]), RENTS[GROUPS[3][0]][0] * 2);
  s.mort[GROUPS[3][0]] = true; assert.equal(rentOf(s, GROUPS[3][0]), 0);
  const rides = SPACES.flatMap((x, i) => (x.t === "ride" ? [i] : [])), utils = SPACES.flatMap((x, i) => (x.t === "util" ? [i] : []));
  s.dice = [3, 4];
  rides.forEach((i, k) => { s.own[i] = 0; assert.equal(rentOf(s, i), 30 * 2 ** k); });
  s.own[utils[0]] = 0; assert.equal(rentOf(s, utils[0]), 35); s.own[utils[1]] = 0; assert.equal(rentOf(s, utils[0]), 84);
});

test("tables go up and come down evenly, and the bank can run out", () => {
  const s = game(2), [a, b] = GROUPS[0]; s.own[a] = 0; s.cash[0] = 9000;
  g.act(s, 0, { h: "up", i: a }); assert.equal(s.lv[a], 0, "not without the whole colour");
  s.own[b] = 0;
  g.act(s, 0, { h: "up", i: a }); g.act(s, 0, { h: "up", i: a }); assert.deepEqual([s.lv[a], s.lv[b]], [1, 0], "one at a time across the colour");
  g.act(s, 0, { h: "mort", i: b }); assert.equal(s.mort[b], false, "not while anything stands on the colour");
  g.act(s, 0, { h: "up", i: b }); g.act(s, 0, { h: "up", i: b }); g.act(s, 0, { h: "down", i: a }); assert.deepEqual([s.lv[a], s.lv[b]], [1, 2]);
  assert.equal(s.cash[0], 9000 - 3 * BUILD[a]);
  g.act(s, 0, { h: "down", i: b }); assert.equal(s.cash[0], 9000 - 2.5 * BUILD[a]);
  for (const x of [GROUPS[1], GROUPS[2], GROUPS[3]]) for (const i of x) { s.own[i] = 1; s.lv[i] = 3; }
  s.lv[GROUPS[1][0]] = 4; s.lv[GROUPS[1][1]] = 4; s.lv[GROUPS[1][2]] = 4; // 30 of 32 with the two above
  g.act(s, 0, { h: "up", i: a }); g.act(s, 0, { h: "up", i: b }); assert.equal(s.lv[a] + s.lv[b], 2, "no tables left");
});

test("three doubles in a row, and the ways out of the Carrier", () => {
  const s = game(2); s.own = s.own.map((_, i) => (SPACES[i].price ? 0 : -1));
  s.pos[0] = 16; roll(s, 1, 1); s.pos[0] = 16; roll(s, 1, 1); s.pos[0] = 16; roll(s, 1, 1);
  assert.equal(s.pos[0], PEN); assert.equal(s.pen[0], 1); assert.equal(s.ph, "end");
  g.act(s, 0, { h: "done" }); s.t = 0; s.ph = "roll";
  roll(s, 1, 2); assert.equal(s.pos[0], PEN); assert.equal(s.pen[0], 2); assert.equal(s.ph, "end");
  s.t = 0; s.ph = "roll"; roll(s, 3, 3); assert.equal(s.pos[0], 16); assert.equal(s.ph, "end", "doubles that free a cat do not roll again");
  Object.assign(s, { ph: "roll" }); s.pos[0] = PEN; s.pen[0] = 3; const had = s.cash[0];
  roll(s, 1, 2); assert.equal(s.cash[0], had - 50); assert.equal(s.pos[0], 13);
  Object.assign(s, { ph: "roll" }); s.pos[0] = PEN; s.pen[0] = 1; s.free[0] = [["luck", 10]]; s.decks.luck = s.decks.luck.filter((x) => x !== 10);
  g.act(s, 0, { h: "key" }); assert.equal(s.pen[0], 0); assert.equal(s.decks.luck.length, 16); assert.equal(s.ph, "roll");
});

test("a place nobody buys is auctioned to the highest bid", () => {
  const s = game(3); roll(s, 2, 4); g.act(s, 0, { h: "auction" });
  assert.deepEqual(g.who(s), [0, 1, 2]);
  g.act(s, 1, { h: "bid", v: 30 }); g.act(s, 2, { h: "bid", v: 20 }); assert.equal(s.auc.by, 1, "a lower bid does not count");
  g.act(s, 2, { h: "bid", v: 99999 }); assert.equal(s.auc.by, 1, "nor one a cat cannot pay");
  g.act(s, 0, { h: "pass" }); g.act(s, 2, { h: "bid", v: 50 }); g.act(s, 1, { h: "pass" });
  assert.equal(s.own[6], 2); assert.equal(s.cash[2], 1550); assert.equal(s.ph, "end"); assert.equal(s.t, 0);
  const x = game(2); roll(x, 2, 4); g.act(x, 0, { h: "auction" }); g.act(x, 1, { h: "bid", v: 10 }); g.tick(x, 13_000);
  assert.equal(x.own[6], 1, "the clock sells it too");
});

test("trades happen out of turn, swap everything at once, and never hand over what a cat does not have", () => {
  const s = game(3); own(s, 1, [1, 6]); own(s, 2, [3 - 1]); s.mort[6] = true;
  for (const a of [{ h: "deal", i: 2 }, { h: "swap", i: 1 }, { h: "swap", i: 6 }, { h: "swap", i: 2 }, { h: "coins", q: 1, v: 50 }, { h: "swap", i: 39 }]) { assert.ok(g.may(s, 1, a)); g.act(s, 1, a); }
  assert.deepEqual([s.draft[1].give, s.draft[1].take, s.draft[1].tc], [[1, 6], [2], 50]);
  g.act(s, 1, { h: "send" }); assert.deepEqual(g.who(s), [2]);
  g.act(s, 0, { h: "roll" }); assert.equal(s.rolls, 0, "the turn waits for the answer");
  g.act(s, 2, { h: "yes" });
  assert.deepEqual([s.own[1], s.own[6], s.own[2]], [2, 2, 1]);
  assert.equal(s.cash[1], 1650); assert.equal(s.cash[2], 1550 - Math.ceil(SPACES[6].price / 2 * 0.1), "a mortgaged place costs its 10%");
  assert.equal(dealOk(s, 1, { to: 2, give: [6], take: [], gc: 0, tc: 0, gf: 0, tf: 0 }), false);
  g.act(s, 1, { h: "deal", i: 2 }); g.act(s, 1, { h: "swap", i: 2 }); g.act(s, 1, { h: "send" }); g.act(s, 2, { h: "counter" });
  assert.deepEqual(s.draft[2].take, [2]); assert.equal(s.offer, null);
  for (let k = 0; k < 5; k++) { g.act(s, 1, { h: "deal", i: 0 }); g.act(s, 1, { h: "swap", i: 2 }); g.act(s, 1, { h: "send" }); g.act(s, 0, { h: "no" }); }
  assert.equal(s.offer, null); assert.equal(s.tries[1], 3, "offers cannot hold up the game forever");
});

test("a cat in debt sells, mortgages, then goes out, and everything goes to whoever was owed", () => {
  const s = game(3), [a, b] = GROUPS[7]; own(s, 1, [a, b]); s.lv[a] = 5; s.lv[b] = 5; own(s, 0, [1, 2]); s.lv[1] = 1; s.lv[2] = 1; s.cash[0] = 100; s.pos[0] = 33;
  const rich = s.cash[1]; roll(s, 1, 3); assert.equal(s.pos[0], 37); assert.equal(s.ph, "debt");
  g.act(s, 0, { h: "bust" }); assert.equal(s.out.length, 0, "not while there is something to sell");
  for (const x of [{ h: "down", i: 1 }, { h: "down", i: 2 }, { h: "mort", i: 1 }, { h: "mort", i: 2 }]) g.act(s, 0, x);
  const last = s.cash[0]; assert.equal(last, 100 + 30 + 30 + 40 + 45);
  g.act(s, 0, { h: "bust" });
  assert.deepEqual(s.out, [0]); assert.deepEqual([s.own[1], s.own[2]], [1, 1]); assert.equal(s.cash[1], rich + last - 4 - 5); assert.equal(s.t, 1); assert.equal(s.ph, "roll");
});

test("out of money to the bank puts every place up for auction, and the last cat wins", () => {
  const s = game(3); own(s, 0, [1]); s.mort[1] = true; s.cash[0] = 5; s.pos[0] = 3; roll(s, 1, 3); assert.equal(s.ph, "debt");
  g.act(s, 0, { h: "bust" }); assert.equal(s.ph, "auction"); assert.equal(s.auc.i, 1); assert.equal(s.mort[1], false);
  g.act(s, 1, { h: "pass" }); g.act(s, 2, { h: "pass" }); assert.equal(s.t, 1);
  s.cash[1] = 5; s.pos[1] = 3; roll(s, 1, 3); g.act(s, 1, { h: "bust" });
  assert.match(s.over, /Ube/); assert.equal(s.winner, 2); assert.deepEqual(g.ranks(s), [3, 2, 1]);
});

test("a timed game ends after everyone has had the same number of turns", () => {
  const s = game(2, { time: 1000 }); own(s, 1, [39]);
  g.tick(s, 2000); assert.equal(s.last, true); assert.ok(!s.over);
  s.ph = "end"; g.act(s, 0, { h: "done" }); assert.ok(!s.over, "Biko still gets a turn"); s.ph = "end"; g.act(s, 1, { h: "done" });
  assert.match(s.over, /Biko wins/); assert.equal(s.winner, 1);
  const x = game(2); g.act(x, 1, { h: "last" }); assert.equal(x.sure, false, "only the owner"); g.act(x, 0, { h: "last" }); assert.equal(x.last, false); g.act(x, 0, { h: "last" }); assert.equal(x.last, true);
});

for (const [n, v] of [[2, 0], [3, 45], [4, 90], [6, 45]]) test(`${n} computer cats play whole games and the bank always adds up (${v || "no limit"})`, () => {
  for (let k = 0; k < 12; k++) {
    const s = game(n, { ph: "opt" }); let idle = 0, steps = 0;
    for (; !s.over && steps < 20_000; steps++) {
      const w = g.who(s), p = w[Math.floor(Math.random() * w.length)], before = JSON.stringify(s);
      g.act(s, p, s.ph === "opt" ? { h: "opt", v } : g.bot(s, p)); g.tick(s, 1200);
      idle = JSON.stringify({ ...s, time: 0, auc: null }) === JSON.stringify({ ...JSON.parse(before), time: 0, auc: null }) && !s.auc ? idle + 1 : 0;
      assert.ok(idle < 40, `hangs in ${s.ph}`);
      assert.ok(s.cash.every((c) => c >= 0 && Number.isInteger(c)), String(s.cash));
      assert.ok(s.lv.reduce((t, l) => t + (l < 5 ? l : 0), 0) <= 32 && s.lv.filter((l) => l === 5).length <= 12);
      assert.ok(s.own.every((o, i) => (o < 0 || !s.out.includes(o)) && (!s.lv[i] || (o >= 0 && !s.mort[i]))));
      assert.equal(s.decks.luck.length + s.decks.fund.length + s.free.flat().length, 32);
    }
    if (v) assert.ok(s.over, "a timed game always ends");
    if (s.over) assert.equal(Math.min(...g.ranks(s)), 1);
    assert.ok(worth(s, 0) >= 0);
  }
});

const who = (i) => ({ id: `c${i}`, name: `Cat ${i}`, look: {} });
test("the owner picks how many computer cats join", () => {
  const t = createTables({ now: () => 1e6 }); t.message(who(0), { t: "open", game: "catpoly" });
  const v = () => t.view(t.members()[0][1], "c0");
  assert.equal(v().bots, 2); t.message(who(1), { t: "join", table: t.list()[0].id }); assert.equal(v().bots, 1);
  t.message(who(0), { t: "bots", v: 1 }); t.message(who(1), { t: "bots", v: 1 }); assert.equal(v().bots, 2, "only the owner");
  for (let k = 0; k < 9; k++) t.message(who(0), { t: "bots", v: 1 }); assert.equal(v().bots, 4);
  t.message(who(0), { t: "start" }); assert.equal(v().players.length, 6);
});

test("the others can let the computer play for a quiet phone, until it is back", () => {
  let at = 1e6; const t = createTables({ now: () => at });
  t.message(who(0), { t: "open", game: "catpoly" }); t.message(who(1), { t: "join", table: t.list()[0].id }); for (let k = 0; k < 6; k++) t.message(who(0), { t: "bots", v: -1 });
  t.message(who(0), { t: "start" }); t.message(who(0), { t: "act", a: { g: "skip" } }); t.message(who(0), { t: "act", a: { h: "opt", v: 0 } });
  const tab = t.members()[0][1], seat = tab.players.findIndex((p) => p.id === "c1"), v = () => t.view(tab, "c0");
  t.message(who(0), { t: "cover", seat }); assert.ok(!v().quiet, "not while the phone is there");
  const wait = (ms) => { for (let k = 0; k < ms / 1000; k++) { at += 1000; t.message(who(0), { t: "here" }); t.tick(1000); } };
  wait(60_000); assert.deepEqual(v().quiet, [{ seat, name: "Cat 1", covered: false }]);
  tab.s.t = seat; tab.s.ph = "roll"; const rolls = tab.s.rolls; wait(5000); assert.equal(tab.s.rolls, rolls, "nobody plays for them unasked");
  t.message(who(0), { t: "cover", seat }); wait(20_000); assert.ok(tab.s.rolls > rolls);
  t.message(who(1), { t: "here" }); assert.ok(!v().quiet); assert.ok(!tab.cover[seat]);
});

test("a game survives the wall restarting, and an old one does not come back", () => {
  let at = 1e6, saved = null; const keep = { get: () => saved, set: (x) => { saved = x; } }, open = () => createTables({ now: () => at, keep });
  const t = open(); t.message(who(0), { t: "open", game: "catpoly" }); t.message(who(0), { t: "start" }); t.message(who(0), { t: "act", a: { g: "skip" } }); t.message(who(0), { t: "act", a: { h: "opt", v: 45 } });
  for (let k = 0; k < 20; k++) { at += 1000; t.message(who(0), { t: "here" }); t.tick(1000); }
  at += 60_000; const back = open(), tab = back.members()[0]?.[1];
  assert.ok(tab); assert.equal(back.view(tab, "c0").html.length > 500, true); assert.equal(tab.s.time <= 45 * 60e3, true);
  back.message(who(0), { t: "here" }); back.tick(200); assert.equal(back.list().length, 1);
  at += 30 * 60e3; assert.equal(open().list().length, 0);
  saved = "{broken"; assert.equal(open().list().length, 0);
  saved = JSON.stringify([{ id: "x", game: "catpoly", phase: "play", seen: { c0: at }, players: [who(0)], s: {} }]); assert.equal(open().list().length, 0);
});

test("a phone cannot send a whole deal, only build one tap by tap", () => {
  const t = createTables({ now: () => 1e6 });
  t.message(who(0), { t: "open", game: "catpoly" }); t.message(who(0), { t: "start" }); t.message(who(0), { t: "act", a: { g: "skip" } }); t.message(who(0), { t: "act", a: { h: "opt", v: 0 } });
  const tab = t.members()[0][1], seat = tab.players.findIndex((p) => p.id === "c0"), to = (seat + 1) % tab.players.length;
  Object.assign(tab.s, { t: seat, ph: "roll" }); const before = JSON.stringify(tab.s);
  const deal = { to, from: to, give: [], take: [], gc: "<img src=x onerror=x()>", tc: 0, gf: 0, tf: 0 };
  assert.ok(!("d" in cleanAction({ d: deal })));
  t.message(who(0), { t: "act", a: { d: deal } }); t.message(who(0), { t: "act", a: { h: "send", d: { ...deal, gc: 10 } } });
  assert.equal(JSON.stringify(t.members()[0][1].s), before);
});
