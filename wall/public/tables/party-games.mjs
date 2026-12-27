// The party games. Only the wall runs these: wall(s) is what everyone sees and must never hold a secret, phone(s, p) is one
// player's own screen, and hostPhone(s) is the host's.
import { rnd, pick, shuffle, range, act, cat } from "./board-games.mjs";
import { POINTS_MAX, strokePath } from "./strokes.mjs";
import { ACTS } from "./charades-words.mjs";
import { TABU } from "./taboo-words.mjs";
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const btn = (a, text, cls = "") => `<button class="${cls}" ${act(a)}>${text}</button>`;
const people = (s, ps, a, note = () => "") => `<div class="ppl">${ps.map((p) => `<button ${act({ ...a, v: p })}>${cat(p)}<b>${s.names[p]}</b>${note(p)}</button>`).join("")}</div>`;
const crowd = (s, ps, cls = () => "", note = () => "") => `<div class="crowd">${ps.map((p) => `<span class="${cls(p)}">${cat(p)}<b>${s.names[p]}</b><small>${note(p)}</small></span>`).join("")}</div>`;
const big = (t, sub = "") => `<h3>${t}</h3>${sub ? `<p>${sub}</p>` : ""}`;
const wait = (t) => `<div class="wait"><p>${t}</p></div>`;
const top = (votes) => { const n = {}; votes.forEach((v) => { if (v >= 0) n[v] = (n[v] ?? 0) + 1; }); const m = Math.max(0, ...Object.values(n)); const w = Object.keys(n).filter((k) => n[k] === m); return w.length === 1 ? Number(w[0]) : -1; };

const pickRow = (label, items, on, key) => `<div class="pick" role="group" aria-label="${label}"><p class="lbl">${label}</p>${items.map((x) => { const [v, name] = Array.isArray(x) ? x : [x, x]; return `<button ${act({ h: key, v })} aria-pressed="${typeof on === "function" ? Boolean(on(v)) : on === v}">${name}</button>`; }).join("")}</div>`;
const write = (key, hint, value = "", list = []) => `<form data-host="${key}"><input name="text" maxlength="60" value="${esc(value)}" placeholder="${hint}" aria-label="${hint}" autocomplete="off"><button>${["own"].includes(key) ? "Add" : "Use"}</button></form>${list.length ? `<p>Added: ${list.map(esc).join(", ")}</p>` : ""}`;
const pad = `<div class="pad" data-pad></div>`;
const THEMES = ["Anything", "Love", "Childhood", "Fear", "Butuan", "Dreams"];

// ---------- Werewolf ----------
const TALES = {
  Werewolf: { wolf: "Werewolf", seer: "Seer", doc: "Doctor", cat: "Villager", home: "village", night: "Night falls" },
  Aswang: { wolf: "Aswang", seer: "Manghuhula", doc: "Albularyo", cat: "Neighbour", home: "barangay", night: "The tiktik is calling" },
  "Café thief": { wolf: "Thief", seer: "Detective", doc: "Guard", cat: "Regular", home: "café", night: "The lights go out" },
};
const roleOf = (s, r) => { const T = TALES[s.tale], w = T.wolf.toLowerCase(); return [T[r], { wolf: "Pick a cat each night. Don't get caught.", seer: `Each night, check if one cat is the ${w}.`, doc: "Each night, protect one cat.", cat: `Find the ${w} and vote it out.` }[r]]; };
const wolf = {
  id: "werewolf", title: "Werewolf", n: [5, 6, 7, 8], def: 6, time: "10 to 15 min", how: "Secret roles on every phone. The werewolf strikes at night, then the café talks and votes.",
  cfg: (n) => ({ tale: "Werewolf", wolves: n > 6 ? 2 : 1, seer: true, doc: true }),
  choices: { tale: Object.keys(TALES), wolves: [1, 2] },
  setup: (c, n) => pickRow("Story", Object.keys(TALES), c.tale, "tale") + pickRow("How many bad cats", [1, 2].filter((x) => x < n / 3 + 0.4), c.wolves, "wolves") + pickRow("Special roles", [["seer", TALES[c.tale].seer], ["doc", TALES[c.tale].doc]], (k) => c[k], "flip"),
  see: (s) => `<ul class="roles">${range(s.n).map((p) => `<li class="${s.live[p] ? "" : "gone"}">${cat(p)}<b>${s.names[p]}</b><span>${roleOf(s, s.role[p])[0]}</span></li>`).join("")}</ul>`,
  skip: (s) => wolf.end(s),
  init(n, c = wolf.cfg(n)) { const r = shuffle([...Array(c.wolves).fill("wolf"), ...(c.seer ? ["seer"] : []), ...(c.doc ? ["doc"] : []), ...Array(n).fill("cat")].slice(0, n)); return { n, tale: c.tale, role: r, live: Array(n).fill(true), ph: "role", did: {}, day: 0, seen: {}, left: 0, msg: "" }; },
  alive: (s) => range(s.n).filter((p) => s.live[p]),
  who: (s) => (s.ph === "role" ? range(s.n) : ["night", "talk", "vote"].includes(s.ph) ? wolf.alive(s) : []).filter((p) => s.did[p] === undefined),
  go(s, ph, left = 0) { s.ph = ph; s.did = {}; s.left = left; },
  act(s, p, a) {
    if (!wolf.who(s).includes(p)) return;
    const v = a.v ?? -1, self = s.ph === "night" && s.role[p] === "doc";
    if (v !== -1 && !(s.live[v] === true && (v !== p || self))) return;
    s.did[p] = v; if (s.ph === "night" && s.role[p] === "seer" && a.v >= 0) s.seen[a.v] = s.role[a.v] === "wolf"; if (!wolf.who(s).length) wolf.end(s); },
  end(s) {
    const lone = (r) => range(s.n).find((p) => s.role[p] === r && s.live[p]);
    if (s.ph === "role") return wolf.go(s, "night");
    if (s.ph === "night") {
      const bites = range(s.n).filter((p) => s.role[p] === "wolf" && s.live[p] && s.did[p] >= 0).map((p) => s.did[p]), hit = bites.length ? (top(bites) >= 0 ? top(bites) : pick(bites)) : -1, safe = s.did[lone("doc")];
      s.day++; if (hit >= 0 && hit !== safe) { s.live[hit] = false; s.msg = `${s.names[hit]} was taken in the night.`; } else s.msg = "Everyone made it through the night.";
      if (!wolf.done(s)) wolf.go(s, "talk"); return;
    }
    if (s.ph === "talk") return wolf.go(s, "vote");
    if (s.ph === "vote") { const out = top(Object.values(s.did)); if (out >= 0) { s.live[out] = false; s.msg = `${s.names[out]} was voted out. ${s.role[out] === "wolf" ? "Guilty!" : "Innocent."}`; } else s.msg = "The vote was tied. Nobody leaves."; if (!wolf.done(s)) wolf.go(s, "out", 4500); return; }
    if (s.ph === "out") wolf.go(s, "night");
  },
  done(s) { const a = wolf.alive(s), w = a.filter((p) => s.role[p] === "wolf").length; if (w && w < a.length - w) return false; s.side = w ? "wolf" : "home"; s.over = w ? `The ${TALES[s.tale].wolf.toLowerCase()} wins!` : `The ${TALES[s.tale].home} wins!`; s.ph = "end"; return true; },
  tick(s, dt) { if (s.left > 0 && !s.over && (s.left -= dt) <= 0) { s.left = 0; wolf.end(s); } },
  bot(s, p) {
    if (s.ph === "role" || s.ph === "talk") return {};
    const o = wolf.alive(s).filter((q) => q !== p), bad = o.find((q) => s.seen[q]);
    if (s.role[p] === "wolf") return { v: pick(o.filter((q) => s.role[q] !== "wolf")) ?? pick(o) };
    if (s.role[p] === "seer" && s.ph === "night") return { v: pick(o.filter((q) => s.seen[q] === undefined)) ?? pick(o) };
    return { v: s.ph === "vote" && bad !== undefined && Math.random() < 0.6 ? bad : pick(o) };
  },
  ranks: (s) => s.role.map((x) => ((x === "wolf") === (s.side === "wolf") ? 1 : 2)),
  wall(s) {
    const c = crowd(s, range(s.n), (p) => (s.live[p] ? (s.did[p] !== undefined ? "did" : "") : "gone"), (p) => (s.ph === "end" || !s.live[p] ? roleOf(s, s.role[p])[0] : ""));
    const t = { role: ["Check your role", "It is on your phone. Keep it secret"], night: [TALES[s.tale].night, "Everyone, choose on your phone"], talk: [`Day ${s.day}`, `${s.msg} Who is the ${TALES[s.tale].wolf.toLowerCase()}?`], vote: ["Vote now", "Choose on your phone"], out: ["The café has voted", s.msg], end: [s.over, s.msg] }[s.ph];
    return `<div class="party ${s.ph === "night" ? "nt" : ""}">${big(...t)}${c}</div>`;
  },
  phone(s, p) {
    const T = TALES[s.tale].wolf.toLowerCase(), [name, job] = roleOf(s, s.role[p]), mates = range(s.n).filter((q) => q !== p && s.role[q] === "wolf"), role = `<div class="secret"><small>You are the</small><strong>${name}</strong><p>${job}</p>${s.role[p] === "wolf" && mates.length ? `<p>Your partner is ${mates.map((q) => s.names[q]).join()}</p>` : ""}</div>`;
    if (s.ph === "end") return role + wait(s.over);
    if (!s.live[p]) return wait("You are out. Keep quiet and enjoy the show!");
    const others = wolf.alive(s).filter((q) => q !== p), seen = Object.keys(s.seen).length && s.role[p] === "seer" ? `<p>What you know: ${Object.entries(s.seen).map(([q, w]) => `${s.names[q]} ${w ? `is the ${T}` : "is safe"}`).join(", ")}</p>` : "";
    if (s.did[p] !== undefined) return `${seen}${wait("Waiting for the others")}`;
    if (s.ph === "role") return role + btn({}, "Got it", "go");
    if (s.ph === "night") return `<p class="lbl">${{ wolf: "Who do you take?", seer: "Who do you check?", doc: "Who do you protect?", cat: "Who do you suspect?" }[s.role[p]]}</p>${people(s, s.role[p] === "doc" ? wolf.alive(s) : s.role[p] === "wolf" ? others.filter((q) => s.role[q] !== "wolf") : others, {})}${seen}`;
    if (s.ph === "talk") return `${wait("Talk it out with everyone")}${seen}${btn({}, "Ready to vote", "go")}`;
    if (s.ph === "vote") return `<p class="lbl">Who is the ${T}?</p>${people(s, others, {})}${btn({ v: -1 }, "Skip my vote")}${seen}`;
    return wait(s.msg);
  },
};

// ---------- Impostor ----------
const THINGS = {
  Food: {
    Lechon: ["crispy", "roasted", "skin", "whole", "Cebu"],
    "Halo-halo": ["cold", "mix", "summer", "ube", "layers"],
    Sinigang: ["sour", "rainy", "soup", "rice", "home"],
    Balut: ["street", "brave", "salt", "night", "egg"],
    Adobo: ["soy", "everyday", "garlic", "leftover", "lola"],
    "Banana cue": ["stick", "sugar", "merienda", "fried", "street"],
    "Kare-kare": ["peanut", "thick", "orange", "bagoong", "oxtail"],
    Dinuguan: ["dark", "savoury", "puto", "vinegar", "rich"],
    Sisig: ["sizzling", "plate", "calamansi", "crunchy", "chopped"],
    Laing: ["spicy", "coconut", "leaves", "dried", "Bicol"],
    Tiramisu: ["layers", "bitter", "cocoa", "spoon", "Italian"],
    Sourdough: ["tangy", "crust", "starter", "fermented", "slice"],
    Kimchi: ["jar", "red", "fermented", "side", "sharp"],
    Ceviche: ["citrus", "raw", "cold", "fresh", "kinilaw"],
    Matcha: ["whisk", "bitter", "green", "powder", "earthy"],
    Biryani: ["spiced", "fragrant", "long grain", "saffron", "pot"],
  },
  Places: {
    Beach: ["sand", "waves", "tan", "weekend", "barefoot"],
    Church: ["quiet", "Sunday", "bells", "pews", "candles"],
    Airport: ["wait", "luggage", "goodbye", "early", "gate"],
    Mall: ["aircon", "sale", "crowd", "escalator", "food court"],
    School: ["bell", "uniform", "friends", "exam", "recess"],
    Hospital: ["white", "nurse", "visit", "quiet", "smell"],
    Observatory: ["dome", "midnight", "lens", "hilltop", "quiet"],
    Submarine: ["pressure", "deep", "hatch", "sonar", "cramped"],
    Catacombs: ["underground", "echo", "torch", "stone", "maze"],
    Greenhouse: ["humid", "glass", "rows", "warm", "roots"],
    Courtroom: ["wooden", "bench", "oath", "silence", "verdict"],
    Pawnshop: ["glass", "appraisal", "ticket", "gold", "counter"],
    Speakeasy: ["hidden", "password", "dim", "velvet", "secret"],
    Lighthouse: ["spiral", "beam", "cliff", "fog", "lonely"],
    Embassy: ["flag", "queue", "passport", "border", "stamp"],
    Sauna: ["steam", "cedar", "towel", "heat", "sweat"],
  },
  Things: {
    Umbrella: ["rain", "fold", "forget", "handle", "shade"],
    Jeepney: ["bayad", "loud", "colourful", "route", "squeeze"],
    Karaoke: ["score", "neighbours", "microphone", "My Way", "loud"],
    Tsinelas: ["feet", "nanay", "rubber", "pair", "door"],
    Electricfan: ["spin", "number three", "summer", "noise", "sleep"],
    Tabo: ["water", "bathroom", "handle", "pour", "every home"],
    Compass: ["needle", "north", "pocket", "lost", "spin"],
    Hourglass: ["flip", "glass", "narrow", "sand", "waiting"],
    Kaleidoscope: ["twist", "mirrors", "pattern", "tube", "colour"],
    Metronome: ["tick", "steady", "tempo", "practice", "swing"],
    Typewriter: ["ribbon", "clack", "carriage", "ink", "margin"],
    Telescope: ["tripod", "focus", "distant", "eyepiece", "clear"],
    Lockpick: ["tension", "pins", "metal", "click", "quiet"],
    Abacus: ["beads", "wooden", "rows", "slide", "count"],
    "Tuning fork": ["hum", "steel", "pitch", "strike", "vibrate"],
    Pendulum: ["gravity", "arc", "rhythm", "heavy", "hypnotic"],
  },
  Concepts: {
    "Deja vu": ["twice", "strange", "memory", "moment", "glitch"],
    Nostalgia: ["warm", "bittersweet", "old", "song", "childhood"],
    Procrastination: ["tomorrow", "scroll", "deadline", "guilt", "later"],
    Sarcasm: ["tone", "opposite", "dry", "eyebrow", "joke"],
    Alibi: ["proof", "elsewhere", "witness", "story", "timeline"],
    Placebo: ["belief", "sugar", "mind", "trial", "effect"],
    Irony: ["twist", "unexpected", "contrast", "fate", "opposite"],
    Intuition: ["gut", "instant", "hunch", "unexplained", "feeling"],
    Paranoia: ["watching", "shadow", "doubt", "lock", "suspicion"],
    Hindsight: ["clear", "afterward", "regret", "obvious", "lesson"],
    "Red flag": ["warning", "early", "ignore", "sign", "run"],
    Karma: ["balance", "return", "cycle", "consequence", "earned"],
    Ego: ["fragile", "pride", "mirror", "loud", "bruised"],
    "Plot twist": ["shock", "ending", "clues", "betrayal", "sudden"],
  },
  Jobs: {
    Sommelier: ["glass", "swirl", "pairing", "cellar", "notes"],
    "Stunt double": ["fall", "camera", "brave", "match", "harness"],
    Archaeologist: ["brush", "layers", "ancient", "dig", "patience"],
    Auctioneer: ["fast", "paddle", "gavel", "sold", "highest"],
    Ventriloquist: ["still", "wooden", "voice", "stage", "dummy"],
    Cartographer: ["scale", "coastline", "ink", "borders", "compass"],
    Watchmaker: ["tiny", "gears", "loupe", "steady", "springs"],
    Ghostwriter: ["credit", "voice", "quiet", "draft", "famous"],
    Bouncer: ["velvet", "list", "arms", "door", "ID"],
    Actuary: ["risk", "tables", "odds", "future", "math"],
    Paparazzi: ["flash", "lens", "hiding", "chase", "tabloid"],
    Cryptographer: ["cipher", "key", "hidden", "pattern", "code"],
  },
  Science: {
    "Black hole": ["heavy", "pull", "dark", "horizon", "bend"],
    Mirage: ["heat", "road", "water", "illusion", "far"],
    Eclipse: ["shadow", "align", "brief", "ring", "dark"],
    Gravity: ["invisible", "down", "orbit", "heavy", "constant"],
    Photosynthesis: ["green", "light", "leaves", "sugar", "air"],
    Quicksilver: ["liquid", "metal", "thermometer", "slippery", "silver"],
    Osmosis: ["membrane", "balance", "slow", "water", "absorb"],
    Static: ["shock", "hair", "dry", "spark", "crackle"],
    Echo: ["delay", "hollow", "bounce", "repeat", "fade"],
    Aurora: ["ribbon", "polar", "green", "solar", "curtain"],
    Fossil: ["imprint", "stone", "ancient", "bones", "amber"],
    Catalyst: ["faster", "spark", "unchanged", "trigger", "reaction"],
    Prism: ["glass", "triangle", "split", "beam", "band"],
    Inertia: ["stubborn", "moving", "rest", "seatbelt", "heavy"],
  },
  Culture: {
    Cliffhanger: ["wait", "ending", "season", "panic", "cut"],
    Catfish: ["profile", "filter", "stranger", "fake", "chat"],
    Algorithm: ["feed", "knows", "rabbit", "loop", "recommend"],
    Spoiler: ["ruin", "whisper", "mute", "ending", "warning"],
    "Mandela effect": ["remember", "wrong", "everyone", "logo", "timeline"],
    "Plot hole": ["logic", "forgot", "script", "weird", "unexplained"],
    Deepfake: ["face", "swap", "voice", "real", "uncanny"],
    "Inside joke": ["laugh", "context", "two", "confused", "secret"],
    Multiverse: ["branches", "variants", "infinite", "portal", "what if"],
    Ghosting: ["seen", "vanish", "silence", "read", "no reply"],
    FOMO: ["scroll", "missing", "invited", "anxious", "stories"],
    "Main character": ["spotlight", "dramatic", "soundtrack", "ego", "story"],
  },
};
const VAGUE = ["classic", "nice", "familiar", "everyone knows it", "popular"];
const impostor = {
  id: "impostor", title: "Impostor", n: [4, 5, 6, 7, 8], def: 5, time: "4 to 6 min", how: "Everyone gets the same word except one cat. Say one clue each, then vote for the faker.",
  cfg: () => ({ cat: "Any", word: "" }),
  choices: { cat: ["Any", ...Object.keys(THINGS)], word: "text" },
  setup: (c, n, plays) => pickRow("Category", ["Any", ...Object.keys(THINGS)], c.cat, "cat") + (plays ? "<p>You are playing too, so the word is picked for you and nobody knows it early.</p>" : "") + (plays ? "" : write("word", "Or write your own word", c.word)),
  see: (s) => `<div class="secret"><small>${esc(s.c)}</small><strong>${esc(s.w)}</strong><p>${s.names[s.bad]} is the impostor</p></div>`,
  skip(s) { if (s.ph === "clue") return impostor.act(s, impostor.turn(s), { say: "" }); if (s.ph === "guess") return impostor.act(s, s.bad, { guess: "" }); for (const p of impostor.who(s)) impostor.act(s, p, s.ph === "vote" ? { v: -1 } : {}); },
  init(n, o = impostor.cfg(), plays = false) {
    const own = plays ? "" : o.word.trim(), c = o.cat === "Any" ? pick(Object.keys(THINGS)) : o.cat, w = own || pick(Object.keys(THINGS[c])), others = Object.keys(THINGS[c]).filter((x) => x.toLowerCase() !== w.toLowerCase());
    return { n, c: own && o.cat === "Any" ? "The host's word" : c, w, bad: rnd(n), ph: "word", did: {}, first: rnd(n), k: 0, clue: {}, hints: shuffle(THINGS[c][w] ?? VAGUE), out: -1, left: 0, opts: shuffle([w, ...shuffle(others).slice(0, 3)]) };
  },
  turn: (s) => (s.first + s.k) % s.n,
  who: (s) => (s.ph === "clue" ? [impostor.turn(s)] : s.ph === "guess" ? [s.bad] : s.ph === "word" || s.ph === "vote" ? range(s.n).filter((p) => s.did[p] === undefined) : []),
  act(s, p, a) {
    if (!impostor.who(s).includes(p)) return;
    // Each step only takes its own tap: a double tap on the last button must not use up a clue, a vote or the last guess.
    if (s.ph === "clue") { if (a.say === undefined && a.q !== 1) return; s.clue[p] = a.say ?? ""; if (++s.k >= s.n * 2) { s.ph = "vote"; s.did = {}; } return; }
    if (s.ph === "guess") { if (a.guess === undefined) return; const ok = a.guess === s.w; s.ph = "end"; s.over = ok ? `${s.names[s.bad]} guessed "${s.w}" and steals the win!` : `The café wins! It was "${s.w}".`; s.winner = ok ? s.bad : undefined; return; }
    if (s.ph === "vote" && a.v === undefined) return;
    const v = a.v ?? -1;
    if (v !== -1 && !(Number.isInteger(v) && v >= 0 && v < s.n && v !== p)) return;
    s.did[p] = v;
    if (impostor.who(s).length) return;
    if (s.ph === "word") { s.ph = "clue"; s.did = {}; return; }
    s.out = top(Object.values(s.did));
    if (s.out === s.bad) s.ph = "guess"; else { s.ph = "end"; s.over = `${s.names[s.bad]} was the impostor and got away! The word was "${s.w}".`; s.winner = s.bad; }
  },
  bot(s, p) {
    if (s.ph === "word") return {};
    if (s.ph === "clue") return { say: p === s.bad ? pick(VAGUE) : s.hints[s.k % 5] };
    if (s.ph === "guess") return { guess: pick(s.opts) };
    const o = range(s.n).filter((q) => q !== p); return { v: p !== s.bad && Math.random() < 0.55 ? s.bad : pick(o) };
  },
  ranks: (s) => range(s.n).map((p) => ((s.winner === s.bad) === (p === s.bad) ? 1 : 2)),
  wall(s) {
    const c = crowd(s, range(s.n), (p) => (s.ph === "clue" && p === impostor.turn(s) ? "now" : s.ph === "end" && p === s.bad ? "now" : s.did[p] !== undefined ? "did" : ""), (p) => (s.clue[p] ? `"${esc(s.clue[p])}"` : s.clue[p] === "" ? "said it" : ""));
    const t = { word: ["Check the word on your phone", "One of you does not know the word"], clue: [`${s.names[impostor.turn(s)]}, say one clue`, `Category: ${esc(s.c)}. Round ${s.k < s.n ? 1 : 2} of 2`], vote: ["Who is faking it?", "Vote on your phone"], guess: [`Caught! ${s.names[s.bad]} was the impostor`, "One last chance: guess the word"], end: [esc(s.over ?? ""), ""] }[s.ph];
    return `<div class="party">${big(...t)}${c}</div>`;
  },
  phone(s, p) {
    const say = [s.c, p === s.bad ? "You are the impostor" : s.w, p === s.bad ? "Blend in. Guess the word from the clues." : "Give a clue that proves you know it, but not too obvious."].map(esc);
    const card = `<div class="secret"><small>${say[0]}</small><strong>${say[1]}</strong><p>${say[2]}</p></div>`;
    const hid = `<button class="peek" data-peek="1"><span class="shut">Show my word</span><span class="open"><small>${say[0]}</small><strong>${say[1]}</strong><em>${say[2]}</em></span></button>`; // the phone opens this by itself, for a moment
    if (s.ph === "guess" && p === s.bad) return `<p class="lbl">What was the word?</p><div class="opts">${s.opts.map((g) => btn({ guess: g }, esc(g))).join("")}</div>`;
    if (s.ph === "vote" && s.did[p] === undefined) return `<p class="lbl">Who is the impostor?</p>${people(s, range(s.n).filter((q) => q !== p), {}, (q) => (s.clue[q] ? `<small>${esc(s.clue[q])}</small>` : ""))}`;
    if (s.ph === "word" && s.did[p] === undefined) return card + btn({}, "Got it", "go");
    if (s.ph === "clue" && impostor.turn(s) === p) return `${hid}<p>Say one word out loud, then tap.</p>${btn({ q: 1 }, "I said my clue", "go")}`;
    return hid + wait(s.ph === "clue" ? `${s.names[impostor.turn(s)]} is giving a clue` : s.ph === "end" ? "" : "Waiting for the others");
  },
};

// ---------- Charades and Don't Say It share the same turns ----------
const SEEN_CARDS = new Map();
const cardKey = (c) => String(Array.isArray(c) ? c[0] : c).toLowerCase();
const markCard = (id, pack, c) => {
  if (!c) return;
  const k = `${id}:${pack}`;
  let u = SEEN_CARDS.get(k);
  if (!u) { u = new Set(); SEEN_CARDS.set(k, u); }
  u.add(cardKey(c));
};
function buildDeck(id, pack, own, deckMap) {
  const seen = new Set(), custom = [], rest = [];
  for (const c of shuffle(own)) { const k = cardKey(c); if (!seen.has(k)) { seen.add(k); custom.push(c); } }
  const pool = pack === "Any" ? Object.values(deckMap).flat() : (deckMap[pack] ?? []);
  for (const c of pool) { const k = cardKey(c); if (!seen.has(k)) { seen.add(k); rest.push(c); } }
  const histKey = `${id}:${pack}`;
  let used = SEEN_CARDS.get(histKey);
  if (!used) { used = new Set(); SEEN_CARDS.set(histKey, used); }
  const fresh = rest.filter((c) => !used.has(cardKey(c)));
  const stale = rest.filter((c) => used.has(cardKey(c)));
  if (!fresh.length) used.clear();
  return [...custom, ...shuffle(fresh), ...shuffle(stale)];
}
const TEAMS = ["Blue", "Yellow"];
const talk = (o) => {
  const g = {
    ...o, kind: "party", side: (s, p) => s.teams[p], actor: (s) => { const side = range(s.n).filter((p) => s.teams[p] === s.k % 2); return side[(s.k >> 1) % side.length]; }, // sides take turns, also when one has a cat more
    cfg: (n) => ({ pack: "Any", own: [], secs: 60, skips: 3, teams: range(n).map((p) => p % 2) }),
    choices: { pack: ["Any", ...Object.keys(o.deck)], secs: [30, 60, 90], skips: [0, 1, 3, 5] },
    /** Why the game cannot start yet, or nothing. */
    notReady: (c) => ([0, 1].some((q) => c.teams.filter((x) => x === q).length < 2) ? "Each team needs 2 or more cats." : ""),
    setupAct(c, a) {
      if (a.h === "team" && Number.isInteger(a.v) && a.v >= 0 && a.v < c.teams.length) c.teams[a.v] = 1 - c.teams[a.v];
      if (a.h === "mix") c.teams = shuffle(range(c.teams.length).map((p) => p % 2));
    },
    sides: (s, teams, note) => `<div class="teams">${[0, 1].map((q) => `<div class="p${q}"><b>${TEAMS[q]} team</b>${note(q)}</div>`).join("")}</div>`,
    wallSetup: (s) => `<div class="party">${big("The host is making the teams", "Find your cat")}${g.sides(s, s.cfg.teams, (q) => `<p class="names">${range(s.n).filter((p) => s.cfg.teams[p] === q).map((p) => `<span>${cat(p)}${s.names[p]}</span>`).join("")}</p>`)}</div>`,
    setup: (c, n, plays, names) => `<p class="lbl">Teams. Tap a cat to switch sides</p><div class="rost">${[0, 1].map((q) => `<div class="p${q}"><b>${TEAMS[q]}</b>${range(n).filter((p) => c.teams[p] === q).map((p) => btn({ h: "team", v: p }, `${cat(p)}${names[p]}`)).join("")}</div>`).join("")}</div>${btn({ h: "mix" }, "Shuffle the teams")}` + pickRow("Words", ["Any", ...Object.keys(o.deck)], c.pack, "pack") + pickRow("Seconds each", [30, 60, 90], c.secs, "secs") + pickRow("Skips for each team, whole game", [0, 1, 3, 5], c.skips, "skips") + write("own", o.buzz ? "Add a word: bed, sleep, soft, night" : "Add your own word", "", c.own.map((x) => [x].flat()[0])) + (o.buzz ? "<p>Write the word first, then the banned ones, with commas.</p>" : ""),
    see: (s) => `<p class="lbl">${s.ph === "go" ? `The word is "${esc([s.deck[s.at % s.deck.length]].flat()[0])}"` : `${s.names[g.actor(s)]} is next`}</p>${o.buzz && s.ph === "go" ? btn({ h: "buzz" }, "Buzz! They said it", "bad") : ""}${g.seePlaying(s)}`,
    seePlaying: (s) => `<div class="fix">${[0, 1].map((q) => `<div class="p${q}"><b>${q ? "Yellow" : "Blue"} ${s.sc[q]}</b>${btn({ h: "pts", q, v: -1 }, "−1")}${btn({ h: "pts", q, v: 1 }, "+1")}</div>`).join("")}</div>`,
    host(s, a) { if (a.h === "pts" && (a.q === 0 || a.q === 1) && Math.abs(a.v) === 1) s.sc[a.q] = Math.max(0, s.sc[a.q] + a.v); if (a.h === "buzz" && s.ph === "go" && !s.plays) g.act(s, range(s.n).find((p) => g.side(s, p) !== g.side(s, g.actor(s))), { buzz: 1 }); },
    skip: (s) => { if (s.ph === "ready") g.act(s, g.actor(s), {}); else s.left = 1; },
    init: (n, c = g.cfg(n)) => ({ n, k: 0, pack: c.pack, secs: c.secs, teams: [...c.teams], skips: [c.skips, c.skips], sc: [0, 0], ph: "ready", deck: buildDeck(o.id, c.pack, c.own, o.deck), at: 0, got: 0, left: 0, log: "" }),
    who: (s) => (s.ph === "end" ? [] : [g.actor(s)]),
    act(s, p, a) {
      if (s.over) return;
      const me = g.actor(s), tm = g.side(s, me);
      if (s.ph === "ready") { if (p === me) { s.ph = "go"; s.left = s.secs * 1e3; s.got = 0; s.log = ""; markCard(o.id, s.pack, s.deck[s.at % s.deck.length]); } return; }
      if (s.ph !== "go") return;
      const card = s.deck[s.at % s.deck.length], word = Array.isArray(card) ? card[0] : card;
      if (a.buzz && g.side(s, p) !== tm && o.buzz) { s.sc[1 - tm]++; s.log = `Buzzed on "${esc(word)}"`; }
      else if (p === me && a.ok) { s.sc[tm]++; s.got++; s.log = `Got "${esc(word)}"`; }
      else if (p === me && a.skip && s.skips[tm] > 0) s.skips[tm]--, s.log = `Skipped "${esc(word)}"`; else return;
      s.at++;
      markCard(o.id, s.pack, s.deck[s.at % s.deck.length]);
    },
    tick(s, dt) {
      if (s.left <= 0 || (s.left -= dt) > 0) return;
      if (s.ph === "go") { s.at++; s.ph = "rest"; s.left = 3500; return; }
      if (++s.k >= 2 * Math.max(...[0, 1].map((q) => s.teams.filter((x) => x === q).length))) { s.ph = "end"; s.over = s.sc[0] === s.sc[1] ? "It's a tie!" : `${s.sc[0] > s.sc[1] ? "Blue" : "Yellow"} team wins ${Math.max(...s.sc)} to ${Math.min(...s.sc)}!`; } else s.ph = "ready";
    },
    bot: (s) => (s.ph === "ready" ? {} : Math.random() < 0.75 || !s.skips[g.side(s, g.actor(s))] ? { ok: 1 } : { skip: 1 }), pace: (s) => (s.ph === "ready" ? 1800 : 3000 + rnd(5000)),
    ranks: (s) => range(s.n).map((p) => (s.sc[s.teams[p]] > s.sc[1 - s.teams[p]] ? 1 : 2)),
    wall(s) {
      const me = g.actor(s), t = s.ph === "end" ? [s.over] : s.ph === "ready" ? [`${s.names[me]} is next`, `${TEAMS[g.side(s, me)]} team, get ready to guess`] : s.ph === "rest" ? ["Time's up!", `${s.got} right this turn`] : [`${s.names[me]} ${o.verb}`, s.log || `${TEAMS[g.side(s, me)]} team, shout your guesses`];
      return `<div class="party">${big(...t)}${g.sides(s, s.teams, (q) => `<strong>${s.sc[q]}</strong>${range(s.n).filter((p) => g.side(s, p) === q).map((p) => cat(p)).join("")}<small>${s.skips[q]} skip${s.skips[q] === 1 ? "" : "s"} left</small>`)}</div>`;
    },
    phone(s, p) {
      const me = g.actor(s), c = s.deck[s.at % s.deck.length], mine = p === me;
      if (s.ph === "end") return wait(s.over);
      if (s.ph === "ready") return mine ? `${wait(o.brief)}${btn({}, "Start my turn", "go huge")}` : wait(`${s.names[me]} is about to start`);
      if (s.ph === "rest") return wait("Time's up!");
      const card = `<div class="secret"><small>${mine ? o.small : "Listen for these words"}</small><strong>${esc([c].flat()[0])}</strong>${Array.isArray(c) ? `<ul>${c.slice(1).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`;
      const left = s.skips[g.side(s, me)];
      if (mine) return `${card}<div class="row"><button ${act({ skip: 1 })} ${left ? "" : "disabled"}>${left ? `Skip (${left} left)` : "No skips left"}</button>${btn({ ok: 1 }, "They got it", "go")}</div>`;
      if (g.side(s, p) === g.side(s, me)) return wait("Your team is guessing. Shout it out!");
      return o.buzz ? `${card}${btn({ buzz: 1 }, "Buzz!", "bad huge")}` : wait("The other team is guessing. Stay quiet!");
    },
  };
  return g;
};
const charades = talk({ id: "charades", title: "Charades", n: [4, 5, 6, 7, 8], def: 4, time: "5 to 8 min", how: "Act out the word on your phone, no talking. Your team guesses as many as it can before time runs out.", deck: ACTS, verb: "is acting", brief: "Stand up where your team can see you. No talking!", small: "Act this out" });
const taboo = talk({ id: "taboo", title: "Don't Say It", n: [4, 5, 6, 7, 8], def: 4, time: "5 to 8 min", how: "Describe the word without the five banned ones. The other team buzzes if you slip.", deck: TABU, verb: "is describing", brief: "Describe each word. Don't say the banned ones!", small: "Describe this, but don't say", buzz: true });

// ---------- Dream Cards ---------- simple drawn scenes, mixed oddly on purpose
const K = 'stroke="#0d1b3d" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
const ART = {
  moon: `<path d="M20 -38a40 40 0 1 0 18 58a32 32 0 0 1 -18 -58z" fill="#fdc631" ${K}/>`,
  cup: `<path d="M-30 -20h56v26a28 24 0 0 1 -56 0z" fill="#fff" ${K}/><path d="M26 -12q18 0 16 14t-20 12" fill="none" ${K}/><ellipse cx="-2" cy="-20" rx="28" ry="7" fill="#eb5d1b" ${K}/>`,
  cat: `<path d="M-24 40q-6 -40 6 -48l-6 -26l16 10q8 -3 16 0l16 -10l-6 26q12 10 6 48z" fill="#f77293" ${K}/><path d="M-8 -10v4M8 -10v4M-4 2q4 4 8 0M22 34q22 0 16 -26" fill="none" ${K}/>`,
  fish: `<path d="M-34 0q24 -28 50 0l18 -16v32l-18 -16q-26 28 -50 0z" fill="#90bcf6" ${K}/><circle cx="-16" cy="-3" r="3" fill="#0d1b3d"/>`,
  door: `<path d="M-20 40v-70q20 -18 40 0v70z" fill="#eb5d1b" ${K}/><circle cx="10" cy="4" r="3.5" fill="#fdc631" ${K}/>`,
  ladder: `<path d="M-12 50v-100M12 50v-100M-12 -36h24M-12 -16h24M-12 4h24M-12 24h24" fill="none" ${K}/>`,
  umbrella: `<path d="M-40 0a40 36 0 0 1 80 0q-10 -9 -20 0q-10 -9 -20 0q-10 -9 -20 0q-10 -9 -20 0z" fill="#0055ff" ${K}/><path d="M0 -3v38q0 10 -11 8" fill="none" ${K}/>`,
  cloud: `<path d="M-34 16a16 16 0 0 1 4 -31a22 22 0 0 1 40 -4a18 18 0 0 1 20 35z" fill="#fff" ${K}/>`,
  key: `<circle cx="-20" cy="0" r="14" fill="#fdc631" ${K}/><circle cx="-20" cy="0" r="5" fill="#fff" ${K}/><path d="M-6 0h42v12M24 0v9" fill="none" ${K}/>`,
  balloon: `<path d="M0 24q-28 -20 -26 -40a26 26 0 0 1 52 0q2 20 -26 40z" fill="#f77293" ${K}/><path d="M0 24q8 14 0 28" fill="none" ${K}/>`,
  house: `<path d="M-28 34v-36l28 -26l28 26v36z" fill="#fff6d1" ${K}/><path d="M-36 4l36 -34l36 34M-8 34v-20h16v20" fill="#eb5d1b" ${K}/>`,
  boat: `<path d="M-40 10h80q-8 24 -22 24h-36q-14 0 -22 -24z" fill="#eb5d1b" ${K}/><path d="M0 10v-50l28 38h-28" fill="#fff" ${K}/>`,
  clock: `<circle r="30" fill="#fff" ${K}/><path d="M0 -18v18l12 8" fill="none" ${K}/>`,
  tree: `<path d="M-6 44v-34h12v34z" fill="#eb5d1b" ${K}/><path d="M0 14a26 26 0 0 1 -26 -30a28 28 0 0 1 52 0a26 26 0 0 1 -26 30z" fill="#7fd1ae" ${K}/>`,
  star: `<path d="M0 -20l6 13l14 2l-10 10l2 14l-12 -7l-12 7l2 -14l-10 -10l14 -2z" fill="#ffcc00" ${K}/>`,
  sea: `<path d="M-90 10q15 -14 30 0t30 0t30 0t30 0t30 0t30 0v80h-180z" fill="#4b85cd" ${K}/>`,
};
const SC = [ // background, [thing, x, y, size, turn]..., clue words
  ["#e8efff", [["sea", 60, 130, 1], ["cup", 60, 122, 1.3], ["cat", 60, 78, 0.8]], ["adrift", "morning voyage"]], ["#ffe6dc", [["moon", 62, 55, 1.2], ["ladder", 60, 125, 1], ["cat", 92, 140, 0.6]], ["ambition", "almost there"]],
  ["#fff3d6", [["door", 60, 110, 1.4], ["fish", 34, 40, 0.8], ["fish", 86, 56, 0.7]], ["strange visitors", "the other side"]], ["#ffd9e2", [["umbrella", 60, 60, 1.2], ["star", 26, 26, 0.7], ["star", 96, 30, 0.7], ["cat", 60, 128, 0.8]], ["wishes falling", "shelter"]],
  ["#d9f2e6", [["balloon", 60, 48, 1.1], ["house", 60, 128, 1]], ["moving day", "letting go"]], ["#e8efff", [["clock", 60, 60, 1.4], ["fish", 60, 130, 1.1]], ["out of time", "patience"]],
  ["#fff3d6", [["tree", 60, 100, 1.5], ["key", 34, 48, 0.6, 60], ["key", 88, 52, 0.6, 90], ["key", 60, 30, 0.6, 80]], ["choices", "answers grow slowly"]], ["#ffe6dc", [["sea", 60, 140, 1], ["boat", 60, 110, 1.1], ["moon", 88, 40, 0.7]], ["a long goodbye", "quiet night"]],
  ["#ffd9e2", [["cat", 60, 96, 1.9], ["house", 60, 150, 0.5], ["tree", 24, 152, 0.4]], ["too big", "feeling important"]], ["#d9f2e6", [["cloud", 60, 44, 1.2], ["ladder", 60, 118, 1.1], ["door", 60, 34, 0.4]], ["a way out", "daydream"]],
  ["#e8efff", [["cup", 60, 120, 1.5], ["moon", 58, 78, 0.7], ["star", 28, 40, 0.8]], ["insomnia", "one last sip"]], ["#fff3d6", [["cloud", 60, 50, 1.3], ["fish", 34, 100, 0.6, 90], ["fish", 62, 116, 0.6, 90], ["fish", 90, 98, 0.6, 90]], ["odd weather", "luck"]],
  ["#ffe6dc", [["key", 60, 70, 1.6, 45], ["cat", 60, 140, 0.6]], ["responsibility", "a secret"]], ["#ffd9e2", [["house", 60, 80, 1.3], ["sea", 60, 130, 1]], ["home sinks", "holding on"]],
  ["#d9f2e6", [["clock", 34, 40, 0.7], ["clock", 88, 62, 0.8], ["cat", 56, 124, 1.1]], ["always late", "pressure"]], ["#e8efff", [["umbrella", 60, 100, 1.4, 180], ["cat", 60, 74, 0.8]], ["brave idea", "upside down"]],
  ["#fff3d6", [["door", 28, 110, 0.9], ["door", 60, 110, 0.9], ["door", 92, 110, 0.9], ["star", 60, 34, 1]], ["decisions", "which one"]], ["#ffe6dc", [["balloon", 34, 50, 0.8], ["balloon", 86, 40, 0.8], ["fish", 60, 124, 1.3]], ["freedom", "floating"]],
  ["#ffd9e2", [["tree", 60, 104, 1.4], ["moon", 60, 48, 0.7]], ["caught", "old stories"]], ["#d9f2e6", [["boat", 60, 70, 1.1], ["cloud", 36, 116, 0.9], ["cloud", 88, 124, 0.9]], ["above it all", "journey"]],
  ["#e8efff", [["cat", 34, 112, 0.9], ["cat", 88, 112, 0.9], ["moon", 60, 42, 0.8]], ["old friends", "romance"]], ["#fff3d6", [["cup", 60, 66, 1], ["tree", 60, 128, 1]], ["harvest", "growth"]],
  ["#ffe6dc", [["star", 60, 60, 2.2], ["ladder", 60, 134, 0.7]], ["fame", "goal"]], ["#ffd9e2", [["clock", 60, 118, 1.2], ["umbrella", 60, 56, 1]], ["waiting", "protecting time"]],
  ["#d9f2e6", [["house", 60, 46, 0.8], ["cat", 60, 124, 1.3]], ["burden", "homesick"]], ["#e8efff", [["fish", 60, 60, 1.7], ["boat", 60, 136, 0.7]], ["the one that got away", "nightmare"]],
];
// Curated public memes, dreamy landscapes, abstract macro photos & CC0 art (served from /dream-cards/<slug>.jpg).
export const DREAM_PHOTOS = [
  ["meme-this-is-fine", ["everything is okay", "calm in chaos"]],
  ["meme-disaster-girl", ["not my fault", "sweet chaos"]],
  ["meme-distracted", ["temptation", "new obsession"]],
  ["meme-cat-table", ["innocent", "dinner drama"]],
  ["meme-waiting-skeleton", ["still waiting", "patience"]],
  ["meme-sad-pablo", ["lonely afternoon", "nothing to do"]],
  ["meme-balloon-grab", ["holding me back", "almost had it"]],
  ["meme-is-this-pigeon", ["totally confused", "wishful thinking"]],
  ["meme-bike-fall", ["self sabotage", "my own fault"]],
  ["meme-squidward-window", ["left out", "watching from inside"]],
  ["meme-buff-doge", ["then vs now", "built different"]],
  ["meme-absolute-cinema", ["masterpiece", "pure drama"]],
  ["meme-two-buttons", ["hard choice", "sweating"]],
  ["meme-handshake", ["truce", "common ground"]],
  ["meme-spongebob", ["sarcasm", "mocking"]],
  ["meme-expanding-brain", ["genius idea", "enlightened"]],
  ["meme-megamind", ["suspicious", "side eye"]],
  ["meme-always-has-been", ["plot twist", "the truth"]],
  ["dream-balloons", ["floating away", "morning magic"]],
  ["dream-nebula", ["stardust", "cosmic birth"]],
  ["dream-biolum", ["secret glow", "magic tide"]],
  ["abs-oil-water", ["floating worlds", "bubbles"]],
  ["abs-soap-bubble", ["fragile beauty", "rainbow shell"]],
  ["dream-aurora", ["northern lights", "electric sky"]],
  ["dream-jellyfish", ["drifting", "glowing deep"]],
  ["dream-milky-way", ["infinite", "midnight wish"]],
  ["dream-sakura", ["spring breeze", "fleeting"]],
  ["dream-lanterns", ["making a wish", "rising light"]],
  ["dream-misty-forest", ["hidden path", "quiet woods"]],
  ["dream-lavender", ["purple haze", "summer dusk"]],
  ["dream-pink-clouds", ["cotton candy sky", "daydreaming"]],
  ["dream-neon-rain", ["midnight city", "lost in neon"]],
  ["dream-lighthouse", ["guiding light", "standing alone"]],
  ["art-water-lilies", ["peaceful drift", "reflection"]],
  ["art-redon-dream", ["strange dream", "mystic vision"]],
  ["art-rousseau-jungle", ["wild dream", "hidden world"]],
  ["art-van-gogh-trees", ["swirling thoughts", "bright breeze"]],
  ["art-hiroshige-night", ["midnight walk", "quiet crossing"]],
  ["abs-fractal-1-2", ["electric web", "hypnotic"]],
  ["abs-spiral-stairs", ["going in circles", "vertigo"]],
  ["abs-bokeh-1", ["blurry memories", "city sparkle"]],
  ["dream-cloud-sea", ["above it all", "head in the clouds"]],
  ["dream-ferris", ["nostalgia", "spinning around"]],
  ["dream-pillars", ["creation", "cosmic towers"]],
  ["dream-saturn", ["ring of light", "far away"]],
  ["dream-earthrise", ["home from afar", "tiny blue dot"]],
  ["abs-aurora-iss", ["glowing ribbon", "planet dream"]],
  ["art-turner-burning", ["dramatic fire", "stormy glow"]],
  ["meme-gru-plan", ["backfire", "master plan"]],
  ["meme-left-exit", ["sharp turn", "detour"]],
  ["meme-monkey-puppet", ["looking away", "guilty"]],
  ["meme-spiderman-triple", ["blame game", "same person"]],
  ["meme-evil-kermit", ["inner voice", "bad influence"]],
  ["meme-three-dragons", ["odd one out", "not serious"]],
  ["meme-imagination", ["daydreaming", "rainbow magic"]],
  ["meme-charlie-conspiracy", ["red string", "deep theory"]],
  ["meme-bus-guys", ["two perspectives", "bright side"]],
  ["meme-harold", ["hiding the pain", "forced smile"]],
  ["meme-roll-safe", ["big brain", "loophole"]],
  ["meme-surprised-pikachu", ["shocked", "predictable"]],
  ["meme-domino-effect", ["chain reaction", "snowball"]],
  ["meme-scooby-mask", ["reveal", "all along"]],
  ["meme-undertaker", ["right behind you", "looming doom"]],
  ["meme-flex-tape", ["quick fix", "band-aid"]],
  ["meme-anime-terminator", ["hiding", "deadline coming"]],
  ["meme-seagull", ["deep breath", "singing loud"]],
  ["meme-train-bus", ["reality check", "unstoppable"]],
  ["meme-pool-drowning", ["forgotten", "favouritism"]],
  ["meme-grim-door", ["you are next", "knocking"]],
  ["meme-laughing-leo", ["cheers", "smug"]],
  ["meme-uno-25", ["stubborn", "refusing"]],
  ["meme-they-dont-know", ["wallflower", "quiet pride"]],
  ["meme-batman-slap", ["stop talking", "interrupted"]],
  ["dream-jupiter-swirl", ["stormy swirls", "giant marble"]],
  ["dream-solar-eclipse", ["ring of fire", "shadow dance"]],
  ["dream-astronaut-float", ["adrift", "weightless"]],
  ["dream-whirlpool-galaxy", ["spiral dream", "star whirlpool"]],
  ["dream-carina-cliffs", ["golden cliffs", "starlit peaks"]],
  ["dream-mars-sunset", ["alien dusk", "far horizon"]],
  ["dream-crab-nebula", ["explosion", "electric web"]],
  ["dream-full-moon", ["silver glow", "night watch"]],
  ["dream-butterfly-nebula", ["cosmic wings", "rebirth"]],
  ["dream-sombrero-galaxy", ["floating hat", "horizon of light"]],
  ["dream-earth-night", ["glowing web", "never sleeps"]],
  ["dream-pluto-heart", ["cold heart", "far away"]],
  ["dream-hurricane-eye", ["calm in the storm", "spiral"]],
  ["dream-volcano-space", ["awakening", "smoke signal"]],
  ["art-gauguin-island", ["island dream", "vivid tropics"]],
  ["art-monet-garden", ["soft bloom", "afternoon stroll"]],
  ["art-degas-dance", ["graceful spin", "backstage"]],
  ["art-van-gogh-portrait", ["quiet gaze", "painted soul"]],
  ["art-monet-sea", ["drifting tide", "pastel horizon"]],
  ["art-renoir-bloom", ["warm afternoon", "soft bloom"]],
  ["art-homer-ocean", ["crashing wave", "solitude"]],
  ["art-redon-flowers", ["mystic glow", "quiet wonder"]],
  ["art-misty-scroll", ["above the fog", "ancient mountain"]],
  // Free to use (CC0 or public domain). Where each one came from: docs/dream-cards-credits.md
  ["free-volcano-night", ["anger", "it was building up"]],
  ["free-window-view", ["wish I was there", "a slow morning"]],
  ["free-symbolic-head", ["deep in thought", "old soul"]],
  ["free-night-cafe", ["one more round", "a messy table"]],
  ["free-storm-dragon", ["it came from the clouds", "bad mood"]],
  ["free-tiger-family", ["strict parent", "family photo"]],
  ["free-jungle-fight", ["hidden trouble", "too many plants"]],
  ["free-thin-waterfall", ["far to climb", "quiet"]],
  ["free-ensor-garden", ["overgrown", "a lazy Sunday"]],
  ["free-under-the-trees", ["small talk", "waiting for someone"]],
  ["free-cat-in-box", ["my new house", "caught"]],
  ["free-garden-cat", ["the landlord", "judging you"]],
  ["free-owl-flight", ["too fast to see", "silent"]],
  ["free-snow-foxes", ["what did you find", "teamwork"]],
  ["free-arctic-fox", ["blending in", "cold stare"]],
  ["free-pink-octopus", ["awkward", "surprise guest"]],
  ["free-tentacles", ["too many hands", "grabby"]],
  ["free-octopus-print", ["multitasking", "tangled"]],
  ["free-duck-on-rock", ["small but proud", "king of the hill"]],
  ["free-goats-in-tree", ["how did you get there", "bad idea"]],
  ["free-lighthouse-storm", ["standing strong", "rough night"]],
  ["free-gathering-storm", ["something is coming", "go home now"]],
  ["free-rainy-umbrella", ["staying in", "looking up"]],
  ["free-library-head", ["someone is watching", "please be quiet"]],
  ["free-rover-selfie", ["lonely selfie", "new profile picture"]],
  ["free-rover-fisheye", ["dizzy", "big nose"]],
  ["free-dust-devil", ["just passing through", "a ghost"]],
  ["free-red-dunes", ["thirsty", "ripples"]],
  ["free-sea-ice", ["cracks", "a map of nowhere"]],
  ["free-ice-swirl", ["frozen in time", "cold drink"]],
  ["free-earth-streaks", ["so fast", "late for work"]],
  ["free-lift-off", ["here we go", "no turning back"]],
  ["free-moon-flag", ["I was here", "claimed"]],
  ["free-moon-lander", ["home away from home", "tin foil"]],
  ["free-saturn-rings", ["so close", "thin line"]],
  ["free-sunset-launchpad", ["the night before", "big plans"]],
  ["free-wind-machine", ["too hot", "a giant fan"]],
  ["free-fan-wall", ["loud", "blown away"]],
  ["free-space-monkey", ["not my idea", "brave"]],
  ["free-three-parachutes", ["soft landing", "together"]],
  ["free-lone-parachute", ["let go", "drifting down"]],
  ["free-gold-suit", ["the heist", "underwater disco"]],
  ["free-reef-from-above", ["broken pieces", "green puzzle"]],
  ["free-scattered-reefs", ["breadcrumbs", "far apart"]],
  ["free-blue-lagoon", ["secret pool", "an eye"]],
];
const DECK_SIZE = SC.length + DREAM_PHOTOS.length;
// Keep Scrambled's original IDs stable. Reuse its memes in the dedicated pack.
const watercolors = [
  ["dreamy-01", ["night fishing", "wishes"]],
  ["dreamy-02", ["warm nap", "orbit"]],
  ["dreamy-03", ["weightless", "last seed"]],
  ["dreamy-04", ["tea weather", "clouds"]],
  ["dreamy-05", ["reflection", "moonlight"]],
  ["dreamy-06", ["rowing", "ripe"]],
  ["dreamy-07", ["neighbors", "nest"]],
  ["dreamy-08", ["high tide", "open window"]],
  ["dreamy-09", ["late shift", "lantern"]],
  ["dreamy-10", ["overflow", "tea time"]],
  ["dreamy-11", ["traveling shop", "deep blue"]],
  ["dreamy-12", ["next chapter", "doorway"]],
  ["dreamy-13", ["petal beacon", "safe harbor"]],
  ["dreamy-14", ["rain shelter", "moving house"]],
  ["dreamy-15", ["noon", "bloom"]],
  ["dreamy-16", ["collecting wishes", "drift"]],
  ["dreamy-17", ["seasons", "quiet hall"]],
  ["dreamy-18", ["midnight snack", "half full"]],
  ["dreamy-19", ["tug of war", "fluffy"]],
  ["dreamy-20", ["autumn", "tail"]],
  ["dreamy-21", ["hot bath", "morning mist"]],
  ["dreamy-22", ["small lake", "footsteps"]],
  ["dreamy-23", ["guardian", "winter sleep"]],
  ["dreamy-24", ["hanging stars", "reach"]],
  ["dreamy-25", ["sky swimmer", "meadow"]],
  ["dreamy-26", ["crescent", "antlers"]],
  ["dreamy-27", ["last leaf", "delivery"]],
  ["dreamy-28", ["paper pilot", "summit"]],
  ["dreamy-29", ["message", "adrift"]],
  ["dreamy-30", ["shoreline", "other side"]],
  ["dreamy-31", ["gentle rain", "sway"]],
  ["dreamy-32", ["winding road", "tied up"]],
  ["dreamy-33", ["city pond", "circling"]],
  ["dreamy-34", ["slow light", "home"]],
  ["dreamy-35", ["night swing", "still water"]],
  ["dreamy-36", ["looking in", "tiny island"]],
  ["dreamy-37", ["unlock dawn", "first light"]],
  ["dreamy-38", ["sleeping sky", "blanket"]],
  ["dreamy-39", ["chasing shadows", "friend"]],
  ["dreamy-40", ["marshmallow", "comfort"]],
  ["dreamy-41", ["lullaby", "nest"]],
  ["dreamy-42", ["rain boat", "tiny pond"]],
  ["dreamy-43", ["under petals", "village"]],
  ["dreamy-44", ["wind", "blue ribbon"]],
  ["dreamy-45", ["paper fleet", "high waves"]],
  ["dreamy-46", ["empty seat", "stargazing"]],
  ["dreamy-47", ["old roots", "escape"]],
  ["dreamy-48", ["citrus", "sunrise"]],
  ["dreamy-49", ["small flame", "new wings"]],
  ["dreamy-50", ["soft landing", "drizzle"]],
  ["dreamy-51", ["last ride", "sunset"]],
  ["dreamy-52", ["dew drop", "tiny home"]],
  ["dreamy-53", ["open letter", "freedom"]],
  ["dreamy-54", ["storm in a glass", "courage"]],
  ["dreamy-55", ["curled up", "moon bed"]],
  ["dreamy-56", ["spiral", "steps"]],
  ["dreamy-57", ["quiet music", "blue bells"]],
  ["dreamy-58", ["thin ice", "reflection"]],
  ["dreamy-59", ["slow orbit", "roots"]],
  ["dreamy-60", ["meeting halfway", "two seasons"]],
  ["dreamy-61", ["pocket cloud", "peek"]],
  ["dreamy-62", ["light luggage", "lift"]],
  ["dreamy-63", ["night watch", "reading light"]],
  ["dreamy-64", ["tea crossing", "bridge"]],
  ["dreamy-65", ["string of pearls", "tide"]],
  ["dreamy-66", ["old guest", "tea break"]],
  ["dreamy-67", ["climbing", "sweet hideout"]],
  ["dreamy-68", ["rainy evening", "floating home"]],
  ["dreamy-69", ["butterfly sails", "breeze"]],
  ["dreamy-70", ["trail of light", "raincoat"]],
  ["dreamy-71", ["first sip", "sunshine"]],
  ["dreamy-72", ["round and round", "old song"]],
  ["dreamy-73", ["star fishing", "paper boat"]],
  ["dreamy-74", ["last light", "tea break"]],
  ["dreamy-75", ["waiting", "secret door"]],
  ["dreamy-76", ["floating lantern", "dusk"]],
  ["dreamy-77", ["new growth", "cold feet"]],
  ["dreamy-78", ["moving day", "kite"]],
  ["dreamy-79", ["galaxy", "cozy"]],
  ["dreamy-80", ["following the flock", "soft sky"]],
  ["dreamy-81", ["rainbow", "playtime"]],
  ["dreamy-82", ["pond", "quiet company"]],
];
const extraMemes = [
  ["meme-aag", ["wild theory", "visitors"]],
  ["meme-bernie", ["asking again", "favor"]],
  ["meme-blb", ["bad timing", "unlucky"]],
  ["meme-boardroom", ["bright idea", "meeting"]],
  ["meme-bongo", ["drumroll", "rhythm"]],
  ["meme-both", ["both", "why choose"]],
  ["meme-change-my-mind", ["debate", "convince me"]],
  ["meme-cheers", ["toast", "celebrate"]],
  ["meme-disappointed", ["high hopes", "letdown"]],
  ["meme-doge", ["wow", "side eye"]],
  ["meme-drake", ["upgrade", "preferences"]],
  ["meme-ermg", ["too excited", "reading"]],
  ["meme-fwp", ["tiny problem", "tears"]],
  ["meme-grandma", ["zoom in", "confusion"]],
  ["meme-grumpycat", ["bad mood", "monday"]],
  ["meme-headaches", ["stress", "pressure"]],
  ["meme-hipster", ["before it was cool", "underground"]],
  ["meme-icanhas", ["snack please", "hungry"]],
  ["meme-khaby-lame", ["simple solution", "obvious"]],
  ["meme-kombucha", ["second thoughts", "taste test"]],
  ["meme-ll", ["suspicion", "watching"]],
  ["meme-mini-keanu", ["small talk", "awkward"]],
  ["meme-noidea", ["first day", "improvising"]],
  ["meme-oag", ["too close", "obsessed"]],
  ["meme-oprah", ["everyone wins", "generous"]],
  ["meme-panik", ["false alarm", "panic"]],
  ["meme-pawn-shop", ["bargain", "final offer"]],
  ["meme-persian", ["explain", "what now"]],
  ["meme-red-button", ["temptation", "push"]],
  ["meme-saltbae", ["finishing touch", "seasoning"]],
  ["meme-sarcasticbear", ["slow clap", "impressed"]],
  ["meme-scc", ["sudden clarity", "concert"]],
  ["meme-shaq", ["wake up", "surprise"]],
  ["meme-snek", ["tiny threat", "hiss"]],
  ["meme-stonks", ["profit", "going up"]],
  ["meme-success", ["small victory", "nailed it"]],
  ["meme-thinking", ["awake at night", "doubt"]],
  ["meme-trade-offer", ["deal", "exchange"]],
  ["meme-two-paths", ["crossroads", "choice"]],
  ["meme-where-monkey", ["lost", "searching"]],
  ["meme-yodawg", ["one more", "inside another"]],
];
const photos = [...DREAM_PHOTOS, ...watercolors, ...extraMemes];
const photoAt = (i) => photos[i - SC.length] ?? null;
const packs = {
  Scrambled: range(DECK_SIZE),
  Dreamy: watercolors.map((_, i) => DECK_SIZE + i),
  Meme: photos.flatMap(([name], i) => name.startsWith("meme-") ? [SC.length + i] : []),
};
const packChoices = Object.entries(packs).map(([name, ids]) => [name, name + " · " + ids.length]);
/** Cards the host drew: strokes of [colour, width, x, y, x, y, ...], kept as numbers so they are small to send. */
const DRAWN = new Map();
const DRAWN_MAX = 200;
let drawnId = 1000;
/** Strokes come from a phone: keep only numbers in range, and a sensible amount of them. */
export function addDrawing(raw) {
  if (!Array.isArray(raw)) return null;
  const strokes = raw.slice(0, 80).filter((l) => Array.isArray(l) && l.length >= 4 && l.length <= 402 && l.length % 2 === 0 && l.every((x) => Number.isFinite(x) && x >= -20 && x <= 200) && Number.isInteger(l[0]));
  if (!strokes.length || strokes.reduce((n, l) => n + l.length, 0) > POINTS_MAX * 2 + 400) return null;
  DRAWN.set(++drawnId, strokes);
  if (DRAWN.size > DRAWN_MAX) DRAWN.delete(DRAWN.keys().next().value);
  return drawnId;
}
export const dreamCard = (i) =>
  DRAWN.has(i)
    ? `<svg viewBox="0 0 120 170" role="img" aria-label="A card the host drew"><rect width="120" height="170" fill="#fff"/>${DRAWN.get(i).map(strokePath).join("")}</svg>`
    : photoAt(i)
      ? `<img class="card-img" src="/dream-cards/${photoAt(i)[0]}.jpg" alt="Dream card">`
      : SC[i]
        ? `<svg viewBox="0 0 120 170" role="img" aria-label="Dream card"><rect width="120" height="170" fill="${SC[i][0]}"/>${SC[i][1].map(([k, x, y, z, r = 0]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${z})">${ART[k]}</g>`).join("")}</svg>`
        : '<svg viewBox="0 0 120 170" role="img" aria-label="Blank card"><rect width="120" height="170" fill="#fff"/></svg>';
const dream = {
  id: "dream", title: "Dream Cards", n: [4, 5, 6, 7, 8], def: 4, time: "10 to 15 min", how: "The storyteller gives a clue for a strange picture. Everyone plays a card that fits, then votes for the real one.",
  cfg: () => ({ category: "Scrambled", theme: "Anything", goal: 30, art: [] }),
  choices: { category: Object.keys(packs), theme: "text", goal: [20, 30] },
  seePlaying: (s) => dream.see(s),
  setup: (c) => pickRow("Picture deck", packChoices, c.category, "category")
    + pickRow("Points to win", [20, 30], c.goal, "goal")
    + pickRow("Concept for the clues", THEMES, c.theme, "theme")
    + write("theme", "Or write a concept", THEMES.includes(c.theme) ? "" : c.theme)
    + (c.category === "Scrambled" ? pad + (c.art.length ? `<div class="hand mini">${c.art.map((i) => `<span>${dreamCard(i)}</span>`).join("")}</div>` : "")
      : `<div class="hand mini">${packs[c.category].slice(0, 3).map(i => `<span>${dreamCard(i)}</span>`).join("")}</div>`),
  see: (s) => `<p class="lbl">${s.category} · Concept: ${esc(s.theme)}</p>${s.ph === "tell" ? write("theme", "Change the concept", "") : ""}`
    + (s.category === "Scrambled" ? `<p>Draw a card. It's dealt next round.</p>${pad}` : ""),
  host(s, a) { if (a.h === "theme" && String(a.v).trim()) s.theme = String(a.v).trim().slice(0, 30); if (a.h === "drawn") s.deck.unshift(a.v); },
  skip(s) { if (s.ph === "show") { s.left = 1; return; } for (const p of dream.who(s)) dream.act(s, p, dream.bot(s, p)); },
  init(n, c = dream.cfg()) {
    const category = c.category ?? "Scrambled";
    const art = category === "Scrambled" ? c.art : [];
    const pool = packs[category];
    const all = [...art, ...shuffle([...pool]).slice(0, pool.length - art.length)];
    // Deal host drawings in the first hands.
    const d = [...shuffle(all.slice(0, n * 4)), ...all.slice(n * 4)];
    return { n, category, theme: c.theme, goal: c.goal, teller: 0, ph: "tell", hand: range(n).map((p) => d.slice(p * 4, p * 4 + 4)), deck: d.slice(n * 4), clue: "", play: {}, row: [], vote: {}, sc: Array(n).fill(0), gain: [], left: 0, sel: Array(n).fill(null) }; },
  who: (s) => (s.ph === "tell" ? [s.teller] : range(s.n).filter((p) => p !== s.teller && (s.ph === "give" ? s.play[p] === undefined : s.ph === "vote" && s.vote[p] === undefined))),
  act(s, p, a) {
    if (!dream.who(s).includes(p)) return;
    if (a.pick !== undefined) { s.sel[p] = a.pick; return; }
    if (s.ph === "vote") { if (s.play[p] === a.c || !s.row.includes(a.c)) return; s.vote[p] = a.c; if (!dream.who(s).length) dream.count(s); return; }
    const c = a.c ?? s.sel[p]; if (!s.hand[p].includes(c)) return;
    if (s.ph === "tell") { const t = String(a.text ?? "").trim().slice(0, 40); if (!t) return; s.clue = t; }
    s.play[p] = c; s.hand[p] = s.hand[p].filter((x) => x !== c); s.sel[p] = null;
    if (s.ph === "tell") s.ph = "give"; else if (!dream.who(s).length) {
      const extra = [];
      while (Object.values(s.play).length + extra.length < 4 && s.deck.length) extra.push(s.deck.shift());
      s.row = shuffle([...Object.values(s.play), ...extra]);
      s.ph = "vote";
    }
  },
  count(s) {
    const g = Array(s.n).fill(0), real = s.play[s.teller], v = Object.entries(s.vote).map(([p, c]) => [Number(p), c]), ok = v.filter(([, c]) => c === real);
    if (!ok.length || ok.length === v.length) v.forEach(([p]) => { g[p] += 2; });
    else { g[s.teller] += 3; ok.forEach(([p]) => { g[p] += 3; }); }
    v.forEach(([, c]) => { const o = range(s.n).find((q) => s.play[q] === c); if (o !== undefined && o !== s.teller) g[o]++; });
    s.gain = g; g.forEach((x, p) => { s.sc[p] += x; }); s.ph = "show"; s.left = 7000;
  },
  tick(s, dt) {
    if (s.ph !== "show" || s.over || (s.left -= dt) > 0) return;
    const m = Math.max(...s.sc); if (m >= s.goal) { const w = range(s.n).filter((p) => s.sc[p] === m); s.over = `${w.map((p) => s.names[p]).join(" and ")} win${w.length > 1 ? "" : "s"} with ${m} points!`; if (w.length === 1) s.winner = w[0]; return; }
    s.deck.push(...shuffle(s.row)); s.hand.forEach((h) => h.push(s.deck.shift())); Object.assign(s, { teller: (s.teller + 1) % s.n, ph: "tell", clue: "", play: {}, row: [], vote: {}, sel: Array(s.n).fill(null) });
  },
  bot(s, p) { if (s.ph === "vote") return { c: Math.random() < 0.4 ? s.play[s.teller] : pick(s.row.filter((c) => c !== s.play[p])) }; const c = pick(s.hand[p]); return s.ph === "tell" ? { c, text: pick(photoAt(c)?.[1] ?? SC[c]?.[2] ?? ["one of a kind", "a surprise"]) } : { c }; },
  pace: () => 1500 + rnd(1500),
  ranks: (s) => s.sc.map((x) => 1 + new Set(s.sc.filter((y) => y > x)).size),
  wall(s) {
    const t = { tell: [`${s.names[s.teller]} is thinking of a clue`, s.theme === "Anything" ? "A word, a line, a song. Anything goes" : `Tonight's concept: ${esc(s.theme)}`], give: [`"${esc(s.clue)}"`, "Play a card from your phone that fits"], vote: [`"${esc(s.clue)}"`, `Which one is ${s.names[s.teller]}'s card? Vote on your phone`], show: [s.over ?? `"${esc(s.clue)}"`, s.over ? "" : `${s.names[s.teller]}'s card is marked. First to ${s.goal} points wins`] }[s.ph];
    const own = (c) => range(s.n).find((p) => s.play[p] === c);
    const cards = s.row.length ? `<div class="cards">${s.row.map((c, i) => { const o = own(c); return `<figure class="${s.ph === "show" && c === s.play[s.teller] ? "real" : ""}">${dreamCard(c)}<figcaption>${s.ph === "show" ? `${o === undefined ? "Deck" : `${s.names[o]}'s`}<s>${Object.entries(s.vote).filter(([, v]) => v === c).map(([p]) => cat(p)).join("")}</s>` : i + 1}</figcaption></figure>`; }).join("")}</div>` : `<div class="cards">${range(s.n).map((p) => `<figure class="${s.play[p] === undefined ? "empty" : "back"}"></figure>`).join("")}</div>`;
    return `<div class="party">${big(...t)}<p class="lbl">${s.category}</p>${cards}${crowd(s, range(s.n), (p) => (p === s.teller ? "now" : ""), (p) => `${s.sc[p]}${s.ph === "show" && s.gain[p] ? ` (+${s.gain[p]})` : ""}`)}</div>`;
  },
  phone(s, p) {
    const hand = (live) => `<div class="hand">${s.hand[p].map((c) => (live ? `<button class="${s.sel[p] === c ? "sel" : ""}" ${act({ pick: c })}>${dreamCard(c)}</button>` : `<span>${dreamCard(c)}</span>`)).join("")}</div>`;
    if (s.ph === "tell" && p === s.teller) return `<p class="lbl">Pick a card and give a clue${s.theme === "Anything" ? "" : ` about ${esc(s.theme)}`}</p>${hand(true)}<form data-form="1"><input name="text" maxlength="40" placeholder="Your clue" aria-label="Your clue" autocomplete="off"><button class="go" ${s.sel[p] === null ? "disabled" : ""}>Send</button></form>`;
    if (s.ph === "give" && p !== s.teller && s.play[p] === undefined) return `<p class="lbl">Which card fits "${esc(s.clue)}"?</p>${hand(true)}<button class="go" ${act({})} ${s.sel[p] === null ? "disabled" : ""}>Play this card</button>`;
    if (s.ph === "vote" && p !== s.teller && s.vote[p] === undefined) return `<p class="lbl">Which is ${s.names[s.teller]}'s card?</p><div class="hand">${s.row.map((c) => (c === s.play[p] ? `<span class="own">${dreamCard(c)}<small>Yours</small></span>` : `<button ${act({ c })}>${dreamCard(c)}</button>`)).join("")}</div>`;
    return wait(s.ph === "show" ? `You got ${s.gain[p]} points` : s.ph === "tell" ? `${s.names[s.teller]} is choosing a card` : "Waiting for the others") + (s.ph === "show" ? "" : hand(false));
  },
};
const PHASES_WITH_CLOCK = ["go", "talk", "night", "vote"];
const OWN_MAX = 30, ART_MAX = 12;
/** A host's choice, or undefined when it is not one of the offered ones. */
const chosen = (rule, v) => (Array.isArray(rule) ? rule.find((x) => x === v) : rule === "text" && typeof v === "string" ? v.slice(0, 40) : undefined);

/**
 * Every party game has one host, seat "H", who runs it from their own phone. The host may also hold a player's seat
 * (plays): then their controls never show a secret, because they would spoil the game for themselves.
 */
const hosted = (g) => {
  const idle = (s) => s.setup || s.paused;
  const begin = (s) => Object.assign(s, { setup: false }, g.init(s.n, s.cfg, s.plays));
  return {
    ...g, kind: "party", hosted: true,
    init: (n, plays = false) => ({ n, plays, setup: true, cfg: g.cfg(n) }),
    who: (s) => (idle(s) ? [] : g.who(s)), tick: (s, dt) => { if (!idle(s)) g.tick?.(s, dt); },
    act(s, p, a) {
      if (p !== "H") { if (!idle(s)) g.act(s, p, a); return; }
      const v = typeof a.v === "string" ? a.v.trim() : a.v;
      if (a.h === "drawn") {
        if (g.id !== "dream" || s.cfg.category !== "Scrambled" || (s.setup && s.cfg.art.length >= ART_MAX)) return;
        const id = addDrawing(v); if (id === null) return;
        if (s.setup) s.cfg.art.push(id); else g.host(s, { h: "drawn", v: id });
        return;
      }
      if (s.setup) {
        if (a.h === "begin") { if (!g.notReady?.(s.cfg)) begin(s); }
        else if (["team", "mix"].includes(a.h)) g.setupAct?.(s.cfg, a);
        else if (a.h === "flip") { if (Object.hasOwn(s.cfg, v) && typeof s.cfg[v] === "boolean") s.cfg[v] = !s.cfg[v]; }
        else if (a.h === "own") {
          if (!Array.isArray(s.cfg.own) || typeof v !== "string" || !v || s.cfg.own.length >= OWN_MAX) return;
          const w = g.id === "taboo" ? v.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 6) : v; if (w.length) s.cfg.own.unshift(w);
        } else if (Object.hasOwn(g.choices, a.h)) { const pickd = chosen(g.choices[a.h], v); if (pickd !== undefined) s.cfg[a.h] = pickd; }
        return;
      }
      if (a.h === "again") { const { n, cfg, plays, names, boss } = s; for (const k of Object.keys(s)) delete s[k]; Object.assign(s, { n, cfg, plays, names, boss, setup: true }); }
      else if (s.over) return;
      else if (a.h === "pause") s.paused = !s.paused;
      else if (a.h === "more") { if (s.left > 0 && s.left < 600e3) s.left += 30e3; }
      else if (a.h === "skip") { s.paused = false; g.skip(s); }
      else g.host?.(s, a);
    },
    wall: (s) => (s.setup ? g.wallSetup?.(s) ?? `<div class="party">${big("The host is setting up", "Keep your phone in your hand")}${crowd(s, range(s.n))}</div>` : `${g.wall(s)}${s.paused ? '<div class="over"><b>Paused by the host</b></div>' : ""}`),
    phone: (s, p) => (s.setup ? wait("The host is setting up the game") : s.paused ? wait("Paused by the host") : g.phone(s, p)),
    hostPhone(s) {
      if (s.setup) { const no = g.notReady?.(s.cfg); return `${g.setup(s.cfg, s.n, s.plays, s.names)}${no ? `<p>${no}</p>` : ""}<button class="go huge" ${act({ h: "begin" })} ${no ? "disabled" : ""}>Start the game</button>`; }
      if (s.over) return `${s.plays ? "" : wait(esc(s.over))}${btn({ h: "again" }, "Play again", "go huge")}`;
      return `${s.plays ? g.seePlaying?.(s) ?? "" : g.see(s)}<div class="ctl">${btn({ h: "pause" }, s.paused ? "Resume" : "Pause")}${btn({ h: "skip" }, "Next step")}${s.left > 0 && PHASES_WITH_CLOCK.includes(s.ph) ? btn({ h: "more" }, "Add 30s") : ""}${btn({ h: "again" }, "Change setup")}</div>`;
    },
  };
};
export const PARTY_GAMES = [wolf, impostor, charades, taboo, dream].map(hosted);
