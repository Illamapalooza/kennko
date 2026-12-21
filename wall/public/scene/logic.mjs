// Scene bookkeeping with no DOM in it, so it can be tested in node.

export const COATS = ["ginger", "tuxedo", "tabby", "white", "calico", "siamese", "black", "cream"];
export const BODIES = ["tall", "chubby", "fat", "classic", "smol"];

/** The same order is the same cat from the door to the table. */
export function coatFor(orderId) {
  return COATS[(orderId * 5 + 2) % COATS.length];
}

/** Deterministic body size variety (slim/tall, chubby, fat, classic, smol) for an order id or visitor key. */
export function bodyFor(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) {
    return BODIES[Math.abs(Math.trunc(seed) * 3 + 1) % BODIES.length];
  }
  const s = String(seed ?? "");
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return BODIES[Math.abs(h) % BODIES.length];
}

/**
 * Which order each barista cat is making. Sticky: a cat keeps its order until it stops preparing;
 * a free cat takes the oldest order nobody has. Orders beyond the cat count simply wait.
 * @param {(number|null)[]} prev previous assignment
 * @param {number[]} preparingIds oldest first
 * @param {number} count baristas on shift
 * @returns {(number|null)[]} length `count`
 */
export function assignBaristas(prev, preparingIds, count) {
  const live = new Set(preparingIds);
  const out = Array.from({ length: Math.max(0, count) }, (_, i) => (live.has(prev?.[i]) ? prev[i] : null));
  const taken = new Set(out.filter((id) => id !== null));
  const waiting = preparingIds.filter((id) => !taken.has(id));
  for (let i = 0; i < out.length && waiting.length; i++) if (out[i] === null) out[i] = waiting.shift();
  return out;
}

/**
 * Sticky numbered spots (waiting places, pickup places, seats). An id keeps its spot; a new id takes the
 * lowest free one; with none free it gets -1.
 * @param {Map<number, number>} prev
 * @param {number[]} ids
 * @param {number} slotCount
 * @returns {Map<number, number>}
 */
export function assignSlots(prev, ids, slotCount) {
  const out = new Map();
  const used = new Set();
  for (const id of ids) {
    const slot = prev?.get(id);
    if (Number.isInteger(slot) && slot >= 0 && slot < slotCount && !used.has(slot)) {
      out.set(id, slot);
      used.add(slot);
    }
  }
  for (const id of ids) {
    if (out.has(id)) continue;
    let slot = -1;
    for (let i = 0; i < slotCount; i++) if (!used.has(i)) { slot = i; break; }
    if (slot >= 0) used.add(slot);
    out.set(id, slot);
  }
  return out;
}

export function itemsLabel(items) {
  return (items ?? []).map((l) => (l.qty > 1 ? `${l.qty}× ${l.name}` : l.name)).join(", ");
}

const byAge = (a, b) => a.updatedAt - b.updatedAt || a.id - b.id;

/** What the board shows: each state's oldest `cap` counter/pickup orders and how many more are hidden. */
export function boardView(orders, cap) {
  const counterOrPickup = orders.filter((o) => o.fulfilment !== "delivery");
  const column = (status, limit) => {
    const all = counterOrPickup.filter((o) => o.status === status).sort(status === "queued" ? (a, b) => a.id - b.id : byAge);
    return { shown: all.slice(0, limit), more: Math.max(0, all.length - limit) };
  };
  return { queued: column("queued", cap * 2), preparing: column("preparing", cap), serving: column("serving", cap) };
}

/** Active online deliveries shown separately above the pixel cafe. */
export function deliveryView(orders) {
  return (orders ?? [])
    .filter((o) => o.fulfilment === "delivery" && o.prepStatus !== "completed" && o.prepStatus !== "cancelled" && o.status !== "cancelled")
    .sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
}

export function sceneEvents(prev, next) {
  if (!prev) return [];
  const events = [];
  const prevOrders = new Map((prev.orders ?? []).map((o) => [o.id, o.status]));
  const prevVisitors = new Set((prev.visitors ?? []).map((v) => v.key));
  const nextVisitors = new Set((next.visitors ?? []).map((v) => v.key));

  let hasJoin = false;
  let hasPreparing = false;
  let hasReady = false;
  let hasDone = false;
  for (const o of next.orders ?? []) {
    if (o.status === "cancelled") continue;
    const before = prevOrders.get(o.id);
    if (!before && o.status === "queued") hasJoin = true;
    else if (before === "queued" && o.status === "preparing") hasPreparing = true;
    else if (before !== "serving" && o.status === "serving") hasReady = true;
    else if (before === "serving" && o.status === "done" && !o.auto) hasDone = true;
  }

  let hasCatIn = false;
  for (const key of nextVisitors) {
    if (!prevVisitors.has(key)) { hasCatIn = true; break; }
  }
  let hasCatOut = false;
  for (const key of prevVisitors) {
    if (!nextVisitors.has(key)) { hasCatOut = true; break; }
  }

  if (hasJoin) events.push("join");
  if (hasPreparing) events.push("preparing");
  if (hasReady) events.push("ready");
  if (hasDone) events.push("done");
  if (hasCatIn) events.push("catIn");
  if (hasCatOut) events.push("catOut");
  return events;
}

/** Fisher–Yates with an injectable random source. */
export function shuffled(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------- visiting cats (Plan 8) ----------
export const MAX_VISITORS = 12;

// 3 indoor tables (1-3) + 4 al fresco outdoor tables (4-7) in the middle lane, clear of the bottom TV banner.
export const TABLES = [
  { x: 48, y: 128 },
  { x: 102, y: 128 },
  { x: 156, y: 128 },
  { x: 210, y: 94 },
  { x: 262, y: 94 },
  { x: 210, y: 124 },
  { x: 262, y: 124 },
];
export const SEAT_SPOTS = TABLES.flatMap((t) => [{ x: t.x - 15, y: t.y }, { x: t.x + 15, y: t.y }]);

/**
 * Where visiting cats stand: the free floor below the counter and between the tables,
 * both indoors and on the al fresco patio. None is on the counter or near a seat.
 */
export const VISIT_SPOTS = [
  ...[22, 48, 75, 102, 129].map((x) => ({ x, y: 112, flip: x > 100 })),
  ...[20, 75, 129].map((x) => ({ x, y: 126, flip: x > 100 })),
  ...[208, 236, 264].map((x) => ({ x, y: 78, flip: true })),
  { x: 236, y: 109, flip: true },
];

/** The visitors still here on the till's clock `now`, newest arrival (latest end) first, at most 12. */
export function visitorView(visitors, now) {
  return (visitors ?? [])
    .filter((v) => Number.isFinite(v?.endsAt) && v.endsAt > now)
    .sort((a, b) => b.endsAt - a.endsAt || (a.key < b.key ? -1 : 1))
    .slice(0, MAX_VISITORS);
}

/** Add this to the wall's own clock to get the till's. 0 when the feed carried no usable time. */
export function clockOffset(tillNow, localNow) {
  return Number.isFinite(tillNow) ? tillNow - localNow : 0;
}

/** Whole pixels per QR module so the code plus its 4-module quiet zone fits `boxPx`. */
export function qrCell(modules, boxPx) {
  return Math.max(1, Math.floor(boxPx / (modules + 8)));
}

// ---------- one cat per customer: an order uses the cat already walking the wall ----------
const LOOK_SLOTS = ["coat", "hat", "face", "neck", "held"];

/** Two looks are the same when every slot matches, whatever order the keys came in. */
export function sameLook(a, b) {
  if (!a || !b) return false;
  return LOOK_SLOTS.every((slot) => (a[slot] ?? null) === (b[slot] ?? null));
}

/**
 * Which visiting cat each order belongs to: order id -> visit key. An order that names its visitor (`visitor`, set
 * by the till) gets that cat. An order that only carries a look takes a visiting cat that wears exactly that look,
 * the one with the order's name first, so a till that sends no key still never shows the same cat twice. Each cat
 * is given to one order only, the oldest first. Cancelled orders claim nothing.
 * @param {{id: number, status: string, name?: string, look?: object, visitor?: string}[]} orders
 * @param {{key: string, name: string, look: object}[]} visitors
 * @returns {Map<number, string>}
 */
export function claimVisitors(orders, visitors) {
  const out = new Map();
  const free = new Map((visitors ?? []).map((v) => [v.key, v]));
  const live = (orders ?? []).filter((o) => o.status !== "cancelled").sort((a, b) => a.id - b.id);
  for (const o of live) {
    if (typeof o.visitor === "string" && free.has(o.visitor)) { out.set(o.id, o.visitor); free.delete(o.visitor); }
  }
  for (const o of live) {
    if (out.has(o.id) || !o.look) continue;
    const fits = [...free.values()].filter((v) => sameLook(v.look, o.look));
    const name = String(o.name ?? "").trim().toLowerCase();
    const pick = fits.find((v) => String(v.name ?? "").trim().toLowerCase() === name) ?? fits[0];
    if (pick) { out.set(o.id, pick.key); free.delete(pick.key); }
  }
  return out;
}

/**
 * Stable per-customer cat identity for an order, or null for anonymous counter orders.
 * Two orders with the same visitor key (or the same cat name + equipped look) belong to the same customer cat.
 */
export function orderCatIdentity(o) {
  if (!o) return null;
  if (typeof o.visitor === "string" && o.visitor.trim()) return `v:${o.visitor.trim()}`;
  const name = String(o.name ?? "").trim().toLowerCase();
  if (o.look && name) {
    const sig = LOOK_SLOTS.map((slot) => o.look[slot] ?? "").join("|");
    return `c:${name}:${sig}`;
  }
  return null;
}

/**
 * Ensures at most one customer cat sprite is rendered per identified customer across active & lingering dine-in orders.
 * Keeps an active order (queued/preparing/serving) over a finished dine-in order, and otherwise keeps the oldest order
 * so the seated cat stays calmly at its table without spawning clones.
 * @param {{id: number, status: string, fulfilment?: string, name?: string, look?: object, visitor?: string}[]} orders
 * @returns {Set<number>} order ids that should render a cat sprite
 */
export function selectOrdersForCats(orders) {
  const isActive = (o) => o.status === "queued" || o.status === "preparing" || o.status === "serving";
  const isSeatedDineIn = (o) => o.status === "done" && o.fulfilment === "dine_in";
  const eligible = (orders ?? []).filter((o) => isActive(o) || isSeatedDineIn(o)).sort((a, b) => a.id - b.id);
  const chosenByIdentity = new Map();
  const keep = new Set();

  for (const o of eligible) {
    const idKey = orderCatIdentity(o);
    if (!idKey) {
      keep.add(o.id);
      continue;
    }
    const prev = chosenByIdentity.get(idKey);
    if (!prev) {
      chosenByIdentity.set(idKey, o);
    } else if (!isActive(prev) && isActive(o)) {
      chosenByIdentity.set(idKey, o);
    }
  }
  for (const o of chosenByIdentity.values()) keep.add(o.id);
  return keep;
}
