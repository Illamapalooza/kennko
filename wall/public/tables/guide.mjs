// The short guide shown before every game. The host, or whoever opened the lobby, can move it on or skip it.
import { BOARD_GAMES, range, act, cat } from "./board-games.mjs";
import { dreamCard } from "./party-games.mjs";
import { catpoly } from "./catpoly.mjs";
const NAMES = ["Mochi", "Biko", "Ube", "Taho", "Turon"]; // the cats in the pictures
const G = Object.fromEntries(BOARD_GAMES.map((g) => [g.id, g]));
const still = (id, patch) => { const s = G[id].init(2); return G[id].board({ ...s, names: NAMES, ...(typeof patch === "function" ? patch(s) : patch) }, null); };
const at = (o) => range(64).map((i) => o[i] ?? null);
const secret = (small, strong, li = []) => `<div class="secret"><small>${small}</small><strong>${strong}</strong>${li.length ? `<ul>${li.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}</div>`;
const cats = (list) => `<div class="crowd">${list.map(([p, note, cls = ""]) => `<span class="${cls}">${cat(p)}<b>${NAMES[p]}</b><small>${note}</small></span>`).join("")}</div>`;
const cards = (ids, mark) => `<div class="cards">${ids.map((i) => `<figure class="${i === mark ? "real" : ""}">${dreamCard(i)}</figure>`).join("")}</div>`;
const A = { o: 0 }, B = { o: 1 };
const town = (patch) => { const s = catpoly.init(3); return `<div class="tyg">${catpoly.board({ ...s, ph: "roll", names: NAMES, ...patch(s) }, null)}</div>`; };
const put = (list, o) => list.map((v, i) => o[i] ?? v);
const GUIDES = {
  catpoly: [
    ["Roll and buy", "Land on a free place and buy it, or let everyone bid for it.", () => town((s) => ({ pos: [6, 13, 0], rolls: 1, dice: [2, 4], own: put(s.own, { 6: 0, 13: 1 }), log: ["Mochi buys Obrero"] }))],
    ["Charge rent", "Cats that stop at your place pay you. Own a whole colour to add tables, then open a cafe.", () => town((s) => ({ pos: [11, 18, 5], rolls: 1, dice: [5, 2], own: put(s.own, { 17: 0, 18: 0, 19: 0 }), lv: put(s.lv, { 17: 4, 18: 5, 19: 4 }), log: ["Biko pays Mochi rent"] }))],
    ["Trade any time", "Offer places and money to another cat, even when it is not your turn. The richest cat wins, or the last one standing.", () => town((s) => ({ pos: [39, 24, 31], rolls: 1, dice: [6, 3], own: put(s.own, { 37: 0, 39: 0, 24: 1, 21: 1, 31: 2, 32: 2, 5: 2 }), log: ["Mochi and Ube made a deal"] }))],
  ],
  dama: [
    ["Move diagonally", "Tap a piece, then an empty square in front of it.", () => still("dama", { b: at({ 45: A, 27: B, 18: B, 54: A }), last: [54, 45] })],
    ["Jump to capture", "Jump over a rival to take it. If you can capture, you must, and you take the longest one.", () => still("dama", { b: at({ 45: A, 36: B, 18: B, 63: A }), last: [45, 27, 9] })],
    ["Reach the far side", "Your piece becomes a flying king and moves any distance. Take every rival piece to win.", () => still("dama", { b: at({ 2: { o: 0, k: true }, 38: B, 47: B }), last: [11, 2] })],
  ],
  sea: [
    ["Hide your boats", "They show only on your phone. Move them until you like the spots.", () => { const s = G.sea.init(); return `<div class="solo1">${G.sea.sheet(s, 0, true, false)}</div>`; }],
    ["Guess a square", "Yellow is a hit, and you shoot again. A white dot is a miss, and the turn passes.", () => still("sea", (s) => { const i = s.sea[1].indexOf(0), m = s.sea[1].indexOf(-1); return { ready: [true, true], shot: [range(64).map((x) => (x === i || x === m ? 1 : 0)), Array(64).fill(0)] }; })],
    ["Sink all four", "A sunk boat turns pink. Sink the whole fleet first to win.", () => still("sea", (s) => ({ ready: [true, true], shot: [s.sea[1].map((x) => (x === 0 || x === 3 ? 1 : 0)), Array(64).fill(0)] }))],
  ],
  catbattle: [
    ["Build a trio", "The host picks Classic, Blitz or Overdrive before either team locks. Keep your trio or tap a checked cat to swap it.", () => still("catbattle", {})],
    ["Tap one cat in secret", "Both moves happen together. Kape deals 2 and gains 1 energy. Biko spends 2 to deal 4. Without Kape or Latte you recharge 1 per round.", () => still("catbattle", { draft:false, round:4, last:[0,2], energy:[2,0], damage:[4,2], hp:[4,6] })],
    ["Protect your health", "Mochi blocks, then rests one round. Win by knockout or lead after 9 rounds, 5 in Blitz. Overdrive gives extra energy.", () => still("catbattle", { draft:false, round:3, last:[1,2], energy:[2,0], damage:[0,0], hp:[8,8] })],
  ],
  shift: [
    ["Choose in secret", "Tap one of three cards on your phone. Your choice locks until both players are ready.", () => secret("Your opening hand", "Pick one", ["Brew", "Pour", "Serve"])],
    ["Read the reveal", "Brew beats Serve. Serve beats Pour. Pour beats Brew. Same move means no stars.", () => still("shift", { last: [1, 0], points: [1, 0], round: 2, note: "Mochi wins a star" })],
    ["Race to five", "The played card refills automatically. First to five stars wins. After nine rounds the higher score wins, or you draw.", () => still("shift", { last: [0, 2], points: [5, 2], round: 8, note: "Brew beats Serve", over: "Mochi wins!" })],
  ],
  memory: [
    ["Flip two cards", "Everyone sees what you flip, so watch every turn.", () => still("memory", { c: range(20).map((i) => i >> 1), up: [1, 6] })],
    ["Find a pair", "Keep it and go again. If they don't match, the next cat plays.", () => still("memory", { c: range(20).map((i) => i % 10), got: range(20).map((i) => (i % 10 === 3 ? 0 : i % 10 === 5 ? 1 : -1)) })],
    ["Most pairs wins", "The game ends when every card is taken.", () => still("memory", { c: range(20).map((i) => i % 10), got: range(20).map((i) => (i % 10 < 6 ? 0 : 1)) })],
  ],
  chess: [
    ["Tap to move", "Tap a piece and your phone shows every square it can go to.", () => still("chess", { last: [52, 36], b: (() => { const b = G.chess.init().b; b[36] = "P"; b[52] = null; return b; })() })],
    ["Protect your king", "If your king is in check, you must get it out of danger.", () => still("chess", { b: at({ 4: "k", 60: "R", 63: "K", 11: "p", 13: "p" }), last: [60, 4] })],
    ["Checkmate wins", "Trap the other king so it can't escape. Pawns that cross the board become queens.", () => still("chess", { b: at({ 7: "k", 14: "Q", 21: "K" }), last: [14, 7] })],
  ],
  werewolf: [
    ["Get a secret role", "Look at your phone and keep it to yourself.", () => secret("You are the", "Villager")],
    ["Night, then day", "At night, special roles act on their phones. By day, talk and work out who did it.", () => cats([[0, ""], [1, "taken", "gone"], [2, ""], [3, ""]])],
    ["Vote together", "Vote out the guilty cat to win. The guilty side wins if it catches up in numbers.", () => cats([[0, ""], [2, "3 votes", "now"], [3, "1 vote"], [4, ""]])],
  ],
  impostor: [
    ["Everyone gets a word", "Except the impostor. It hides after you tap Got it, so nobody peeks. Tap to see it again.", () => secret("Places", "Beach")],
    ["Say one clue each", "Prove you know the word without giving it away. You get two rounds.", () => cats([[0, '"sand"'], [1, '"nice"', "now"], [2, '"waves"']])],
    ["Vote for the faker", "If caught, the impostor gets one last chance to guess the word.", () => cats([[0, ""], [1, "3 votes", "now"], [2, "1 vote"]])],
  ],
  charades: [
    ["Act, don't talk", "Your phone shows a word. Act it out with no sounds and no pointing at things.", () => secret("Act this out", "A sleepy sloth")],
    ["Your team guesses", "Tap They got it for a point, or Skip for a new word. Each team has only a few skips.", () => cats([[0, "acting", "now"], [2, "guessing"], [4, "guessing"]])],
    ["Beat the clock", "Everyone gets a turn. The team with the most points wins.", () => `<div class="teams"><div class="p0"><b>Blue team</b><strong>7</strong></div><div class="p1"><b>Yellow team</b><strong>5</strong></div></div>`],
  ],
  taboo: [
    ["Describe the word", "Get your team to say it. You can't say the word or any banned word, and skips are limited.", () => secret("Describe this, but don't say", "Coffee", ["drink", "morning", "beans"])],
    ["Listen for slips", "The other team sees the same card. They buzz if you say a banned word and take the point.", () => cats([[0, "describing", "now"], [1, "listening"], [3, "listening"]])],
    ["Beat the clock", "Everyone gets a turn. The team with the most points wins.", () => `<div class="teams"><div class="p0"><b>Blue team</b><strong>6</strong></div><div class="p1"><b>Yellow team</b><strong>8</strong></div></div>`],
  ],
  dream: [
    ["Give a clue", "The host chooses Scrambled for mixed pictures and drawings, Dreamy for watercolors, or Meme for internet reactions. The storyteller gives a clue about one card.", () => cards([1])],
    ["Play a card that fits", "Everyone else plays a card from their phone. They get mixed up before the vote.", () => cards([4, 10, 1, 20])],
    ["Find the real one", "Vote for the storyteller's card. Clues that some cats get, but not all, score best.", () => cards([4, 10, 1, 20], 1)],
  ],
};
const STEP_MS = 9000;
export const guided = (g) => {
  const steps = GUIDES[g.id]; if (!steps) return g;
  const boss = (s) => (g.hosted ? "H" : s.boss), open = (s) => s.guide !== undefined;
  const next = (s, d) => { s.guide += d; s.gt = 0; if (s.guide >= steps.length) { delete s.guide; delete s.gt; } else s.guide = Math.max(0, s.guide); };
  return {
    ...g, steps,
    ...(g.may ? { may: (s, p, a) => !open(s) && g.may(s, p, a) } : {}),
    init: (n, plays) => { const s = g.init(n, plays); if (!g.hosted) { s.guide = 0; s.gt = 0; } return s; },
    who: (s) => (open(s) ? [] : g.who(s)),
    tick(s, dt) { if (!open(s)) { g.tick?.(s, dt); return; } if ((s.gt += dt) >= STEP_MS) next(s, 1); },
    act(s, p, a) {
      if (a.g) { if (open(s) && p === boss(s)) next(s, a.g === "skip" ? steps.length : a.g === "back" ? -1 : 1); return; }
      if (open(s)) return;
      g.act(s, p, a);
      if (g.hosted && a.h === "begin" && !s.setup) { s.guide = 0; s.gt = 0; }
    },
    guideWall(s) { const [t, text, art] = steps[s.guide]; s.art ??= {}; const pic = (s.art[s.guide] ??= art()); return `<div class="wl"><div class="wh"><b>${g.title}</b><span>How to play</span></div><div class="gd"><div class="gd-art">${pic}</div><div class="gd-text"><h3>${t}</h3><p>${text}</p><div class="gd-dots" aria-label="Step ${s.guide + 1} of ${steps.length}">${steps.map((_, i) => `<i class="${i === s.guide ? "on" : ""}"></i>`).join("")}</div></div></div></div>`; },
    guidePhone(s, p) {
      const [t, text] = steps[s.guide];
      return `<p class="lbl">How to play, ${s.guide + 1} of ${steps.length}</p><h3>${t}</h3><p>${text}</p>${p === boss(s) ? `<div class="row"><button ${act({ g: "back" })} ${s.guide ? "" : "disabled"}>Back</button><button class="go" ${act({ g: "next" })}>${s.guide === steps.length - 1 ? "Play" : "Next"}</button></div><button ${act({ g: "skip" })}>Skip the guide</button>` : `<p>${g.hosted ? "The host" : s.names[s.boss]} can skip this.</p>`}`;
    },
  };
};
