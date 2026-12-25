// The party games. Only the wall runs these: wall(s) is what everyone sees and must never hold a secret, phone(s, p) is one
// player's own screen, and hostPhone(s) is the host's.
import { rnd, pick, shuffle, range, act, cat } from "./board-games.mjs";
import { POINTS_MAX, strokePath } from "./strokes.mjs";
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
    const t = { role: ["Look at your phone", "Keep your role secret"], night: [TALES[s.tale].night, "Everyone, look at your phone and choose"], talk: [`Day ${s.day}`, `${s.msg} Who is the ${TALES[s.tale].wolf.toLowerCase()}?`], vote: ["Vote now", "Choose on your phone"], out: ["The café has voted", s.msg], end: [s.over, s.msg] }[s.ph];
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
  setup: (c, n, plays) => pickRow("Category", ["Any", ...Object.keys(THINGS)], c.cat, "cat") + (plays ? "<p>You are playing too, so the wall picks the word and nobody knows it early.</p>" : "") + (plays ? "" : write("word", "Or write your own word", c.word)),
  see: (s) => `<div class="secret"><small>${esc(s.c)}</small><strong>${esc(s.w)}</strong><p>${s.names[s.bad]} is the impostor</p></div>`,
  skip(s) { if (s.ph === "clue") return impostor.act(s, impostor.turn(s), { say: "" }); if (s.ph === "guess") return impostor.act(s, s.bad, {}); for (const p of impostor.who(s)) impostor.act(s, p, {}); },
  init(n, o = impostor.cfg(), plays = false) {
    const own = plays ? "" : o.word.trim(), c = o.cat === "Any" ? pick(Object.keys(THINGS)) : o.cat, w = own || pick(Object.keys(THINGS[c])), others = Object.keys(THINGS[c]).filter((x) => x.toLowerCase() !== w.toLowerCase());
    return { n, c: own && o.cat === "Any" ? "The host's word" : c, w, bad: rnd(n), ph: "word", did: {}, first: rnd(n), k: 0, clue: {}, hints: shuffle(THINGS[c][w] ?? VAGUE), out: -1, left: 0, opts: shuffle([w, ...shuffle(others).slice(0, 3)]) };
  },
  turn: (s) => (s.first + s.k) % s.n,
  who: (s) => (s.ph === "clue" ? [impostor.turn(s)] : s.ph === "guess" ? [s.bad] : s.ph === "word" || s.ph === "vote" ? range(s.n).filter((p) => s.did[p] === undefined) : []),
  act(s, p, a) {
    if (!impostor.who(s).includes(p)) return;
    if (s.ph === "clue") { s.clue[p] = a.say ?? ""; if (++s.k >= s.n * 2) { s.ph = "vote"; s.did = {}; } return; }
    if (s.ph === "guess") { const ok = a.guess === s.w; s.ph = "end"; s.over = ok ? `${s.names[s.bad]} guessed "${s.w}" and steals the win!` : `The café wins! It was "${s.w}".`; s.winner = ok ? s.bad : undefined; return; }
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
    const t = { word: ["Look at your phone", "One of you does not know the word"], clue: [`${s.names[impostor.turn(s)]}, say one clue`, `Category: ${esc(s.c)}. Round ${s.k < s.n ? 1 : 2} of 2`], vote: ["Who is faking it?", "Vote on your phone"], guess: [`Caught! ${s.names[s.bad]} was the impostor`, "One last chance: guess the word"], end: [esc(s.over ?? ""), ""] }[s.ph];
    return `<div class="party">${big(...t)}${c}</div>`;
  },
  phone(s, p) {
    const card = `<div class="secret"><small>${esc(s.c)}</small><strong>${p === s.bad ? "You are the impostor" : esc(s.w)}</strong><p>${p === s.bad ? "Blend in. Guess the word from the clues." : "Give a clue that proves you know it, but not too obvious."}</p></div>`;
    if (s.ph === "guess" && p === s.bad) return `<p class="lbl">What was the word?</p><div class="opts">${s.opts.map((g) => btn({ guess: g }, esc(g))).join("")}</div>`;
    if (s.ph === "vote" && s.did[p] === undefined) return `<p class="lbl">Who is the impostor?</p>${people(s, range(s.n).filter((q) => q !== p), {}, (q) => (s.clue[q] ? `<small>${esc(s.clue[q])}</small>` : ""))}`;
    if (s.ph === "word" && s.did[p] === undefined) return card + btn({}, "Got it", "go");
    if (s.ph === "clue" && impostor.turn(s) === p) return `${card}<p>Say one word out loud, then tap.</p>${btn({ say: "" }, "I said my clue", "go")}`;
    return card + wait(s.ph === "clue" ? `${s.names[impostor.turn(s)]} is giving a clue` : s.ph === "end" ? "" : "Waiting for the others");
  },
};

// ---------- Paw Bomb ----------
const ASK = {
  Pinoy: ["Filipino street food", "Things in a sari-sari store", "Things your lola says", "Islands in the Philippines", "Things in a jeepney", "Teleserye titles", "Songs people sing at karaoke"],
  Food: ["Pizza toppings", "Coffee drinks", "Things you eat with rice", "Fruits", "Ice cream flavours", "Things that are fried"],
  Everyday: ["Reasons to be late", "Apps on your phone", "Things you bring to the beach", "Things that smell good", "Excuses for no homework", "Things that are blue"],
  Fans: ["Basketball players", "Superheroes", "Cartoon characters", "K-pop groups", "Movies with a sequel", "Video games"],
};
const bomb = {
  id: "bomb", title: "Paw Bomb", n: [3, 4, 5, 6, 7, 8], def: 5, time: "4 to 6 min", how: "Name something in the category, then pass the bomb. Nobody knows when it blows.",
  cfg: () => ({ pack: "Any", own: [] }),
  choices: { pack: ["Any", ...Object.keys(ASK)] },
  seePlaying: (s) => bomb.see(s),
  setup: (c) => pickRow("Categories", ["Any", ...Object.keys(ASK)], c.pack, "pack") + write("own", "Add your own category", "", c.own),
  see: (s) => `<p class="lbl">${esc(bomb.ask(s))}</p>${s.ph === "go" ? `<p>Change it before the fuse is lit:</p><div class="opts">${range(3).map((i) => btn({ h: "ask", v: s.asks[(s.k + 1 + i) % s.asks.length] }, esc(s.asks[(s.k + 1 + i) % s.asks.length]))).join("")}</div>${write("live", "Write a category", "")}` : ""}`,
  host(s, a) { if (a.h === "ask" || a.h === "live") { const v = String(a.v ?? "").trim(); if (v && s.ph === "go") { s.asks = [v, ...s.asks.filter((x) => x !== v)]; s.k = 0; } } },
  skip: (s) => { if (s.ph === "hold") s.k++; else if (s.ph === "boom") s.left = 1; else bomb.act(s, s.at, {}); },
  ask: (s) => s.asks[s.k % s.asks.length],
  init: (n, c = bomb.cfg()) => ({ n, live: Array(n).fill(2), lost: [], at: rnd(n), ph: "go", asks: [...shuffle(c.own), ...shuffle(c.pack === "Any" ? Object.values(ASK).flat() : ASK[c.pack])], k: 0, left: 0, fuse: 0, total: 1, hot: 0, boom: -1 }),
  who: (s) => (s.ph === "boom" || s.over ? [] : [s.at]),
  next(s) { do s.at = (s.at + 1) % s.n; while (!s.live[s.at]); },
  act(s, p, a) {
    if (p !== s.at) return;
    if (s.ph === "go") { s.ph = "hold"; s.fuse = s.total = 12e3 + rnd(24e3); s.held = 0; return; }
    if (a.skip) s.k++; else if (s.held > 500) { bomb.next(s); s.held = 0; }
  },
  tick(s, dt) {
    if (s.ph === "hold") { s.held += dt; s.fuse -= dt; s.hot = Math.min(3, Math.floor((1 - s.fuse / s.total) * 4)); if (s.fuse <= 0) { if (--s.live[s.at] === 0) s.lost.push(s.at); s.ph = "boom"; s.left = 3200; } return; }
    if (s.ph !== "boom" || (s.left -= dt) > 0) return;
    const l = range(s.n).filter((p) => s.live[p]); if (l.length === 1) { s.winner = l[0]; s.over = `${s.names[l[0]]} is the last cat standing!`; return; }
    if (!s.live[s.at]) bomb.next(s); s.k++; s.hot = 0; s.ph = "go";
  },
  bot: () => ({}), pace: (s) => (s.ph === "go" ? 1500 : 1300 + rnd(2600)),
  ranks: (s) => range(s.n).map((p) => (s.live[p] ? 1 : s.n - s.lost.indexOf(p))),
  art: (s) => `<div class="bomb h${s.ph === "hold" ? s.hot : 0}${s.ph === "boom" ? " bang" : ""}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M62 24c4-12 16-14 24-8" fill="none" stroke="#0d1b3d" stroke-width="5" stroke-linecap="round"/><circle class="spark" cx="87" cy="16" r="7" fill="#ffb830" stroke="#0d1b3d" stroke-width="3"/><path d="M22 40l2-20 15 11M61 31l15-9 1 20" fill="#0055ff" stroke="#0d1b3d" stroke-width="4" stroke-linejoin="round"/><circle cx="49" cy="60" r="33" fill="#0055ff" stroke="#0d1b3d" stroke-width="4"/><path d="M34 58v5M62 58v5M44 70q5 5 10 0" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/></svg></div>`,
  wall: (s) => `<div class="party">${s.ph === "boom" ? big(s.over ?? `Boom! ${s.names[s.at]} loses a life`) : big(esc(bomb.ask(s)), s.ph === "go" ? `${s.names[s.at]} lights the fuse` : `${s.names[s.at]} has the bomb`)}${bomb.art(s)}${crowd(s, range(s.n), (p) => (!s.live[p] ? "gone" : p === s.at ? "now" : ""), (p) => (s.live[p] === 2 ? "2 lives" : s.live[p] ? "1 life" : "out"))}</div>`,
  phone(s, p) {
    if (s.over) return wait(s.over);
    if (p !== s.at || s.ph === "boom") return wait(s.ph === "boom" ? `It blew up on ${s.names[s.at]}!` : s.live[p] ? `${s.names[s.at]} has the bomb. Think of one!` : "You are out. Judge their answers!");
    return `<p class="ask">${esc(bomb.ask(s))}</p>${bomb.art(s)}${s.ph === "go" ? btn({}, "Light the fuse", "go huge") : btn({}, "Said one. Pass it!", "go huge") + btn({ skip: 1 }, "New category")}`;
  },
};

// ---------- Charades and Don't Say It share the same turns ----------
const ACTS = {
  Pinoy: [
    "Riding a jeepney", "Tinikling", "Singing karaoke", "Riding a carabao",
    "A ghost in a white dress", "Eating balut", "Playing tumbang preso", "Making halo-halo",
    "Passing jeepney fare", "Dodging a flying tsinelas", "Bathing with a tabo", "Eating very sour sinigang",
    "Hailing a tricycle in the rain", "Bargaining at ukay-ukay", "Eating sizzling hot sisig", "Dramatic teleserye slap scene",
    "Lighting a candle in a brownout", "Carrying a heavy balikbayan box", "Playing sipa", "Calling out taho in the morning",
    "Eating spicy Bicol Express", "Watching Manny Pacquiao box", "Hunting for Wi-Fi signal", "Waving down a bus on EDSA",
  ],
  Actions: [
    "Making coffee", "Taking a selfie", "Getting a haircut", "Doing the laundry",
    "Playing the guitar", "Crossing a busy street", "Losing your phone", "Carrying too many bags",
    "Stepping on a Lego", "Threading a needle", "Opening a stuck jar", "Changing a flat tire",
    "Trying not to sneeze", "Swatting a mosquito in the dark", "Walking on a slippery floor", "Parallel parking a car",
    "Putting on super tight jeans", "Catching a falling phone", "Untangling knotted earphones", "Typing an angry text",
    "Sneaking home late at night", "Fighting an umbrella in the wind", "Blowing on hot soup", "Wrapping a messy burrito",
  ],
  Animals: [
    "Cat afraid of a bath", "Walking a stubborn dog", "A chicken laying an egg", "An angry goose",
    "A sleepy sloth", "A monkey stealing food", "A crab", "A snake",
    "A penguin sliding on ice", "A kangaroo boxing", "A frog catching a fly", "A T-Rex trying to clap",
    "A flamingo balancing on one leg", "A squirrel hiding nuts", "An elephant spraying water", "A fainting goat",
    "A shark circling a swimmer", "A giraffe eating high leaves", "A chameleon sneaking slowly", "An octopus juggling",
    "A dog chasing its own tail", "A peacock showing off", "A cockroach suddenly flying", "A cat knocking a cup off a table",
  ],
  "Movie night": [
    "Being a zombie", "Being a robot", "A sinking ship", "A superhero landing",
    "A sad love scene", "Fighting with swords", "A wizard casting a spell", "Running from a dinosaur",
    "Walking slowly away from an explosion", "Dodging laser beams in a heist", "Defusing a ticking bomb", "Turning invisible",
    "Transforming into a werewolf", "Floating in zero gravity", "Riding a flying broomstick", "Pulling a sword from a stone",
    "Opening a creaky haunted door", "A high-speed car chase", "Kung fu fighting ten villains", "A dramatic movie faint",
    "Getting pulled into a black hole", "Escaping quicksand", "A training montage in the rain", "Winning a silent movie award",
  ],
  "Anime & pop": [
    "Firing a Kamehameha", "Powering up to Super Saiyan", "Running like Naruto", "Doing fast ninja hand signs",
    "Stretching arms like Luffy", "Fighting with three swords like Zoro", "Casting a spell like Frieren", "Shooting webs like Spider-Man",
    "Moonwalking like Michael Jackson", "A K-pop dance break", "Walking a fashion runway", "Playing air drums in a rock band",
    "Unboxing a mystery blind box", "Filming a cooking vlog", "Doing a magic card trick", "Posing for a dramatic group photo",
    "Winning a claw machine prize", "Playing an invisible piano", "Conducting a huge orchestra", "Pretending to be a street statue",
    "Posing on the red carpet", "Reacting to a massive plot twist", "Playing an air guitar solo", "Doing a superhero cape pose",
  ],
  Sports: [
    "Shooting a buzzer-beater three", "Doing a slam dunk", "Spiking a volleyball", "Smashing a shuttlecock",
    "Playing fast table tennis", "Bowling a strike", "Swimming butterfly stroke", "Lifting super heavy weights",
    "Surfing a giant wave", "Walking a tightrope", "Shooting a bullseye arrow", "A fencing duel",
    "Lining up a billiards shot", "Scoring a soccer bicycle kick", "A golf hole-in-one", "Landing a skateboard trick",
    "Rock climbing a steep cliff", "Rowing a kayak in rapids", "Spinning on ice skates", "Referee calling a heated foul",
    "Jumping track hurdles", "Catching a baseball pop fly", "Landing a boxing knockout", "Dinking in pickleball",
  ],
  Jobs: [
    "A barista pouring latte art", "A dentist pulling a stubborn tooth", "A chef flipping a pancake", "A firefighter climbing a ladder",
    "A DJ hyping a loud crowd", "A photographer chasing a toddler", "A surgeon operating carefully", "A waiter balancing five plates",
    "A mime trapped in a box", "A traffic enforcer in rush hour", "A detective inspecting footprints", "A barber giving a fade",
    "A flight attendant safety demo", "A lifeguard rescuing a swimmer", "A tattoo artist concentrating", "A magician pulling out a rabbit",
    "A news anchor reading breaking news", "An astronaut walking on the moon", "A mechanic lying under a car", "A tour guide losing the group",
    "A judge banging a gavel", "A librarian shushing loud people", "A dog groomer drying a husky", "A pizza chef tossing dough",
  ],
  "Food & café": [
    "Eating super spicy noodles", "Getting brain freeze from a slushie", "Using chopsticks on a slippery dumpling", "Eating corn on the cob",
    "Flipping a burnt omelet", "Peeling a stubborn ripe mango", "Cracking open a crab shell", "Sipping piping hot espresso",
    "Shaking a drink mixer", "Opening a shaken soda can", "Eating cotton candy in the wind", "Biting into a giant messy burger",
    "Kneading bread dough", "Whisking matcha furiously", "Eating green mango with bagoong", "Carrying a wobbly tower of cups",
    "Roasting a marshmallow on a stick", "Chopping onions and crying", "Eating melting ice cream fast", "Blowing a giant bubblegum bubble",
    "Tasting something awful politely", "Ordering at a loud café counter", "Stealing a fry from a friend", "Building a huge sandwich",
  ],
  Awkward: [
    "Waving at someone waving behind you", "Forgetting someone's name mid-chat", "Pretending to work when the boss passes", "Walking into a glass door",
    "Pulling a push door twice", "Holding in a laugh in a serious room", "Forgetting your wallet at checkout", "Sitting on a wet bench",
    "Secretly checking your breath", "Sneaking a candid photo", "Dropping your keys down a drain", "Realizing your mic was unmuted",
    "Trying to reach an itch on your back", "Walking with a pebble in your shoe", "Falling asleep sitting on a bus", "Dodging someone you know at the mall",
    "Folding a fitted bedsheet", "Swatting a spider from far away", "Looking for glasses on your head", "Stubbing your toe silently",
    "Trying to flag down a waiter", "Accidentally liking an old photo", "Sitting on a super squeaky chair", "Cringing at a 3 AM memory",
  ],
  "Hard mode": [
    "Deja vu", "Gravity suddenly turning off", "Being stuck in slow motion", "Time travelling",
    "Reading someone's mind", "Walking against a typhoon", "Shrinking to the size of an ant", "Switching bodies with a cat",
    "Living inside a video game", "Chased by your own shadow", "The butterfly effect", "Wi-Fi cutting out mid-game",
    "An optical illusion", "Climbing an invisible staircase", "Explaining phones to a caveman", "Throwing and dodging a boomerang",
    "Lost in a hall of mirrors", "Running across hot beach sand", "Balancing on a rocking boat", "Escaping a maze in the dark",
    "Solving a Rubik's cube blindfolded", "A vending machine eating coins", "Being on a laggy video call", "Trying to catch a falling feather",
  ],
};
const TABU = {
  Pinoy: [
    ["Jeepney", "ride", "bayad", "driver", "road", "colourful"],
    ["Karaoke", "sing", "microphone", "song", "score", "neighbours"],
    ["Traffic", "car", "road", "EDSA", "late", "slow"],
    ["Manny Pacquiao", "boxing", "punch", "champion", "GenSan", "senator"],
    ["Tricycle", "sidecar", "motorcycle", "driver", "fare", "short"],
    ["Sari-sari store", "sachet", "tin", "neighbourhood", "buy", "coins"],
    ["Tsinelas", "slippers", "feet", "rubber", "nanay", "pair"],
    ["Tabo", "water", "bathroom", "scoop", "plastic", "shower"],
    ["Teleserye", "drama", "TV", "evening", "episode", "slap"],
    ["Balikbayan box", "abroad", "OFW", "cardboard", "chocolates", "relatives"],
    ["Barangay", "captain", "hall", "tanod", "clearance", "local"],
    ["Brownout", "dark", "electric", "power", "candle", "fan"],
    ["Electric fan", "spin", "wind", "number three", "hot", "blade"],
    ["Ukay-ukay", "thrift", "secondhand", "clothes", "cheap", "rack"],
    ["Jollibee", "bee", "Chickenjoy", "red", "fast food", "spaghetti"],
    ["Tumbang preso", "can", "slipper", "street", "childhood", "hit"],
    ["Barkada", "friends", "group", "hangout", "squad", "trip"],
    ["Pasalubong", "bring", "travel", "trip", "home", "food"],
    ["Bayanihan", "help", "house", "carry", "community", "together"],
    ["Chismis", "gossip", "rumour", "marites", "secret", "talk"],
  ],
  "Food & drink": [
    ["Coffee", "drink", "morning", "café", "caffeine", "beans"],
    ["Barista", "coffee", "café", "milk", "make", "counter"],
    ["Mango", "fruit", "yellow", "sweet", "Guimaras", "bagoong"],
    ["Adobo", "soy", "vinegar", "chicken", "pork", "ulam"],
    ["Halo-halo", "ice", "dessert", "mix", "ube", "cold"],
    ["Sinigang", "sour", "tamarind", "soup", "pork", "rainy"],
    ["Lechon", "pig", "roast", "crispy", "skin", "Cebu"],
    ["Balut", "egg", "duck", "salt", "street", "night"],
    ["Sisig", "sizzling", "plate", "calamansi", "pork", "crispy"],
    ["Matcha", "green", "tea", "Japan", "powder", "latte"],
    ["Milk tea", "boba", "pearls", "straw", "sweet", "sugar"],
    ["Ramen", "noodles", "Japan", "broth", "egg", "bowl"],
    ["Pizza", "cheese", "slice", "pepperoni", "dough", "Italian"],
    ["Samgyupsal", "Korean", "grill", "pork", "lettuce", "unlimited"],
    ["Ice cream", "cold", "cone", "scoop", "melt", "sweet"],
    ["Lumpia", "spring roll", "fried", "wrapper", "crunchy", "dip"],
    ["Taho", "morning", "tofu", "arnibal", "sago", "vendor"],
    ["Croissant", "pastry", "French", "butter", "flaky", "crescent"],
    ["Shawarma", "wrap", "pita", "beef", "garlic", "sauce"],
    ["Turon", "banana", "sugar", "fried", "wrapper", "merienda"],
  ],
  Everyday: [
    ["Cat", "meow", "pet", "animal", "whiskers", "kitten"],
    ["Umbrella", "rain", "wet", "open", "sun", "hold"],
    ["Pillow", "bed", "sleep", "head", "soft", "night"],
    ["Elevator", "up", "down", "floor", "button", "building"],
    ["Alarm clock", "wake", "morning", "snooze", "ring", "loud"],
    ["Toothbrush", "teeth", "paste", "mouth", "morning", "bristles"],
    ["Mirror", "reflection", "glass", "look", "face", "bathroom"],
    ["Backpack", "bag", "school", "straps", "shoulders", "zipper"],
    ["Scissors", "cut", "paper", "blades", "sharp", "snip"],
    ["Laundry", "wash", "clothes", "soap", "fold", "machine"],
    ["Haircut", "barber", "salon", "scissors", "trim", "short"],
    ["Sunglasses", "eyes", "bright", "shades", "summer", "wear"],
    ["Wallet", "money", "cash", "cards", "pocket", "leather"],
    ["Headphones", "music", "ears", "sound", "listen", "volume"],
    ["Receipt", "paper", "pay", "cashier", "change", "proof"],
    ["Charger", "cable", "plug", "battery", "phone", "outlet"],
    ["Blanket", "bed", "warm", "cold", "cover", "sheet"],
    ["Escalator", "stairs", "mall", "moving", "step", "handrail"],
    ["Tumbler", "water", "bottle", "cold", "insulated", "drink"],
    ["Notebook", "write", "pages", "pen", "paper", "school"],
  ],
  Places: [
    ["Beach", "sand", "sea", "swim", "summer", "waves"],
    ["Airport", "plane", "fly", "luggage", "passport", "gate"],
    ["Hospital", "doctor", "nurse", "sick", "emergency", "medicine"],
    ["Mall", "shop", "aircon", "store", "food court", "escalator"],
    ["Library", "books", "quiet", "read", "study", "borrow"],
    ["Gym", "workout", "weights", "sweat", "treadmill", "muscle"],
    ["Cinema", "movie", "popcorn", "screen", "ticket", "dark"],
    ["Museum", "art", "history", "paintings", "statue", "exhibit"],
    ["Supermarket", "grocery", "cart", "aisle", "cashier", "food"],
    ["Laundromat", "wash", "dryer", "clothes", "coin", "detergent"],
    ["Rooftop", "top", "building", "view", "sky", "balcony"],
    ["Bakery", "bread", "pandesal", "oven", "cake", "flour"],
    ["Theme park", "rides", "roller coaster", "ticket", "Ferris wheel", "queue"],
    ["Aquarium", "fish", "glass", "water", "shark", "tank"],
    ["Barber shop", "haircut", "shave", "chair", "razor", "trim"],
    ["Hotel", "room", "stay", "check-in", "bed", "vacation"],
    ["Gas station", "fuel", "car", "pump", "tank", "petrol"],
    ["Volcano", "lava", "erupt", "mountain", "ash", "magma"],
    ["Night market", "stalls", "street", "evening", "food", "bargain"],
    ["Coffee shop", "café", "latte", "barista", "Wi-Fi", "study"],
  ],
  "Pop culture": [
    ["Anime", "Japan", "cartoon", "manga", "subtitles", "episode"],
    ["K-pop", "Korea", "idol", "dance", "group", "lightstick"],
    ["One Piece", "Luffy", "pirate", "treasure", "rubber", "straw hat"],
    ["Naruto", "ninja", "orange", "ramen", "fox", "Konoha"],
    ["Dragon Ball", "Goku", "Super Saiyan", "wish", "Kamehameha", "fight"],
    ["Harry Potter", "wizard", "wand", "Hogwarts", "scar", "magic"],
    ["Spider-Man", "web", "Peter Parker", "swing", "bite", "New York"],
    ["Taylor Swift", "singer", "eras", "concert", "guitar", "Swiftie"],
    ["Netflix", "stream", "series", "binge", "movie", "subscription"],
    ["Spotify", "music", "playlist", "stream", "Wrapped", "songs"],
    ["Cosplay", "costume", "character", "wig", "convention", "dress"],
    ["Spoiler", "ending", "ruin", "movie", "secret", "twist"],
    ["Plot twist", "surprise", "ending", "story", "unexpected", "betrayal"],
    ["Cliffhanger", "ending", "episode", "wait", "season", "suspense"],
    ["Soundtrack", "music", "movie", "theme", "song", "background"],
    ["Meme", "funny", "internet", "viral", "caption", "picture"],
    ["Vlog", "YouTube", "camera", "video", "daily", "creator"],
    ["Livestream", "live", "chat", "viewers", "broadcast", "watch"],
    ["Boss fight", "game", "final", "level", "health bar", "defeat"],
    ["Sequel", "second", "movie", "part two", "continue", "original"],
  ],
  "Sports & games": [
    ["Basketball", "ball", "hoop", "NBA", "PBA", "shoot"],
    ["Chess", "king", "queen", "checkmate", "board", "pawn"],
    ["Volleyball", "net", "spike", "serve", "ball", "court"],
    ["Badminton", "racket", "shuttlecock", "smash", "net", "court"],
    ["Boxing", "gloves", "ring", "punch", "knockout", "round"],
    ["Marathon", "run", "long", "finish", "race", "kilometres"],
    ["Swimming", "pool", "water", "goggles", "laps", "dive"],
    ["Bowling", "pins", "strike", "alley", "gutter", "ball"],
    ["Billiards", "pool", "cue", "table", "pockets", "eight ball"],
    ["Mobile Legends", "MOBA", "turret", "savage", "rank", "hero"],
    ["Valorant", "shooter", "spike", "agent", "clutch", "aim"],
    ["Minecraft", "blocks", "creeper", "craft", "pickaxe", "diamond"],
    ["Roblox", "avatar", "obby", "Robux", "game", "kids"],
    ["Hide and seek", "count", "find", "cover", "secret", "eyes"],
    ["Referee", "whistle", "foul", "rules", "call", "match"],
    ["Slam dunk", "rim", "jump", "basketball", "hoop", "air"],
    ["Checkmate", "king", "chess", "win", "trap", "move"],
    ["Overtime", "tie", "extra", "clock", "score", "quarter"],
    ["Trophy", "win", "gold", "champion", "cup", "award"],
    ["Pickleball", "paddle", "kitchen", "court", "serve", "net"],
  ],
  "Tech & internet": [
    ["Wi-Fi", "internet", "password", "signal", "connect", "phone"],
    ["Smartphone", "screen", "touch", "apps", "call", "pocket"],
    ["Password", "login", "secret", "letters", "forgot", "account"],
    ["Screenshot", "capture", "image", "screen", "save", "receipt"],
    ["Group chat", "messages", "friends", "mute", "reply", "seen"],
    ["Algorithm", "feed", "For You", "recommend", "code", "social"],
    ["Bluetooth", "wireless", "pair", "earbuds", "connect", "speaker"],
    ["Battery", "percent", "low", "charge", "dead", "power"],
    ["Emoji", "face", "yellow", "text", "icon", "react"],
    ["Podcast", "audio", "episode", "talk", "listen", "microphone"],
    ["QR code", "scan", "camera", "square", "black", "link"],
    ["Notification", "ping", "alert", "pop-up", "banner", "unread"],
    ["Autocorrect", "typo", "spelling", "keyboard", "wrong", "fix"],
    ["Spam", "junk", "email", "scam", "ads", "delete"],
    ["Selfie", "front camera", "photo", "pose", "angle", "face"],
    ["Hashtag", "pound", "trend", "tag", "post", "caption"],
    ["Dark mode", "black", "night", "screen", "theme", "eyes"],
    ["Hotspot", "data", "share", "tether", "Wi-Fi", "phone"],
    ["Incognito", "private", "browser", "history", "tab", "secret"],
    ["Ghosting", "ignore", "vanish", "reply", "seen", "date"],
  ],
  "Jobs & people": [
    ["Teacher", "school", "student", "class", "lesson", "board"],
    ["Doctor", "hospital", "sick", "medicine", "stethoscope", "patient"],
    ["Chef", "cook", "kitchen", "restaurant", "recipe", "food"],
    ["Pilot", "plane", "fly", "cockpit", "captain", "airport"],
    ["Dentist", "teeth", "cavity", "drill", "braces", "smile"],
    ["Photographer", "camera", "lens", "shoot", "picture", "flash"],
    ["Firefighter", "fire", "hose", "truck", "rescue", "flames"],
    ["Detective", "clue", "mystery", "solve", "crime", "investigate"],
    ["Astronaut", "space", "rocket", "moon", "suit", "NASA"],
    ["Lawyer", "court", "judge", "case", "defend", "law"],
    ["Mechanic", "car", "engine", "wrench", "repair", "garage"],
    ["Architect", "building", "blueprint", "design", "house", "draw"],
    ["Magician", "trick", "cards", "hat", "rabbit", "illusion"],
    ["Lifeguard", "pool", "beach", "whistle", "drown", "save"],
    ["DJ", "music", "club", "turntable", "mix", "party"],
    ["Tattoo artist", "ink", "needle", "skin", "permanent", "design"],
    ["Veterinarian", "animal", "pet", "dog", "cat", "clinic"],
    ["Tour guide", "travel", "explain", "group", "flag", "sightseeing"],
    ["News anchor", "TV", "headlines", "report", "studio", "broadcast"],
    ["Judge", "gavel", "court", "guilty", "robe", "verdict"],
  ],
  "Nature & animals": [
    ["Dog", "bark", "pet", "puppy", "leash", "tail"],
    ["Shark", "fin", "ocean", "teeth", "jaws", "bite"],
    ["Penguin", "ice", "tuxedo", "waddle", "cold", "bird"],
    ["Butterfly", "wings", "caterpillar", "cocoon", "flower", "colourful"],
    ["Octopus", "eight", "tentacles", "ink", "ocean", "suction"],
    ["Owl", "hoot", "night", "feathers", "head", "wise"],
    ["Sloth", "slow", "tree", "hang", "lazy", "sleep"],
    ["Capybara", "chill", "rodent", "water", "orange", "friend"],
    ["Rainbow", "colours", "rain", "arc", "sky", "seven"],
    ["Thunderstorm", "lightning", "rain", "loud", "flash", "clouds"],
    ["Earthquake", "shake", "ground", "fault", "aftershock", "tremor"],
    ["Eclipse", "moon", "sun", "shadow", "dark", "align"],
    ["Sunrise", "morning", "dawn", "horizon", "early", "orange"],
    ["Waterfall", "river", "cliff", "splash", "drop", "mist"],
    ["Cactus", "desert", "spikes", "green", "dry", "plant"],
    ["Jellyfish", "sting", "tentacles", "clear", "ocean", "float"],
    ["Chameleon", "colour", "blend", "lizard", "tongue", "camouflage"],
    ["Coral reef", "ocean", "fish", "colourful", "snorkel", "underwater"],
    ["Shooting star", "meteor", "wish", "night", "sky", "streak"],
    ["Typhoon", "storm", "wind", "signal", "rain", "flood"],
  ],
  Tricky: [
    ["Ghost", "scary", "white", "dead", "haunted", "night"],
    ["Deja vu", "before", "again", "memory", "twice", "strange"],
    ["Nostalgia", "past", "childhood", "memories", "miss", "old"],
    ["Sarcasm", "irony", "tone", "joke", "opposite", "mock"],
    ["Procrastination", "later", "delay", "deadline", "lazy", "tomorrow"],
    ["Karma", "deserve", "back", "good", "bad", "revenge"],
    ["Paranoia", "trust", "watching", "fear", "suspicious", "crazy"],
    ["Peer pressure", "friends", "force", "fit in", "crowd", "convince"],
    ["Red flag", "warning", "toxic", "date", "sign", "run"],
    ["Awkward silence", "quiet", "crickets", "nobody", "talk", "weird"],
    ["Insomnia", "sleep", "awake", "night", "tired", "ceiling"],
    ["Stage fright", "nervous", "crowd", "perform", "freeze", "sweat"],
    ["Alibi", "proof", "elsewhere", "crime", "excuse", "witness"],
    ["Placebo", "sugar", "pill", "fake", "believe", "medicine"],
    ["Irony", "opposite", "expect", "twist", "funny", "fate"],
    ["Intuition", "gut", "instinct", "hunch", "feel", "sixth sense"],
    ["Hindsight", "after", "regret", "realise", "past", "obvious"],
    ["FOMO", "miss out", "scroll", "invited", "anxious", "friends"],
    ["Daydream", "zoned out", "imagine", "class", "stare", "clouds"],
    ["Overthinking", "brain", "worry", "spiral", "midnight", "stress"],
  ],
  Trivia: [
    ["Eiffel Tower", "Paris", "France", "iron", "tall", "landmark"],
    ["Great Wall", "China", "bricks", "long", "space", "dynasty"],
    ["Pyramids", "Egypt", "pharaoh", "triangle", "tomb", "desert"],
    ["Mona Lisa", "painting", "da Vinci", "smile", "Louvre", "portrait"],
    ["Titanic", "ship", "iceberg", "sink", "ocean", "Jack"],
    ["Photosynthesis", "plants", "sunlight", "green", "oxygen", "leaves"],
    ["Gravity", "fall", "Newton", "apple", "Earth", "pull"],
    ["Black hole", "space", "gravity", "light", "suck", "star"],
    ["Dinosaur", "extinct", "T-Rex", "fossil", "prehistoric", "asteroid"],
    ["Albert Einstein", "genius", "relativity", "hair", "physics", "E=mc2"],
    ["Mount Everest", "highest", "mountain", "climb", "Nepal", "peak"],
    ["Statue of Liberty", "New York", "torch", "green", "crown", "France"],
    ["Colosseum", "Rome", "gladiator", "arena", "Italy", "ancient"],
    ["Cleopatra", "Egypt", "queen", "pharaoh", "snake", "Nile"],
    ["Shakespeare", "Romeo", "play", "writer", "English", "Hamlet"],
    ["Jose Rizal", "hero", "Noli Me Tangere", "Luneta", "Philippines", "doctor"],
    ["Solar System", "planets", "sun", "orbit", "Earth", "Mars"],
    ["Periodic Table", "elements", "chemistry", "chart", "atoms", "gold"],
    ["DNA", "genes", "helix", "cells", "parents", "biology"],
    ["Olympics", "rings", "medals", "sports", "gold", "four years"],
    ["Bermuda Triangle", "disappear", "ocean", "planes", "ships", "mystery"],
    ["Amazon River", "rainforest", "South America", "water", "Brazil", "longest"],
    ["Compass", "north", "needle", "direction", "map", "magnet"],
    ["Printing press", "books", "Gutenberg", "ink", "paper", "invent"],
    ["Ice Age", "frozen", "mammoth", "cold", "glacier", "prehistoric"],
  ],
  "Hard mode": [
    ["Echo", "sound", "bounce", "repeat", "cave", "voice"],
    ["Shadow", "dark", "light", "sun", "ground", "follow"],
    ["Silence", "quiet", "noise", "sound", "mute", "hear"],
    ["Time", "clock", "hours", "seconds", "watch", "past"],
    ["Secret", "tell", "hidden", "private", "whisper", "nobody"],
    ["Promise", "swear", "keep", "break", "word", "vow"],
    ["Friction", "rub", "heat", "slow", "surface", "resist"],
    ["Mirage", "desert", "water", "illusion", "heat", "fake"],
    ["Camouflage", "blend", "hide", "army", "colour", "invisible"],
    ["Riddle", "puzzle", "guess", "answer", "trick", "question"],
    ["Labyrinth", "maze", "lost", "walls", "exit", "paths"],
    ["Ventriloquist", "puppet", "dummy", "mouth", "voice", "stage"],
    ["Contagious", "spread", "sick", "yawn", "catch", "virus"],
    ["Bilingual", "two", "languages", "speak", "fluent", "translate"],
    ["Claustrophobia", "small", "tight", "fear", "elevator", "trapped"],
    ["Palindrome", "backwards", "forwards", "racecar", "spell", "same"],
    ["Doppelganger", "twin", "lookalike", "double", "same", "stranger"],
    ["Oxymoron", "opposite", "words", "contradict", "phrase", "together"],
    ["Butterfly effect", "small", "change", "chaos", "future", "consequence"],
    ["Mandela effect", "memory", "wrong", "remember", "everyone", "logo"],
    ["Gaslighting", "manipulate", "crazy", "doubt", "reality", "lie"],
    ["Stockholm syndrome", "hostage", "kidnap", "love", "captor", "bond"],
    ["Imposter syndrome", "fraud", "doubt", "deserve", "fake", "success"],
    ["Tunnel vision", "focus", "narrow", "blind", "miss", "goal"],
    ["Osmosis", "water", "membrane", "absorb", "biology", "slow"],
  ],
};
const talk = (o) => {
  const g = {
    ...o, kind: "party", team: (p) => p % 2, actor: (s) => { const side = range(s.n).filter((p) => p % 2 === s.k % 2); return side[(s.k >> 1) % side.length]; }, // sides take turns, also when one has a cat more
    cfg: () => ({ pack: "Any", own: [], secs: 60 }),
    choices: { pack: ["Any", ...Object.keys(o.deck)], secs: [30, 60, 90] },
    setup: (c) => pickRow("Words", ["Any", ...Object.keys(o.deck)], c.pack, "pack") + pickRow("Seconds each", [30, 60, 90], c.secs, "secs") + write("own", o.buzz ? "Add a word: bed, sleep, soft, night" : "Add your own word", "", c.own.map((x) => [x].flat()[0])) + (o.buzz ? "<p>Write the word first, then the banned ones, with commas.</p>" : ""),
    see: (s) => `<p class="lbl">${s.ph === "go" ? `The word is "${esc([s.deck[s.at % s.deck.length]].flat()[0])}"` : `${s.names[g.actor(s)]} is next`}</p>${o.buzz && s.ph === "go" ? btn({ h: "buzz" }, "Buzz! They said it", "bad") : ""}${g.seePlaying(s)}`,
    seePlaying: (s) => `<div class="fix">${[0, 1].map((q) => `<div class="p${q}"><b>${q ? "Yellow" : "Blue"} ${s.sc[q]}</b>${btn({ h: "pts", q, v: -1 }, "−1")}${btn({ h: "pts", q, v: 1 }, "+1")}</div>`).join("")}</div>`,
    host(s, a) { if (a.h === "pts" && (a.q === 0 || a.q === 1) && Math.abs(a.v) === 1) s.sc[a.q] = Math.max(0, s.sc[a.q] + a.v); if (a.h === "buzz" && s.ph === "go" && !s.plays) g.act(s, range(s.n).find((p) => g.team(p) !== g.team(g.actor(s))), { buzz: 1 }); },
    skip: (s) => { if (s.ph === "ready") g.act(s, g.actor(s), {}); else s.left = 1; },
    init: (n, c = g.cfg()) => ({ n, k: 0, secs: c.secs, sc: [0, 0], ph: "ready", deck: [...shuffle(c.own), ...shuffle(c.pack === "Any" ? [...new Set(Object.values(o.deck).flat())] : o.deck[c.pack])], at: 0, got: 0, left: 0, log: "" }),
    who: (s) => (s.ph === "end" ? [] : [g.actor(s)]),
    act(s, p, a) {
      if (s.over) return;
      const me = g.actor(s), tm = g.team(me);
      if (s.ph === "ready") { if (p === me) { s.ph = "go"; s.left = s.secs * 1e3; s.got = 0; s.log = ""; } return; }
      if (s.ph !== "go") return;
      const card = s.deck[s.at % s.deck.length], word = Array.isArray(card) ? card[0] : card;
      if (a.buzz && g.team(p) !== tm && o.buzz) { s.sc[1 - tm]++; s.log = `Buzzed on "${esc(word)}"`; }
      else if (p === me && a.ok) { s.sc[tm]++; s.got++; s.log = `Got "${esc(word)}"`; }
      else if (p === me && a.skip) s.log = `Skipped "${esc(word)}"`; else return;
      s.at++;
    },
    tick(s, dt) {
      if (s.left <= 0 || (s.left -= dt) > 0) return;
      if (s.ph === "go") { s.ph = "rest"; s.left = 3500; return; }
      if (++s.k >= s.n + (s.n % 2)) { s.ph = "end"; s.over = s.sc[0] === s.sc[1] ? "It's a tie!" : `${s.sc[0] > s.sc[1] ? "Blue" : "Yellow"} team wins ${Math.max(...s.sc)} to ${Math.min(...s.sc)}!`; } else s.ph = "ready";
    },
    bot: (s) => (s.ph === "ready" ? {} : Math.random() < 0.75 ? { ok: 1 } : { skip: 1 }), pace: (s) => (s.ph === "ready" ? 1800 : 3000 + rnd(5000)),
    ranks: (s) => range(s.n).map((p) => (s.sc[p % 2] > s.sc[1 - (p % 2)] ? 1 : 2)),
    wall(s) {
      const me = g.actor(s), t = s.ph === "end" ? [s.over] : s.ph === "ready" ? [`${s.names[me]} is next`, `${g.team(me) ? "Yellow" : "Blue"} team, get ready to guess`] : s.ph === "rest" ? ["Time's up!", `${s.got} right this turn`] : [`${s.names[me]} ${o.verb}`, s.log || `${g.team(me) ? "Yellow" : "Blue"} team, shout your guesses`];
      return `<div class="party">${big(...t)}<div class="teams">${[0, 1].map((q) => `<div class="p${q}"><b>${q ? "Yellow" : "Blue"} team</b><strong>${s.sc[q]}</strong>${range(s.n).filter((p) => g.team(p) === q).map((p) => cat(p)).join("")}</div>`).join("")}</div></div>`;
    },
    phone(s, p) {
      const me = g.actor(s), c = s.deck[s.at % s.deck.length], mine = p === me;
      if (s.ph === "end") return wait(s.over);
      if (s.ph === "ready") return mine ? `${wait(o.brief)}${btn({}, "Start my turn", "go huge")}` : wait(`${s.names[me]} is about to start`);
      if (s.ph === "rest") return wait("Time's up!");
      const card = `<div class="secret"><small>${mine ? o.small : "Listen for these words"}</small><strong>${esc([c].flat()[0])}</strong>${Array.isArray(c) ? `<ul>${c.slice(1).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`;
      if (mine) return `${card}<div class="row">${btn({ skip: 1 }, "Skip")}${btn({ ok: 1 }, "They got it", "go")}</div>`;
      if (g.team(p) === g.team(me)) return wait("Your team is guessing. Shout it out!");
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
];
const DECK_SIZE = SC.length + DREAM_PHOTOS.length;
const photoAt = (i) => (i >= SC.length ? DREAM_PHOTOS[i - SC.length] : null);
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
  id: "dream", title: "Dream Cards", n: [4, 5, 6], def: 4, time: "10 to 15 min", how: "The storyteller gives a clue for a strange picture. Everyone plays a card that fits, then votes for the real one.",
  cfg: () => ({ theme: "Anything", art: [] }),
  choices: { theme: "text" },
  seePlaying: (s) => dream.see(s),
  setup: (c) => pickRow("Concept for the clues", THEMES, c.theme, "theme") + write("theme", "Or write a concept", THEMES.includes(c.theme) ? "" : c.theme) + `${pad}${c.art.length ? `<div class="hand mini">${c.art.map((i) => `<span>${dreamCard(i)}</span>`).join("")}</div>` : ""}`,
  see: (s) => `<p class="lbl">Concept: ${esc(s.theme)}</p>${s.ph === "tell" ? write("theme", "Change the concept", "") : ""}<p>Draw a card. It's dealt next round.</p>${pad}`,
  host(s, a) { if (a.h === "theme" && String(a.v).trim()) s.theme = String(a.v).trim().slice(0, 30); if (a.h === "drawn") s.deck.unshift(a.v); },
  skip(s) { if (s.ph === "show") { s.left = 1; return; } for (const p of dream.who(s)) dream.act(s, p, dream.bot(s, p)); },
  init(n, c = dream.cfg()) { const all = [...c.art, ...shuffle(range(DECK_SIZE)).slice(0, Math.max(n * 4, DECK_SIZE - c.art.length))], d = [...shuffle(all.slice(0, n * 4)), ...all.slice(n * 4)]; /* what the host drew is always in the first hands */ return { n, theme: c.theme, teller: 0, ph: "tell", hand: range(n).map((p) => d.slice(p * 4, p * 4 + 4)), deck: d.slice(n * 4), clue: "", play: {}, row: [], vote: {}, sc: Array(n).fill(0), gain: [], left: 0, sel: Array(n).fill(null) }; },
  who: (s) => (s.ph === "tell" ? [s.teller] : range(s.n).filter((p) => p !== s.teller && (s.ph === "give" ? s.play[p] === undefined : s.ph === "vote" && s.vote[p] === undefined))),
  act(s, p, a) {
    if (!dream.who(s).includes(p)) return;
    if (a.pick !== undefined) { s.sel[p] = a.pick; return; }
    if (s.ph === "vote") { if (s.play[p] === a.c || !s.row.includes(a.c)) return; s.vote[p] = a.c; if (!dream.who(s).length) dream.count(s); return; }
    const c = a.c ?? s.sel[p]; if (!s.hand[p].includes(c)) return;
    if (s.ph === "tell") { const t = String(a.text ?? "").trim().slice(0, 40); if (!t) return; s.clue = t; }
    s.play[p] = c; s.hand[p] = s.hand[p].filter((x) => x !== c); s.sel[p] = null;
    if (s.ph === "tell") s.ph = "give"; else if (!dream.who(s).length) { s.row = shuffle(Object.values(s.play)); s.ph = "vote"; }
  },
  count(s) {
    const g = Array(s.n).fill(0), real = s.play[s.teller], v = Object.entries(s.vote).map(([p, c]) => [Number(p), c]), ok = v.filter(([, c]) => c === real);
    if (!ok.length || ok.length === v.length) v.forEach(([p]) => { g[p] += 2; }); else { g[s.teller] += 3; ok.forEach(([p]) => { g[p] += 3; }); }
    v.forEach(([, c]) => { const o = range(s.n).find((q) => s.play[q] === c); if (o !== s.teller) g[o]++; });
    s.gain = g; g.forEach((x, p) => { s.sc[p] += x; }); s.ph = "show"; s.left = 7000;
  },
  tick(s, dt) {
    if (s.ph !== "show" || s.over || (s.left -= dt) > 0) return;
    const m = Math.max(...s.sc); if (m >= 12) { const w = range(s.n).filter((p) => s.sc[p] === m); s.over = `${w.map((p) => s.names[p]).join(" and ")} win${w.length > 1 ? "" : "s"} with ${m} points!`; if (w.length === 1) s.winner = w[0]; return; }
    s.deck.push(...shuffle(s.row)); s.hand.forEach((h) => h.push(s.deck.shift())); Object.assign(s, { teller: (s.teller + 1) % s.n, ph: "tell", clue: "", play: {}, row: [], vote: {}, sel: Array(s.n).fill(null) });
  },
  bot(s, p) { if (s.ph === "vote") return { c: Math.random() < 0.4 ? s.play[s.teller] : pick(s.row.filter((c) => c !== s.play[p])) }; const c = pick(s.hand[p]); return s.ph === "tell" ? { c, text: pick(photoAt(c)?.[1] ?? SC[c]?.[2] ?? ["one of a kind", "a surprise"]) } : { c }; },
  pace: () => 1500 + rnd(1500),
  ranks: (s) => s.sc.map((x) => 1 + new Set(s.sc.filter((y) => y > x)).size),
  wall(s) {
    const t = { tell: [`${s.names[s.teller]} is thinking of a clue`, s.theme === "Anything" ? "A word, a line, a song. Anything goes" : `Tonight's concept: ${esc(s.theme)}`], give: [`"${esc(s.clue)}"`, "Play a card from your phone that fits"], vote: [`"${esc(s.clue)}"`, `Which one is ${s.names[s.teller]}'s card? Vote on your phone`], show: [s.over ?? `"${esc(s.clue)}"`, s.over ? "" : `${s.names[s.teller]}'s card is marked`] }[s.ph];
    const own = (c) => range(s.n).find((p) => s.play[p] === c);
    const cards = s.row.length ? `<div class="cards">${s.row.map((c, i) => `<figure class="${s.ph === "show" && c === s.play[s.teller] ? "real" : ""}">${dreamCard(c)}<figcaption>${s.ph === "show" ? `${s.names[own(c)]}'s<s>${Object.entries(s.vote).filter(([, v]) => v === c).map(([p]) => cat(p)).join("")}</s>` : i + 1}</figcaption></figure>`).join("")}</div>` : `<div class="cards">${range(s.n).map((p) => `<figure class="${s.play[p] === undefined ? "empty" : "back"}"></figure>`).join("")}</div>`;
    return `<div class="party">${big(...t)}${cards}${crowd(s, range(s.n), (p) => (p === s.teller ? "now" : ""), (p) => `${s.sc[p]}${s.ph === "show" && s.gain[p] ? ` (+${s.gain[p]})` : ""}`)}</div>`;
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
        if (g.id !== "dream" || (s.setup && s.cfg.art.length >= ART_MAX)) return;
        const id = addDrawing(v); if (id === null) return;
        if (s.setup) s.cfg.art.push(id); else g.host(s, { h: "drawn", v: id });
        return;
      }
      if (s.setup) {
        if (a.h === "begin") begin(s);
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
    wall: (s) => (s.setup ? `<div class="party">${big("The host is setting up", "Keep your phone in your hand")}${crowd(s, range(s.n))}</div>` : `${g.wall(s)}${s.paused ? '<div class="over"><b>Paused by the host</b></div>' : ""}`),
    phone: (s, p) => (s.setup ? wait("The host is setting up the game") : s.paused ? wait("Paused by the host") : g.phone(s, p)),
    hostPhone(s) {
      if (s.setup) return `${g.setup(s.cfg, s.n, s.plays)}${btn({ h: "begin" }, "Start the game", "go huge")}`;
      if (s.over) return `${s.plays ? "" : wait(esc(s.over))}${btn({ h: "again" }, "Play again", "go huge")}`;
      return `${s.plays ? g.seePlaying?.(s) ?? "" : g.see(s)}<div class="ctl">${btn({ h: "pause" }, s.paused ? "Resume" : "Pause")}${btn({ h: "skip" }, "Next step")}${s.left > 0 && PHASES_WITH_CLOCK.includes(s.ph) ? btn({ h: "more" }, "Add 30s") : ""}${btn({ h: "again" }, "Change setup")}</div>`;
    },
  };
};
export const PARTY_GAMES = [wolf, impostor, bomb, charades, taboo, dream].map(hosted);
