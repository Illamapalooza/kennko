// Board and party games on the wall: runs the tables, and shows the one that has the screen, if any.
import { canSeal } from "./tables/link.mjs";
import { createDesk } from "./tables/desk.mjs";
import { setFaces } from "./tables/faces.mjs";
import { wallHtml } from "./tables/tables.mjs";

const TICK_MS = 200, KEEP_KEY = "kennko-tables";
/** Games on phones are kept here, so restarting the wall does not end them. */
const keep = {
  get() { try { return localStorage.getItem(KEEP_KEY); } catch { return null; } },
  set(json) { try { localStorage.setItem(KEEP_KEY, json); } catch { /* full or blocked: the games go on, they just would not survive a restart */ } },
};

/**
 * wallFree: false while a quick game or its lobby has the screen. onShow(playing): a table took the screen (true once
 * play starts, false in its lobby) or gave it back (null).
 */
export function createTableStage({ el, send, wallFree, sfx, onResult, onShow, keepResult }) {
  // Sealed messages need https or localhost. The projector app is localhost; a browser on another address goes without.
  if (!el || !canSeal()) return null;
  const desk = createDesk({
    send, wallFree, onResult, keepResult, keep,
    onSound: (k) => { if (k === "join") sfx?.play("join"); else sfx?.playArcade?.(k); },
  });
  const { tables } = desk;
  let html = "", cats = "", showing = null, last = performance.now();

  function draw() {
    if (tables.onWall() && !tables.busy() && !wallFree()) tables.hideBoard();
    const t = tables.onWall(), now = t ? t.phase !== "lobby" : null;
    if (now !== showing) { showing = now; onShow?.(now); }
    el.hidden = !t;
    if (!t) { html = ""; el.replaceChildren(); return; }
    const looks = JSON.stringify(t.players.map((p) => p.look));
    if (looks !== cats) { cats = looks; setFaces(el, t.players); }
    const next = wallHtml(t);
    if (next !== html) { html = next; el.innerHTML = next; } // names and typed words are escaped where the markup is made
    const clock = el.querySelector(".clk"), left = tables.clock(t);
    if (clock) { clock.hidden = left === null; clock.textContent = left === null ? "" : `${Math.ceil(left / 1000)}s`; }
  }
  const timer = setInterval(() => {
    const at = performance.now(), dt = Math.min(1000, at - last); last = at;
    void desk.tick(dt);
    draw();
  }, TICK_MS);
  return {
    receive: (event, payload) => desk.receive(event, payload),
    announce: () => desk.announce(),
    /** A party game keeps the screen until it ends, its host leaves, or staff clear it. */
    busy: () => tables.busy(),
    clear() { tables.closeParty(); tables.hideBoard(); draw(); },
    destroy() { clearInterval(timer); el.hidden = true; el.replaceChildren(); },
  };
}
