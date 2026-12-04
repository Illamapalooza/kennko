import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_THEME_ID, SCENE_THEMES, THEME_IDS, resolveTheme } from "../public/scene/themes.mjs";
import { fromPosFeed } from "../public/pos-feed.mjs";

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

test("web live cafe scene files match wall/public/scene copies", (t) => {
  const webSceneDir = path.join(REPO, "apps", "web", "lib", "cafe", "scene");
  if (!fs.existsSync(webSceneDir)) return t.skip("wall checked out alone");
  for (const file of ["themes.mjs", "scene.mjs"]) {
    const wallFile = fs.readFileSync(path.join(REPO, "wall", "public", "scene", file), "utf8");
    const webFile = fs.readFileSync(path.join(webSceneDir, file), "utf8");
    assert.equal(webFile, wallFile, `apps/web/lib/cafe/scene/${file} is out of date with wall/public/scene/${file}`);
  }
});
