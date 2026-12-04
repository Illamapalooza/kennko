// Cafe visual themes for the 288 x 152 pixel scene (shared between Kennko Wall and web /cafe).
// Zero external dependencies so wall/ stays standalone.
import { INK, BLUE, AMBER } from "./sprites.mjs";

export const DEFAULT_THEME_ID = "classic";

/** @type {Record<string, any>} */
export const SCENE_THEMES = {
  classic: {
    id: "classic",
    name: "Classic Kennko",
    badge: null,
    room: {
      leftWall: "#2c3242",
      mainWall: "#0d2c7a",
      backsplash: "#9c332b",
      backsplashTile: "#7c241d",
      wallTrim: "#1e2433",
      floorLampA: "#fff3c4",
      floorLampB: "#ffd27d",
      fridgeBody: "#eef2f8",
      fridgeLine: "#d0d8e8",
      fridgeMagnet: "#d9432b",
      floorA: "#ebe5dc",
      floorB: "#e1dad0",
      counterFloor: "#cbc3b8",
      grassBase: "#79c46b",
      grassA: "#87d178",
      grassB: "#6bb55d",
      grassTuft: "#599e4c",
      flowerA: "#fff5b8",
      flowerB: "#ffffff",
      plankDark: "#b3834c",
      plankLight: "#cfa067",
      glassTop: "#9fc3f5",
      glassBottom: "#d8e4f5",
      pendantShade: "#1a1e2b",
      pendantBulb: "#fff3c4",
      mirrorRim: "#d9432b",
      mirrorGlass: "#9bb6db",
      menuBg: "#162344",
      menuText: "#ffffff",
      menuLine: "#9db6ee",
      menuPrice: AMBER,
      sofaBack: "#b8252d",
      sofaBackHi: "#d1363e",
      sofaArm: "#941b22",
      sofaCrease: "#7a141a",
      sofaSeat: "#c9323b",
      sofaSkirt: "#8a1820",
      pillow1: "#f2e6d5",
      pillow1Shade: "#dfd0bc",
      pillow2: "#ffffff",
      pillow2Shade: "#e2e8f5",
      pillow3: "#e8b85d",
      pillow3Shade: "#c99438",
      sill: "#ffffff",
      awningA: "#1c2b4f",
      awningB: "#ffffff",
      poleWood: "#9c6635",
      bushDark: "#257344",
      bushMid: "#349658",
      bushLight: "#43b36b",
      fenceWood: "#b37943",
      fenceGrass: "#61a654",
      stageTop: "#c99052",
      stageLine: "#b87d40",
      stageSeam: "#a86e37",
      stageFront: "#8a572a",
      stageShadow: "#6e431e",
      stageFootlight: AMBER,
      ampBody: "#3a2a20",
      ampCone: "#c99052",
      mat: AMBER,
      matTrim: "#e09a1c",
    },
    counter: {
      top: "#b37943",
      topEdge: "#8a572a",
      led: "#9ec2ff",
      front: BLUE,
      frontBottom: "#0041c4",
      frontSeam: "#0047d9",
      signShadow: "#0035a3",
      signText: "#ffffff",
      espressoBody: "#2a3040",
      espressoTop: "#40485e",
      espressoBand: BLUE,
      espressoTray: "#8d97b3",
      espressoLight: AMBER,
      tabletScreen: "#7fb0ff",
      pitcher: "#e9eefb",
      tray: AMBER,
    },
    table: {
      leg: "#8a572a",
      campTop: "#d19858",
      campEdge: "#a86e37",
      indoorTop: "#cfa067",
      indoorEdge: "#a86e37",
      lanternOuter: AMBER,
      lanternInner: "#fff7d6",
    },
    sky: {
      day: { phase: "day", top: "#7cc4ff", low: "#c6e8ff", stars: false },
      afternoon: { phase: "afternoon", top: "#ff9f6b", low: "#ffd98a", stars: false },
      dawn: { phase: "dawn", top: "#8fa6e8", low: "#ffd0b0", stars: false },
      night: { phase: "night", top: "#1e2b5e", low: "#36478c", stars: true },
      cloud: "#ffffff",
      moon: "#fff3c4",
      bulbColors: [AMBER, AMBER],
      bulbCore: "#fff7d6",
    },
    stage: {
      guitarBody: "#d99b52",
      guitarHole: "#2a1d15",
      guitarNeck: "#8a572a",
      noteA: "#fff7d6",
      noteB: AMBER,
      cloak: null,
    },
    ticket: {
      clip: AMBER,
      text: BLUE,
      ambientLine: "#9db6ee",
    },
    lighting: {
      alwaysOn: false,
      indoorWash: "rgba(16, 26, 66, 0.30)",
      outdoorWash: "rgba(14, 22, 56, 0.42)",
      lampOuter: "rgba(255, 210, 115, 0.18)",
      lampInner: "rgba(255, 240, 185, 0.20)",
      poolOuter: "rgba(255, 200, 90, 0.26)",
      poolInner: "rgba(255, 242, 180, 0.36)",
      poolFade: "rgba(255, 200, 90, 0)",
      tabletOuter: "rgba(127, 176, 255, 0.16)",
      tabletInner: "rgba(195, 224, 255, 0.18)",
    },
    effects: {
      incursionPortal: false,
      arcaneEmbers: false,
    },
    costumes: {
      staff: null,
      randomCustomers: [],
    },
  },

  doomsday: {
    id: "doomsday",
    name: "Marvel Doomsday",
    badge: "× MARVEL DOCTOR DOOM",
    room: {
      leftWall: "#151c20",
      mainWall: "#0a3622",
      backsplash: "#1a2f27",
      backsplashTile: "#101e19",
      wallTrim: "#0c1412",
      floorLampA: "#bbf7d0",
      floorLampB: "#22c55e",
      fridgeBody: "#c7d2d9",
      fridgeLine: "#94a3b0",
      fridgeMagnet: "#16a34a",
      floorA: "#2b353b",
      floorB: "#222b30",
      counterFloor: "#1a2426",
      grassBase: "#244c38",
      grassA: "#2e5e46",
      grassB: "#1c3d2d",
      grassTuft: "#142e21",
      flowerA: "#4ade80",
      flowerB: "#f5c451",
      plankDark: "#4a3f35",
      plankLight: "#66584a",
      glassTop: "#4ade80",
      glassBottom: "#86efac",
      pendantShade: "#111618",
      pendantBulb: "#bbf7d0",
      mirrorRim: "#15803d",
      mirrorGlass: "#7aa395",
      menuBg: "#0a1712",
      menuText: "#dcfce7",
      menuLine: "#4ade80",
      menuPrice: "#f5c451",
      sofaBack: "#146c3a",
      sofaBackHi: "#1d8a4c",
      sofaArm: "#0e4f2a",
      sofaCrease: "#09361c",
      sofaSeat: "#187a42",
      sofaSkirt: "#0d4726",
      pillow1: "#cbd5e1",
      pillow1Shade: "#94a3b8",
      pillow2: "#f5c451",
      pillow2Shade: "#c9942a",
      pillow3: "#22c55e",
      pillow3Shade: "#15803d",
      sill: "#94a3b0",
      awningA: "#11181c",
      awningB: "#15803d",
      poleWood: "#3b352f",
      bushDark: "#123826",
      bushMid: "#194d34",
      bushLight: "#226b47",
      fenceWood: "#473c33",
      fenceGrass: "#1c3d2d",
      stageTop: "#4a433d",
      stageLine: "#3b3530",
      stageSeam: "#2e2925",
      stageFront: "#26221e",
      stageShadow: "#171412",
      stageFootlight: "#4ade80",
      ampBody: "#161d1b",
      ampCone: "#4ade80",
      mat: "#15803d",
      matTrim: "#f5c451",
    },
    counter: {
      top: "#4a4138",
      topEdge: "#2d2721",
      led: "#4ade80",
      front: "#116638",
      frontBottom: "#0a4224",
      frontSeam: "#178047",
      signShadow: "#062e18",
      signText: "#dcfce7",
      espressoBody: "#1a2024",
      espressoTop: "#333d42",
      espressoBand: "#16a34a",
      espressoTray: "#94a3b0",
      espressoLight: "#4ade80",
      tabletScreen: "#4ade80",
      pitcher: "#cbd5e1",
      tray: "#f5c451",
    },
    table: {
      leg: "#3b352f",
      campTop: "#574b40",
      campEdge: "#3b332b",
      indoorTop: "#52483e",
      indoorEdge: "#38312a",
      lanternOuter: "#22c55e",
      lanternInner: "#dcfce7",
    },
    sky: {
      day: { phase: "day", top: "#113328", low: "#27614a", stars: true },
      afternoon: { phase: "afternoon", top: "#1c2b22", low: "#6b5a2b", stars: true },
      dawn: { phase: "dawn", top: "#132924", low: "#365e4c", stars: true },
      night: { phase: "night", top: "#071410", low: "#113326", stars: true },
      cloud: "#4a7a65",
      moon: "#bbf7d0",
      bulbColors: ["#4ade80", "#f5c451"],
      bulbCore: "#f0fdf4",
    },
    stage: {
      guitarBody: "#16a34a",
      guitarHole: "#cbd5e1",
      guitarNeck: "#1e293b",
      noteA: "#4ade80",
      noteB: "#f5c451",
      cloak: "#146c3a",
    },
    ticket: {
      clip: "#f5c451",
      text: "#116638",
      ambientLine: "#4ade80",
    },
    lighting: {
      alwaysOn: true,
      indoorWash: "rgba(6, 28, 18, 0.24)",
      outdoorWash: "rgba(5, 24, 16, 0.34)",
      lampOuter: "rgba(74, 222, 128, 0.16)",
      lampInner: "rgba(187, 247, 208, 0.18)",
      poolOuter: "rgba(34, 197, 94, 0.24)",
      poolInner: "rgba(187, 247, 208, 0.32)",
      poolFade: "rgba(34, 197, 94, 0)",
      tabletOuter: "rgba(74, 222, 128, 0.22)",
      tabletInner: "rgba(187, 247, 208, 0.28)",
    },
    effects: {
      incursionPortal: true,
      arcaneEmbers: true,
    },
    costumes: {
      staff: { hat: "doom-hood", face: "doom-mask", neck: "doom-cloak" },
      randomCustomers: [
        { hat: "iron-helm" },
        { hat: "wolverine-mask", held: "wolverine-claws" },
        { hat: "cap-helm", held: "cap-shield" },
        { face: "cyclops-visor" },
        { hat: "thor-helm", held: "mjolnir" },
        { hat: "magneto-helm", neck: "x-cape" },
        { face: "spidey-mask" },
        { neck: "strange-cloak" },
        { neck: "x-cape", held: "gambit-cards" },
      ],
    },
  },
};

export const THEME_IDS = Object.keys(SCENE_THEMES);

export function resolveTheme(id) {
  return (typeof id === "string" && SCENE_THEMES[id]) || SCENE_THEMES[DEFAULT_THEME_ID];
}

/** Draw theme-specific posters on the charcoal/obsidian left wall (x: 6..31, y: 12..21). */
export function paintWallPosters(R, theme) {
  if (theme.id === "doomsday") {
    // 1) Doctor Doom mask poster (green hood + silver mask + glowing eyes)
    R(INK, 6, 12, 7, 9); R("#146c3a", 7, 13, 5, 7);
    R("#cbd5e1", 8, 14, 3, 5); R("#0f172a", 8, 15, 1, 1); R("#0f172a", 10, 15, 1, 1);
    R("#4ade80", 8, 15, 1, 1); R("#4ade80", 10, 15, 1, 1);
    R("#64748b", 8, 18, 3, 1);
    // 2) Avengers "A" poster (gold emblem on obsidian)
    R(INK, 15, 12, 7, 9); R("#111827", 16, 13, 5, 7);
    R("#f5c451", 18, 14, 1, 1); R("#f5c451", 17, 15, 3, 1);
    R("#f5c451", 17, 16, 1, 3); R("#f5c451", 19, 16, 1, 3); R("#f5c451", 17, 17, 3, 1);
    // 3) Multiverse incursion rift poster (glowing emerald ring)
    R(INK, 24, 12, 7, 9); R("#091714", 25, 13, 5, 7);
    R("#22c55e", 26, 14, 3, 5); R("#bbf7d0", 27, 15, 1, 3);
    return;
  }
  // Classic Kennko posters (quote, sausage dogs, vinyl)
  R(INK, 6, 12, 7, 9); R("#d9432b", 7, 13, 5, 7); R("#ffd8c8", 8, 15, 3, 1); R("#ffd8c8", 8, 17, 3, 1);
  R(INK, 15, 12, 7, 9); R("#f7f2ea", 16, 13, 5, 7); R("#a86a44", 17, 15, 3, 1); R("#a86a44", 17, 18, 3, 1);
  R(INK, 24, 12, 7, 9); R("#e8523f", 25, 13, 5, 7); R(INK, 26, 14, 3, 3);
}

/** Draw the 2 framed artworks above the sofa (x: 113..135, y: 31..41). */
export function paintFramedArt(R, theme) {
  if (theme.id === "doomsday") {
    // Frame 1: Doctor Doom portrait (hooded emerald + metallic faceplate)
    R(INK, 113, 31, 10, 10); R("#0d3b24", 114, 32, 8, 8);
    R("#16a34a", 115, 33, 6, 7);
    R("#cbd5e1", 116, 34, 4, 5);
    R("#4ade80", 117, 35, 1, 1); R("#4ade80", 119, 35, 1, 1);
    R("#64748b", 117, 38, 2, 1);
    // Frame 2: Latverian crest / glowing Time Stone relic
    R(INK, 125, 31, 10, 10); R("#11181c", 126, 32, 8, 8);
    R("#f5c451", 128, 33, 4, 6);
    R("#22c55e", 129, 34, 2, 4);
    R("#dcfce7", 129, 35, 2, 2);
    return;
  }
  // Classic 2 framed cat paintings
  R(INK, 113, 31, 10, 10); R("#d9432b", 114, 32, 8, 8);
  R("#ffffff", 115, 35, 2, 4); R(INK, 115, 34, 1, 1); R(INK, 119, 35, 2, 4); R(INK, 119, 34, 1, 1);
  R(INK, 125, 31, 10, 10); R("#f2ebd9", 126, 32, 8, 8);
  R(INK, 127, 34, 3, 5); R(INK, 131, 35, 2, 4);
}
