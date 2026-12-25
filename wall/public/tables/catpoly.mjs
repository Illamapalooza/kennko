// Catpoly: buy Butuan, charge rent, trade, build cafes, and be the last cat with money. Pure rules, the computer
// player, and the markup for the wall and for one phone. Only the wall runs this. Names in s.names are already cleaned.
import { act, cat, range, rnd, shuffle } from "./board-games.mjs";

const START_CASH = 1600, PAYDAY = 200, BAIL = 50, BID_MS = 12_000, OFFER_MS = 90_000, TABLES = 32, CAFES = 12, TOP = 5;
export const PEN = 10;
const L = (g, name, price, icon) => ({ t: "land", g, name, price, icon }), X = (t, name, icon, extra = {}) => ({ t, name, icon, ...extra });
const FUND = () => X("fund", "Cafe Fund", "💌"), LUCK = () => X("luck", "Surprise", "🎁");
/** The 40 spaces, clockwise from Payday. */
export const SPACES = [
  X("start", "Payday", "💰"), L(0, "Banza", 80, "⛪"), L(0, "Baan", 90, "🌾"), FUND(), X("ride", "Langihan Terminal", "🚌", { price: 220 }), L(1, "Bading", 110, "🛶"), L(1, "Obrero", 110, "🔧"), X("tax", "Rent is due", "🧾", { amt: 180 }), L(1, "Golden Ribbon", 130, "🎀"), LUCK(),
  X("pen", "The Carrier", "🧺"), L(2, "Ampayon", 150, "🏫"), LUCK(), L(2, "Libertad", 150, "🏠"), L(2, "Ambago", 170, "🌳"), X("ride", "River Boat", "⛴️", { price: 220 }), X("util", "Water Station", "💧", { price: 160 }), L(3, "Doongan", 190, "🏀"), L(3, "Limaha", 190, "🐟"), L(3, "Dagohoy", 210, "🥖"),
  X("nap", "Free Nap", "😴"), L(4, "Langihan Market", 230, "🧅"), L(4, "San Vicente", 230, "🎏"), FUND(), L(4, "Villa Kananga", 250, "🏡"), X("ride", "Magsaysay Bridge", "🌉", { price: 220 }), L(5, "Guingona Park", 270, "⛲"), LUCK(), L(5, "Bood Promontory", 270, "⛰️"), L(5, "Balangay Shrine", 290, "🚣"),
  X("go", "Caught!", "🚨"), L(6, "Rosales Avenue", 310, "🛍️"), L(6, "Montilla Boulevard", 310, "🎭"), X("ride", "Bancasi Airport", "✈️", { price: 220 }), L(6, "J.C. Aquino Avenue", 330, "🛣️"), X("util", "Power Station", "⚡", { price: 160 }), FUND(), L(7, "Mount Mayapay", 370, "🌄"), X("tax", "Fancy beans", "🫘", { amt: 90 }), L(7, "Kennko Coffee", 420, "☕"),
];
export const GROUPS = range(8).map((g) => range(40).filter((i) => SPACES[i].g === g));
const RIDES = range(40).filter((i) => SPACES[i].t === "ride"), UTILS = range(40).filter((i) => SPACES[i].t === "util");
const buyable = (i) => SPACES[i]?.price !== undefined;
const near5 = (x) => Math.max(5, Math.round(x / 5) * 5);
/** Rent with 0 to 4 tables, then a cafe. Dear places start higher and grow less steeply, so cheap ones stay worth having. */
export const RENTS = SPACES.map((s) => {
  if (s.t !== "land") return null;
  const k = (s.price - 80) / 340, base = Math.max(4, Math.round((s.price * (0.045 + 0.08 * k)) / 2) * 2);
  return [base, ...[[5, 4], [15, 12], [42, 28], [70, 34], [95, 41]].map(([lo, hi]) => near5(base * (lo + (hi - lo) * k)))];
});
/** What one table or the cafe costs, by side of the board. */
export const BUILD = SPACES.map((s, i) => (s.t === "land" ? [60, 110, 160, 210][Math.floor(i / 10)] : 0));
const mates = (i) => (SPACES[i].t === "land" ? GROUPS[SPACES[i].g] : SPACES[i].t === "ride" ? RIDES : UTILS);
export const money = (n) => `₱${Math.round(n).toLocaleString("en-US")}`;

/** Each card: what it says, then what it does. */
export const LUCKS = [
  ["Free ride home. Go to Payday.", "go", 0], ["Your latte art goes viral. Go to Kennko Coffee.", "go", 39], ["Sunset hike. Go to Mount Mayapay.", "go", 37], ["Fresh fish today. Go to Limaha.", "go", 18],
  ["Market run. Go to Langihan Market.", "go", 21], ["Catch the next ride. If a cat owns it, pay double.", "ride"], ["Late for a delivery! Catch the next ride. If a cat owns it, pay double.", "ride"], ["The lights flicker. Go to the next station. If a cat owns it, pay 12 times a new roll.", "util"],
  ["You forgot your cup. Go back 3 spaces.", "back", 3], ["Caught on the counter! Go to the Carrier.", "pen"], ["The barista owes you one. Keep this to leave the Carrier for free.", "free"], ["You won the latte art contest.", "cash", 150],
  ["A tourist tips well.", "cash", 60], ["You broke a mug.", "cash", -20], ["Coffee is on you. Give every cat ₱50.", "each", -50], ["Repair day. ₱25 for each table, ₱100 for each cafe.", "fix", 25, 100],
];
export const FUNDS = [
  ["A good week. Go to Payday.", "go", 0], ["You found a wallet and returned it. Reward!", "cash", 50], ["Your bean shares paid out.", "cash", 100], ["The bank counted wrong, and you win.", "cash", 200],
  ["Vet visit.", "cash", -60], ["New scratching post.", "cash", -50], ["Grooming day.", "cash", -100], ["You sold old furniture.", "cash", 45],
  ["Open mic night. Take ₱20 from every cat.", "each", 20], ["You taught a brewing class.", "cash", 90], ["Second place in the cat show.", "cash", 20], ["A kind aunt sends money.", "cash", 100],
  ["Knocked over the plants! Go to the Carrier.", "pen"], ["A friend has the key. Keep this to leave the Carrier for free.", "free"], ["Street fees. ₱40 for each table, ₱115 for each cafe.", "fix", 40, 115], ["You won a year of milk.", "cash", 25],
];
const DECK = { luck: LUCKS, fund: FUNDS };

// ---------- Rules ----------
const alive = (s) => range(s.n).filter((p) => !s.out.includes(p));
const owned = (s, p) => range(40).filter((i) => s.own[i] === p);
const fullSet = (s, i, p = s.own[i]) => p >= 0 && mates(i).every((j) => s.own[j] === p);
const built = (s, i) => mates(i).some((j) => s.lv[j] > 0);
const tablesLeft = (s) => TABLES - s.lv.reduce((n, l) => n + (l < TOP ? l : 0), 0);
const cafesLeft = (s) => CAFES - s.lv.filter((l) => l === TOP).length;
const half = (i) => Math.floor(SPACES[i].price / 2);
const liftCost = (i) => Math.ceil(half(i) * 1.1);
const fee = (i) => Math.ceil(half(i) * 0.1);
/** Cash, places at what they cost (half when mortgaged), and everything built on them. */
export const worth = (s, p) => s.cash[p] + owned(s, p).reduce((n, i) => n + (s.mort[i] ? half(i) : SPACES[i].price) + s.lv[i] * BUILD[i], 0);
const canUp = (s, p, i) => s.own[i] === p && SPACES[i].t === "land" && fullSet(s, i) && !mates(i).some((j) => s.mort[j]) && s.lv[i] < TOP && mates(i).every((j) => s.lv[j] >= s.lv[i]) && s.cash[p] >= BUILD[i] && (s.lv[i] === TOP - 1 ? cafesLeft(s) > 0 : tablesLeft(s) > 0);
const canDown = (s, p, i) => s.own[i] === p && s.lv[i] > 0 && mates(i).every((j) => s.lv[j] <= s.lv[i]);
const canMort = (s, p, i) => s.own[i] === p && !s.mort[i] && !built(s, i);
const canLift = (s, p, i) => s.own[i] === p && s.mort[i] && s.cash[p] >= liftCost(i);

export function rentOf(s, i, how) {
  const sp = SPACES[i], p = s.own[i];
  if (p < 0 || s.mort[i]) return 0;
  if (sp.t === "ride") return 30 * 2 ** (RIDES.filter((j) => s.own[j] === p).length - 1) * (how === "double" ? 2 : 1);
  if (sp.t === "util") return (s.dice[0] + s.dice[1]) * (how === "twelve" || UTILS.every((j) => s.own[j] === p) ? 12 : 5);
  return s.lv[i] ? RENTS[i][s.lv[i]] : RENTS[i][0] * (fullSet(s, i) ? 2 : 1);
}
const note = (s, text) => { s.log = [text, ...s.log].slice(0, 5); };
/** to: a seat, or -1 for the bank. */
const owe = (s, p, amt, to = -1) => { if (amt > 0) s.debts.push({ p, amt, to }); };

/** Pays every debt that can be paid. The first that cannot stops the game until that cat finds the money or gives up. */
function settle(s) {
  while (s.debts.length) {
    const d = s.debts[0];
    if (s.out.includes(d.p)) { s.debts.shift(); continue; }
    if (s.cash[d.p] < d.amt) { s.ph = "debt"; return; }
    s.cash[d.p] -= d.amt; if (d.to >= 0 && !s.out.includes(d.to)) s.cash[d.to] += d.amt;
    s.debts.shift();
  }
  if (s.then !== null) { const k = s.then; s.then = null; step(s, k); return; }
  rest(s);
}
/** The move is over: roll again after doubles, or let the cat tidy up and end the turn. */
function rest(s) {
  if (s.over) return;
  if (s.lots.length) { s.auc = { i: s.lots.shift(), bid: 0, by: -1, in: alive(s), left: BID_MS }; s.ph = "auction"; return; }
  if (s.out.includes(s.t)) { nextTurn(s); return; }
  s.ph = s.again && !s.pen[s.t] ? "roll" : "end";
}
function nextTurn(s) {
  const from = s.t;
  do s.t = (s.t + 1) % s.n; while (s.out.includes(s.t));
  if (s.last && s.t <= from) { closeUp(s); return; }
  Object.assign(s, { tries: Array(s.n).fill(0), dbl: 0, again: false, ph: "roll", card: null });
}
function closeUp(s) {
  const top = Math.max(...alive(s).map((p) => worth(s, p))), w = alive(s).filter((p) => worth(s, p) === top);
  s.over = w.length > 1 ? `${w.map((p) => s.names[p]).join(" and ")} share the win with ${money(top)}!` : `${s.names[w[0]]} wins, worth ${money(top)}!`;
  if (w.length === 1) s.winner = w[0];
}
function toPen(s, p) { s.pos[p] = PEN; s.pen[p] = 1; s.again = false; note(s, `${s.names[p]} goes to the Carrier`); }
function step(s, k) {
  const p = s.t, from = s.pos[p];
  s.pos[p] = (from + k + 40) % 40;
  if (k > 0 && from + k >= 40) { s.cash[p] += PAYDAY; note(s, `${s.names[p]} collects ${money(PAYDAY)} at Payday`); }
  land(s);
}
const goTo = (s, i) => step(s, ((i - s.pos[s.t] + 39) % 40) + 1);
function land(s, how) {
  const p = s.t, i = s.pos[p], sp = SPACES[i];
  if (sp.price !== undefined) {
    if (s.own[i] < 0) { s.ph = "buy"; return; }
    const r = s.own[i] === p ? 0 : rentOf(s, i, how);
    if (r) { note(s, `${s.names[p]} pays ${s.names[s.own[i]]} ${money(r)} at ${sp.name}`); owe(s, p, r, s.own[i]); }
    else note(s, s.own[i] === p ? `${s.names[p]} is home at ${sp.name}` : `${sp.name} is mortgaged, so no rent`);
  } else if (sp.t === "tax") { note(s, `${s.names[p]} pays ${money(sp.amt)}. ${sp.name}`); owe(s, p, sp.amt); }
  else if (sp.t === "go") toPen(s, p);
  else if (sp.t === "luck" || sp.t === "fund") { draw(s, sp.t); return; }
  settle(s);
}
function draw(s, deck) {
  const p = s.t, id = s.decks[deck].shift(), [says, kind, a, b] = DECK[deck][id], text = kind === "cash" ? `${says} ${a > 0 ? "Take" : "Pay"} ${money(Math.abs(a))}.` : says;
  s.card = { deck, text }; note(s, `${s.names[p]}: ${text}`);
  if (kind === "free") { s.free[p].push([deck, id]); settle(s); return; }
  s.decks[deck].push(id);
  if (kind === "go") { goTo(s, a); return; }
  if (kind === "back") { s.pos[p] -= a; land(s); return; }
  if (kind === "ride" || kind === "util") {
    const list = kind === "ride" ? RIDES : UTILS, i = list.find((j) => j > s.pos[p]) ?? list[0];
    if (i < s.pos[p]) s.cash[p] += PAYDAY;
    s.pos[p] = i;
    if (kind === "util" && s.own[i] >= 0 && s.own[i] !== p) s.dice = [1 + rnd(6), 1 + rnd(6)];
    land(s, kind === "ride" ? "double" : "twelve"); return;
  }
  if (kind === "pen") toPen(s, p);
  if (kind === "cash") { if (a > 0) s.cash[p] += a; else owe(s, p, -a); }
  if (kind === "each") for (const q of alive(s)) if (q !== p) { if (a > 0) owe(s, q, a, p); else owe(s, p, -a, q); }
  if (kind === "fix") owe(s, p, owned(s, p).reduce((n, i) => n + (s.lv[i] === TOP ? b : s.lv[i] * a), 0));
  settle(s);
}
function roll(s) {
  const p = s.t, [a, b] = (s.dice = [1 + rnd(6), 1 + rnd(6)]), same = a === b;
  s.card = null; s.rolls++;
  if (s.pen[p]) {
    s.again = false;
    if (same) { s.pen[p] = 0; note(s, `${s.names[p]} rolls doubles and slips out of the Carrier`); step(s, a + b); }
    else if (s.pen[p] >= 3) { s.pen[p] = 0; note(s, `Third try. ${s.names[p]} pays ${money(BAIL)} to leave the Carrier`); owe(s, p, BAIL); s.then = a + b; settle(s); }
    else { s.pen[p]++; note(s, `${s.names[p]} rolls ${a} and ${b}, and stays in the Carrier`); s.ph = "end"; }
    return;
  }
  if (same && ++s.dbl === 3) { note(s, "Three doubles in a row!"); toPen(s, p); s.ph = "end"; return; }
  s.again = same; note(s, `${s.names[p]} rolls ${a + b}`); step(s, a + b);
}
function give(s, i, p) { s.own[i] = p; }
function hammer(s) {
  const { i, bid, by } = s.auc; s.auc = null;
  if (by >= 0) { s.cash[by] -= bid; give(s, i, by); note(s, `${s.names[by]} wins ${SPACES[i].name} for ${money(bid)}`); } else note(s, `Nobody wants ${SPACES[i].name}`);
  settle(s);
}
/** Everything goes to whoever was owed, or back to the bank and up for auction. */
function bust(s, p) {
  const to = s.debts[0]?.p === p ? s.debts[0].to : -1, mine = owned(s, p);
  for (const i of mine) { s.cash[p] += Math.floor((s.lv[i] * BUILD[i]) / 2); s.lv[i] = 0; }
  s.debts = s.debts.filter((d) => d.p !== p && d.to !== p); s.then = p === s.t ? null : s.then;
  s.out.push(p); s.draft = s.draft.map((d) => (d && d.to === p ? null : d)); s.draft[p] = null; s.offer = null;
  if (to >= 0) {
    s.cash[to] += s.cash[p]; let due = 0;
    for (const i of mine) { give(s, i, to); if (s.mort[i]) due += fee(i); }
    s.free[to].push(...s.free[p]); owe(s, to, due); note(s, `${s.names[p]} is out. Everything goes to ${s.names[to]}`);
  } else {
    for (const i of mine) { s.own[i] = -1; s.mort[i] = false; }
    for (const [deck, id] of s.free[p]) s.decks[deck].push(id);
    s.lots.push(...mine); note(s, `${s.names[p]} is out of money and out of the game`);
  }
  s.cash[p] = 0; s.free[p] = []; s.pen[p] = 0;
  const left = alive(s);
  if (left.length === 1) { s.over = `${s.names[left[0]]} owns the town and wins!`; s.winner = left[0]; return; }
  settle(s);
}
/** A table or cafe goes back to the bank for half. A cafe turns into four tables, so when the bank has too few of them it goes lower. */
function sellDown(s, p, i) {
  if (!canDown(s, p, i)) return;
  let to = s.lv[i] - 1;
  if (s.lv[i] === TOP) to = Math.min(to, Math.max(0, tablesLeft(s)));
  s.cash[p] += Math.floor(((s.lv[i] - to) * BUILD[i]) / 2); s.lv[i] = to;
}

// ---------- Trades ----------
const emptyDeal = (to) => ({ to, give: [], take: [], gc: 0, tc: 0, gf: 0, tf: 0 });
const tradable = (s, i) => s.own[i] >= 0 && !built(s, i);
const feesOf = (s, list) => list.reduce((n, i) => n + (s.mort[i] ? fee(i) : 0), 0);
export function dealOk(s, from, d) {
  return Boolean(d) && d.to !== from && !s.out.includes(d.to) && !s.out.includes(from) && d.give.every((i) => s.own[i] === from && tradable(s, i)) && d.take.every((i) => s.own[i] === d.to && tradable(s, i))
    && d.gf <= s.free[from].length && d.tf <= s.free[d.to].length && d.give.length + d.take.length + d.gc + d.tc + d.gf + d.tf > 0
    && s.cash[from] - d.gc + d.tc >= feesOf(s, d.take) && s.cash[from] >= d.gc && s.cash[d.to] - d.tc + d.gc >= feesOf(s, d.give) && s.cash[d.to] >= d.tc;
}
function swap(s, from, d) {
  const to = d.to;
  s.cash[from] += d.tc - d.gc - feesOf(s, d.take); s.cash[to] += d.gc - d.tc - feesOf(s, d.give);
  d.give.forEach((i) => give(s, i, to)); d.take.forEach((i) => give(s, i, from));
  s.free[to].push(...s.free[from].splice(0, d.gf)); s.free[from].push(...s.free[to].splice(0, d.tf));
  s.draft = s.draft.map(() => null); note(s, `${s.names[from]} and ${s.names[to]} made a deal`);
}
const calm = (s) => ["roll", "buy", "end"].includes(s.ph) && !s.offer;
/** Offers interrupt the turn, so each cat may make only a few between two turns. A cat in debt may trade its way out. */
const OFFERS = 3, canOffer = (s, p) => !s.offer && s.tries[p] < OFFERS && (calm(s) || (s.ph === "debt" && s.debts[0].p === p));
const manages = (s, p) => (s.ph === "debt" ? s.debts[0]?.p === p : p === s.t && calm(s));

// ---------- The computer player ----------
/** What a place is worth to a cat: more when it finishes a set. */
function valueTo(s, i, p, has = owned(s, p)) {
  const m = mates(i), n = m.filter((j) => j !== i && has.includes(j)).length, base = s.mort[i] ? half(i) : SPACES[i].price;
  return base * (SPACES[i].t === "land" ? (n === m.length - 1 ? 1.9 : n ? 1.25 : 1) : 1 + n * 0.15);
}
const totalTo = (s, p, has) => has.reduce((n, i) => n + valueTo(s, i, p, has), 0);
/** How much better off a cat would be after a deal. */
function gainFrom(s, p, lose, get, cash) {
  const before = owned(s, p), after = before.filter((i) => !lose.includes(i)).concat(get);
  return totalTo(s, p, after) - totalTo(s, p, before) + cash;
}
const setsIn = (has) => GROUPS.filter((g) => g.every((i) => has.includes(i))).length;
function botDeal(s, p) {
  if (s.asked[p] > s.rolls || s.cash[p] < 150) return null;
  for (const g of shuffle(GROUPS)) {
    const miss = g.filter((i) => s.own[i] !== p); if (miss.length !== 1) continue;
    const i = miss[0], q = s.own[i]; if (q < 0 || !tradable(s, i) || g.some((j) => s.lv[j])) continue;
    const swapFor = owned(s, p).find((j) => !g.includes(j) && tradable(s, j) && !fullSet(s, j) && mates(j).filter((k) => k !== j).every((k) => s.own[k] !== p) && !mates(j).filter((k) => k !== j).every((k) => s.own[k] === q));
    const d = { ...emptyDeal(q), take: [i], give: swapFor === undefined ? [] : [swapFor], gc: Math.min(near5(SPACES[i].price * (swapFor === undefined ? 1.7 : 0.8)), s.cash[p] - 60) };
    if (d.gc > 0 && dealOk(s, p, d)) return d;
  }
  return null;
}
function bot(s, p) {
  if (s.ph === "opt") return { h: "opt", v: 45 };
  if (s.offer) {
    const o = s.offer, mine = gainFrom(s, p, o.take, o.give, o.gc - o.tc), all = owned(s, o.from).filter((i) => !o.give.includes(i)).concat(o.take);
    const danger = (setsIn(all) - setsIn(owned(s, o.from))) * 120;
    return { h: mine > 20 + danger ? "yes" : "no" };
  }
  if (s.ph === "auction") {
    const a = s.auc, top = Math.min(valueTo(s, a.i, p) * 1.05, s.cash[p] - 40), next = a.bid + (a.bid < top * 0.5 ? 50 : 10);
    return next <= top ? { h: "bid", v: next } : { h: "pass" };
  }
  if (s.ph === "debt") {
    if (s.cash[p] >= s.debts[0].amt) return { h: "pay" };
    const mine = owned(s, p), down = mine.filter((i) => canDown(s, p, i)).sort((a, b) => BUILD[a] - BUILD[b])[0], hock = mine.filter((i) => canMort(s, p, i)).sort((a, b) => Number(fullSet(s, a)) - Number(fullSet(s, b)) || SPACES[a].price - SPACES[b].price)[0];
    return hock !== undefined && !fullSet(s, hock) ? { h: "mort", i: hock } : down !== undefined ? { h: "down", i: down } : hock !== undefined ? { h: "mort", i: hock } : { h: "bust" };
  }
  if (s.ph === "buy") {
    const i = s.pos[p], price = SPACES[i].price, block = SPACES[i].t === "land" && mates(i).filter((j) => j !== i).every((j) => s.own[j] >= 0 && s.own[j] === s.own[mates(i).find((k) => k !== i)]);
    return s.cash[p] >= price && (s.cash[p] - price >= 80 || valueTo(s, i, p) > price * 1.5 || block) ? { h: "buy" } : { h: "auction" };
  }
  if (s.ph === "end" || s.ph === "roll") {
    const mine = owned(s, p), spare = s.cash[p] - 220, up = mine.filter((i) => canUp(s, p, i) && BUILD[i] <= spare).sort((a, b) => s.lv[a] - s.lv[b] || SPACES[b].price - SPACES[a].price)[0];
    if (up !== undefined) return { h: "up", i: up };
    const lift = mine.filter((i) => canLift(s, p, i) && liftCost(i) <= spare - 150)[0]; if (lift !== undefined) return { h: "lift", i: lift };
    if (s.ph === "end") { const d = botDeal(s, p); return d ? { d } : { h: "done" }; }
    if (s.pen[p]) { const early = s.own.filter((o, i) => o < 0 && buyable(i)).length > 6; if (early && s.free[p].length) return { h: "key" }; if (early && s.cash[p] > 300) return { h: "bail" }; }
    return { h: "roll" };
  }
  return {};
}

// ---------- Markup ----------
const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#0d1b3d"/>`;
const PIPS = [[], [[12, 12]], [[6, 6], [18, 18]], [[6, 6], [12, 12], [18, 18]], [[6, 6], [18, 6], [6, 18], [18, 18]], [[6, 6], [18, 6], [12, 12], [6, 18], [18, 18]], [[6, 6], [18, 6], [6, 12], [18, 12], [6, 18], [18, 18]]];
const die = (n) => `<svg viewBox="0 0 24 24" class="die" role="img" aria-label="${n}"><rect x="1" y="1" width="22" height="22" rx="5" fill="#fff" stroke="#0d1b3d" stroke-width="2"/>${PIPS[n].map(([x, y]) => dot(x, y)).join("")}</svg>`;
const dice = (s) => `<div class="dice">${s.dice.map(die).join("")}</div>`;
/** Where a space sits on the 11 by 11 ring. Payday is bottom right, and play goes clockwise. */
const spot = (i) => (i <= 10 ? [11 - i, 11] : i <= 20 ? [1, 21 - i] : i <= 30 ? [i - 19, 1] : [11, i - 29]);
const ups = (l) => (l ? `<em>${l === TOP ? "☕" : "▪".repeat(l)}</em>` : "");
const sum = (s, d, mine) => [...(mine ? d.give : d.take).map((i) => `<li><i class="gc g${SPACES[i].g ?? SPACES[i].t}"></i>${SPACES[i].name}${s.mort[i] ? " (mortgaged)" : ""}</li>`), ...((mine ? d.gc : d.tc) ? [`<li>${money(mine ? d.gc : d.tc)}</li>`] : []), ...((mine ? d.gf : d.tf) ? [`<li>${mine ? d.gf : d.tf} Carrier key</li>`] : [])].join("") || "<li>Nothing</li>";

function ring(s, me) {
  const sq = SPACES.map((sp, i) => {
    const [x, y] = spot(i), side = i % 10 === 0 ? "k" : ["b", "l", "t", "r"][Math.floor(i / 10)], here = alive(s).filter((p) => s.pos[p] === i), o = s.own[i];
    const cls = `sp ${side} g${sp.g ?? sp.t}${o >= 0 ? ` own p${o}` : ""}${s.mort[i] ? " mort" : ""}${s.pos[s.t] === i && s.ph !== "opt" ? " at" : ""}${me !== null && s.look[me] === i ? " sel" : ""}`;
    const inner = `<i></i><b>${sp.icon}</b>${me === null ? `<small>${sp.name}</small>` : ""}${ups(s.lv[i])}${here.length ? `<s class="n${here.length}">${here.map((p) => cat(p)).join("")}</s>` : ""}`;
    return me === null ? `<span class="${cls}" style="--x:${x};--y:${y}">${inner}</span>` : `<button class="${cls}" style="--x:${x};--y:${y}" ${act({ h: "look", i })} aria-label="${sp.name}${here.length ? `, ${here.map((p) => s.names[p]).join(", ")}` : ""}">${inner}</button>`;
  }).join("");
  return `<div class="ty">${sq}<div class="mid">${middle(s, me)}</div></div>`;
}
const turnLine = (s) => (s.over ? s.over : s.ph === "opt" ? "Catpoly" : s.offer ? `${s.names[s.offer.from]} offers ${s.names[s.offer.to]} a deal` : s.ph === "auction" ? `Auction: ${SPACES[s.auc.i].name}` : s.ph === "debt" ? `${s.names[s.debts[0].p]} needs ${money(s.debts[0].amt)}` : `${s.names[s.t]}'s turn`);
const timeLine = (s) => (s.time === null ? "" : s.last ? "Last round" : `${Math.max(1, Math.ceil(s.time / 60e3))} min left`);
function middle(s, me) {
  const auc = s.ph === "auction" ? `<strong>${s.auc.by < 0 ? "No bids yet" : `${s.names[s.auc.by]}: ${money(s.auc.bid)}`}</strong>` : "";
  const card = s.card && s.ph !== "auction" ? `<p class="tc">${s.card.text}</p>` : "";
  return `<h3>${turnLine(s)}</h3>${s.rolls ? dice(s) : ""}${auc}${card}${s.log.filter((x) => !card || !x.endsWith(s.card.text)).slice(0, me === null ? 3 : 2).map((x) => `<p>${x}</p>`).join("")}<small>${timeLine(s)}</small>`;
}
function deed(s, i, me) {
  const sp = SPACES[i], o = s.own[i], may = manages(s, me) && o === me;
  if (!buyable(i)) { const says = { start: `Collect ${money(PAYDAY)} when you pass or land here.`, pen: "Just visiting is free.", nap: "Rest here. Nothing happens.", go: "Go to the Carrier. No Payday.", tax: `Pay ${money(sp.amt ?? 0)}.`, luck: "Take a Surprise card.", fund: "Take a Cafe Fund card." }[sp.t]; return `<div class="deed g${sp.t}"><h3>${sp.icon} ${sp.name}</h3><p>${says}</p></div>`; }
  const rows = sp.t === "land" ? RENTS[i].map((r, l) => `<li class="${s.lv[i] === l && o >= 0 ? "now" : ""}"><span>${["Rent", "1 table", "2 tables", "3 tables", "4 tables", "Cafe"][l]}</span><b>${money(r)}</b></li>`) : sp.t === "ride" ? range(4).map((k) => `<li><span>${k + 1} ride${k ? "s" : ""}</span><b>${money(30 * 2 ** k)}</b></li>`) : ["1 station: 5 times the dice", "2 stations: 12 times the dice"].map((x) => `<li><span>${x}</span></li>`);
  const btn = (h, on, text, cls = "") => (on ? `<button class="${cls}" ${act({ h, i })}>${text}</button>` : "");
  const tools = may ? [btn("up", canUp(s, me, i), `${s.lv[i] === TOP - 1 ? "Open a cafe" : "Add a table"}, ${money(BUILD[i])}`, "go"), btn("down", canDown(s, me, i), `Sell one, get ${money(BUILD[i] / 2)}`), btn("mort", canMort(s, me, i), `Mortgage, get ${money(half(i))}`), btn("lift", canLift(s, me, i), `Lift mortgage, ${money(liftCost(i))}`)].join("") : "";
  const why = may && sp.t === "land" && !fullSet(s, i) ? "<p>Own the whole colour to add tables.</p>" : "";
  return `<div class="deed g${sp.g ?? sp.t}"><h3>${sp.icon} ${sp.name}</h3><p>${o < 0 ? `For sale, ${money(sp.price)}` : o === me ? `Yours${s.mort[i] ? ", mortgaged" : ""}` : `${s.names[o]}'s${s.mort[i] ? ", mortgaged" : ""}`}</p><ul>${rows.join("")}</ul>${why}${tools ? `<div class="opts">${tools}</div>` : ""}</div>`;
}
const chip = (s, i, on, a) => `<button class="chip g${SPACES[i].g ?? SPACES[i].t}${s.mort[i] ? " mort" : ""}" ${act(a)} aria-pressed="${on}"><i class="gc g${SPACES[i].g ?? SPACES[i].t}"></i>${SPACES[i].name}${ups(s.lv[i])}</button>`;
const order = (list) => [...list].sort((a, b) => (SPACES[a].g ?? 9) - (SPACES[b].g ?? 9) || a - b);

function dealForm(s, me, d) {
  const side = (title, p, list, key, q, cash, f, max) => `<div class="side p${p}"><b>${title}</b><div class="chips">${order(owned(s, p)).filter((i) => tradable(s, i)).map((i) => chip(s, i, list.includes(i), { h: "swap", i })).join("") || "<p>No places to trade</p>"}</div><p class="sumup">${money(cash)}</p><div class="coin">${[-50, -10, 10, 50].map((v) => `<button ${act({ h: "coins", q, v })} ${cash + v < 0 || cash + v > max ? "disabled" : ""}>${v > 0 ? "+" : "−"}${Math.abs(v)}</button>`).join("")}</div>${s.free[p].length ? `<button ${act({ h: "keys", q })} aria-pressed="${f > 0}">Carrier key${f ? ": yes" : ""}</button>` : ""}</div>`;
  return `<div class="deal"><p class="lbl">A deal with ${s.names[d.to]}</p>${side("You give", me, d.give, "give", 0, d.gc, d.gf, s.cash[me])}${side("You get", d.to, d.take, "take", 1, d.tc, d.tf, s.cash[d.to])}<div class="row"><button ${act({ h: "drop" })}>Cancel</button><button class="go" ${act({ h: "send" })} ${canOffer(s, me) && dealOk(s, me, d) ? "" : "disabled"}>Offer</button></div>${canOffer(s, me) ? "" : `<p>${s.tries[me] >= OFFERS ? "That was enough offers for this turn." : "You can offer it once this is settled."}</p>`}</div>`;
}
/** The one thing this cat should do now. */
function todo(s, me) {
  if (s.ph === "opt") return catpoly.who(s).includes(me) ? `<p class="lbl">How long do you want to play?</p><div class="opts"><button class="go" ${act({ h: "opt", v: 45 })}>45 minutes, richest cat wins</button><button ${act({ h: "opt", v: 90 })}>90 minutes, richest cat wins</button><button ${act({ h: "opt", v: 0 })}>Full game, last cat standing</button></div>` : `<p class="wait">${s.names[s.boss ?? 0]} is choosing how long to play</p>`;
  if (s.offer) {
    const o = s.offer;
    if (me === o.to) return `<div class="deal"><p class="lbl">${s.names[o.from]} offers you a deal</p><div class="two"><div class="side p${o.from}"><b>You get</b><ul>${sum(s, o, true)}</ul></div><div class="side p${me}"><b>You give</b><ul>${sum(s, o, false)}</ul></div></div><div class="row"><button class="go" ${act({ h: "yes" })}>Accept</button><button ${act({ h: "no" })}>No thanks</button></div><button ${act({ h: "counter" })}>Change the deal</button></div>`;
    return `<p class="wait">${me === o.from ? `Waiting for ${s.names[o.to]} to answer` : `${s.names[o.from]} offered ${s.names[o.to]} a deal`}</p>${me === o.from ? `<button ${act({ h: "drop" })}>Take it back</button>` : ""}`;
  }
  if (s.ph === "auction") {
    const a = s.auc, in_ = a.in.includes(me);
    if (!in_) return `<p class="wait">You are out of this auction</p>`;
    if (a.by === me) return `<p class="wait">Your bid of ${money(a.bid)} is the highest</p>`;
    return `<p class="lbl">${SPACES[a.i].name}, worth ${money(SPACES[a.i].price)}. You have ${money(s.cash[me])}</p><div class="coin">${[10, 50, 100].map((k) => `<button class="go" ${act({ h: "bid", v: a.bid + k })} ${a.bid + k > s.cash[me] ? "disabled" : ""}>${money(a.bid + k)}</button>`).join("")}</div><button ${act({ h: "pass" })}>Pass</button>`;
  }
  if (s.ph === "debt") {
    const d = s.debts[0]; if (d.p !== me) return `<p class="wait">${s.names[d.p]} is finding ${money(d.amt)}</p>`;
    const raise = owned(s, me).some((i) => canDown(s, me, i) || canMort(s, me, i));
    return `<p class="lbl">You owe ${d.to < 0 ? "the bank" : s.names[d.to]} ${money(d.amt)}</p><p>You have ${money(s.cash[me])}. ${raise ? "Tap a place below to sell tables or mortgage it." : "You have nothing left to sell."}</p><button class="go" ${act({ h: "pay" })} ${s.cash[me] >= d.amt ? "" : "disabled"}>Pay</button><button class="bad" ${act({ h: "bust" })} ${raise ? "disabled" : ""}>I am out of money</button>`;
  }
  if (s.t !== me) return `<p class="wait">${s.names[s.t]} is playing</p>`;
  if (s.ph === "buy") { const i = s.pos[me], can = s.cash[me] >= SPACES[i].price; return `${deed(s, i, me)}${can ? "" : `<p>You have ${money(s.cash[me])}. Mortgage something to afford it, or let it go to auction.</p>`}<div class="row"><button class="go" ${act({ h: "buy" })} ${can ? "" : "disabled"}>Buy, ${money(SPACES[i].price)}</button><button ${act({ h: "auction" })}>Auction it</button></div>`; }
  if (s.ph === "roll") return s.pen[me]
    ? `<p class="lbl">You are in the Carrier</p><p>Try ${s.pen[me]} of 3. Doubles get you out.</p><button class="go huge" ${act({ h: "roll" })}>Roll for doubles</button><div class="row"><button ${act({ h: "bail" })} ${s.cash[me] >= BAIL ? "" : "disabled"}>Pay ${money(BAIL)}</button><button ${act({ h: "key" })} ${s.free[me].length ? "" : "disabled"}>Use a key</button></div>`
    : `${s.again ? '<p class="lbl">Doubles! Roll again</p>' : ""}<button class="go huge" ${act({ h: "roll" })}>Roll the dice</button>`;
  return `<button class="go huge" ${act({ h: "done" })}>End my turn</button><p>Or build, trade and mortgage first.</p>`;
}

export const catpoly = {
  id: "catpoly", title: "Catpoly", kind: "night", n: [2, 3, 4, 5, 6], fill: 3, time: "20 to 90 min", how: "Roll, buy places around Butuan, and charge rent. Trade to own a whole colour, open cafes, and be the richest cat in town.",
  init: (n) => ({
    n, ph: "opt", t: 0, cash: Array(n).fill(START_CASH), pos: Array(n).fill(0), pen: Array(n).fill(0), free: range(n).map(() => []), own: Array(40).fill(-1), lv: Array(40).fill(0), mort: Array(40).fill(false),
    dice: [1, 1], dbl: 0, again: false, rolls: 0, then: null, debts: [], lots: [], auc: null, offer: null, draft: Array(n).fill(null), asked: Array(n).fill(0), tries: Array(n).fill(0), look: Array(n).fill(null), out: [], log: [], card: null, time: null, last: false, sure: false,
    decks: { luck: shuffle(range(LUCKS.length)), fund: shuffle(range(FUNDS.length)) },
  }),
  who: (s) => (s.ph === "opt" ? [Number.isInteger(s.boss) && s.boss >= 0 ? s.boss : 0] : s.offer ? [s.offer.to] : s.ph === "auction" ? s.auc.in.filter((p) => p !== s.auc.by) : s.ph === "debt" ? [s.debts[0].p] : [s.t]),
  /** What a cat may do when it is not their turn: read the board, and put a deal together. */
  may: (s, p, a) => !s.over && (a.h === "look" || (["last", "stay"].includes(a.h) && p === s.boss && s.ph !== "opt") || (!s.out.includes(p) && s.ph !== "opt" && ["deal", "swap", "coins", "keys", "send", "drop"].includes(a.h))),
  clock: (s) => (s.over ? null : s.ph === "auction" ? s.auc.left : null),
  act(s, p, a) {
    if (s.over) return;
    const { h, i } = a, d = s.draft[p];
    if (h === "look") { s.look[p] = SPACES[i] && s.look[p] !== i ? i : null; return; }
    if (catpoly.may(s, p, a)) {
      if (h === "stay") s.sure = false;
      if (h === "last" && !s.last) { if (s.sure) { s.last = true; s.sure = false; note(s, `${s.names[p]} called the last round`); } else s.sure = true; }
      if (h === "deal" && Number.isInteger(i) && i < s.n && i !== p && !s.out.includes(i)) s.draft[p] = emptyDeal(i);
      if (h === "drop") { if (s.offer?.from === p) s.offer = null; s.draft[p] = null; }
      if (d && h === "swap" && SPACES[i] && tradable(s, i)) { const list = s.own[i] === p ? d.give : s.own[i] === d.to ? d.take : null, k = list?.indexOf(i); if (list) { if (k >= 0) list.splice(k, 1); else list.push(i); } }
      if (d && h === "coins" && (a.q === 0 || a.q === 1) && [-50, -10, 10, 50].includes(a.v)) { const k = a.q ? "tc" : "gc"; d[k] = Math.max(0, Math.min(s.cash[a.q ? d.to : p], d[k] + a.v)); }
      if (d && h === "keys") { const k = a.q ? "tf" : "gf"; d[k] = d[k] ? 0 : Math.min(1, s.free[a.q ? d.to : p].length); }
      if (d && h === "send" && canOffer(s, p) && dealOk(s, p, d)) { s.tries[p]++; s.offer = { from: p, ...d, left: OFFER_MS }; s.draft[p] = null; }
      return;
    }
    if (!catpoly.who(s).includes(p)) return;
    if (s.ph === "opt") { if (h === "opt" && [0, 45, 90].includes(a.v)) { s.time = a.v ? a.v * 60e3 : null; s.ph = "roll"; } return; }
    if (s.offer) {
      const o = s.offer;
      if (h === "yes") { s.offer = null; if (dealOk(s, o.from, o)) swap(s, o.from, o); } else if (h === "no") { s.offer = null; note(s, `${s.names[p]} says no to ${s.names[o.from]}`); }
      else if (h === "counter") { s.offer = null; s.draft[p] = { to: o.from, give: o.take, take: o.give, gc: o.tc, tc: o.gc, gf: o.tf, tf: o.gf }; }
      return;
    }
    if (s.ph === "auction") {
      const x = s.auc;
      if (h === "bid" && Number.isInteger(a.v) && a.v > x.bid && a.v <= s.cash[p]) { x.bid = a.v; x.by = p; x.left = Math.max(x.left, 8000); }
      if (h === "pass") x.in = x.in.filter((q) => q !== p);
      if (!x.in.length || (x.in.length === 1 && x.by === x.in[0])) hammer(s);
      return;
    }
    if (manages(s, p) && buyable(i)) {
      if (h === "down") { sellDown(s, p, i); return; }
      if (h === "mort" && canMort(s, p, i)) { s.mort[i] = true; s.cash[p] += half(i); return; }
      if (s.ph !== "debt" && h === "lift" && canLift(s, p, i)) { s.mort[i] = false; s.cash[p] -= liftCost(i); return; }
      if (s.ph !== "debt" && h === "up" && canUp(s, p, i)) { s.lv[i]++; s.cash[p] -= BUILD[i]; note(s, `${s.names[p]} ${s.lv[i] === TOP ? "opens a cafe" : "adds a table"} at ${SPACES[i].name}`); return; }
    }
    if (s.ph === "debt") {
      if (h === "pay" && s.cash[p] >= s.debts[0].amt) settle(s);
      if (h === "bust" && s.cash[p] < s.debts[0].amt && !owned(s, p).some((j) => canDown(s, p, j) || canMort(s, p, j))) bust(s, p);
      return;
    }
    if (a.d) { s.asked[p] = s.rolls + 6 * s.n; if (dealOk(s, p, a.d)) s.offer = { ...a.d, from: p, left: OFFER_MS }; return; } // only the computer sends a whole deal: cleanAction drops "d" from phones
    if (s.ph === "buy") {
      const j = s.pos[p];
      if (h === "buy" && s.cash[p] >= SPACES[j].price) { s.cash[p] -= SPACES[j].price; give(s, j, p); note(s, `${s.names[p]} buys ${SPACES[j].name}`); settle(s); }
      if (h === "auction") { s.lots.unshift(j); settle(s); }
      return;
    }
    if (s.ph === "end") { if (h === "done") nextTurn(s); return; }
    if (s.ph === "roll") {
      if (h === "roll") roll(s);
      if (s.pen[p] && h === "bail" && s.cash[p] >= BAIL) { s.cash[p] -= BAIL; s.pen[p] = 0; note(s, `${s.names[p]} pays ${money(BAIL)} to leave the Carrier`); }
      if (s.pen[p] && h === "key" && s.free[p].length) { const [deck, id] = s.free[p].shift(); s.decks[deck].push(id); s.pen[p] = 0; note(s, `${s.names[p]} uses a key and leaves the Carrier`); }
    }
  },
  tick(s, dt) {
    if (s.over || s.ph === "opt") return;
    if (s.time !== null && !s.last && (s.time -= dt) <= 0) { s.last = true; note(s, "Time is up. This is the last round"); }
    if (s.offer && (s.offer.left -= dt) <= 0) { note(s, `${s.names[s.offer.to]} did not answer`); s.offer = null; }
    if (s.ph === "auction" && (s.auc.left -= dt) <= 0) hammer(s);
  },
  bot,
  pace: (s) => (s.ph === "auction" ? 900 + rnd(900) : s.ph === "opt" ? 500 : 1100 + rnd(700)),
  ranks: (s) => { const score = range(s.n).map((p) => (s.out.includes(p) ? s.out.indexOf(p) - s.n : worth(s, p))); return score.map((x) => 1 + score.filter((y) => y > x).length); },
  board: (s) => ring(s, null),
  wall(s) {
    const list = range(s.n).map((p) => `<div class="p${p}${catpoly.who(s).includes(p) && !s.over ? " turn" : ""}${s.out.includes(p) ? " gone" : ""}">${cat(p)}<b>${s.names[p]}</b><em>${s.out.includes(p) ? "Out" : money(s.cash[p])}</em></div>`).join("");
    return `<div class="tyw">${ring(s, null)}<div class="ppls">${list}</div></div>`;
  },
  phone(s, me) {
    const out = s.out.includes(me), d = s.draft[me], look = s.look[me], mine = order(owned(s, me));
    const top = s.over ? `<p class="lbl">${s.over}</p>` : out ? '<p class="wait">You are out of money. Watch how it ends!</p>' : todo(s, me);
    const others = range(s.n).filter((p) => p !== me).map((p) => `<li class="p${p}${s.out.includes(p) ? " gone" : ""}">${cat(p)}<b>${s.names[p]}</b><em>${s.out.includes(p) ? "Out" : money(s.cash[p])}</em>${out || s.over || s.out.includes(p) || s.ph === "opt" ? "" : `<button ${act({ h: "deal", i: p })}>Trade</button>`}</li>`).join("");
    return `<div class="tyc">${top}${s.ph === "opt" ? "" : `${d && !out && !s.over ? dealForm(s, me, d) : ""}${ring(s, me)}${look !== null && !(s.ph === "buy" && s.t === me && look === s.pos[me]) ? deed(s, look, me) : ""}<div class="purse p${me}">${cat(me)}<b>${money(s.cash[me])}</b><small>${s.free[me].length ? `${s.free[me].length} Carrier key. ` : ""}Worth ${money(worth(s, me))}</small></div>${mine.length ? `<div class="chips">${mine.map((i) => chip(s, i, look === i, { h: "look", i })).join("")}</div>` : ""}<ul class="cats">${others}</ul>${me !== s.boss || s.last || s.over ? "" : s.sure ? `<p>Everyone gets one more turn, then the richest cat wins.</p><div class="row"><button class="bad" ${act({ h: "last" })}>End it</button><button ${act({ h: "stay" })}>Keep playing</button></div>` : `<button ${act({ h: "last" })}>Make this the last round</button>`}`}</div>`;
  },
};
