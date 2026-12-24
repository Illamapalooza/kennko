import test from "node:test";
import assert from "node:assert/strict";
import { createChecker, createSigner } from "../public/tables/sign.mjs";

async function shop() {
  const wire = [], phone = createSigner((event, p) => wire.push([event, JSON.parse(JSON.stringify(p))]));
  const wall = createChecker();
  await phone.send("derby_join", { customerId: "a" });
  assert.equal(wall.join("a", wire[0][1].key, false), true);
  return { wire, phone, wall };
}
test("a signed frame arrives unchanged, once, and in order", async () => {
  const { wire, phone, wall } = await shop();
  const frame = { raceId: "r", x: -0, y: 0.1, gone: undefined, list: [1, null], racers: [{ name: "Ñ 🐈" }] };
  await phone.send("duel_frame", frame); await phone.send("duel_frame", { ...frame, y: 2 });
  assert.deepEqual(await wall.open("duel_frame", wire[1][1], "a"), { raceId: "r", x: 0, y: 0.1, list: [1, null], racers: [{ name: "Ñ 🐈" }] });
  assert.equal((await wall.open("duel_frame", wire[2][1], "a")).y, 2);
  assert.equal(await wall.open("duel_frame", wire[1][1], "a"), null, "an old frame sent again");
});
test("nobody can speak for another cat", async () => {
  const { wire, phone, wall } = await shop(), thief = createSigner((event, p) => wire.push([event, p]));
  await phone.send("derby_start", { customerId: "a" });
  assert.equal(await wall.open("derby_start", { ...wire[1][1], customerId: "b" }, "a"), null, "changed");
  assert.equal(await wall.open("derby_close_lobby", wire[1][1], "a"), null, "used for something else");
  await thief.send("derby_start", { customerId: "a" });
  assert.equal(await wall.open("derby_start", wire[2][1], "a"), null, "another key");
  assert.equal(await wall.open("derby_start", { customerId: "a" }, "a"), null, "no signature");
  assert.equal(await wall.open("derby_start", { customerId: "a", n: 1e15, sig: "AAAA" }, "a").catch(() => null), null);
  assert.equal(wall.join("a", "other", true), false, "a second phone cannot take the seat");
  assert.deepEqual(await wall.open("derby_start", wire[1][1], "a"), { customerId: "a" });
});
test("a page from before signing still plays", async () => {
  const wall = createChecker();
  assert.equal(wall.join("old", undefined, false), true);
  assert.deepEqual(await wall.open("derby_input", { customerId: "old", taps: 3 }, "old"), { customerId: "old", taps: 3 });
});
