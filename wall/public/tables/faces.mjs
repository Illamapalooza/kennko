// The cats on the tables: each player's own cat, and the ten cats on the Memory Match cards, as small pictures the
// markup asks for by name (--cat0, --face3).
import { drawFatCat, messOf } from "../scene/cats.mjs";

const CARDS = [["ginger", { hat: "crown" }], ["tuxedo", { neck: "bow-tie", held: "fish" }], ["tabby", { hat: "party-hat" }], ["white", { face: "sunnies" }], ["calico", { hat: "flower-crown" }], ["siamese", { hat: "beanie" }], ["black", { held: "kennko-cup", face: "round-glasses" }], ["cream", { held: "croissant", hat: "visor" }], ["ginger", { neck: "bandana", held: "fish" }], ["white", { hat: "beanie", neck: "checkered-scarf" }]];
const SIZE = 64; // room for the widest hat, cape and sword
const made = new Map();

/** One cat, cropped to its own outline, standing at the bottom of a square. */
function face(look) {
  const id = JSON.stringify(look);
  if (made.has(id)) return made.get(id);
  const c = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }), g = c.getContext("2d", { willReadFrequently: true });
  drawFatCat(g, 28, 44, look, { state: "idle", mess: Math.min(2, messOf(look)) }); // no fly: it would shrink the cat
  const d = g.getImageData(0, 0, SIZE, SIZE).data;
  let a = SIZE, b = SIZE, x = 0, y = 0;
  for (let i = 0; i < SIZE * SIZE; i++) if (d[i * 4 + 3]) { a = Math.min(a, i % SIZE); x = Math.max(x, i % SIZE); b = Math.min(b, (i / SIZE) | 0); y = Math.max(y, (i / SIZE) | 0); }
  const n = Math.max(x - a, y - b) + 1, o = Object.assign(document.createElement("canvas"), { width: n, height: n });
  o.getContext("2d").drawImage(c, a, b, n, n, (n - (x - a + 1)) >> 1, n - (y - b + 1), n, n);
  const url = `url(${o.toDataURL()})`;
  if (made.size > 200) made.clear();
  made.set(id, url);
  return url;
}
export function setFaces(el, players) {
  players.forEach((p, i) => el.style.setProperty(`--cat${i}`, face(p.look?.coat ? p.look : { coat: "ginger", ...p.look })));
  // The pictures in the guide show up to five cats, however many are playing.
  ["ginger", "tuxedo", "calico", "cream", "tabby"].forEach((coat, i) => { if (i >= players.length) el.style.setProperty(`--cat${i}`, face({ coat })); });
  CARDS.forEach(([coat, extra], i) => el.style.setProperty(`--face${i}`, face({ coat, ...extra })));
}
