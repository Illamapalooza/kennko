import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_THEME_ID, SCENE_THEMES, THEME_IDS, resolveTheme } from "../public/scene/themes.mjs";
import { fromPosFeed } from "../public/pos-feed.mjs";
import { selectOrdersForCats } from "../public/scene/logic.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");

test("resolveTheme returns classic by default and doomsday when requested", () => {
  assert.equal(DEFAULT_THEME_ID, "classic");
  assert.ok(THEME_IDS.includes("classic"));
  assert.ok(THEME_IDS.includes("doomsday"));
  assert.equal(resolveTheme("doomsday").id, "doomsday");
  assert.equal(resolveTheme("unknown-theme").id, "classic");
  assert.equal(resolveTheme(null).id, "classic");
  assert.equal(SCENE_THEMES.doomsday.effects.incursionPortal, true);
  assert.equal(SCENE_THEMES.classic.effects.incursionPortal, false);
});

test("fromPosFeed preserves a valid theme and drops junk", () => {
  const base = { day: "2026-12-04", baristas: 2, orders: [] };
  const ok = fromPosFeed({ ...base, theme: "doomsday" }, 2);
  assert.equal(ok.theme, "doomsday");

  const bad = fromPosFeed({ ...base, theme: "<script>alert(1)</script>" }, 2);
  assert.equal("theme" in bad, false);
});

test("selectOrdersForCats keeps at most one cat per identified customer across repeated dine-in orders", () => {
  const chunchunLook = { coat: "tuxedo", hat: "doom-hood" };
  const kept = selectOrdersForCats([
    { id: 10, status: "done", fulfilment: "dine_in", name: "Chunchun", look: chunchunLook },
    { id: 14, status: "done", fulfilment: "dine_in", name: "Chunchun", look: chunchunLook },
    { id: 21, status: "done", fulfilment: "dine_in", name: "Chunchun", look: chunchunLook },
    { id: 22, status: "preparing", fulfilment: "dine_in", name: "" },
    { id: 23, status: "preparing", fulfilment: "dine_in", name: "" },
  ]);
  assert.deepEqual([...kept].sort((a, b) => a - b), [10, 22, 23]);

  // Active order takes precedence over an older finished dine-in order for the same customer.
  const keptActive = selectOrdersForCats([
    { id: 10, status: "done", fulfilment: "dine_in", name: "Chunchun", look: chunchunLook },
    { id: 25, status: "preparing", fulfilment: "dine_in", name: "Chunchun", look: chunchunLook },
  ]);
  assert.deepEqual([...keptActive], [25]);
});

test("web live cafe scene files match wall/public/scene copies", (t) => {
  const webSceneDir = path.join(REPO, "apps", "web", "lib", "cafe", "scene");
  if (!fs.existsSync(webSceneDir)) return t.skip("wall checked out alone");
  for (const file of ["themes.mjs", "scene.mjs", "logic.mjs", "derby.mjs", "arcade-render.mjs", "arcade-list.mjs", "arcade-bots.mjs", "duel-games.mjs", "tanks.mjs", "wild.mjs", "wild-render.mjs", "tracks.mjs", "pickleball.mjs", "micro-games.mjs", "micro-duel.mjs", "micro-render.mjs"]) {
    const wallFile = fs.readFileSync(path.join(REPO, "wall", "public", "scene", file), "utf8");
    const webFile = fs.readFileSync(path.join(webSceneDir, file), "utf8");
    assert.ok(webFile === wallFile, `apps/web/lib/cafe/scene/${file} is out of date with wall/public/scene/${file}`);
  }
  for (const file of ["link.mjs", "sign.mjs", "faces.mjs", "strokes.mjs", "tables.css"]) {
    const same = fs.readFileSync(path.join(REPO, "wall", "public", "tables", file), "utf8") === fs.readFileSync(path.join(webSceneDir, "..", "tables", file), "utf8");
    assert.ok(same, `apps/web/lib/cafe/tables/${file} is out of date with wall/public/tables/${file}`);
  }
});
