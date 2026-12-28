// The Kennko pixel cat and its cosmetics, drawn from character maps. Plain JavaScript: no imports, no DOM access.
// The website imports this file; the wall carries a byte-identical copy (wall/public/scene/cats.mjs, written by
// `npm run export-wall -w @kennko/cats`, never edited by hand). Types live beside it in pixel-cats.d.ts.

export const INK = "#1a2340";
export const BLUE = "#0055ff";
export const AMBER = "#ffb830";

// 14 x 16. o outline, f fur, d stripes, c/k head patches, w muzzle, p pink, e eyes, a chest (apron on a barista).
export const CAT_FRONT = [
  ".oo.......oo..",
  "ofpo.....opfo.",
  "offfooooofffo.",
  "occfdfdfdfkko.",
  "occcfffffkkko.",
  "offefffffeffo.",
  "offefffffeffo.",
  "offfwwpwwfffo.",
  ".offfwwwfffo..",
  "..ooooooooo...",
  "..offaaaffo...",
  ".offaaaaaffo..",
  ".offaaaaaffo.o",
  ".offaaaaaffoo.",
  "..ofoo.oofo...",
  "..oo....oo....",
];
export const CAT_W = CAT_FRONT[0].length;
export const CAT_H = CAT_FRONT.length;

// Body size variants sharing the exact same coat letters (o, f, d, c, k, w, p, e, a) so every coat and cosmetic fits.
// Each variant aligns its feet to y + CAT_H and centers horizontally on x + CAT_W / 2.
export const CAT_BODIES = {
  smol: {
    rows: [
      ".oo.....oo..",
      "ofpo...opfo.",
      "offoooooffo.",
      "occfdfdfkko.",
      "offefffeffo.",
      "offefffeffo.",
      "offfwpwfffo.",
      ".offwwwffo..",
      "..ooooooo...",
      "..ofaaafo.o.",
      "..ofaaafoo..",
      "..ofooofo...",
      "..oo...oo...",
    ],
    w: 12, h: 13, blinkRow: 5, headDx: 0, headDy: 2, neckDy: 2, heldDx: -1, heldDy: 1, visorY: 2, apronCols: [3, 7], apronTop: 9, apronBot: 12,
  },
  classic: {
    rows: CAT_FRONT,
    w: CAT_W, h: CAT_H, blinkRow: 6, headDx: 0, headDy: 0, neckDy: 0, heldDx: 0, heldDy: 0, visorY: 2, apronCols: [3, 9], apronTop: 10, apronBot: 15,
  },
  tall: {
    rows: [
      ".oo.....oo..",
      "ofpo...opfo.",
      "offo...offo.",
      "offoooooffo.",
      "occfdfdfkko.",
      "occcfffkkko.",
      "offefffeffo.",
      "offefffeffo.",
      "offfwpwfffo.",
      ".offwwwffo..",
      "..ooooooo...",
      "..ofaaafo...",
      "..ofaaafo..o",
      "..ofaaafo..o",
      "..ofaaafo.o.",
      "..ofaaafoo..",
      "..ofooofo...",
      "..ofo.ofo...",
      "..oo...oo...",
    ],
    w: 12, h: 19, blinkRow: 7, headDx: 0, headDy: -2, neckDy: -2, heldDx: -1, heldDy: 0, visorY: 3, apronCols: [3, 7], apronTop: 11, apronBot: 16,
  },
  chubby: {
    rows: [
      "..oo........oo...",
      ".ofpo......opfo..",
      ".offfoooooofffo..",
      ".occfdfdfdfkkko..",
      "oocccffffffkkkoo.",
      "offfeffffffefffo.",
      "offfeffffffefffo.",
      "offffwwppwwffffo.",
      ".offffwwwwffffo..",
      "..oooooooooooo...",
      ".offfaaaaaafffo..",
      "offfaaaaaaaafffo.",
      "offfaaaaaaaafffoo",
      "offfaaaaaaaafffo.",
      ".offfaaaaaafffo..",
      "..ooo......ooo...",
    ],
    w: 17, h: 16, blinkRow: 6, headDx: 0, headDy: 0, neckDy: 0, heldDx: 2, heldDy: 0, visorY: 2, apronCols: [4, 11], apronTop: 10, apronBot: 15,
  },
  fat: {
    rows: [
      "...oo........oo....",
      "..ofpo......opfo...",
      "..offfoooooofffo...",
      ".ooccfdfdfdfkkkoo..",
      ".occccffffffkkkko..",
      ".offooffffffooffo..",
      ".offfeffffffefffo..",
      ".offffwwppwwffffo..",
      "..offffwwwwffffo...",
      "..oooooooooooooo...",
      ".offfaaaaaaaafffo..",
      "offfaaaaaaaaaafffo.",
      "offfaaaaaaaaaafffoo",
      "offfaaaaaaaaaafffo.",
      "offfaaaaaaaaaafffo.",
      ".offoaaaaaaaaoffo..",
      "..ooo..oooo..ooo...",
    ],
    w: 19, h: 17, blinkRow: 6, headDx: 0, headDy: -1, neckDy: -1, heldDx: 3, heldDy: 0, visorY: 2, apronCols: [5, 13], apronTop: 10, apronBot: 16,
  },
};
export const BODY_KEYS = Object.keys(CAT_BODIES);

const coat = (f, o) => ({ o: INK, f, d: f, c: f, k: f, w: "#ffffff", p: "#ff9db0", e: INK, a: "#ffffff", ...o });
export const COAT_COLOURS = {
  ginger: coat("#f2a03c", { d: "#c9701c", w: "#fff3df", a: "#fff3df" }),
  tuxedo: coat("#343846", { e: "#ffe066", a: "#ffffff" }),
  tabby: coat("#a4a9b8", { d: "#6f7489", a: "#e4e7ef", w: "#f3f4f8" }),
  white: coat("#fbfbfd", { d: "#fbfbfd", a: "#eceef5", w: "#ffffff", e: "#2a7fd6" }),
  calico: coat("#fbf6ea", { c: "#f09a3e", k: "#4a4350", a: "#fbf6ea" }),
  siamese: coat("#f1e2c9", { c: "#7a5a48", k: "#7a5a48", w: "#7a5a48", p: "#5c4034", e: "#2a7fd6", a: "#f1e2c9" }),
  black: coat("#3b3d4d", { e: "#9be36a", w: "#3b3d4d", a: "#3b3d4d", p: "#7a6a80" }),
  cream: coat("#f6dba8", { d: "#e2bb78", w: "#fffaf0", a: "#fffaf0" }),
};

export const SLOTS = ["coat", "hat", "face", "neck", "held"];
export const COAT_KEYS = Object.keys(COAT_COLOURS);

// Cosmetic overlays. rows: character map, "." is clear; colours: char -> colour; (dx, dy) is the top-left against the
// cat's top-left. Hats rise above row 0 (dy < 0) and held items reach past column 13.
const WHITE = "#ffffff";
export const COSMETICS = {
  // hats
  beanie: { slot: "hat", dx: 1, dy: -1, colours: { o: INK, a: AMBER, b: BLUE, w: WHITE },
    rows: ["....oaao....", "..oobbbboo..", ".obbbbbbbbo.", "owwwwwwwwwwo"] },
  "party-hat": { slot: "hat", dx: 4, dy: -3, colours: { o: INK, a: AMBER, b: BLUE },
    rows: ["..a..", ".obo.", ".oao.", "obbbo", "ooooo"] },
  visor: { slot: "hat", dx: 1, dy: 2, colours: { b: BLUE, o: INK },
    rows: ["bbbbbbbbbbb", ".ooooooooo."] },
  "flower-crown": { slot: "hat", dx: 1, dy: 1, colours: { g: "#3fae5a", p: "#ff6f91", a: AMBER, w: WHITE },
    rows: [".p...a...p..", "gpgagwgagpg."] },
  crown: { slot: "hat", dx: 2, dy: -1, colours: { a: AMBER, d: "#c77d00", r: "#e5384f" },
    rows: ["a...aa...a", "aa.aaaa.aa", "aaaaaaaaaa", "dddrddrddd"] },
  "doom-hood": { slot: "hat", dx: 0, dy: -2, colours: { o: INK, g: "#146c3a", l: "#22c55e", d: "#0a361d" },
    rows: [
      "....ooooo....",
      "..oogllggoo..",
      ".ogllggggggo.",
      "ogllggggggggo",
      "oggdddddddggo",
      "ogd.......dgo",
      "ogd.......dgo",
      "og.........go",
      "og.........go",
      ".o.........o.",
    ] },
  "iron-helm": { slot: "hat", dx: 1, dy: 0, colours: { o: INK, r: "#c81e1e", h: "#ef4444", y: "#f5c451", d: "#d97706", c: "#67e8f9", w: WHITE },
    rows: [
      "..ooooooo..",
      ".orrhrrrro.",
      "oryyrrryyro",
      "oryyyyyyyro",
      "oryyyyyyyro",
      "orwcyyycwro",
      "oryyydyyyro",
      ".oryyryyro.",
      "..oorrroo..",
    ] },
  "cap-helm": { slot: "hat", dx: 0, dy: -1, colours: { o: INK, b: "#1d4ed8", w: WHITE, d: "#1e3a8a" },
    rows: [
      "...ooooooo...",
      "..obbbwbbbo..",
      "w.obbwwwbbo.w",
      "wwobwbbbwboww",
      ".wobbbbbbbow.",
      "..obd...dbo..",
      "..ob.....bo..",
      "..oo.....oo..",
    ] },
  "thor-helm": { slot: "hat", dx: 0, dy: -3, colours: { o: INK, s: "#cbd5e1", d: "#64748b", w: WHITE },
    rows: [
      "ww.........ww",
      ".ww.ooooo.ww.",
      ".wwoswwssoww.",
      "..wosssssow..",
      "..ossssssso..",
      "..odddddddo..",
      "..ooo.d.ooo..",
    ] },
  "wolverine-mask": { slot: "hat", dx: 0, dy: -2, colours: { o: INK, y: "#facc15", k: "#111827", w: WHITE },
    rows: [
      "kk.........kk",
      "kkk.ooooo.kkk",
      "kkkyyyyyyykkk",
      ".kkyyyyyyykk.",
      ".kkyyyyyyykk.",
      ".kkyyyyyyykk.",
      ".kkkyyyyykkk.",
      ".kkwkyyykwkk.",
      "..kkk...kkk..",
      "..kk.....kk..",
    ] },
  "magneto-helm": { slot: "hat", dx: 0, dy: -1, colours: { o: INK, r: "#b91c1c", p: "#9333ea" },
    rows: [
      "...ooooooo...",
      "..orrrprrro..",
      ".orrrppprrro.",
      ".orppprpppro.",
      ".orrppppppro.",
      ".orrp...prro.",
      ".orr.....rro.",
      "..or.....ro..",
      "..oop...poo..",
    ] },
  // anime hats — One Piece
  "luffy-straw-hat": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, y: "#facc15", h: "#fef08a", d: "#ca8a04", r: "#dc2626" },
    rows: [
      "....ooooooo....",
      "...oyyyhyyyo...",
      "..orrrrrrrrro..",
      "ooyyyyyyyyyyyoo",
      ".oodddddddddoo.",
    ] },
  "zoro-bandana": { slot: "hat", dx: 0, dy: 0, colours: { o: INK, g: "#14532d", l: "#22c55e" },
    rows: [
      "..ooooooooo...",
      ".ogllggggggo..",
      "oggggggggggogo",
      ".oooooooooo.oo",
    ] },
  "usopp-goggles": { slot: "hat", dx: 0, dy: 0, colours: { o: INK, g: "#4d7c0f", y: "#ca8a04", c: "#38bdf8", w: WHITE },
    rows: [
      ".oooo...oooo.",
      "oycwyoooycwyo",
      "gyccygggyccyg",
      ".oooo...oooo.",
    ] },
  "chopper-hat": { slot: "hat", dx: -1, dy: -4, colours: { o: INK, b: "#92400e", p: "#f472b6", w: WHITE },
    rows: [
      "b...ooooooo...b",
      "bb.opppppppo.bb",
      ".bboppwpwppobb.",
      "..bopppwpppob..",
      "..ooppwpwppoo..",
      ".opppppppppppo.",
      ".ooooooooooooo.",
    ] },
  "robin-cowboy-hat": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, w: WHITE, s: "#cbd5e1", p: "#7e22ce" },
    rows: [
      "...oooo.oooo...",
      "..owwwwwwwwwo..",
      "..opppppppppo..",
      "oowwwwwwwwwwwoo",
      ".oosssssssssoo.",
    ] },
  "brook-afro": { slot: "hat", dx: 0, dy: -5, colours: { o: INK, k: "#1e1b2e", h: "#4c4666", a: AMBER },
    rows: [
      "....a.a.a....",
      "....aaaaa....",
      "..ookkkkkoo..",
      ".okhkkkkkkko.",
      "okhkkkkkkkkko",
      "okkkkkkkkkkko",
      ".okkkkkkkkko.",
      "..ooooooooo..",
    ] },
  // anime hats & wigs — Naruto
  "leaf-headband": { slot: "hat", dx: 0, dy: 1, colours: { o: INK, b: "#1e3a8a", s: "#cbd5e1", w: WHITE },
    rows: [
      "oobbooooobboo",
      "obbsoswsosbbo",
      "oobbooooobboo",
    ] },
  "naruto-hair": { slot: "hat", dx: -1, dy: -4, colours: { o: INK, y: "#facc15", h: "#fef08a", b: "#1e3a8a", s: "#cbd5e1", w: WHITE },
    rows: [
      "...o..ooo..o...",
      ".o.oyoyhyoyo.o.",
      "oyoyyyyhyyyyoyo",
      ".oyyyyyyyyyyyo.",
      ".oyyyoooooyyyo.",
      ".obbsoswsosbbo.",
      ".oybooooooobyo.",
      "..oo.......oo..",
    ] },
  "sasuke-hair": { slot: "hat", dx: -1, dy: -3, colours: { o: INK, k: "#18181b", h: "#3b4252" },
    rows: [
      "..o..oo.oo..o..",
      ".okoohk.khooko.",
      "okkkkhkkkhkkkko",
      ".okkkkkkkkkkko.",
      ".okkkoooookkko.",
      ".okko..o..okko.",
      ".okko.....okko.",
      ".oko.......oko.",
      "..o.........o..",
    ] },
  "sakura-headband": { slot: "hat", dx: 0, dy: 0, colours: { o: INK, r: "#dc2626", s: "#cbd5e1", w: WHITE },
    rows: [
      ".orrooooorro.",
      "orrsoswsosrro",
      ".orrooooorro.",
    ] },
  "sakura-hair": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, p: "#f472b6", h: "#fbcfe8", r: "#dc2626", s: "#cbd5e1" },
    rows: [
      "...ooooooooo...",
      "..opphhhhhppo..",
      ".orrrsssssrrro.",
      ".opppppppppppo.",
      ".opppooooopppo.",
      ".oppo.....oppo.",
      ".oppo.....oppo.",
      ".opho.....ohpo.",
      "..oo.......oo..",
    ] },
  "rock-lee-hair": { slot: "hat", dx: 0, dy: -2, colours: { o: INK, k: "#111827", w: WHITE },
    rows: [
      "...ooooooo...",
      "..okkkkkkko..",
      ".okwwkkkwwko.",
      "okkkkkkkkkkko",
      "ooooooooooooo",
    ] },
  "akatsuki-hat": { slot: "hat", dx: -1, dy: -3, colours: { o: INK, y: "#fde047", d: "#ca8a04", w: WHITE, r: "#dc2626" },
    rows: [
      "......ooo......",
      "....ooyyyoo....",
      "..ooyydydyyoo..",
      "ooyydyyyyydyyoo",
      "owooooooooooowo",
      ".r...........r.",
      ".w...........w.",
    ] },
  "madara-hair": { slot: "hat", dx: -1, dy: -3, colours: { o: INK, k: "#18181b", h: "#3f3f46" },
    rows: [
      "..o...ooo...o..",
      ".oko.okkko.oko.",
      "okkkoohkhoookko",
      "okkkkkkkkkkkkko",
      "okkkkoooookkkko",
      "okkko.....okkko",
      "okko.......okko",
      "oko.........oko",
      ".o...........o.",
    ] },
  // anime hats & wigs — Dragon Ball
  "goku-hair": { slot: "hat", dx: -2, dy: -4, colours: { o: INK, k: "#18181b", h: "#3f3f46" },
    rows: [
      "......o...o......",
      "..oo.oko.oko..o..",
      ".okkookhkokkooko.",
      "okkkkkhkhkkkkkkko",
      ".okkkkkkkkkkkkko.",
      "okkkkkoooookkkkko",
      ".oo..o.o.o..ooo..",
      ".....o...o.......",
    ] },
  "ssj-hair": { slot: "hat", dx: -1, dy: -5, colours: { o: INK, y: "#facc15", h: "#fef08a", d: "#eab308" },
    rows: [
      "......o.o......",
      "...o.oyyyo.o...",
      ".o.oyoyhyoyo.o.",
      "oyoyyyyhyyyyoyo",
      ".oyyyhyyyhyyyo.",
      "oyyyyydydyyyyyo",
      ".ooyyydydyyyoo.",
      "..oo..o.o..oo..",
    ] },
  "vegeta-hair": { slot: "hat", dx: -1, dy: -5, colours: { o: INK, k: "#18181b", h: "#3f3f46" },
    rows: [
      "......ooo......",
      "....ookhkoo....",
      "...okkkhkkko...",
      "..okkhkkkhkko..",
      ".okkkkkkkkkkko.",
      ".okkkkkkkkkkko.",
      ".okkkkoookkkko.",
      ".okko..o..okko.",
      "..oo.......oo..",
    ] },
  "trunks-hair": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, p: "#a78bfa", h: "#ddd6fe", d: "#7c3aed" },
    rows: [
      "...ooooooooo...",
      "..opphhhhhppo..",
      ".opppppppppppo.",
      ".oppppdodppppo.",
      ".opppo...opppo.",
      ".opdo.....odpo.",
      ".oppo.....oppo.",
      ".odo.......odo.",
      "..o.........o..",
    ] },
  "piccolo-turban": { slot: "hat", dx: 0, dy: -3, colours: { o: INK, w: WHITE, s: "#cbd5e1", p: "#7e22ce" },
    rows: [
      "...ooooooo...",
      "..owwswwswo..",
      ".owwwpwpwwwo.",
      "owwwspppswwwo",
      "ossssssssssso",
      ".ooooooooooo.",
    ] },
  // anime hats & wigs — Frieren
  "frieren-hair": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, w: "#f8fafc", s: "#cbd5e1", d: "#94a3b8", e: "#fcd9c0", r: "#334155" },
    rows: [
      "...ooooooooo...",
      "..owwwwwwwwwo..",
      ".owwswwswwswwo.",
      ".owwwwsoswwwwo.",
      "ooswwooooowwsoo",
      "oeeos.....soeeo",
      ".ooro.....oroo.",
      ".owwo.....owwo.",
      ".owso.....oswo.",
      ".owso.....oswo.",
      ".osdo.....odso.",
      "..oo.......oo..",
    ] },
  "fern-hairpin": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, p: "#4c1d95", h: "#7c3aed", d: "#2e1065", w: "#f8fafc", l: "#e9d5ff" },
    rows: [
      "...ooooooooo...",
      "..opppphhpppo..",
      ".opppppppowlwo.",
      ".opppppppowwlo.",
      ".opppooooooppo.",
      ".opdo.....odpo.",
      ".oppo.....oppo.",
      ".opdo.....odpo.",
      ".oppo.....oppo.",
      ".opdo.....odpo.",
      ".oppo.....oppo.",
      ".opdo.....odpo.",
      ".opdo.....odpo.",
      "..oo.......oo..",
    ] },
  "stark-hair": { slot: "hat", dx: -1, dy: -3, colours: { o: INK, r: "#dc2626", h: "#ef4444", d: "#991b1b", k: "#18181b" },
    rows: [
      "...o..ooo..o...",
      "..oroohhhooro..",
      ".orrrhrhrhrrro.",
      "orrrrrrrrrrrrro",
      ".orrdrrkrrdrro.",
      ".okro.oro.orko.",
      ".okko.....okko.",
      ".okro.....orko.",
      "..oo.......oo..",
    ] },
  "himmel-hair": { slot: "hat", dx: -1, dy: -2, colours: { o: INK, b: "#60a5fa", h: "#bfdbfe", d: "#2563eb" },
    rows: [
      "...ooooooooo...",
      "..obbhhhhhbbo..",
      ".obbbbbbbbbbbo.",
      ".obbbbdhdbbbbo.",
      ".odbo.obo.obdo.",
      ".obdo.....odbo.",
      ".odo.......odo.",
      "..o.........o..",
    ] },
  "eisen-helm": { slot: "hat", dx: -1, dy: -3, colours: { o: INK, w: "#f8fafc", s: "#94a3b8", h: "#e2e8f0", d: "#475569" },
    rows: [
      "oo...........oo",
      "owo..ooooo..owo",
      ".owwosssssowwo.",
      "..oosshhhssoo..",
      "..ossssssssso..",
      "..odddddddddo..",
    ] },
  // face
  blush: { slot: "face", dx: 2, dy: 7, colours: { p: "#ff8fa3" },
    rows: ["pp.....pp"] },
  "round-glasses": { slot: "face", dx: 2, dy: 4, colours: { b: BLUE },
    rows: ["bbb...bbb", "b.bbbbb.b", "b.b...b.b", "bbb...bbb"] },
  sunnies: { slot: "face", dx: 2, dy: 5, colours: { k: "#10162f", w: WHITE },
    rows: ["kwkkkkkwk", ".kkk.kkk."] },
  "doom-mask": { slot: "face", dx: 2, dy: 3, colours: { o: INK, s: "#cbd5e1", h: "#f1f5f9", d: "#64748b", m: "#334155", g: "#4ade80", k: "#0f172a" },
    rows: [
      ".osshsso.",
      "ossssssso",
      "ogkssskgo",
      "ossssssso",
      "osdmdmdso",
      ".ooooooo.",
    ] },
  "spidey-mask": { slot: "face", dx: 1, dy: 2, colours: { o: INK, r: "#dc2626", d: "#991b1b", k: "#0f172a", w: WHITE },
    rows: [
      "..ooooooo..",
      ".orrdrdrro.",
      "orkkrdrkkro",
      "orkwwrwwkro",
      "orkkwrwkkro",
      ".orrdrdrro.",
      "..ooooooo..",
    ] },
  "cyclops-visor": { slot: "face", dx: 1, dy: 4, colours: { o: INK, y: "#f5c451", r: "#ef4444", h: "#fca5a5" },
    rows: [
      "oyyyyyyyyyo",
      "yrrhhhhhrry",
      "oyyyyyyyyyo",
    ] },
  // anime face — One Piece, Naruto, Dragon Ball
  "franky-shades": { slot: "face", dx: 1, dy: 5, colours: { k: "#0f172a", w: WHITE },
    rows: [
      "kkkkkkkkkkk",
      ".kwk...kwk.",
      "..k.....k..",
    ] },
  "naruto-whiskers": { slot: "face", dx: 1, dy: 6, colours: { o: INK },
    rows: [
      "oo.......oo",
      "...........",
      ".oo.....oo.",
    ] },
  sharingan: { slot: "face", dx: 3, dy: 5, colours: { r: "#ef4444", d: "#991b1b", k: "#0f172a" },
    rows: [
      "rk...kr",
      "dr...rd",
    ] },
  "sakura-seal": { slot: "face", dx: 2, dy: 3, colours: { p: "#7c3aed", l: "#c084fc", b: "#ff8fa3" },
    rows: [
      "....p....",
      "...plp...",
      "....p....",
      ".........",
      "bb.....bb",
    ] },
  "rock-lee-brows": { slot: "face", dx: 2, dy: 3, colours: { k: "#0f172a", h: "#334155" },
    rows: [
      ".hk...kh.",
      "kkk...kkk",
    ] },
  scouter: { slot: "face", dx: 0, dy: 4, colours: { o: INK, w: WHITE, r: "#ef4444", g: "#22c55e", l: "#bbf7d0" },
    rows: [
      "owwoooo.",
      "orogllgo",
      "owoggggo",
      ".oooooo.",
    ] },
  // neck
  bandana: { slot: "neck", dx: 2, dy: 9, colours: { a: AMBER },
    rows: ["aaaaaaaaa", ".aaaaaaa.", "..aaaaa..", "...aaa...", "....a...."] },
  "bow-tie": { slot: "neck", dx: 3, dy: 9, colours: { b: BLUE, o: INK },
    rows: ["bbbobbb", ".bbobb."] },
  "bell-collar": { slot: "neck", dx: 2, dy: 9, colours: { b: BLUE, a: AMBER, d: "#c77d00" },
    rows: ["bbbbbbbbb", "....a....", "....d...."] },
  "checkered-scarf": { slot: "neck", dx: 2, dy: 9, colours: { b: BLUE, w: WHITE, a: AMBER },
    rows: ["bwbwbwbwb", "wbwbwbwbw", "..bwa....", "..wab...."] },
  "doom-cloak": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, g: "#146c3a", d: "#64748b", y: "#f5c451" },
    rows: [
      ".ogggggggo.",
      "ogyyyyyyygo",
      "oggdddddggo",
      "oggdddddggo",
      "oggdddddggo",
      ".oo.....oo.",
    ] },
  "strange-cloak": { slot: "neck", dx: 0, dy: 7, colours: { o: INK, r: "#b91c1c", y: "#f5c451", b: "#1d4ed8", g: "#4ade80" },
    rows: [
      "yo.........oy",
      "yro.......ory",
      ".oroyyyyyoro.",
      ".orrbbybbrro.",
      ".orrbggbbrro.",
      ".orrbbybbrro.",
      ".orrbbbbbrro.",
      "..oo.....oo..",
    ] },
  "x-cape": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, p: "#7e22ce", r: "#b91c1c", y: "#f5c451" },
    rows: [
      ".opppppppo.",
      "opppyyypppo",
      "opprrrrrppo",
      "opprrrrrppo",
      "opprrrrrppo",
      ".oo.....oo.",
    ] },
  // anime neck — One Piece
  "luffy-vest": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, r: "#dc2626", d: "#991b1b", y: "#facc15" },
    rows: [
      "..oorrr.rrroo..",
      ".orrrry.yrrrro.",
      "orrdrry.yrrdrro",
      "orrdrrr.rrrdrro",
      "oyyoyyyyyyyoyyo",
      ".oo.ooooooo.oo.",
    ] },
  "sanji-suit": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, k: "#1e293b", h: "#334155", b: "#38bdf8", w: WHITE, y: "#facc15" },
    rows: [
      "..ookkbkbkkoo..",
      ".okkkkbkbkkkko.",
      "okhkkkykykkkhko",
      "okhkkkkkkkkkhko",
      "owwokkykykkowwo",
      ".oo.ooooooo.oo.",
    ] },
  "jinbe-haori": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, a: "#f97316", y: "#fde047", r: "#dc2626", k: "#1e293b" },
    rows: [
      "..ooaaaraaaoo..",
      ".oaaayararayao.",
      "oayaaarrraaayao",
      "oaaokkkkkkkoaao",
      "orroyaaraayorro",
      ".oo.ooooooo.oo.",
    ] },
  // anime neck — Naruto
  "naruto-jacket": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, a: "#f97316", k: "#1e293b", w: WHITE, r: "#ef4444" },
    rows: [
      "..oowwwkwwwoo..",
      ".okkkkkakkkkko.",
      "okkkaaaawaaakko",
      "oaaaoaarwraoaao",
      "oaaaoaaawaaoaao",
      ".oo.ooooooo.oo.",
    ] },
  "sasuke-cloak": { slot: "neck", dx: -1, dy: 8, colours: { o: INK, w: "#f1f5f9", s: "#cbd5e1", p: "#7c3aed", l: "#a855f7", r: "#dc2626" },
    rows: [
      ".oo.........oo.",
      ".owo.......owo.",
      ".owwwo...owwwo.",
      "owwswwwrwwwswwo",
      "owwsopplplposwo",
      "osssowsspssosso",
      ".oo.ooooooo.oo.",
    ] },
  "sakura-vest": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, p: "#e11d48", h: "#fb7185", w: WHITE, k: "#1e293b" },
    rows: [
      ".owwwwwwwo.",
      "opppphppppo",
      "opppppppppo",
      "opphppphppo",
      "owwkkkkkwwo",
      ".ooooooooo.",
    ] },
  "rock-lee-suit": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, g: "#16a34a", l: "#4ade80", r: "#dc2626", w: WHITE },
    rows: [
      "..oogggggggoo..",
      ".oggglggglgggo.",
      "ogglggggggglggo",
      "oggorrrrrrroggo",
      "owwoggggrggowwo",
      ".oo.ooooooo.oo.",
    ] },
  "akatsuki-cloak": { slot: "neck", dx: -2, dy: 7, colours: { o: INK, k: "#18181b", h: "#334155", r: "#ef4444", w: WHITE },
    rows: [
      "..oo.........oo..",
      "..oro.......oro..",
      ".okkrkoooookrkko.",
      "ohkwrwkkkkkwrwkho",
      "ohkrrrkkkkkrrrkho",
      "ohkkkkkwrwkkkkkho",
      "ohkkkkkrrrkkkkkho",
      ".ooooooooooooooo.",
    ] },
  "madara-armor": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, r: "#b91c1c", h: "#ef4444", k: "#18181b", y: "#f5c451" },
    rows: [
      "..ookkkkkkkoo..",
      ".orrrhryrhrrro.",
      "orhkokrrrkokhro",
      "okkkorrrrrokkko",
      "okkkokrrrkokkko",
      ".oo.ooooooo.oo.",
    ] },
  // anime neck — Dragon Ball
  "goku-gi": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, a: "#f97316", b: "#1d4ed8", w: WHITE },
    rows: [
      "..ooabbbbbaoo..",
      ".oaaaabbbaaaao.",
      "obaaoaabawaaabo",
      "obbbobbbbbbobbo",
      "obbooaaabaaobbo",
      ".oo.ooooooo.oo.",
    ] },
  "saiyan-armor": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, w: WHITE, y: "#f59e0b", b: "#1d4ed8", s: "#cbd5e1" },
    rows: [
      "oowwwoobboowwwo",
      "owwwyyyyyyywwwo",
      "obbowwswwwswbbo",
      "obbowwyyyyywbbo",
      "owwobbbbbbbowwo",
      ".oo.ooooooo.oo.",
    ] },
  "piccolo-cape": { slot: "neck", dx: -1, dy: 8, colours: { o: INK, w: WHITE, s: "#cbd5e1", p: "#6d28d9", r: "#dc2626" },
    rows: [
      "oooo.......oooo",
      "owwwooooooowwwo",
      "owwwwpppppwwwwo",
      "owsowwpppwwoswo",
      "oppowwrrrrrwppo",
      "oppowsppppsoppo",
      ".oo.ooooooo.oo.",
    ] },
  "trunks-jacket": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, b: "#6366f1", l: "#818cf8", k: "#18181b", y: "#facc15" },
    rows: [
      "..oobbbkbbboo..",
      ".oblbbkkkbbblo.",
      "oblbobkkkbboblo",
      "obbbobkkkbbobbo",
      "obbbokkkkykobbo",
      ".oo.ooooooo.oo.",
    ] },
  // anime neck — Haikyuu!! short-sleeved jerseys
  "karasuno-jersey": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, k: "#18181b", a: "#f97316", w: WHITE },
    rows: [
      "..ooaka.akaoo..",
      ".oaaakkkkkaaao.",
      "oaakakwkwkakaao",
      "oo.oakwkwkao.oo",
      "...oakkkkkao...",
      "...ooooooooo...",
    ] },
  "karasuno-libero": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, a: "#f97316", k: "#18181b", w: WHITE },
    rows: [
      "..ookaa.aakoo..",
      ".okkaaaaaakkko.",
      "okkakaawaakakko",
      "oo.okaawwwko.oo",
      "...okkaaaako...",
      "...ooooooooo...",
    ] },
  "nekoma-jersey": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, r: "#dc2626", k: "#18181b", w: WHITE },
    rows: [
      "..ookrr.rrkoo..",
      ".okkrrrrrrrkko.",
      "okkrkrwrwrkrkko",
      "oo.orrrwwwro.oo",
      "...okrrrrrko...",
      "...ooooooooo...",
    ] },
  "aoba-johsai-jersey": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, w: WHITE, t: "#2dd4bf", n: "#1e3a8a" },
    rows: [
      "..ootww.wwtoo..",
      ".ottwwwwwwwtto.",
      "ottwtwtnntwttto",
      "oo.owwwnwnwo.oo",
      "...ottttttto...",
      "...ooooooooo...",
    ] },
  "fukurodani-jersey": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, w: WHITE, k: "#18181b", y: "#f59e0b" },
    rows: [
      "..ookyy.yykoo..",
      ".okkwwwwwwwkko.",
      "okkywkwkwkwykko",
      "oo.okwwkwwko.oo",
      "...okkwwwkko...",
      "...ooooooooo...",
    ] },
  "shiratorizawa-jersey": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, w: WHITE, p: "#6b21a8", l: "#a855f7" },
    rows: [
      "..oopww.wwpoo..",
      ".oppwwwwwwwppo.",
      "opppwpwlwpwpppo",
      "oo.owpwwwpwo.oo",
      "...oppwwwppo...",
      "...ooooooooo...",
    ] },
  "inarizaki-jersey": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, k: "#18181b", m: "#881337", w: WHITE },
    rows: [
      "..oomkk.kkmoo..",
      ".ommkkkkkkkmmo.",
      "ommkkwkkwkkkmmo",
      "oo.okmwwwmko.oo",
      "...ommkkkmmo...",
      "...ooooooooo...",
    ] },
  // anime neck — Frieren
  "frieren-robe": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, w: WHITE, y: "#f59e0b", b: "#38bdf8", s: "#cbd5e1" },
    rows: [
      "..oowbwbwbwoo..",
      ".owwwyyyyywwwo.",
      "owwsowwbwbwoswo",
      "owwsowwswwsoswo",
      "oyywowwyyyyowyo",
      ".oo.ooooooo.oo.",
    ] },
  "fern-coat": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, k: "#1e1b2e", h: "#334155", w: WHITE, s: "#cbd5e1", p: "#a855f7" },
    rows: [
      "..ookwwwwwkoo..",
      ".okkkkwpwkkkko.",
      "okhkokwwwkokhko",
      "okhkokwswkokhko",
      "okkkokwwwkokkko",
      ".oo.ooooooo.oo.",
    ] },
  "stark-coat": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, r: "#b91c1c", h: "#ef4444", k: "#18181b", w: WHITE },
    rows: [
      "..oowwwwwwwwo..",
      ".orrhkkkkkhrro.",
      "orhrorkkkrorhro",
      "orrrorkwkrorrro",
      "orrrorkkkrorrro",
      ".oo.ooooooo.oo.",
    ] },
  "himmel-cape": { slot: "neck", dx: -1, dy: 8, colours: { o: INK, b: "#1d4ed8", l: "#3b82f6", w: WHITE, y: "#facc15" },
    rows: [
      ".oo.........oo.",
      ".obo.......obo.",
      ".obboyyyyyobbo.",
      "obblowwywwolbbo",
      "obblolwwwlolbbo",
      "obbbowwwwwobbbo",
      ".oo.ooooooo.oo.",
    ] },
  "heiter-robe": { slot: "neck", dx: -1, dy: 9, colours: { o: INK, g: "#15803d", l: "#4ade80", w: WHITE, y: "#facc15" },
    rows: [
      "..oowwwywwwoo..",
      ".oggggwywggggo.",
      "ogglgowwoggglgo",
      "oggggowwogggggo",
      "owwgogyyygogwwo",
      ".oo.ooooooo.oo.",
    ] },
  // NBA legend jerseys
  "curry-jersey": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, b: "#1d4ed8", y: "#facc15", w: WHITE },
    rows: [
      ".oyb...byo.",
      "obbbyyybbbo",
      "obbywwwybbo",
      "obbbyyybbbo",
      "oybbbbbbbyo",
      ".ooooooooo.",
    ] },
  "lebron-jersey": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, y: "#facc15", p: "#6b21a8", w: WHITE },
    rows: [
      ".opy...ypo.",
      "oyyyyyyyyyo",
      "oyypwpwpyyo",
      "oyyppwppyyo",
      "opyyyyyyypo",
      ".ooooooooo.",
    ] },
  "jordan-jersey": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, r: "#dc2626", k: "#18181b", w: WHITE },
    rows: [
      ".okr...rko.",
      "okwrrrrrwko",
      "orrwwkwwrro",
      "orrrwkwrrro",
      "okwrrrrrwko",
      ".ooooooooo.",
    ] },
  "kobe-jersey": { slot: "neck", dx: 1, dy: 9, colours: { o: INK, p: "#6b21a8", y: "#facc15", w: WHITE },
    rows: [
      ".oyp...pyo.",
      "opppppppppo",
      "oppywywyppo",
      "oppywwwyppo",
      "oypppppppyo",
      ".ooooooooo.",
    ] },
  // held: in the paw on the cat's right
  "kennko-cup": { slot: "held", dx: 11, dy: 9, colours: { o: INK, w: WHITE, b: BLUE },
    rows: ["wwww", "owwo", "obbo", "obbo", "owwo", "oooo"] },
  croissant: { slot: "held", dx: 10, dy: 10, colours: { o: INK, t: "#d98a2b", u: "#f2b04c" },
    rows: [".ooo.", "outuo", "otuto", ".ooo."] },
  fish: { slot: "held", dx: 9, dy: 11, colours: { o: INK, e: WHITE, l: "#7fb2ff" },
    rows: [".oooo.oo", "oellllo.", ".oooo.oo"] },
  "cap-shield": { slot: "held", dx: 7, dy: 7, colours: { o: INK, r: "#dc2626", w: WHITE, b: "#1d4ed8" },
    rows: [
      "..ooooo..",
      ".orrrrro.",
      "orwwwwwro",
      "orwbbbwro",
      "orwbwbwro",
      "orwbbbwro",
      "orwwwwwro",
      ".orrrrro.",
      "..ooooo..",
    ] },
  mjolnir: { slot: "held", dx: 9, dy: 6, colours: { o: INK, s: "#cbd5e1", h: "#f8fafc", d: "#64748b", b: "#92400e", l: "#d97706" },
    rows: [
      ".ooooo.",
      "ohhhhso",
      "ossssso",
      "odddddo",
      ".ooooo.",
      "...b...",
      "...l...",
      "...b...",
      "..ooo..",
    ] },
  "wolverine-claws": { slot: "held", dx: 10, dy: 7, colours: { o: INK, h: "#f8fafc", s: "#94a3b8", b: "#1d4ed8", y: "#facc15" },
    rows: [
      ".h.h.h",
      ".h.h.h",
      ".s.s.s",
      "oshsho",
      "obbbbo",
      "oyyyyo",
      ".oooo.",
    ] },
  "gambit-cards": { slot: "held", dx: 9, dy: 7, colours: { o: INK, m: "#f472b6", w: WHITE, r: "#e11d48" },
    rows: [
      ".mmmmm.",
      "mowwwom",
      "mowrwom",
      "morrrom",
      "mowrwom",
      "mowwwom",
      ".mmmmm.",
    ] },
  // anime held — One Piece (Santoryu: Enma in left paw, Sandai in right paw, Wado Ichimonji in mouth)
  "zoro-katana": { slot: "held", dx: -5, dy: 5, colours: { o: INK, s: "#f1f5f9", d: "#94a3b8", y: "#facc15", w: WHITE, p: "#9333ea", r: "#dc2626" },
    rows: [
      "oo...................oo",
      "oso.....owwysssssso.oso",
      ".oso....ooodddddddooso.",
      "..oso.............oso..",
      "...oso...........oso...",
      "....oy...........yo....",
      "....opo.........oro....",
      ".....opo.......oro.....",
      "......oo.......oo......",
    ] },
  "chopper-cotton-candy": { slot: "held", dx: 9, dy: 5, colours: { o: INK, p: "#f9a8d4", h: "#fce7f3", d: "#f472b6", w: WHITE, s: "#cbd5e1" },
    rows: [
      "..ooo..",
      ".ohhpo.",
      "ohhpppo",
      "oppppdo",
      ".opddo.",
      "..ooo..",
      "...w...",
      "...s...",
      "...w...",
      "...o...",
    ] },
  "nami-climatact": { slot: "held", dx: 10, dy: 4, colours: { o: INK, y: "#facc15", w: WHITE, b: "#0ea5e9", a: "#f97316" },
    rows: [
      "y.w.y",
      ".oyo.",
      ".obo.",
      ".oao.",
      ".obo.",
      ".obo.",
      ".oao.",
      ".obo.",
      ".obo.",
      ".oao.",
      "..o..",
    ] },
  "usopp-kabuto": { slot: "held", dx: 9, dy: 4, colours: { o: INK, g: "#15803d", l: "#4ade80", y: "#facc15" },
    rows: [
      "oo...oo",
      "ogoyogo",
      "ogo.ogo",
      ".ogogo.",
      "..ogo..",
      "..olo..",
      "..ogo..",
      "..ogo..",
      "..olo..",
      "..ogo..",
      "...o...",
    ] },
  "franky-cola": { slot: "held", dx: 10, dy: 8, colours: { o: INK, c: "#38bdf8", w: WHITE, r: "#dc2626", y: "#facc15" },
    rows: [
      ".ooo.",
      ".oro.",
      "ocwco",
      "orwro",
      "oryro",
      "occco",
      ".ooo.",
    ] },
  "brook-guitar": { slot: "held", dx: 9, dy: 5, colours: { o: INK, w: WHITE, b: "#0284c7", r: "#ef4444", y: "#facc15" },
    rows: [
      "..ooo..",
      "..oyo..",
      "..owo..",
      "..owo..",
      ".oowoo.",
      "obwwwbo",
      "obbrbbo",
      "obwwwbo",
      ".obobo.",
      "..o.o..",
    ] },
  // anime held — Naruto
  rasengan: { slot: "held", dx: 9, dy: 7, colours: { o: "#0369a1", b: "#0ea5e9", c: "#38bdf8", l: "#bae6fd", w: WHITE },
    rows: [
      "..ooo..",
      ".obcbo.",
      "obclwbo",
      "ocwwwco",
      "obwlcbo",
      ".obcbo.",
      "..ooo..",
    ] },
  chidori: { slot: "held", dx: 9, dy: 6, colours: { o: "#1e40af", b: "#38bdf8", c: "#93c5fd", w: WHITE },
    rows: [
      "b..w..b",
      ".b.c.b.",
      "..owo..",
      "wocwcow",
      ".owwwo.",
      "b.owo.b",
      ".c.b.c.",
      "...b...",
    ] },
  "madara-gunbai": { slot: "held", dx: 9, dy: 5, colours: { o: INK, c: "#fef3c7", d: "#d97706", r: "#dc2626", k: "#475569" },
    rows: [
      "..ooo..",
      ".occco.",
      "ocrcrco",
      "occccco",
      "ocrkrco",
      ".occco.",
      "..odo..",
      "..odo..",
      "..oko..",
      "...o...",
    ] },
  // anime held — Dragon Ball
  "dragon-ball": { slot: "held", dx: 9, dy: 7, colours: { o: INK, a: "#f59e0b", l: "#fde047", r: "#dc2626", w: WHITE },
    rows: [
      "..ooo..",
      ".olwao.",
      "oararao",
      "oaaaaao",
      "oararao",
      ".oaaao.",
      "..ooo..",
    ] },
  "trunks-sword": { slot: "held", dx: 10, dy: 4, colours: { o: INK, s: "#e2e8f0", w: WHITE, b: "#1d4ed8", y: "#facc15" },
    rows: [
      "..o..",
      ".owo.",
      ".oso.",
      ".owo.",
      ".oso.",
      ".oso.",
      ".oso.",
      "oyyyo",
      ".obo.",
      ".obo.",
      ".oyo.",
    ] },
  // anime held — Haikyuu!!
  "haikyuu-volleyball": { slot: "held", dx: 9, dy: 7, colours: { o: INK, y: "#facc15", b: BLUE, w: WHITE },
    rows: [
      "..ooo..",
      ".oybbo.",
      "oyywbbo",
      "oywwwbo",
      "obbwyyo",
      ".obbyo.",
      "..ooo..",
    ] },
  // anime held — Frieren
  "frieren-staff": { slot: "held", dx: 9, dy: 3, colours: { o: INK, y: "#facc15", r: "#dc2626", h: "#fca5a5", d: "#7f1d1d" },
    rows: [
      ".ooooo.",
      "oyyryyo",
      "oyrhryo",
      "oyyryyo",
      ".ooyoo.",
      "..oro..",
      "..odo..",
      "..oro..",
      "..odo..",
      "..oro..",
      "..odo..",
      "...o...",
    ] },
  "fern-staff": { slot: "held", dx: 9, dy: 3, colours: { o: INK, p: "#581c87", l: "#c084fc", w: WHITE, y: "#facc15" },
    rows: [
      "oo...oo",
      "oyo.oyo",
      "oyoloyo",
      ".oywyo.",
      "..oyo..",
      "..opo..",
      "..opo..",
      "..opo..",
      "..opo..",
      "..opo..",
      "..opo..",
      "...o...",
    ] },
  "stark-axe": { slot: "held", dx: 9, dy: 4, colours: { o: INK, r: "#b91c1c", s: "#e2e8f0", d: "#64748b", k: "#334155" },
    rows: [
      "oo...oo",
      "osoooso",
      "osrkrso",
      "osrkrso",
      "odokodo",
      "..oko..",
      "..oko..",
      "..oko..",
      "..oko..",
      "..oro..",
      "...o...",
    ] },
  "himmel-sword": { slot: "held", dx: 9, dy: 4, colours: { o: INK, w: WHITE, s: "#bae6fd", y: "#facc15", b: BLUE },
    rows: [
      "...o...",
      "..owo..",
      "..oso..",
      "..owo..",
      "..oso..",
      "..owo..",
      "..oso..",
      "oyybyyo",
      "..obo..",
      "..obo..",
      "..oyo..",
    ] },
};

// Exclusive barista & owner cosmetics (not sold in the customer shop; usable by staff behind the counter).
export const BARISTA_COSMETICS = {
  // hats
  "barista-cap": { slot: "hat", dx: 1, dy: -1, colours: { o: INK, b: BLUE, a: AMBER, d: "#003fc0" },
    rows: ["...oooooo...", "..obbbbbbo..", ".obbbaabbbo.", "oodddddddddo"] },
  "chef-beret": { slot: "hat", dx: 1, dy: -2, colours: { o: INK, c: "#6b4226", l: "#8c5a37" },
    rows: ["....oooo....", "..ooclllco..", ".occcccccco.", "..oooooooo.."] },
  "owner-crown": { slot: "hat", dx: 2, dy: -2, colours: { o: INK, a: AMBER, b: BLUE, d: "#c77d00" },
    rows: ["a...aa...a", "aa.abba.aa", "aaabbbbaaa", "dddbbbbddd", "oooooooooo"] },
  // face
  "barista-shades": { slot: "face", dx: 2, dy: 5, colours: { o: INK, a: AMBER, w: WHITE },
    rows: ["owaaoowaao", ".aaa..aaa."] },
  headset: { slot: "face", dx: 0, dy: 4, colours: { o: INK, b: BLUE, s: "#cfd8eb" },
    rows: ["oo...........", "ob...........", "oo...........", ".osss........"] },
  // neck
  "gold-apron": { slot: "neck", dx: 3, dy: 9, colours: { a: AMBER, b: BLUE, w: WHITE, d: "#c77d00" },
    rows: ["a.....a", "abbbbba", "abbwbba", "abbbbba", "adbbbda", "aaaaaaa"] },
  "coffee-pin": { slot: "neck", dx: 2, dy: 9, colours: { o: INK, c: "#5c341d", a: AMBER },
    rows: ["occcccccco", "..oocaoo..", "....oo...."] },
  // held
  portafilter: { slot: "held", dx: 10, dy: 9, colours: { o: INK, s: "#cfd8eb", c: "#6b4226" },
    rows: ["oooo...", "osso...", "ooooocc", "..oo..c"] },
  "milk-pitcher": { slot: "held", dx: 10, dy: 9, colours: { o: INK, s: "#e4ebf7", w: WHITE },
    rows: [".ooo..", "oswwoo", "osssso", "osssso", ".oooo."] },
  tamper: { slot: "held", dx: 10, dy: 9, colours: { o: INK, a: AMBER, c: "#6b4226" },
    rows: [".oo..", "occo.", ".oo..", "oaaao", "ooooo"] },
};

const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
const lookupCosmetic = (k) => (own(COSMETICS, k) ? COSMETICS[k] : own(BARISTA_COSMETICS, k) ? BARISTA_COSMETICS[k] : null);

/** Is `key` a cosmetic (or, for the coat slot, a coat) this module can draw in that slot? */
export function isKnownKey(slot, key) {
  if (slot === "coat") return own(COAT_COLOURS, key);
  const cos = lookupCosmetic(key);
  return cos !== null && cos.slot === slot;
}

const normalise = (look) => (typeof look === "string" ? { coat: look } : look ?? {});
// Overlays in draw order, skipping unknown keys (a newer catalogue on an older wall draws the cat without them).
const overlaysOf = (look) =>
  ["neck", "face", "hat", "held"].filter((s) => isKnownKey(s, look[s])).map((s) => lookupCosmetic(look[s]));

const bodyOf = (look, o) => {
  const k = o?.body ?? look?.body;
  return own(CAT_BODIES, k) ? CAT_BODIES[k] : CAT_BODIES.classic;
};

/**
 * Draw a standing cat anchored to the classic 14 x 16 box at (x, y) (feet at y + CAT_H, centered on x + CAT_W / 2).
 * @param {CanvasRenderingContext2D} ctx
 * @param look a coat name, or { coat, body?, hat?, face?, neck?, held? }
 * @param {{flip?: boolean, apron?: boolean, blink?: boolean, rows?: number, body?: string}} [o] rows: draw only the top N rows
 */
export function drawCat(ctx, x, y, look, o = {}) {
  const l = normalise(look);
  const pal = COAT_COLOURS[l.coat] ?? COAT_COLOURS.ginger;
  const B = bodyOf(l, o);
  const ox = x + Math.floor((CAT_W - B.w) / 2);
  const oy = y + (CAT_H - B.h);
  const rows = Math.min(o.rows ?? B.h, B.h);
  const px = (c) => ox + (o.flip ? B.w - 1 - c : c);
  for (let r = 0; r < rows; r++) {
    const line = B.rows[r];
    for (let c = 0; c < B.w; c++) {
      let ch = line[c];
      if (ch === ".") continue;
      if (ch === "e" && o.blink) ch = r === B.blinkRow ? "o" : "f";
      ctx.fillStyle = ch === "a" && o.apron ? BLUE : pal[ch];
      ctx.fillRect(px(c), oy + r, 1, 1);
    }
  }
  if (o.apron) {
    // barista visor, blue apron straps, wide blue apron bib, and white badge
    const [ac0, ac1] = B.apronCols;
    const mid = Math.floor((ac0 + ac1) / 2);
    ctx.fillStyle = BLUE;
    if (rows > B.visorY) ctx.fillRect(ox + (o.flip ? Math.ceil((B.w - 5) / 2) : Math.floor((B.w - 5) / 2)), oy + B.visorY, 5, 1);
    if (rows > B.apronTop - 1) {
      ctx.fillRect(px(ac0), oy + B.apronTop - 1, 1, rows > B.apronTop ? 2 : 1);
      ctx.fillRect(px(ac1), oy + B.apronTop - 1, 1, rows > B.apronTop ? 2 : 1);
    }
    for (let r = B.apronTop; r < Math.min(B.apronBot, rows); r++) {
      for (let c = ac0; c <= ac1; c++) ctx.fillRect(px(c), oy + r, 1, 1);
    }
    if (rows > B.apronTop + 1) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px(mid), oy + B.apronTop + 1, 1, 1);
      if (rows > B.apronTop + 3) {
        ctx.fillStyle = AMBER;
        ctx.fillRect(o.flip ? px(mid + 1) : px(mid - 1), oy + B.apronTop + 3, 3, 1);
      }
    }
  }
  const cpx = (c) => x + (o.flip ? CAT_W - 1 - c : c);
  const clipY = oy + rows;
  for (const cos of overlaysOf(l)) {
    const adx = cos.slot === "held" ? B.heldDx : B.headDx;
    const ady = cos.slot === "held" ? B.heldDy : cos.slot === "neck" ? B.neckDy : B.headDy;
    cos.rows.forEach((line, r) => {
      const yy = y + cos.dy + ady + r;
      if (yy >= clipY) return;
      for (let c = 0; c < line.length; c++) {
        if (line[c] === ".") continue;
        ctx.fillStyle = cos.colours[line[c]];
        ctx.fillRect(cpx(cos.dx + adx + c), yy, 1, 1);
      }
    });
  }
}

/** The box (in cat pixels, inclusive) around the cat and its overlays: { x0, y0, x1, y1 }. Not flipped. */
export function catBounds(look) {
  const l = normalise(look);
  const B = bodyOf(l);
  const dx0 = Math.floor((CAT_W - B.w) / 2);
  const dy0 = CAT_H - B.h;
  const b = { x0: dx0, y0: dy0, x1: dx0 + B.w - 1, y1: dy0 + B.h - 1 };
  for (const cos of overlaysOf(l)) {
    const adx = cos.slot === "held" ? B.heldDx : B.headDx;
    const ady = cos.slot === "held" ? B.heldDy : cos.slot === "neck" ? B.neckDy : B.headDy;
    b.x0 = Math.min(b.x0, cos.dx + adx);
    b.y0 = Math.min(b.y0, cos.dy + ady);
    b.x1 = Math.max(b.x1, cos.dx + adx + cos.rows[0].length - 1);
    b.y1 = Math.max(b.y1, cos.dy + ady + cos.rows.length - 1);
  }
  return b;
}

/** A cat curled up asleep; (x, y) is its top-left, about 19 x 9. */
export function drawLoaf(ctx, x, y, coatName, breathe = 0) {
  const pal = COAT_COLOURS[coatName] ?? COAT_COLOURS.ginger;
  const R = (c, a, b, w, h) => { ctx.fillStyle = c; ctx.fillRect(x + a, y + b, w, h); };
  R(INK, 4, 2 - breathe, 13, 7 + breathe); R(INK, 16, 5, 3, 4);
  R(pal.f, 5, 3 - breathe, 11, 5 + breathe); R(pal.d, 8, 3 - breathe, 1, 2); R(pal.d, 11, 3 - breathe, 1, 2);
  R(pal.f, 16, 6, 2, 2);
  R(INK, 0, 2, 8, 7); R(INK, 0, 0, 3, 2); R(INK, 5, 0, 3, 2);
  R(pal.f, 1, 3, 6, 5); R(pal.c === pal.f ? pal.f : pal.c, 1, 1, 1, 2); R(pal.k === pal.f ? pal.f : pal.k, 6, 1, 1, 2);
  R(pal.p, 1, 1, 1, 1); R(pal.p, 6, 1, 1, 1);
  R(pal.e === INK ? INK : "#22263a", 2, 5, 2, 1); R(pal.e === INK ? INK : "#22263a", 5, 5, 2, 1);
  R(pal.p, 4, 6, 1, 1);
}

// ============================================================================
// Unified Pure Pixel-Art Fat Cat Engine (20x16 seated/walk/happy/barista, 20x14 awake & sleep loaf)
// Zero pink in ears, matching 2px jewel eyes (u pupil + e/r iris), 1px pink nose, 1px cheek whiskers,
// crisp 1px #1a2340 outline, all 8 Kennko coats, and all 41 cosmetics persisted across every action.
// ============================================================================
const fatPal = (f, d, w, s, e, extra = {}) => ({
  o: INK, f, d, c: f, k: f, w, s, p: "#ff8fab", u: extra.o ?? INK, e, r: extra.r ?? e, t: d,
  b: BLUE, l: "#4d94ff", a: AMBER, h: WHITE, m: "#cfd8eb", n: "#8d97b3", ...extra,
});

export const FAT_COAT_PALETTES = {
  ginger:  fatPal("#e69138", "#b85d19", "#f6c978", "#9c4814", "#3ea856"),
  tuxedo:  fatPal("#383d50", "#252938", "#edf1f8", "#1d202d", "#f5c842", { o: "#141826", u: "#141826" }),
  tabby:   fatPal("#9ea5b2", "#697180", "#e7ecf5", "#515866", "#c44545"),
  white:   fatPal("#ffffff", "#cfd6e4", "#ffffff", "#adb8cc", "#2f80ed", { r: "#e08b2c" }),
  calico:  fatPal("#fbf6ea", "#e8c49a", "#fffdf7", "#cfc4b4", "#2f80ed", { c: "#f09a3e", k: "#4a4350", t: "#f09a3e" }),
  siamese: fatPal("#f1e2c9", "#825d4c", "#f8eee0", "#b89c82", "#38bdf8", { c: "#6d4c3d", k: "#6d4c3d", t: "#5c4034", p: "#5c4034" }),
  black:   fatPal("#343848", "#222532", "#3b4052", "#1c1f2b", "#8de05a", { o: "#141826", u: "#141826", p: "#8b728e" }),
  cream:   fatPal("#f6dba8", "#d9ab62", "#fff8e8", "#c2944c", "#c97d28"),
};

const FAT_IDLE_A = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..occfdfdfkko.......",
  ".ooccfffffkkoo......",
  "oofffufffufffoo.....",
  ".offfefffrfffo......",
  "ooffffwpwffffoo.....",
  "..offfwwwfffo.......",
  ".offfwwwwwfffo......",
  ".ocffwwwwwffko...oo.",
  "ocfffwwwwwfffko.oto.",
  "offffwwwwwffffo.ofo.",
  "offfswwwwwsfffo.oto.",
  "odwfswwwwwsfwdo.ofo.",
  "odwoswwswwsowdooto..",
  ".ooooooooooooooo....",
];
const FAT_IDLE_TAIL_B = [...FAT_IDLE_A];
FAT_IDLE_TAIL_B[9]  = ".ocffwwwwwffko....oo";
FAT_IDLE_TAIL_B[10] = "ocfffwwwwwfffko..oto";
FAT_IDLE_TAIL_B[11] = "offffwwwwwffffo..ofo";

const FAT_IDLE_BLINK = [...FAT_IDLE_A];
FAT_IDLE_BLINK[4] = "oofffffffffffoo.....";
FAT_IDLE_BLINK[5] = ".offfofffofffo......";

const FAT_HAPPY_DOWN = [...FAT_IDLE_A];
FAT_HAPPY_DOWN[4] = "oofffofffofffoo.....";
FAT_HAPPY_DOWN[5] = ".offpfffffpffo......";

const FAT_HAPPY_UP = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..occfdfdfkko.......",
  ".ooccfffffkkoo......",
  "oofffofffofffoo.....",
  ".offpfffffpffo......",
  "ooffffwpwffffoo.....",
  ".oooffwwwffooo......",
  "owwofwwwwwfowwo.....",
  "owwofwwwwwfowwo..oo.",
  ".ooofwwwwwfooo..oto.",
  "offffwwwwwffffo.ofo.",
  "offffwwwwwffffo.oto.",
  "odwwfwwwwwfwwdo.ofo.",
  "odwwoooooowwdooto...",
  ".ooooooooooooooo....",
];

const FAT_BARISTA_IDLE = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..ooollllbooo.......",
  ".ooobbbbbbbboo......",
  "oofffufffufffoo.....",
  ".offfefffrfffo......",
  "ooffffwpwffffoo.....",
  "..ooobbbbbooo.......",
  ".offobbhbbboffo.....",
  ".ocfobbbbbbofko..oo.",
  "ocffoobbbbooffko.oto",
  "offfffobboffffo.ofo.",
  "offfswwwwwsfffo.oto.",
  "odwfswwwwwsfwdo.ofo.",
  "odwoswwswwsowdooto..",
  ".ooooooooooooooo....",
];
const FAT_BARISTA_BLINK = [...FAT_BARISTA_IDLE];
FAT_BARISTA_BLINK[4] = "oofffffffffffoo.....";
FAT_BARISTA_BLINK[5] = ".offfofffofffo......";

const FAT_BARISTA_POUR = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..ooollllbooo.......",
  ".ooobbbbbbbboo......",
  "oofffofffofffoo.....",
  ".offpfffffpffo......",
  "ooffffwpwffffoo.....",
  "..ooobbbbbooo.......",
  ".ooobommmoobooo.....",
  "owwooomhmmoowwo..oo.",
  ".oooommnmmoooo..oto.",
  "offffwooowffffo.ofo.",
  "offffwwwwwffffo.oto.",
  "odwwfwwwwwfwwdo.ofo.",
  "odwwoooooowwdooto...",
  ".ooooooooooooooo....",
];

// Tall, round Pusheen-proportion 4-frame walk (20x16, facing RIGHT) with base-cat face & zero pink ears.
const buildFatWalk = (dy, tailMode, paw1, paw2) => {
  const body = [
    [1,  "..........o.....o..."],
    [2,  ".........ocoooooko.."],
    [3,  ".........offdfdffo.."],
    [4,  ".....ooooffufffuffoo"],
    [5,  "....ofdfdffefffrffo."],
    [6,  "....ofdfdfffwpwfffoo"],
    [7,  "....offfffffwwwfffo."],
    [8,  "....offfffffwwwwffo."],
    [9,  "....offfffffwwwwffo."],
    [10, "....odffffffwwwffdo."],
    [11, ".....odfffffffffdo.."],
    [12, "......odfdfffdfdo..."],
    [13, paw1],
    [14, paw2],
  ];
  const grid = Array.from({ length: 16 }, () => Array(20).fill("."));
  for (const [by, line] of body) {
    const ny = by + 1 + dy;
    if (ny >= 0 && ny < 16) for (let x = 0; x < 20; x++) grid[ny][x] = line[x];
  }
  const tails = {
    mid:   [[4, ".oo.."], [5, "oto.."], [6, "ofo.."], [7, ".oto."], [8, "..ofo"], [9, "...ot"]],
    left:  [[3, "oo..."], [4, "oto.."], [5, "ofo.."], [6, ".oto."], [7, "..ofo"], [8, "...ot"]],
    right: [[3, "..oo."], [4, ".oto."], [5, ".ofo."], [6, ".oto."], [7, "..ofo"], [8, "...ot"]],
  };
  for (const [ty, tstr] of tails[tailMode]) {
    const ny = ty + dy;
    if (ny >= 0 && ny < 16) {
      for (let tx = 0; tx < tstr.length; tx++) {
        const ch = tstr[tx];
        if (ch === ".") continue;
        if (tx === 4 && grid[ny][tx] === "o") grid[ny][tx] = ch === "t" || ch === "f" ? "t" : ch;
        else grid[ny][tx] = ch;
      }
    }
  }
  return grid.map((r) => r.join(""));
};

const FAT_WALK_FRAMES = [
  buildFatWalk(0,  "mid",   "......ofooooofooo...", ".......o.....o......"),
  buildFatWalk(-1, "left",  "......ofofooofofo...", ".......o.o...o.o...."),
  buildFatWalk(0,  "mid",   "......ooofooooofo...", ".........o.....o...."),
  buildFatWalk(-1, "right", "......ofofooofofo...", ".......o.o...o.o...."),
];

// Zero-paws plump bread loaf (20x14) — Awake & Sleeping share the exact same silhouette & base-cat head.
const FAT_LOAF_AWAKE = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..offdfdfdffoooo....",
  ".oofffffffffoffdo...",
  "oofffufffufffffddo..",
  ".offfefffrffffdfdo..",
  "ooffffwpwfffffdfdfo.",
  ".offfwwwwwffffdfdfo.",
  ".offwwwwwwwfffdfdfo.",
  ".offwwwwwwwfffffdfo.",
  ".offwwwwwwwfffdfdfo.",
  ".offfwwwwwfffffdfo..",
  "..offfwwwffffffdo...",
  "...ooooooooooooo....",
];
const FAT_LOAF_BLINK = [...FAT_LOAF_AWAKE];
FAT_LOAF_BLINK[4] = "oofffffffffffffddo..";
FAT_LOAF_BLINK[5] = ".offfofffoffffdfdo..";

const FAT_LOAF_BREATHE = [...FAT_LOAF_AWAKE];
FAT_LOAF_BREATHE[2] = "..offdfdfdffooooo...";
FAT_LOAF_BREATHE[3] = ".oofffffffffdffddo..";

const FAT_SLEEP_A = [
  "....................",
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..offdfdfdffoooo....",
  ".oofffffffffoffdo...",
  "oofffffffffffffddo..",
  ".offoofffoofffdfdo..",
  "ooffffwpwfffffdfdfo.",
  ".offfwwwwwffffdfdfo.",
  ".offwwwwwwwfffdfdfo.",
  ".offwwwwwwwfffffdfo.",
  ".offfwwwwwfffffdfo..",
  "..offfwwwffffffdo...",
  "...ooooooooooooo....",
];
const FAT_SLEEP_B = [...FAT_SLEEP_A];
FAT_SLEEP_B[2] = "..ocfooooofkoooo....";
FAT_SLEEP_B[3] = "..offdfdfdffoffdo...";
FAT_SLEEP_B[4] = ".oofffffffffdffddo..";

const FAT_SIP_HOLD = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..occfdfdfkko.......",
  ".ooccfffffkkoo......",
  "oofffufffufffoo.....",
  ".offfefffrfffo......",
  "ooffffwpwffffoo.....",
  "..offfwaafffo.......",
  ".offfoooaooffo......",
  "ofowwohahowwofo..oo.",
  "ofowwobhbowwofo.oto.",
  "offooobbbbooffo.ofo.",
  "offfwooooowfffo.oto.",
  "odwwfwwwwwfwwdo.ofo.",
  "odwwoooooowwdooto...",
  ".ooooooooooooooo....",
];

const FAT_SIP_DRINK = [
  "...oo.....oo........",
  "..ocfooooofko.......",
  "..occfdfdfkko.......",
  ".ooccfffffkkoo......",
  "oofffofffofffoo.....",
  ".offpfffffpffo......",
  "ooffffwawffffoo.....",
  "..offoooaooff.......",
  ".oowwohahowwoo......",
  "ofowwobhbowwofo..oo.",
  "offooobbbbooffo.oto.",
  "offfwooooowfffo.ofo.",
  "offffwwwwwffffo.oto.",
  "odwwfwwwwwfwwdo.ofo.",
  "odwwoooooowwdooto...",
  ".ooooooooooooooo....",
];

export const CAT_ACTIONS = ["idle", "sip", "happy", "hop", "loaf", "nap", "look", "wander", "move"];

export const FAT_CAT_SPRITES = {
  idle: FAT_IDLE_A,
  idleTail: FAT_IDLE_TAIL_B,
  idleBlink: FAT_IDLE_BLINK,
  happyDown: FAT_HAPPY_DOWN,
  happyUp: FAT_HAPPY_UP,
  sipHold: FAT_SIP_HOLD,
  sipDrink: FAT_SIP_DRINK,
  baristaIdle: FAT_BARISTA_IDLE,
  baristaBlink: FAT_BARISTA_BLINK,
  baristaPour: FAT_BARISTA_POUR,
  walk: FAT_WALK_FRAMES,
  loafAwake: FAT_LOAF_AWAKE,
  loafBlink: FAT_LOAF_BLINK,
  loafBreathe: FAT_LOAF_BREATHE,
  sleepA: FAT_SLEEP_A,
  sleepB: FAT_SLEEP_B,
};

// ---- How a cat looks when nobody has looked after it. 0 clean, 1 scruffy, 2 dirty, 3 very messy. Dirt only ever lands on
// fur, never over the eyes, nose, outline or clothes, so a cat stays easy to recognise.
/** The stage a look carries (`mess`), 0 when it has none or a wrong one. */
export const messOf = (look) => ([1, 2, 3].includes(look?.mess) ? look.mess : 0);
const FUR = "fdckwst";
const span = (r, a, b = a) => Array.from({ length: b - a + 1 }, (_, i) => [r, a + i]);
/** Dirt as [row, col] on the head (seen from the seated cat) and on each kind of body. */
const HEAD_DIRT = { 2: [...span(3, 9, 10), ...span(6, 2, 3), [7, 3]], 3: [...span(2, 6, 8), ...span(3, 3, 5), [3, 11], [5, 11], [5, 12], ...span(6, 10, 12), [7, 10], [7, 4]] };
const BODY_DIRT = {
  seat: {
    2: [...span(10, 12, 13), ...span(11, 11, 13), [12, 12], ...span(11, 1, 2), ...span(12, 1, 3), ...span(13, 1, 4), ...span(12, 6, 7), [11, 7], [11, 17]],
    3: [[8, 3], ...span(9, 2, 4), ...span(10, 1, 4), ...span(9, 8, 9), [10, 9], ...span(12, 11, 14), ...span(13, 0, 14), ...span(14, 0, 14), [13, 17], [10, 17], [12, 5], [12, 8]],
  },
  loaf: {
    2: [...span(10, 2, 4), ...span(11, 2, 5), ...span(12, 3, 6), ...span(7, 14, 16), ...span(8, 14, 17), [9, 15], [9, 7], ...span(10, 7, 8)],
    3: [[8, 2], [9, 2], [9, 3], ...span(11, 6, 15), ...span(12, 2, 15), ...span(5, 13, 15), ...span(4, 14, 16), ...span(10, 11, 15), [8, 9]],
  },
  walk: {
    2: [...span(7, 5, 7), ...span(8, 5, 8), [9, 6], ...span(11, 11, 14), ...span(12, 7, 10), [12, 13]],
    3: [...span(9, 5, 9), ...span(10, 5, 7), [10, 12], ...span(11, 5, 17), ...span(12, 5, 17), ...span(13, 5, 17), ...span(14, 5, 17), ...span(15, 5, 17), [5, 6], [5, 7]],
  },
};
/** Loose fur that sticks out: "f" is fur, "o" outline. Head tufts, then one on each side. */
const TUFTS = [[-1, 5, "o"], [0, 4, "o"], [0, 5, "f"], [0, 6, "o"], [1, 5, "f"], [-1, 8, "o"], [0, 7, "o"], [0, 8, "f"], [0, 9, "o"], [1, 8, "f"]];
const SIDE_TUFTS = { seat: [[8, 1, "f"], [8, 0, "o"], [9, 13, "f"], [9, 14, "o"]], loaf: [[7, 1, "f"], [7, 0, "o"], [3, 16, "f"], [3, 17, "o"]], walk: [[4, 6, "f"], [3, 6, "o"], [4, 8, "f"], [3, 8, "o"]] };
/** Fur lying the wrong way, in the coat's own darker shade. */
const STRANDS = { seat: [[7, 9], [8, 2], [8, 10], [9, 3], [9, 11], [10, 2], [11, 12], [12, 2], [12, 13], [5, 2], [6, 11]], loaf: [[5, 2], [6, 11], [8, 3], [9, 12], [10, 13], [11, 3], [7, 12]], walk: [[7, 7], [8, 9], [9, 6], [10, 9], [11, 7], [9, 11], [6, 17]] };
const LEAF = { rows: ["..gG", ".gGg", "oGg."], colours: { g: "#6fae3f", G: "#4c8a2b", o: "#6b4a2b" } };
const LEAF_AT = { seat: [8, 11], loaf: [2, 12], walk: [4, 5] };
const DARK_COATS = ["black", "tuxedo"];

function messParts(state, walkStep) {
  if (state === "walk") return { body: "walk", hx: 6, hy: walkStep === 1 || walkStep === 3 ? 1 : 2, by: walkStep === 1 || walkStep === 3 ? -1 : 0 };
  if (state === "sleep_loaf") return { body: "loaf", hx: 0, hy: 1, by: 0 };
  return { body: state === "awake_loaf" ? "loaf" : "seat", hx: 0, hy: 0, by: 0 };
}
/** On the fur, under the clothes. dot(col, row, colour) paints one pixel of the sprite. */
function drawMess(dot, rows, pal, coat, mess, part) {
  const dark = DARK_COATS.includes(coat), mud = dark ? "#8f6f4a" : "#7b5535", dry = dark ? "#b4926a" : "#a37a50";
  const at = (r, c) => rows[r]?.[c] ?? ".";
  for (const [r, c, ch] of [...TUFTS.map(([r, c, ch]) => [r + part.hy, c + part.hx, ch]), ...SIDE_TUFTS[part.body].map(([r, c, ch]) => [r + part.by, c, ch])]) dot(c, r, ch === "o" ? pal.o : pal.f);
  for (const [r, c] of STRANDS[part.body]) if (FUR.includes(at(r + part.by, c))) dot(c, r + part.by, pal.s);
  for (let k = 2; k <= mess; k++) {
    const spots = [...HEAD_DIRT[k].map(([r, c]) => [r + part.hy, c + part.hx]), ...BODY_DIRT[part.body][k].map(([r, c]) => [r + part.by, c])];
    for (const [r, c] of spots) if (FUR.includes(at(r, c))) dot(c, r, (Math.floor(c / 2) * 3 + r * 5) % 11 < 2 ? dry : mud);
  }
}
/** Over everything: the leaf, then the smell and a fly. */
function drawMessExtras(dot, mess, part, t, seed) {
  const [lr, lc] = LEAF_AT[part.body];
  LEAF.rows.forEach((line, r) => { for (let c = 0; c < line.length; c++) if (line[c] !== ".") dot(lc + c, lr + r + part.by, LEAF.colours[line[c]]); });
  if (mess < 3) return;
  const step = Math.floor(t * 3 + seed);
  for (const [col, top] of [[part.body === "walk" ? 2 : -2, 2], [part.body === "seat" ? 16 : 19, 3]]) for (let k = 0; k < 5; k++) dot(col + ((k + step) % 4 < 2 ? 0 : 1), top + k + part.by, k % 5 === 4 ? "#b9c77a" : "#93a552");
  const a = t * 2.6 + seed, fx = Math.round(7 + part.hx + Math.cos(a) * 9), fy = Math.round(-4 + part.hy + Math.sin(a * 1.7) * 2);
  const up = Math.floor(t * 12) % 2;
  dot(fx, fy, INK); dot(fx + 1, fy, INK); dot(fx, fy + 1, INK); dot(fx + 1, fy + 1, INK); dot(fx - 1, fy - up, "#9fb6dd"); dot(fx + 2, fy - up, "#9fb6dd");
}
/** A bath, p from 0 to 1: into the tub, scrubbed, then out and sparkling. The cat is clean from the half on. */
function drawBath(dot, p, part, t) {
  const x0 = -4, x1 = part.body === "seat" ? 19 : 20;
  if (p < 0.68) {
    const line = (r, a, b, colour) => { for (let c = a; c <= b; c++) dot(c, r, colour); };
    // foam, a row of bumps that wobbles, then the tub in front of it
    for (let c = x0 + 1; c < x1; c++) { const top = 9 - [0, 1, 2, 1][(c + 40 + Math.floor(t * 4)) % 4]; for (let r = top; r <= 10; r++) dot(c, r, r === top ? "#8fb4ff" : WHITE); }
    line(10, x0, x1, INK);
    for (let r = 11; r <= 15; r++) { const cut = r === 15 ? 2 : r === 14 ? 1 : 0; line(r, x0 + cut, x1 - cut, BLUE); dot(x0 + cut, r, INK); dot(x1 - cut, r, INK); }
    line(11, x0 + 1, x1 - 1, "#4d94ff"); line(16, x0 + 3, x1 - 3, INK); dot(x0 + 3, 17, INK); dot(x1 - 3, 17, INK);
    const mid = Math.floor((x0 + x1) / 2); for (const [c, r] of [[-1, 12], [1, 12], [-1, 13], [0, 13], [-1, 14], [1, 14]]) dot(mid + c, r, WHITE); // K
    if (p > 0.12) for (const [c, r] of [[5, 1], [6, 0], [7, 1], [8, 0], [9, 1], [6, 1], [8, 1], [7, 0]]) dot(c + part.hx, r + part.hy, (c + Math.floor(t * 4)) % 3 ? WHITE : "#bcd4ff"); // suds on the head
    for (let i = 0; i < 4; i++) { const r = Math.round(5 - ((t * 6 + i * 3.5) % 12)), c = [-2, 16, 1, 13][i]; dot(c, r, "#8fb4ff"); dot(c + 1, r, WHITE); dot(c, r + 1, WHITE); dot(c + 1, r + 1, "#8fb4ff"); }
    return;
  }
  for (const [i, [c, r]] of [[-3, 3], [15, 0], [18, 6], [-3, 10], [6, -4]].entries()) {
    const k = Math.floor(t * 5 + i) % 3; if (!k) continue;
    dot(c, r, AMBER); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(c + x, r + y, k === 1 ? "#ffe3a6" : AMBER);
  }
}

/**
 * Draw the unified pure pixel-art Fat Cat anchored bottom-center at (cx, cy).
 * Supports all 6 actions ('idle' | 'walk' | 'awake_loaf' | 'sleep_loaf' | 'happy' | 'barista_idle' | 'barista_pour'),
 * all 8 Kennko coats, staff visor/bandana, and all 41 cosmetics persisted across every action.
 */
export function drawFatCat(ctx, cx, cy, look, o = {}) {
  const l = normalise(look);
  const pal = FAT_COAT_PALETTES[l.coat] ?? FAT_COAT_PALETTES.ginger;
  const state = o.state ?? "idle";
  const t = o.t ?? 0;
  const seed = o.seed ?? 0;
  const flip = Boolean(o.flip);

  let rows = FAT_IDLE_A;
  let anchorX = 7; // sprite column aligned to cx
  let cosDx = 1;   // sprite-local x offset for classic 14x16 cosmetics (head center 6.5 -> col 7.5)
  let cosDy = 0;   // sprite-local y offset for cosmetics
  let walkStep = 0;

  if (state === "walk") {
    walkStep = Math.floor(t * 7 + seed) % 4;
    rows = FAT_WALK_FRAMES[walkStep];
    anchorX = 11; // body cols 4..18 centered at 11
    cosDx = 6;    // head centered at col 13 -> 6 + 6.5 = 12.5
    cosDy = walkStep === 1 || walkStep === 3 ? 0 : 1;
  } else if (state === "awake_loaf") {
    rows = o.blink ? FAT_LOAF_BLINK : (Math.floor(t * 1.4 + seed) % 2 ? FAT_LOAF_BREATHE : FAT_LOAF_AWAKE);
    anchorX = 9;
    cosDx = 1;
    cosDy = 0;
  } else if (state === "sleep_loaf") {
    rows = Math.floor(t * 1.2 + seed) % 2 ? FAT_SLEEP_B : FAT_SLEEP_A;
    anchorX = 9;
    cosDx = 1;
    cosDy = 1;
  } else if (state === "happy") {
    rows = Math.floor(t * 6 + seed) % 2 === 0 ? FAT_HAPPY_UP : FAT_HAPPY_DOWN;
  } else if (state === "sip") {
    // Alternate holding the Kennko cup and lifting it up for a happy bliss sip!
    rows = Math.floor(t * 1.6 + seed) % 2 === 1 ? FAT_SIP_DRINK : FAT_SIP_HOLD;
  } else if (state === "barista_pour") {
    if (o.apron !== false) {
      rows = Math.floor(t * 4 + seed) % 3 === 0 ? FAT_BARISTA_IDLE : FAT_BARISTA_POUR;
    } else {
      rows = Math.floor(t * 5 + seed) % 2 === 0 ? FAT_HAPPY_UP : FAT_HAPPY_DOWN;
    }
  } else if (state === "barista_idle") {
    if (o.apron !== false) {
      rows = o.blink ? FAT_BARISTA_BLINK : FAT_BARISTA_IDLE;
    } else {
      rows = o.blink ? FAT_IDLE_BLINK : (Math.floor(t * 2.2 + seed) % 2 ? FAT_IDLE_TAIL_B : FAT_IDLE_A);
    }
  } else {
    rows = o.blink ? FAT_IDLE_BLINK : (Math.floor(t * 2.2 + seed) % 2 ? FAT_IDLE_TAIL_B : FAT_IDLE_A);
  }

  const h = rows.length;
  const w = rows[0].length;
  const ox = Math.round(cx) - (flip ? w - 1 - anchorX : anchorX);
  const oy = Math.round(cy) - h;
  const px = (c) => ox + (flip ? w - 1 - c : c);

  for (let r = 0; r < h; r++) {
    const line = rows[r];
    for (let c = 0; c < w; c++) {
      const ch = line[c];
      if (ch === ".") continue;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(px(c), oy + r, 1, 1);
    }
  }

  const dot = (c, r, colour) => { ctx.fillStyle = colour; ctx.fillRect(px(c), oy + r, 1, 1); };
  const part = messParts(state, walkStep), bath = o.bath ?? 0;
  const mess = o.apron || bath >= 0.5 ? 0 : Math.max(0, Math.min(3, o.mess ?? messOf(l)));
  if (mess) drawMess(dot, rows, pal, l.coat, mess, part);

  // Keep Kennko electric-blue visor + bandana on staff while walking (server cleaner & walking baristas).
  if (o.apron && state === "walk") {
    const bob = walkStep === 1 || walkStep === 3 ? -1 : 0;
    const vRow = oy + 3 + bob;
    const put = (col, row, colr) => { ctx.fillStyle = colr; ctx.fillRect(px(col), row, 1, 1); };
    // Crisp blue visor band sitting neatly across the forehead (cols 9..17)
    for (let c = 9; c <= 17; c++) put(c, vRow, c === 9 || c === 17 ? INK : c >= 11 && c <= 14 ? "#4d94ff" : BLUE);
    for (let c = 9; c <= 18; c++) put(c, vRow + 1, c === 9 || c === 18 ? INK : BLUE);
    // Crisp blue bandana bib under the chin (cols 10..16, rows +6..+8)
    for (let c = 10; c <= 16; c++) put(c, oy + 8 + bob, c === 10 || c === 16 ? INK : BLUE);
    for (let c = 11; c <= 15; c++) put(c, oy + 9 + bob, c === 11 || c === 15 ? INK : c === 13 ? WHITE : BLUE);
    for (let c = 12; c <= 14; c++) put(c, oy + 10 + bob, c === 12 || c === 14 ? INK : BLUE);
  }

  // Render all equipped cosmetics (neck, face, hat, held) aligned to the head/face/neck/paw across EVERY action.
  for (const cos of overlaysOf(l)) {
    const slotDy = cos.slot === "face" || cos.slot === "neck" ? -1 : 0;
    const slotDx = cos.slot === "held" ? 1 : 0;
    const isLoaf = state === "awake_loaf" || state === "sleep_loaf";
    const heldFloorY = cos.slot === "held" && isLoaf
      ? Math.round(cy) - (oy + cosDy + cos.dy + slotDy + cos.rows.length)
      : 0;
    for (let r = 0; r < cos.rows.length; r++) {
      const line = cos.rows[r];
      const yy = oy + cosDy + cos.dy + slotDy + heldFloorY + r;
      for (let c = 0; c < line.length; c++) {
        if (line[c] === ".") continue;
        ctx.fillStyle = cos.colours[line[c]];
        ctx.fillRect(px(cosDx + cos.dx + slotDx + c), yy, 1, 1);
      }
    }
  }
  if (mess && !bath) drawMessExtras(dot, mess, part, t, seed);
  if (bath > 0 && bath < 1) drawBath(dot, bath, part, t);
}
