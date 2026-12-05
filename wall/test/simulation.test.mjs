import test from "node:test";
import assert from "node:assert/strict";
import { createCafeSimulation } from "../public/scene/simulation.mjs";

test("simulation generates bustling classic and doomsday cafe snapshots and steps orders forward", () => {
  const seen = [];
  const sim = createCafeSimulation({
    theme: "classic",
    now: () => 1_700_000_000_000,
    onUpdate: (snap) => seen.push(snap),
  });

  const first = sim.snapshot();
  assert.equal(first.theme, "classic");
  assert.equal(first.openNow, true);
  assert.equal(first.baristas, 2);
  assert.ok(first.visitors.length >= 4);
  assert.ok(first.orders.some((o) => o.status === "preparing"));
  assert.ok(first.orders.some((o) => o.status === "serving"));
  assert.ok(first.orders.some((o) => o.fulfilment === "delivery"));
  assert.ok(first.orders.every((o) => typeof o.id === "number" && Number.isFinite(o.id)));

  const stepped = sim.step();
  assert.equal(seen.length, 1);
  assert.ok(stepped.orders.length >= 5);

  const doom = sim.setTheme("doomsday");
  assert.equal(doom.theme, "doomsday");
  assert.equal(doom.baristaCats[0].name, "Doctor Doom");
  assert.ok(doom.visitors.some((v) => v.look.hat === "wolverine-mask"));
  assert.ok(doom.orders.some((o) => o.catLook && (o.catLook.hat || o.catLook.face || o.catLook.neck || o.catLook.held)));
});
