import test from "node:test";
import assert from "node:assert/strict";
import { createDesk } from "../public/tables/desk.mjs";
import { agree, createSeat, makeKeys, seal, unseal } from "../public/tables/link.mjs";

const uuid = (i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
/** One public channel: everything on it is recorded, as anybody in the shop could. */
function room({ drop = () => false } = {}) {
  const wire = [], phones = [], clock = { t: 1e6 }, results = [];
  const desk = createDesk({ now: () => clock.t, wallFree: () => true, keepResult: true, onResult: (r) => results.push(r), send(event, payload) { const m = JSON.parse(JSON.stringify({ event, payload })); wire.push(m); if (!drop(m)) for (const p of phones) p.seat.receive(m.event, m.payload); } });
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  const phone = (i, s = store()) => {
    const p = { view: undefined, list: null, notes: [], store: s };
    p.seat = createSeat({ me: { id: uuid(i), name: `Cat ${i}`, look: { coat: "ginger" } }, store: s, now: () => clock.t, send: (event, payload) => { wire.push({ event, payload }); desk.receive(event, payload); }, onView: (v) => { p.view = v; }, onList: (l) => { p.list = l; }, onNote: (n) => p.notes.push(n) });
    phones.push(p); return p;
  };
  const rest = async () => { for (let k = 0; k < 8; k++) { await new Promise((r) => setTimeout(r, 4)); await desk.settled(); } };
  const tick = async (ms = 1000) => { clock.t += ms; desk.tick(ms); await rest(); };
  return { desk, wire, phone, rest, tick, clock, results, phones };
}
async function seated(r, game, n) {
  const all = Array.from({ length: n }, (_, i) => r.phone(i + 1));
  r.desk.receive("table_ping", {}); await r.rest();
  all[0].seat.say({ t: "open", game, plays: true }); await r.rest();
  for (const p of all.slice(1)) { p.seat.say({ t: "join", table: all[0].list.tables[0].id }); await r.rest(); }
  return all;
}

test("phones open, join and play over the public channel, and nobody else can read a secret on it", async () => {
  const r = room(), all = await seated(r, "impostor", 4), [host] = all;
  assert.equal(host.view.players.length, 4);
  host.seat.say({ t: "start" }); host.seat.say({ t: "act", host: true, a: { h: "begin" } }); host.seat.say({ t: "act", host: true, a: { g: "skip" } }); await r.rest();
  const word = r.desk.tables.members()[0][1].s.w;
  assert.equal(all.filter((p) => p.view.html.includes(word)).length, 3);
  assert.ok(!JSON.stringify(r.wire).includes(word));
  assert.ok(!JSON.stringify(r.wire.filter((m) => m.event === "table_list")).includes(uuid(1)));
});

test("a copied, changed or forged message does nothing", async () => {
  const r = room(), [a] = await seated(r, "chess", 2);
  a.seat.say({ t: "start" }); a.seat.say({ t: "act", a: { g: "skip" } }); await r.rest();
  const t = () => r.desk.tables.members()[0][1], sent = r.wire.filter((m) => m.event === "table_msg"), before = JSON.stringify(t().s);
  for (const m of sent) { r.desk.receive("table_msg", m.payload); r.desk.receive("table_msg", { ...m.payload, data: `A${m.payload.data.slice(1)}` }); }
  for (const junk of [null, 5, {}, { from: "x", iv: "x", data: "x" }, { from: sent[0].payload.from, iv: "AAAA", data: "AAAA" }]) r.desk.receive("table_msg", junk);
  await r.rest();
  assert.equal(JSON.stringify(t().s), before);
  // a second phone that says it is cat 1
  const thief = r.phone(1); r.clock.t += 1000; r.desk.receive("table_ping", {}); await r.rest();
  thief.seat.say({ t: "leave" }); await r.rest();
  assert.equal(t().players.length, 2);
  assert.match(thief.notes[0], /another phone/);
  assert.ok(!thief.view);
});

test("a wall that spoke before it was connected says it again once it is", async () => {
  let up = false;
  const r = room({ drop: () => !up }), p = r.phone(1);
  await r.tick(200); assert.equal(p.list, null);
  up = true; r.desk.announce(); await r.rest();
  assert.deepEqual(p.list, { tables: [], busy: false });
});

test("two phones that connect in the same moment both hear from the wall", async () => {
  const r = room(), a = r.phone(1); r.desk.receive("table_ping", {}); await r.rest(); assert.ok(a.list);
  const b = r.phone(2); r.clock.t += 100; r.desk.receive("table_ping", {}); await r.rest(); assert.equal(b.list, null);
  for (let k = 0; k < 3; k++) await r.tick(200);
  assert.ok(b.list);
});

test("a message from the wall cannot be sent back to it, and keys must match", async () => {
  const wall = await makeKeys(null), phone = await makeKeys(null), other = await makeKeys(null);
  const k = await agree(wall.priv, phone.pub), same = await agree(phone.priv, wall.pub), m = await seal(k, "down", { hi: 1 });
  assert.deepEqual(await unseal(same, "down", m), { hi: 1 });
  await assert.rejects(unseal(same, "up", m));
  await assert.rejects(unseal(await agree(other.priv, wall.pub), "down", m));
});

test("a reload keeps the seat, and a lost screen is sent again", async () => {
  let losing = false;
  const r = room({ drop: (m) => losing && m.event === "table_view" }), [a, b] = await seated(r, "dama", 2);
  a.seat.close(); r.phones.splice(0, 1);
  const again = r.phone(1, a.store); r.clock.t += 1000; r.desk.receive("table_ping", {}); await r.rest();
  assert.equal(again.view?.game, "dama");
  losing = true; again.seat.say({ t: "start" }); await r.rest(); assert.equal(b.view.phase, "lobby");
  losing = false; b.seat.here(); await r.rest(); assert.equal(b.view.phase, "play");
});

test("the clock alone sends nothing, and the result reaches only those who played", async () => {
  const r = room(), [a, b] = await seated(r, "dama", 2);
  a.seat.say({ t: "start" }); a.seat.say({ t: "act", a: { g: "skip" } }); await r.rest(); await r.tick(200);
  const n = r.wire.length; for (let k = 0; k < 20; k++) await r.tick(200);
  assert.equal(r.wire.length, n);
  for (let k = 0; k < 30; k++) { a.seat.here(); b.seat.here(); await r.tick(1000); }
  b.seat.say({ t: "leave" }); await r.rest(); await r.tick(200);
  assert.equal(r.results.length, 1);
  assert.equal(a.view.result.raceId, r.results[0].raceId);
  assert.equal(b.view, null);
});

test("Coffee Shift keeps hands private, locks once, and ignores a stale tap", async () => {
  const r = room(), [a,b] = await seated(r, "shift", 2);
  const say = async (p, m) => { p.seat.say(m); await r.rest(); };
  await say(a, { t: "start" });
  await say(a, { t: "show" });
  assert.match(a.view.control, /How to play/);
  await say(b, { t: "act", a: { g: "skip" } });
  assert.match(a.view.control, /How to play/);
  await say(a, { t: "act", a: { g: "skip" } });
  const state = () => r.desk.tables.onWall().s;
  const tap = (p,i,q=1) => say(p,{ t: "act", a: { i, q } });
  const slot = state().hands[a.view.seat].findIndex(v => v % 3 === 1);
  const other = state().hands[b.view.seat].findIndex(v => v % 3 === 0);
  const before = b.view.html;
  await tap(a, slot);
  await tap(a, (slot+1)%3);
  assert.equal(b.view.html,before);
  assert.equal(state().locks[a.view.seat],slot);
  assert.equal(state().last,undefined);
  await tap(b, other);
  assert.equal(state().points[a.view.seat],1);
  assert.match(b.view.html,/Pour beats Brew/);
  await tap(a, slot);
  assert.deepEqual(state().locks,[null,null]);
});
