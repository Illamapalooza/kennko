import test from "node:test";
import assert from "node:assert/strict";
import { TABLE_GAMES, cleanAction, cleanName, createTables, tableGame, wallHtml } from "../public/tables/tables.mjs";
import { CHESS0, chessDo, chessMoves } from "../public/tables/board-games.mjs";

const person = (i) => ({ id: `c${i}`, name: `Cat ${i}`, look: { coat: "ginger" } });
/** A shop with one table: n people, and optionally a host who only hosts. */
function shop(game, n, { plays = true } = {}) {
  const g = tableGame(game), clock = { t: 1e6 }, results = [], refused = [];
  let id = 0;
  const tables = createTables({ now: () => clock.t, newId: () => `id${++id}`, onResult: (r) => results.push(r) });
  const say = (i, m) => { const r = tables.message(person(i), m); if (r) refused.push(r); return r; };
  const first = plays ? 0 : 99;
  say(first, { t: "open", game, plays });
  const people = Array.from({ length: n }, (_, i) => i);
  for (const i of people) if (i !== first) say(i, { t: "join", table: tables.list()[0].id });
  const tick = (ms = 200) => { clock.t += ms; for (const i of [...people, first]) tables.message(person(i), { t: "here" }); tables.tick(ms); };
  return { g, clock, results, refused, tables, say, first, people, tick, t: () => tables.members()[0]?.[1], view: (i) => tables.view(tables.members()[0][1], `c${i}`) };
}
/** Plays with what the phones really show: only buttons that are in someone's own markup get pressed. */
const buttons = (html) => [...html.matchAll(/<button([^>]*)>/g)].filter((m) => !m[1].includes("disabled")).map((m) => m[1].match(/data-a='([^']*)'/)?.[1]).filter(Boolean).map((x) => JSON.parse(x));
let seed = 7;
const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };

test("cat names and taps from phones are cleaned", () => {
  assert.equal(cleanName('<img src=x onerror="a">'), "img src=x onerro");
  assert.equal(cleanName("  D'Artagnan  "), "D’Artagnan");
  assert.equal(cleanName(null), "Cat");
  assert.deepEqual(cleanAction({ m: { from: 1 }, sq: "5", i: -1, c: 3, text: "x".repeat(99), v: { a: 1 }, say: "hi", ok: true }), { c: 3, ok: 1, text: "x".repeat(40) });
  assert.deepEqual(cleanAction([1]), {});
});

test("chess knows every legal move", () => {
  const count = (g, d) => (d ? chessMoves(g).reduce((n, m) => n + count(chessDo(g, m), d - 1), 0) : 1);
  assert.equal(count(CHESS0(), 3), 8902);
});

for (const g of TABLE_GAMES) test(`${g.title}: people can play it to the end with the buttons on their own phones`, () => {
  for (const [n, plays] of g.hosted ? [[g.n[0], false], [g.n.at(-1), true]] : [[g.n[0], true]]) {
    const x = shop(g.id, n, { plays });
    assert.equal(x.say(x.first, { t: "start" }) ?? null, null);
    let steps = 0;
    for (; steps < 60_000 && !x.results.length; steps++) {
      x.tick(g.id === "catbattle" ? 8000 : g.id === "shift" ? 5000 : ["werewolf", "impostor"].includes(g.id) ? 8000 : g.hosted ? 700 : 400); // people talk before they vote; under 20 s earns nothing
      const t = x.t(); assert.ok(t, "the table is still there");
      if (t.phase === "over") break;
      const wall = wallHtml(t);
      assert.ok(!/<button|undefined|NaN/.test(wall), wall.match(/.{50}(<button|undefined|NaN).{30}/)?.[0]);
      for (const i of new Set([...x.people, x.first])) {
        const v = x.view(i);
        assert.ok(!/undefined|NaN/.test(v.html + v.control), `${g.id} ${(v.html + v.control).match(/.{50}(undefined|NaN).{30}/)?.[0]}`);
        if (v.hosting) { const begin = buttons(v.control).find((b) => b.h === "begin" || b.g === "skip"); if (begin) { x.say(i, { t: "act", host: true, a: begin }); continue; } }
        else if (v.own) { const skip = buttons(v.control).find((b) => b.g === "skip"); if (skip) { x.say(i, { t: "act", a: skip }); continue; } }
        if (!v.turn) continue;
        const b = buttons(v.html);
        if (v.html.includes("data-form")) { const p = b.filter((a) => a.pick !== undefined); x.say(i, { t: "act", a: p[rand(p.length)] }); x.say(i, { t: "act", a: { text: "a clue" } }); continue; }
        if (g.id === "dream" && b.some((a) => a.pick !== undefined)) { const p = b.filter((a) => a.pick !== undefined); x.say(i, { t: "act", a: p[rand(p.length)] }); x.say(i, { t: "act", a: {} }); continue; }
        if (b.length) x.say(i, { t: "act", a: b[rand(b.length)] });
      }
    }
    assert.equal(x.t().phase, "over", `${g.id} ended after ${steps}`);
    assert.equal(x.results.length, 1);
    const r = x.results[0];
    assert.equal(r.game, g.id);
    assert.deepEqual(r.entries.map((e) => e.customerId).sort(), x.people.map((i) => `c${i}`).sort(), "everyone who played, and never a host who did not");
    assert.ok(r.entries.every((e) => e.rank >= 1 && e.rank <= r.totalRacers && e.tapCount >= 0 && e.tapCount <= 300 && e.finishTimeMs <= 60_000));
    assert.ok(r.winnerTimeMs >= 5000 && r.winnerTimeMs <= 120_000);
  }
});

test("nobody can move for another cat, send a whole move, or play out of turn", () => {
  const x = shop("chess", 2); x.say(0, { t: "start" });
  const boss = x.first; x.say(boss, { t: "act", a: { g: "skip" } }); x.tick();
  const t = x.t(), white = Number(t.players[0].id.slice(1)), black = 1 - white, before = JSON.stringify(t.s.b);
  x.say(black, { t: "act", a: { sq: 52 } }); x.say(white, { t: "act", a: { m: { from: 60, path: [4] } } }); x.say(white, { t: "act", host: true, a: { h: "skip" } }); x.say(7, { t: "act", a: { sq: 52 } });
  assert.equal(JSON.stringify(x.t().s.b), before);
  x.say(white, { t: "act", a: { sq: 52 } }); x.say(white, { t: "act", a: { sq: 36 } });
  assert.equal(x.t().s.b[36], "P");
});

test("junk from a phone never breaks a table", () => {
  const junk = [null, 5, "x", [], { sq: 9999 }, { i: 9999 }, { v: 99 }, { v: -5 }, { v: "constructor" }, { c: 77 }, { pick: 88 }, { text: "<b>x</b>" }, { guess: "<i>" }, { ok: 1 }, { buzz: 1 },
    { h: "tale", v: "nope" }, { h: "constructor", v: "x" }, { h: "wolves", v: 50 }, { h: "flip", v: "tale" }, { h: "own", v: 5 }, { h: "drawn", v: [[0, "x", 1, 1]] }, { h: "drawn", v: "no" }, { h: "pts", q: 5, v: 1 }, { h: "pts", q: 0, v: 1e6 }, { h: "ask", v: "<script>" }, { h: "theme", v: "<b>" }, { h: "secs", v: 1e9 }, { h: "cat", v: "__proto__" }, { h: "pack", v: "toString" }];
  for (const g of TABLE_GAMES) {
    const x = shop(g.id, g.n[0], { plays: !g.hosted });
    x.say(x.first, { t: "start" });
    for (let k = 0; k < 240 && x.t()?.phase === "play"; k++) {
      for (const i of new Set([...x.people, x.first])) x.say(i, { t: "act", host: i === x.first, a: junk[rand(junk.length)] });
      if (k % 12 === 11) { x.say(x.first, { t: "act", host: true, a: { h: "begin" } }); x.say(x.first, { t: "act", host: g.hosted, a: { g: "skip" } }); }
      x.tick(500);
      assert.ok(x.t(), g.id);
      const all = wallHtml(x.t()) + x.people.map((i) => { const v = x.view(i); return v.html + v.control; }).join("");
      assert.ok(!/<script|<b>x|undefined|NaN/.test(all), `${g.id}: ${all.match(/.{60}(<script|<b>x|undefined|NaN).{30}/)?.[0]}`);
    }
  }
});

test("a secret reaches only the phone it belongs to", () => {
  const w = shop("werewolf", 6, { plays: true });
  w.say(0, { t: "start" }); w.say(0, { t: "act", host: true, a: { h: "begin" } }); w.say(0, { t: "act", host: true, a: { g: "skip" } });
  const t = w.t(), wolfSeat = t.s.role.indexOf("wolf");
  for (const i of w.people) { const v = w.view(i); assert.equal(v.html.includes("<strong>Werewolf"), v.seat === wolfSeat); }
  assert.ok(!/Seer|Doctor|Villager/.test(wallHtml(t)));
  assert.ok(!/Seer|Doctor|Villager/.test(w.view(0).control), "a host who plays sees no roles");
  const h = shop("impostor", 4, { plays: false });
  h.say(99, { t: "start" }); h.say(99, { t: "act", host: true, a: { h: "word", v: "Kape" } }); h.say(99, { t: "act", host: true, a: { h: "begin" } }); h.say(99, { t: "act", host: true, a: { g: "skip" } });
  assert.ok(h.view(99).control.includes("Kape"));
  assert.ok(!wallHtml(h.t()).includes("Kape"));
  assert.equal(h.people.filter((i) => h.view(i).html.includes("Kape")).length, 3);
  const s = shop("sea", 2); s.say(0, { t: "start" }); s.say(0, { t: "act", a: { g: "skip" } });
  assert.ok(!wallHtml(s.t()).includes("boat\""), "the wall never shows a hidden boat");
});

test("a host who plays cannot choose the secret word", () => {
  const x = shop("impostor", 4, { plays: true }); x.say(0, { t: "start" });
  assert.ok(!x.view(0).control.includes("your own word"));
  x.say(0, { t: "act", host: true, a: { h: "word", v: "Kape" } }); x.say(0, { t: "act", host: true, a: { h: "begin" } });
  assert.notEqual(x.t().s.w, "Kape");
});

test("a card the host draws is always dealt, and a broken drawing is refused", () => {
  for (let k = 0; k < 20; k++) {
    const x = shop("dream", 4, { plays: false }), h = (a) => x.say(99, { t: "act", host: true, a });
    x.say(99, { t: "start" });
    h({ h: "drawn", v: [[0, 4, 10, 10, 60, 90]] }); h({ h: "drawn", v: [[0, 4, 10, "x"]] }); h({ h: "drawn", v: Array(80).fill(Array(402).fill(1)) });
    h({ h: "begin" }); h({ g: "skip" });
    assert.equal(x.people.map((i) => (x.view(i).html.match(/A card the host drew/g) ?? []).length).reduce((a, b) => a + b), 1);
  }
});

test("a buzz never lets a cat move out of turn", () => {
  for (const id of ["dama", "chess", "memory", "sea"]) {
    const x = shop(id, 2); x.say(0, { t: "start" }); x.say(0, { t: "act", a: { g: "skip" } }); x.tick(2000);
    const t = x.t(), seat = (i) => t.players.findIndex((p) => p.id === `c${i}`); // seats are shuffled
    const out = x.people.find((i) => !x.g.who(t.s).includes(seat(i)));
    if (out === undefined) { assert.equal(id, "sea"); continue; } // both hide their boats at the same time
    const on = x.people.find((i) => i !== out), before = JSON.stringify(t.s);
    for (const b of buttons(x.view(on).html)) x.say(out, { t: "act", a: { ...b, buzz: 1 } });
    for (let i = 0; i < 64; i++) x.say(out, { t: "act", a: { sq: i, i, c: i, buzz: 1 } });
    assert.equal(JSON.stringify(x.t().s), before, id);
  }
});

test("the host can switch between hosting only and hosting and playing", () => {
  const x = shop("impostor", 4, { plays: false });
  assert.equal(x.t().players.length, 4);
  x.say(99, { t: "plays" }); assert.equal(x.t().players.length, 5); assert.equal(x.view(99).plays, true);
  x.say(99, { t: "plays" }); assert.equal(x.t().players.length, 4);
  x.say(1, { t: "plays" }); assert.equal(x.t().players.length, 4, "only the host");
});

test("leaving: a duel is won by who stayed, a host closes the party, one player may drop out", () => {
  const d = shop("dama", 2); d.say(0, { t: "start" }); d.say(0, { t: "act", a: { g: "skip" } });
  for (let i = 0; i < 120; i++) d.tick(1000);
  const gone = Number(d.t().players[0].id.slice(1)); d.say(gone, { t: "leave" }); d.tick();
  assert.equal(d.results.length, 1); assert.equal(d.results[0].winnerCustomerId, `c${1 - gone}`); assert.equal(d.results[0].mode, "solo");
  const p = shop("impostor", 5, { plays: false }); p.say(99, { t: "start" }); p.say(1, { t: "leave" });
  assert.equal(p.t().phase, "play"); assert.equal(p.tables.members().length, 5);
  p.say(99, { t: "leave" }); assert.equal(p.tables.list().length, 0);
});

test("after a game, whoever opened the table can leave it and the others keep it", () => {
  const d = shop("sea", 2); d.say(0, { t: "start" }); d.say(0, { t: "act", a: { g: "skip" } }); d.t().s.over = "Done"; d.tick();
  assert.equal(d.t().phase, "over");
  d.say(0, { t: "leave" });
  assert.deepEqual(d.tables.members().map(([id]) => id), ["c1"]);
  assert.equal(d.view(1).own, true);
  d.say(1, { t: "leave" }); assert.equal(d.tables.list().length, 0);
});

test("the first table on the wall keeps it, and every other game goes on on its phones", () => {
  const x = shop("chess", 2), mine = (i) => x.tables.view(new Map(x.tables.members()).get(`c${i}`), `c${i}`);
  assert.equal(x.tables.onWall(), null, "a board game only asks for the wall");
  x.say(1, { t: "show" }); assert.equal(x.tables.onWall(), null, "only whoever opened it");
  x.say(0, { t: "show" }); assert.equal(x.tables.onWall().g.id, "chess");
  for (const [i, game] of [[5, "impostor"], [15, "taboo"], [25, "dama"]]) assert.equal(x.say(i, { t: "open", game, plays: true }), null);
  assert.equal(x.tables.list().length, 4);
  assert.equal(x.tables.onWall().g.id, "chess", "nobody takes the wall from it");
  assert.match(x.say(5, { t: "show" }), /busy/);
  assert.equal(mine(5).wall, "taken"); assert.equal(mine(0).wall, "here");
  x.say(0, { t: "show" }); assert.equal(mine(5).wall, "free");
  x.say(5, { t: "show" }); assert.equal(x.tables.onWall().g.id, "impostor");
});

test("off the wall, a party game's phones show what the wall would, and no secret with it", () => {
  const p = shop("impostor", 5, { plays: false }), all = () => [99, 0, 1, 2, 3, 4].map((i) => p.view(i));
  p.say(99, { t: "start" }); p.say(99, { t: "act", host: true, a: { h: "begin" } }); p.say(99, { t: "act", host: true, a: { g: "skip" } });
  assert.ok(all().every((v) => v.all === undefined), "it is on the wall");
  p.say(99, { t: "show" }); assert.equal(p.tables.onWall(), null);
  const word = p.t().s.w;
  for (const v of all()) { assert.match(v.all, /One of you does not know the word/); assert.ok(!v.all.includes(word)); }
});

test("a table nobody touches goes away, and one person alone plays the computer", () => {
  const x = shop("memory", 1); assert.equal(x.say(0, { t: "start" }), null);
  assert.equal(x.t().players.length, 2);
  x.clock.t += 4 * 60e3; x.tables.tick(200);
  assert.equal(x.tables.list().length, 0);
});

test("board games have no turn timer and never auto-move for human players", () => {
  for (const id of ["dama", "chess", "sea", "memory"]) {
    const x = shop(id, 2); x.say(0, { t: "start" }); x.say(0, { t: "act", a: { g: "skip" } }); x.tick(200);
    const before = JSON.stringify(x.t().s);
    assert.equal(x.tables.clock(x.t()), null, `${id} should have no clock`);
    for (let i = 0; i < 180; i++) x.tick(1000);
    assert.equal(x.tables.clock(x.t()), null, `${id} clock stays null`);
    assert.equal(JSON.stringify(x.t().s), before, `${id} never auto-moves a human`);
  }
});

test("werewolf has no phase timer and waits for players or host", () => {
  const x = shop("werewolf", 5, { plays: true });
  x.say(0, { t: "start" }); x.say(0, { t: "act", host: true, a: { h: "begin" } }); x.say(0, { t: "act", host: true, a: { g: "skip" } });
  for (const ph of ["role", "night", "talk", "vote"]) {
    assert.equal(x.t().s.ph, ph);
    assert.equal(x.tables.clock(x.t()), null, `werewolf ${ph} should have no clock`);
    for (let i = 0; i < 180; i++) x.tick(1000);
    assert.equal(x.t().s.ph, ph, `werewolf ${ph} never auto-advances on a timer`);
    x.say(0, { t: "act", host: true, a: { h: "skip" } });
  }
});

test("don't say it cards each have a word and five banned words with no duplicates", () => {
  const g = tableGame("taboo");
  const seen = new Set();
  for (const [cat, cards] of Object.entries(g.deck)) {
    assert.ok(cards.length >= 100, `${cat} has enough cards`);
    for (const card of cards) {
      assert.equal(card.length, 6, `${cat}: ${card[0]} has 5 banned words`);
      assert.ok(card.every((w) => typeof w === "string" && w.trim().length > 0));
      const key = card[0].toLowerCase();
      assert.ok(!seen.has(key), `duplicate taboo word: ${card[0]}`);
      seen.add(key);
    }
  }
  assert.ok(seen.size >= 1200, `expected lots of taboo words, got ${seen.size}`);
});

test("charades has plenty of unique short prompts (max 3 words) across categories", () => {
  const g = tableGame("charades");
  const seen = new Set();
  for (const [cat, words] of Object.entries(g.deck)) {
    assert.ok(words.length >= 100, `${cat} has enough prompts`);
    for (const w of words) {
      assert.ok(typeof w === "string" && w.trim().length > 0);
      assert.ok(w.trim().split(/\s+/).length <= 3, `charades prompt too long (>3 words): ${w}`);
      const key = w.toLowerCase();
      assert.ok(!seen.has(key), `duplicate charades prompt: ${w}`);
      seen.add(key);
    }
  }
  assert.ok(seen.size >= 1200, `expected lots of charades prompts, got ${seen.size}`);
});

test("charades and don't say it never repeat a word across team turns even when time runs out", () => {
  for (const id of ["charades", "taboo"]) {
    const x = shop(id, 4, { plays: true });
    x.say(0, { t: "start" }); x.say(0, { t: "act", host: true, a: { h: "begin" } }); x.say(0, { t: "act", host: true, a: { g: "skip" } });
    const seen = new Set();
    for (let turn = 0; turn < 4; turn++) {
      const t = x.t(), actorSeat = t.g.actor(t.s), actorId = Number(t.players[actorSeat].id.slice(1));
      x.say(actorId, { t: "act", a: {} }); // start turn
      const firstWord = [t.s.deck[t.s.at % t.s.deck.length]].flat()[0];
      assert.ok(!seen.has(firstWord), `${id} turn ${turn} repeated "${firstWord}"`);
      seen.add(firstWord);
      x.say(actorId, { t: "act", a: { ok: 1 } });
      const secondWord = [t.s.deck[t.s.at % t.s.deck.length]].flat()[0];
      assert.ok(!seen.has(secondWord), `${id} turn ${turn} repeated "${secondWord}"`);
      seen.add(secondWord);
      // Let the timer run out mid-word — the unfinished word must be burned, never given to the next team
      x.tick(61_000);
      assert.equal(t.s.ph, "rest");
      x.tick(4000);
    }
    assert.equal(seen.size, 8);
  }
});

test("dream cards takes 4 to 8 players, every picture is there, and it ends at the points the host picked", async () => {
  const fs = await import("node:fs");
  const { DREAM_PHOTOS } = await import("../public/tables/party-games.mjs");
  assert.ok(DREAM_PHOTOS.length >= 141, `expected >= 141 photo dream cards, got ${DREAM_PHOTOS.length}`);
  assert.equal(new Set(DREAM_PHOTOS.map(([slug]) => slug)).size, DREAM_PHOTOS.length);
  for (const [slug] of DREAM_PHOTOS) {
    assert.ok(fs.existsSync(new URL(`../public/dream-cards/${slug}.jpg`, import.meta.url)), `missing wall dream card ${slug}`);
    assert.ok(fs.existsSync(new URL(`../../apps/web/public/dream-cards/${slug}.jpg`, import.meta.url)), `missing web dream card ${slug}`);
  }
  const g = tableGame("dream");
  assert.deepEqual(g.n, [4, 5, 6, 7, 8]);
  const x = shop("dream", 4, { plays: true });
  x.say(0, { t: "start" }); x.say(0, { t: "act", host: true, a: { h: "begin" } }); x.say(0, { t: "act", host: true, a: { g: "skip" } });
  const t = x.t();
  // One cat leaves: three cards are played, and the deck adds one so there are still four to choose from.
  const id = (seat) => Number(t.players[seat].id.slice(1)), gone = [0, 1, 2, 3].find((p) => p !== t.s.teller && id(p) !== 0);
  t.s.hand[gone] = []; // its card never comes
  const real = t.s.hand[t.s.teller][0];
  x.say(id(t.s.teller), { t: "act", a: { pick: real } }); x.say(id(t.s.teller), { t: "act", a: { text: "magic" } });
  assert.equal(t.s.ph, "give"); assert.equal(t.s.clue, "magic");
  Object.assign(t.s, { ph: "show", left: 100, row: [real] });
  // Game continues past 12 points and only finishes once a player reaches 30 points
  t.s.sc[t.s.teller] = 29;
  x.tick(8000);
  assert.equal(t.s.over, undefined, "29 points does not end Dream Cards");
  assert.equal(t.s.ph, "tell");
  t.s.sc[t.s.teller] = 30;
  t.s.ph = "show";
  t.s.left = 100;
  x.tick(200);
  assert.match(t.s.over, /wins with 30 points/);

  // A shorter game: the host picks 20. Anything not on offer is refused.
  const y = shop("dream", 4, { plays: true }), host = (a) => y.say(0, { t: "act", host: true, a });
  y.say(0, { t: "start" }); assert.equal(y.t().s.cfg.goal, 30);
  host({ h: "goal", v: 20 }); host({ h: "goal", v: 1 }); assert.equal(y.t().s.cfg.goal, 20);
  host({ h: "begin" }); host({ g: "skip" });
  const s = y.t().s; Object.assign(s, { ph: "show", left: 100, row: [s.hand[0][0]] }); s.sc[1] = 19;
  y.tick(200); assert.equal(s.over, undefined);
  s.sc[1] = 20; Object.assign(s, { ph: "show", left: 100 });
  y.tick(200); assert.match(s.over, /wins with 20 points/);
});

test("impostor: a double tap or a sleeping phone never uses up someone's clue or the last guess", () => {
  const open = () => {
    const x = shop("impostor", 4, { plays: false }), host = (a) => x.say(99, { t: "act", host: true, a });
    x.say(99, { t: "start" }); host({ h: "begin" }); host({ g: "skip" });
    const s = () => x.t().s, tap = (seat, a) => { for (let k = 0; k < 2; k++) x.say(Number(x.t().players[seat].id.slice(1)), { t: "act", a }); };
    /** Everyone but the impostor's phone is awake. */
    const talk = (ms) => { for (let k = 0; k < ms; k += 1000) { x.clock.t += 1000; for (const i of [0, 1, 2, 3, 99]) if (`c${i}` !== x.t().players[s().bad].id) x.tables.message(person(i), { t: "here" }); x.tables.tick(1000); } };
    const press = (seat) => tap(seat, buttons(x.view(Number(x.t().players[seat].id.slice(1))).html)[0]);
    return { x, s, tap, talk, press, others: () => [0, 1, 2, 3].filter((p) => p !== s().bad) };
  };
  const g = open(); g.s().first = g.s().bad;
  for (const p of [...g.others(), g.s().bad]) g.press(p); // "Got it", twice each, the impostor last and first to speak
  assert.equal(g.s().ph, "clue"); assert.equal(g.s().k, 0, "the impostor's clue is still theirs");
  g.talk(100_000); assert.equal(g.s().k, 0, "and still is after their screen went dark");
  while (g.s().ph === "clue") g.press(g.x.g.who(g.s())[0]);
  const b = g.s().bad;
  for (const p of g.others()) g.tap(p, { v: b });
  g.tap(b, { v: (b + 1) % 4 }); // caught by their own double tap on a vote
  assert.equal(g.s().ph, "guess"); assert.equal(g.s().over, undefined, "the last guess is not skipped");
  g.talk(100_000); assert.equal(g.s().ph, "guess");
  g.tap(b, { guess: g.s().w }); assert.equal(g.s().winner, b);
});

test("impostor: the word hides after Got it, and looks the same on every phone until it is opened", () => {
  const x = shop("impostor", 4, { plays: false }), host = (a) => x.say(99, { t: "act", host: true, a });
  x.say(99, { t: "start" }); host({ h: "begin" }); host({ g: "skip" });
  assert.ok(!x.view(0).html.includes("data-peek"));
  x.say(0, { t: "act", a: {} });
  assert.match(x.view(0).html, /<button class="peek" data-peek="1"><span class="shut">Show my word<\/span><span class="open">/);
  assert.ok(!x.view(0).html.includes('class="secret"'), "nothing shows it by itself");
});

test("charades and don't say it: the host makes the teams, and each team has a few skips for the whole game", () => {
  for (const id of ["charades", "taboo"]) {
    const x = shop(id, 5, { plays: false }), host = (a) => x.say(99, { t: "act", host: true, a }), s = () => x.t().s;
    x.say(99, { t: "start" });
    assert.deepEqual(s().cfg.teams, [0, 1, 0, 1, 0]);
    host({ h: "team", v: 1 }); assert.match(x.view(99).control, /Each team needs 2/);
    host({ h: "begin" }); assert.equal(s().setup, true, "one cat cannot be a team");
    host({ h: "team", v: 0 }); host({ h: "team", v: 9 }); host({ h: "skips", v: 1 });
    for (let p = 0; p < 5; p++) assert.ok(wallHtml(x.t()).includes(s().names[p]), "everyone sees their team on the wall");
    host({ h: "begin" }); host({ g: "skip" });
    assert.deepEqual(s().teams, [1, 0, 0, 1, 0]);
    const tap = (a) => x.say(Number(x.t().players[x.g.actor(s())].id.slice(1)), { t: "act", a }), acted = new Set();
    for (let turn = 0; turn < 6; turn++) {
      const me = x.g.actor(s()), side = s().teams[me], before = s().skips[side]; acted.add(me);
      assert.equal(side, turn % 2);
      tap({}); const at = s().at; tap({ skip: 1 }); tap({ skip: 1 });
      assert.equal(s().at - at, before, "a skip only works while there is one left"); assert.equal(s().skips[side], 0);
      assert.match(x.view(Number(x.t().players[me].id.slice(1))).html, /disabled>No skips left/);
      x.tick(61_000); x.tick(4000);
    }
    assert.equal(acted.size, 5, "everyone had a turn"); assert.ok(s().over);
  }
});

test("no holidays or celebrations in the word lists", async () => {
  const fs = await import("node:fs");
  for (const file of ["party-games.mjs", "charades-words.mjs", "taboo-words.mjs"]) {
    const text = fs.readFileSync(new URL(`../public/tables/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /birthday|christmas|fiesta|wedding|halloween|valentine|new year|santa|gift|anniversar|graduat|easter/i, file);
  }
});
