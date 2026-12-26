import test from "node:test";
import assert from "node:assert/strict";
import { createRooms, ROOMS_MAX } from "../public/rooms.mjs";
import { createSigner } from "../public/tables/sign.mjs";
import { WALL_GAMES } from "../public/scene/arcade-list.mjs";

/** A shop: one shared channel and one more per room, with phones that only hear the room they are in. */
function shop({ table = () => null } = {}) {
  const clock = { t: 1e6 }, lines = new Map(), results = [], events = [], lists = [];
  let count = 0;
  const rooms = createRooms({
    now: () => clock.t, newId: () => `room-${++count}`, otherOnWall: table,
    send(event, payload) { if (event === "derby_rooms") lists.push(structuredClone(payload)); },
    openLine(id, on) { const line = { ...on, sent: [], closed: false }; lines.set(id, line); return { send: (event, p) => line.sent.push([event, structuredClone(p)]), close() { line.closed = true; } }; },
    onResult: (r) => results.push(r), onEvent: (room, ev) => events.push([room.game, ev.type, room === rooms.screen()]),
  });
  const run = async (ms, step = 50) => { for (let k = 0; k < ms; k += step) { clock.t += step; rooms.tick(step); } await rooms.settled(); };
  const phone = (id) => {
    let at = null;
    const signer = createSigner((event, p) => {
      const got = JSON.parse(JSON.stringify(p));
      if (event === "derby_join" || !at) rooms.receive(event, got); else lines.get(at).onBroadcast(event, got);
    });
    return {
      id,
      async join(game, extra = {}) {
        await signer.send("derby_join", { customerId: id, name: id, look: {}, game, mode: "party", rooms: 1, ...extra });
        await run(300); at = this.room()?.id ?? null; return this.room();
      },
      async say(event, extra = {}) { await signer.send(event, { customerId: id, ...extra }); await rooms.settled(); },
      room: () => rooms.list().rooms.find((r) => r.cats.includes(id)) ?? null,
      state: () => lines.get(at).sent.at(-1)[1],
    };
  };
  return { rooms, run, phone, clock, lines, results, events, lists };
}
const at = (s, p) => s.rooms.list().rooms.find((r) => r.cats.includes(p.id));

test("every quick game can be opened while others are being played, and only the first has the wall", async () => {
  const s = shop(), games = Object.keys(WALL_GAMES);
  for (let k = 0; k < games.length; k += ROOMS_MAX) {
    const some = games.slice(k, k + ROOMS_MAX), hosts = some.map((g) => s.phone(`${g}-host`));
    for (const [i, h] of hosts.entries()) { const r = await h.join(some[i]); assert.equal(r.game, some[i]); assert.equal(r.wall, i === 0); }
    for (const h of hosts) await h.say("derby_start");
    await s.run(3400);
    for (const h of hosts) assert.equal(at(s, h).phase, "racing", h.id);
    assert.equal(s.rooms.list().wall, WALL_GAMES[some[0]]);
    for (const h of hosts) await h.say("derby_quit");
    assert.equal(s.rooms.list().rooms.length, 0);
  }
  assert.ok([...s.lines.values()].every((l) => l.closed), "a room's channel closes with it");
});

test("two matches at once: each phone hears only its own, and both results are saved", async () => {
  const s = shop(), [a, b, c, d] = ["ana", "ben", "cai", "dee"].map(s.phone);
  await a.join("tug", { mode: "duel" }); await b.join("tug", { room: a.room().id });
  await c.join("derby", { mode: "duel" }); await d.join("derby", { room: c.room().id });
  await s.run(3400);
  assert.deepEqual([a.state().game, c.state().game], ["tug", "derby"]);
  assert.ok(s.lines.get(a.room().id).sent.every(([, p]) => p.racers.every((r) => ["ana", "ben"].includes(r.id))));
  for (const p of [c, d]) await p.say("player_state", { raceId: c.state().raceId, progress: 100, tapCount: p === c ? 40 : 30, finishedMs: p === c ? 7000 : 9000 });
  await a.say("derby_input", { taps: 9 });
  await s.run(31_000);
  assert.deepEqual(s.results.map((r) => [r.game, r.winnerName]).sort(), [["derby", "cai"], ["tug", "ana"]]);
  assert.ok(s.events.some(([game, type, onWall]) => game === "derby" && type === "raceFinished" && !onWall), "the one on phones finished off the wall");
  await s.run(9000); assert.equal(s.rooms.list().rooms.length, 0);
});

test("a referee's last frame ends a game that is not on the wall, however soon after the one before", async () => {
  const s = shop(), [a, b, c] = ["ana", "ben", "cai"].map(s.phone);
  await a.join("tanks"); await b.join("hockey", { mode: "duel" }); await c.join("hockey", { room: b.room().id });
  await s.run(3400);
  const raceId = b.state().raceId, racers = b.state().racers, end = { raceId, racers: racers.map((r) => ({ ...r, score: r.id === "cai" ? 5 : 1, rank: r.id === "cai" ? 1 : 2 })) };
  await b.say("duel_frame", { ...end, phase: "racing", remainingMs: 9000 });
  await b.say("duel_frame", { ...end, phase: "podium", remainingMs: 0, winner: { id: "cai", name: "cai", isBot: false } });
  assert.equal(s.results.length, 1); assert.equal(s.results[0].winnerCustomerId, "cai");
});

test("a forged frame cannot crowd out the referee's, and nothing said in one game works in the next", async () => {
  const s = shop(), [a, b, c] = ["ana", "ben", "cai"].map(s.phone), wire = [];
  await a.join("tanks"); await b.join("hockey", { mode: "duel" }); await c.join("hockey", { room: b.room().id }); await s.run(3400);
  const line = s.lines.get(b.room().id), hear = line.onBroadcast; line.onBroadcast = (event, p) => { wire.push([event, p]); hear(event, p); };
  const raceId = b.state().raceId, frame = { raceId, phase: "racing", remainingMs: 9000, racers: [{ id: "ben", score: 3, rank: 1 }] };
  hear("duel_frame", { ...frame, racers: [], n: 1e15, sig: "AAAA" });
  await b.say("duel_frame", frame); await s.run(300);
  assert.equal(b.state().racers.find((r) => r.id === "ben").score, 3);
  await b.say("derby_quit"); await s.run(300);
  assert.equal(s.rooms.list().rooms.length, 1);
  const thief = s.phone("ben"); await thief.join("wild"); await thief.say("derby_quit"); // somebody borrows the name in between
  await b.join("wild");
  for (const [event, p] of wire) s.lines.get(b.room().id).onBroadcast(event, p);
  for (let k = 0; k < 50; k++) s.lines.get(b.room().id).onBroadcast("player_state", { customerId: `nobody-${k}`, progress: 1 });
  await s.rooms.settled();
  assert.equal(b.room()?.game, "wild", "the old goodbye does not end the new game");
});

test("no room lasts for ever, whatever its phones say", async () => {
  const s = shop(), [a, b] = ["ana", "ben"].map(s.phone);
  await a.join("hockey", { mode: "duel" }); await b.join("hockey", { room: a.room().id }); await s.run(3400);
  const raceId = a.state().raceId;
  for (let k = 0; k < 7; k++) { await a.say("duel_frame", { raceId, phase: "racing", remainingMs: 1e12, racers: [] }); await s.run(60e3, 2000); if (k === 3) assert.equal(s.rooms.list().rooms.length, 1); }
  assert.equal(s.rooms.list().rooms.length, 0);
});

test("only a room's own host starts it, ends it or puts it on the wall", async () => {
  const s = shop(), [a, b, c] = ["ana", "ben", "cai"].map(s.phone);
  await a.join("tanks"); await b.join("wild"); await c.join("wild", { room: b.room().id });
  await c.say("derby_start"); assert.equal(b.room().phase, "lobby");
  await b.say("derby_show"); assert.equal(b.room().wall, false, "the wall is taken");
  await a.say("derby_show"); assert.equal(s.rooms.list().wall, null, "the host can give it up");
  await c.say("derby_show"); assert.equal(b.room().wall, false);
  await b.say("derby_show"); assert.equal(b.room().wall, true);
  // cat a's phone, speaking in cat b's room
  s.lines.get(b.room().id).onBroadcast("derby_quit", { customerId: "ben", n: 1e15, sig: "AAAA" }); await s.rooms.settled();
  assert.ok(b.room());
  await b.say("derby_close_lobby"); assert.equal(s.rooms.list().rooms.length, 1);
});

test("a cat is in one game at a time, a room code finds its room, and there is a last room", async () => {
  const s = shop(), a = s.phone("ana");
  const room = await a.join("tanks", { mode: "duel", roomCode: "KEN1" });
  assert.equal((await a.join("wild")).id, room.id);
  assert.equal((await s.phone("ben").join("wild", { mode: "duel", roomCode: "ken1" })).id, room.id);
  assert.equal(await s.phone("cai").join("tanks", { room: "gone" }), null);
  for (let k = 1; k < ROOMS_MAX; k++) assert.ok(await s.phone(`p${k}`).join("derby"));
  assert.equal(await s.phone("late").join("derby"), null);
  assert.equal(await s.phone("junk").join("nope"), null);
  s.rooms.receive("derby_join", null); s.rooms.receive("derby_join", { customerId: 5, rooms: 1 });
  assert.equal(s.lists.at(-1).rooms.length, ROOMS_MAX);
});

test("a table on the wall keeps it, and staff can only open a game on a free wall", async () => {
  let table = "Impostor";
  const s = shop({ table: () => table }), a = s.phone("ana");
  assert.equal(s.rooms.openFromTill("tanks"), null);
  assert.equal((await a.join("wild")).wall, false); assert.equal(s.rooms.list().wall, "Impostor");
  table = null;
  const staff = s.rooms.openFromTill("tanks"); assert.equal(s.rooms.screen(), staff);
  assert.equal((await s.phone("ben").join("tanks", { room: staff.id })).wall, true);
  s.rooms.clearFromTill(); assert.deepEqual(s.rooms.list().rooms.map((r) => r.game), ["wild"], "the game on phones goes on");
});

test("a real game takes the wall from a demo", async () => {
  const s = shop(); let steps = 0;
  s.rooms.startDemo("tanks", [{ customerId: "d1", name: "Mochi" }, { customerId: "d2", name: "Biko" }], () => ({ step() { steps++; } }));
  await s.run(4000); assert.ok(steps > 0); assert.equal(s.rooms.screen().game, "tanks"); assert.equal(s.rooms.list().rooms.length, 0);
  await s.phone("ana").join("wild"); assert.equal(s.rooms.screen().game, "wild");
});
