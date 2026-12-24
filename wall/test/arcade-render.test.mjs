import test from "node:test";
import assert from "node:assert/strict";
import { seededRandom, createSnapshotSmoother } from "../public/scene/arcade-render.mjs";

test("seededRandom is deterministic and createSnapshotSmoother interpolates smoothly while snapping goal resets", () => {
  const a = seededRandom(123456);
  const b = seededRandom(123456);
  for (let i = 0; i < 10; i++) assert.equal(a(), b());

  const sm = createSnapshotSmoother();
  const s0 = sm.smooth({ raceId: "r1", phase: "racing", puck: { x: 20, y: 50 }, racers: [{ id: "p1", progress: 10 }] }, 0.016);
  assert.equal(s0.racers[0].progress, 10);
  const s1 = sm.smooth({ raceId: "r1", phase: "racing", puck: { x: 30, y: 50 }, racers: [{ id: "p1", progress: 30 }] }, 0.016);
  assert.ok(s1.racers[0].progress > 10 && s1.racers[0].progress < 30, "lerps smoothly between snapshots");
  // Large jump (goal reset) snaps immediately
  const s2 = sm.smooth({ raceId: "r1", phase: "racing", puck: { x: 95, y: 50 }, racers: [{ id: "p1", progress: 30 }] }, 0.016);
  assert.equal(s2.puck.x, 95);
});
