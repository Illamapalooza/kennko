// The cats on the tables: each player's own cat, and the ten cats on the Memory Match cards, as small pictures the
// markup asks for by name (--cat0, --face3).
import { drawCat } from "../scene/cats.mjs";

const CARDS = [["ginger", { hat: "crown" }], ["tuxedo", { neck: "bow-tie", held: "fish" }], ["tabby", { hat: "party-hat" }], ["white", { face: "sunnies" }], ["calico", { hat: "flower-crown" }], ["siamese", { hat: "beanie" }], ["black", { held: "kennko-cup", face: "round-glasses" }], ["cream", { held: "croissant", hat: "visor" }], ["ginger", { neck: "bandana", held: "fish" }], ["white", { hat: "beanie", neck: "checkered-scarf" }]];
const made = new Map();

/** One cat, cropped to its own outline, standing at the bottom of a square. */
function face(look) {
  const id = JSON.stringify(look);
  if (made.has(id)) return made.get(id);
  const c = Object.assign(document.createElement("canvas"), { width: 48, height: 48 }), g = c.getContext("2d", { willReadFrequently: true });
  drawCat(g, 14, 18, look);
  const d = g.getImageData(0, 0, 48, 48).data;
  let a = 48, b = 48, x = 0, y = 0;
  for (let i = 0; i < 2304; i++) if (d[i * 4 + 3]) { a = Math.min(a, i % 48); x = Math.max(x, i % 48); b = Math.min(b, (i / 48) | 0); y = Math.max(y, (i / 48) | 0); }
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
