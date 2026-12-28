// The cat cafe: a 288 x 152 pixel room drawn on a canvas, with crisp DOM labels laid over it.
// Table service: customers sit down, a barista makes the drink, a server cat carries it over.
import { drawCat, drawLoaf, drawFatCat, drawCup, drawDeliveryBag, drawOnlinePhone, drawText, textWidth, catBounds, COAT_COLOURS, CAT_ACTIONS, CAT_W, CAT_H, INK, BLUE, AMBER, messOf } from "./sprites.mjs";
import { coatFor, bodyFor, assignBaristas, assignSlots, claimVisitors, selectOrdersForCats, itemsLabel, TABLES, VISIT_SPOTS, visitorView } from "./logic.mjs";
import { resolveTheme, paintWallPosters, paintFramedArt } from "./themes.mjs";

export const W = 288;
export const H = 152;

// Positions are a cat's feet: centre x, bottom y.
const WAIT = [26, 48, 70, 92, 114, 136].map((x) => ({ x, y: 112 })); // standing room, only when every seat is taken
// listed in the order they fill, so the room looks evenly busy
const SEATS = TABLES.flatMap((t) => [{ x: t.x - 15, y: t.y, flip: false, table: t }, { x: t.x + 15, y: t.y, flip: true, table: t }]);
const DOOR = { x: 298, y: 112 };
const STATIONS = [62, 104, 132];
const BARISTA_TOP = 63;
const BARISTA_COATS = ["tuxedo", "ginger", "tabby"];
const BARISTA_BODIES = ["tall", "chubby", "classic"];
const TRAY = { x: 126, y: 108 }; // where the server collects drinks (clear of the red sofa)
const SERVER_HOME = { x: 18, y: 108 }; // beside the left end of the counter, clear of tables & sofa
const WALK = 30; // px per second
const MAX_TICKETS = 6;
const RAIL_END = 154; // the ticket rail runs from x 58 to here

const rand = (a, b) => a + Math.random() * (b - a);

function paintRoom(g, theme) {
  const R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const P = theme.room;
  const IN_W = 182;
  // indoor walls: charcoal/obsidian left wall (0..33), main counter wall (34..181)
  R(P.leftWall, 0, 0, 34, 64);
  R(P.mainWall, 34, 0, IN_W - 34, 64);
  // tile backsplash & storefront header trim
  R(P.backsplash, 34, 44, IN_W - 34, 20);
  for (let y = 44; y < 64; y += 4) R(P.backsplashTile, 34, y, IN_W - 34, 1);
  for (let x = 36; x < IN_W; x += 4) R(P.backsplashTile, x, 44, 1, 20);
  R(P.backsplash, 148, 2, 34, 6);
  for (let x = 150; x < IN_W; x += 4) R(P.backsplashTile, x, 2, 1, 6);
  R(P.wallTrim, 0, 63, IN_W, 1);
  // 3 themed posters on the left wall
  paintWallPosters(R, theme);
  // vertical corner floor lamp (left)
  R(P.floorLampA, 2, 34, 2, 28); R(P.floorLampB, 1, 34, 1, 28);
  // fridge with themed magnet on left
  R(INK, 10, 26, 16, 37); R(P.fridgeBody, 11, 27, 14, 35); R(P.fridgeLine, 11, 44, 14, 1);
  R(INK, 13, 30, 8, 8); R(P.fridgeMagnet, 14, 31, 6, 6); R(INK, 15, 33, 4, 4);
  // indoor floor (0..181) and al fresco grassy camp floor (184..288)
  for (let y = 64, row = 0; y < H; y += 12, row++) {
    for (let x = 0, col = 0; x < IN_W; x += 12, col++) R((row + col) % 2 ? P.floorA : P.floorB, x, y, Math.min(12, IN_W - x), 12);
  }
  R(P.grassBase, 184, 64, 104, 88);
  // grassy texture patches, tufts, and wildflowers / arcane crystals
  for (let y = 68, row = 0; y < H; y += 10, row++) {
    for (let x = 188, col = 0; x < W - 4; x += 14, col++) {
      const gx = x + ((row * 5 + col * 3) % 6);
      R((row + col) % 2 ? P.grassA : P.grassB, gx, y, 4, 2);
      R(P.grassTuft, gx + 1, y - 1, 1, 1);
      R(P.grassTuft, gx + 3, y - 1, 1, 1);
      if ((row + col) % 5 === 0) R(P.flowerA, gx + 6, y + 3, 2, 2);
      else if ((row * 3 + col) % 7 === 0) R(P.flowerB, gx + 5, y + 4, 1, 1);
    }
  }
  // wooden stepping planks at the glass door into the grass camp
  R(P.plankDark, 184, 104, 6, 18); R(P.plankLight, 184, 105, 5, 4); R(P.plankLight, 184, 111, 5, 4); R(P.plankLight, 184, 117, 5, 4);
  R(P.counterFloor, 12, 64, 166, 12);
  // glass storefront doorway divider with frosted stripes
  R(INK, 181, 0, 3, 64); R(P.glassTop, 182, 2, 1, 60);
  R(P.wallTrim, 181, 64, 3, 88); R(P.glassBottom, 182, 66, 1, 84);
  R("#ffffff", 181, 108, 3, 3); R("#ffffff", 181, 114, 3, 3);
  // 3 hanging pendant lamps over the counter
  for (const x of [66, 102, 136]) {
    R(INK, x, 0, 1, 7); R(P.pendantShade, x - 2, 7, 5, 4); R(P.pendantBulb, x - 1, 11, 3, 1);
  }
  // convex safety mirror in corner above glass door
  R(P.mirrorRim, 142, 4, 7, 7); R(P.mirrorGlass, 143, 5, 5, 5); R("#ffffff", 144, 6, 2, 1);
  // menu board on the back wall
  R(INK, 30, 10, 32, 30); R(P.menuBg, 31, 11, 30, 28);
  drawText(g, "MENU", 46 - Math.floor(textWidth("MENU") / 2), 14, P.menuText);
  for (let i = 0; i < 4; i++) { R(P.menuLine, 34, 22 + i * 4, 15, 1); R(P.menuPrice, 53, 22 + i * 4, 4, 1); }
  // ticket rail
  R(INK, 64, 28, 80, 1);
  // 2 framed artworks above the sofa
  paintFramedArt(R, theme);
  // plush velvet sofa with rounded armrests, seat crease, legs & throw pillows behind In 3 (y=128)
  R(INK, 139, 102, 32, 1); R(INK, 137, 103, 36, 13); R(INK, 135, 107, 40, 10); // silhouette
  R(P.sofaBack, 138, 103, 34, 9); R(P.sofaBackHi, 140, 103, 30, 2); // rounded backrest
  R(P.sofaArm, 136, 107, 4, 9); R(P.sofaBack, 137, 107, 2, 3); // left rounded armrest
  R(P.sofaArm, 170, 107, 4, 9); R(P.sofaBack, 171, 107, 2, 3); // right rounded armrest
  R(P.sofaCrease, 140, 111, 30, 1); // backrest-to-seat crease
  R(P.sofaSeat, 140, 112, 30, 3); // seat cushion
  R(P.sofaSkirt, 136, 115, 38, 2); // front skirt
  R(INK, 137, 117, 36, 1); R(INK, 138, 118, 2, 2); R(INK, 170, 118, 2, 2); // sofa legs
  // soft throw pillows
  R(P.pillow1, 141, 107, 4, 4); R(P.pillow1Shade, 141, 110, 4, 1);
  R(P.pillow2, 162, 107, 4, 4); R(P.pillow2Shade, 162, 110, 4, 1);
  R(P.pillow3, 165, 108, 4, 3); R(P.pillow3Shade, 165, 110, 4, 1);
  // indoor window frame and sill (the sky is painted live, matching the outdoor camp sky)
  R(INK, 150, 9, 30, 27); R(P.sill, 148, 34, 34, 3); R(INK, 148, 37, 34, 1);
  // striped cafe awning peeking outside the storefront doorway
  for (let i = 0; i < 6; i++) R(i % 2 ? P.awningB : P.awningA, 184 + i * 4, 48, 4, 5);
  R(INK, 184, 53, 24, 1);
  // al fresco wooden camp fence, string-light poles, and leafy bushes (the sky above y=53 is painted live)
  R(INK, 184, 5, 3, 59); R(P.poleWood, 185, 6, 1, 58);
  R(INK, 285, 5, 3, 59); R(P.poleWood, 286, 6, 1, 58);
  R(P.bushDark, 189, 50, 18, 13); R(P.bushMid, 192, 47, 12, 10); R(P.bushLight, 195, 49, 6, 5);
  R(P.bushDark, 267, 49, 17, 14); R(P.bushMid, 270, 46, 11, 11); R(P.bushLight, 273, 48, 5, 5);
  R(INK, 184, 55, 104, 5); R(P.fenceWood, 184, 56, 104, 3);
  R(INK, 184, 62, 104, 2); R(P.fenceGrass, 184, 63, 104, 1);
  for (const x of [198, 218, 238, 258, 276]) { R(INK, x, 53, 4, 11); R(P.poleWood, x + 1, 54, 2, 9); }
  // raised acoustic stage against the al fresco fence (x: 207..265, y: 62..75)
  R("rgba(26,35,64,.22)", 206, 75, 60, 2);
  R(INK, 207, 62, 58, 13);
  R(P.stageTop, 208, 63, 56, 7);
  R(P.stageLine, 208, 65, 56, 1); R(P.stageLine, 208, 68, 56, 1);
  for (const px of [222, 236, 250]) R(P.stageSeam, px, 63, 1, 7);
  R(P.stageFront, 208, 70, 56, 4); R(P.stageShadow, 208, 73, 56, 1);
  for (let px = 214; px < 262; px += 8) R(P.stageShadow, px, 70, 1, 4);
  R(INK, 231, 73, 10, 3); R(P.fenceWood, 232, 73, 8, 2); // center stage step
  for (const lx of [216, 236, 256]) { R(INK, lx - 1, 69, 3, 2); R(P.stageFootlight, lx, 69, 1, 1); } // footlights
  R(INK, 209, 63, 5, 5); R(P.ampBody, 210, 64, 3, 3); R(P.ampCone, 211, 65, 1, 1); // mini acoustic amp
  // welcome mat at the glass storefront door (al fresco side)
  R(P.mat, 174, 104, 7, 18); R(P.matTrim, 174, 104, 7, 1); R(P.matTrim, 174, 121, 7, 1);
}

function paintCounter(g, theme) {
  const R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const C = theme.counter;
  R(INK, 26, 75, 152, 27);
  // countertop + subtle LED under-glow
  R(C.top, 27, 76, 150, 4); R(C.topEdge, 27, 80, 150, 1);
  R(C.led, 27, 81, 150, 1);
  R(C.front, 27, 82, 150, 17); R(C.frontBottom, 27, 99, 150, 2);
  for (const x of [50, 72, 130, 152]) R(C.frontSeam, x, 84, 1, 13);
  // crisp pixel-art KENNKO lettering centered on the counter (always behind floor cats)
  const kx = 101 - Math.floor(textWidth("KENNKO", 2) / 2);
  drawText(g, "KENNKO", kx + 1, 87, C.signShadow, 2);
  drawText(g, "KENNKO", kx, 86, C.signText, 2);
  // espresso machine
  R(INK, 34, 57, 29, 20); R(C.espressoBody, 35, 58, 27, 18); R(C.espressoTop, 35, 58, 27, 3); R(C.espressoBand, 35, 63, 27, 2);
  R(INK, 40, 67, 5, 3); R(INK, 51, 67, 5, 3); R(C.espressoTray, 37, 74, 23, 2); R(C.espressoLight, 57, 59, 2, 1);
  // the counter tablet
  R(INK, 84, 71, 2, 5); R(INK, 78, 62, 14, 10); R(C.tabletScreen, 79, 63, 12, 8); R("#ffffff", 81, 65, 5, 1); R("#ffffff", 81, 67, 8, 1);
  // milk pitcher
  R(INK, 115, 68, 8, 8); R(C.pitcher, 116, 69, 6, 6); R(INK, 123, 70, 2, 4);
  // serving tray
  R(INK, 145, 74, 30, 3); R(C.tray, 146, 74, 28, 2);
}

function skyFor(hour, theme) {
  const S = theme.sky;
  if (hour >= 6 && hour < 16) return S.day;
  if (hour >= 16 && hour < 18.5) return S.afternoon;
  if (hour >= 5 && hour < 6) return S.dawn;
  return S.night;
}

/**
 * @param {HTMLCanvasElement} canvas 288 x 152
 * @param {HTMLElement} tagLayer positioned box exactly over the canvas
 * @param {{manilaHour?: () => number, clock?: () => number, theme?: string}} [opts] clock: now on the till's clock (visitors' end times are on it)
 */
export function createScene(canvas, tagLayer, opts = {}) {
  const ctx = canvas.getContext("2d");
  let theme = resolveTheme(opts.theme);
  const room = document.createElement("canvas");
  room.width = W; room.height = H;
  const roomCtx = room.getContext("2d");
  paintRoom(roomCtx, theme);

  // Optional Pixel Studio layered cafe art (288 x 152 PNGs with transparent sky + separate counter foreground).
  // Falls back seamlessly to procedural paintRoom/paintCounter while loading, on error, or on non-classic themes.
  const assetsBase = typeof opts.assetsBase === "string" ? opts.assetsBase.replace(/\/$/, "") : "/scene/assets";
  const loadLayer = (name) => {
    if (typeof Image === "undefined") return null;
    const img = new Image();
    img.src = `${assetsBase}/${name}`;
    return img;
  };
  const roomBgImg = loadLayer("room-bg.png");
  const counterFgImg = loadLayer("counter-fg.png");
  const tableRoundImg = loadLayer("table-round.png");
  const tableSofaImg = loadLayer("table-sofa.png");
  const tableCampImg = loadLayer("table-camp.png");
  const layerReady = (img) => Boolean(img && img.complete && img.naturalWidth === W && img.naturalHeight === H);
  const spriteReady = (img) => Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
  const useSpriteCafe = () => theme.id === "classic" && layerReady(roomBgImg) && layerReady(counterFgImg);

  /** Draw the unified pure pixel-art Fat Cat anchored bottom-center at (cx, cy) on the 288x152 pixel grid. */
  function drawSpriteCat(cx, cy, look, o = {}) {
    drawFatCat(ctx, cx, cy, look, {
      state: o.state ?? "idle",
      t,
      seed: o.seed ?? 0,
      flip: Boolean(o.flip),
      blink: Boolean(o.blink),
      apron: o.apron,
      mess: o.mess,
      bath: o.bath,
    });
    return true;
  }
  const manilaHour = opts.manilaHour ?? (() => ((Date.now() / 3600000 + 8) % 24));
  const clock = opts.clock ?? Date.now;

  /** @type {Map<number, any>} */ const custs = new Map();
  let orders = [];
  let baristaCount = 1;
  let ambient = false; // ambient: pure visuals, no order numbers anywhere
  let assignment = [];
  let waitSlots = new Map();
  const seatOf = new Map(); // order id -> seat index
  const baristas = [];
  const server = { x: SERVER_HOME.x, y: SERVER_HOME.y, tx: SERVER_HOME.x, ty: SERVER_HOME.y, route: [], state: "idle", job: null, carrying: false, flip: false, moving: false };
  const steam = [];
  /** @type {Map<string, any>} visiting cats by their per-visit key */ const visitors = new Map();
  const campCats = [];
  let visitSlots = new Map();
  let lastVisitors = []; // the feed's visitors as last given to sync(), claimed ones included
  const tags = new Map();
  let t = 0; // seconds
  let last = performance.now();
  let raf = 0;

  const freeSeat = (tableNum) => {
    const used = new Set(seatOf.values());
    if (tableNum >= 1 && tableNum <= TABLES.length) {
      const base = (tableNum - 1) * 2;
      if (!used.has(base)) return base;
      if (!used.has(base + 1)) return base + 1;
    }
    for (let i = 0; i < SEATS.length; i++) if (!used.has(i)) return i;
    return -1;
  };
  const go = (c, p) => { c.tx = p.x; c.ty = p.y; };
  const isActive = (o) => o.status === "queued" || o.status === "preparing" || o.status === "serving";

  /** Visit keys held by an order's cat right now: those cats are at a seat, not on a visiting spot. */
  const heldKeys = () => new Set([...custs.values()].filter((c) => c.visitorKey).map((c) => c.visitorKey));
  const visitingNow = (key) => lastVisitors.find((v) => v.key === key && Number.isFinite(v.endsAt) && v.endsAt > clock());
  const freeVisitors = () => { const held = heldKeys(); return lastVisitors.filter((v) => !held.has(v.key)); };

  /** How messy each visiting cat is, by visit key. One that was messy and comes back clean has a bath first. */
  const care = new Map();
  const BATH_S = 4;
  function syncCare() {
    for (const v of lastVisitors) {
      const was = care.get(v.key), mess = messOf(v.look);
      if (!mess && was?.washing) continue;
      care.set(v.key, !mess && was?.mess ? { mess: was.mess, washing: true, at: null } : { mess });
    }
    const here = new Set([...lastVisitors.map((v) => v.key), ...visitors.keys(), ...heldKeys()]);
    for (const key of care.keys()) if (!here.has(key)) care.delete(key);
  }
  /** What to draw for it now. The bath waits until the cat has stopped walking. */
  function careOf(key, moving) {
    const c = care.get(key);
    if (!c?.washing || (c.at === null && moving)) return { mess: c?.mess ?? 0 };
    c.at ??= t;
    const bath = (t - c.at) / BATH_S;
    if (bath < 1) return { mess: c.mess, bath };
    care.set(key, { mess: 0 });
    return { mess: 0 };
  }

  /**
   * An order's cat that is a visiting cat goes back to being a visitor, from where it stands: the same cat walks to
   * a visiting spot. Returns false when the visit is over (or the cat was never a visitor), so it leaves by the door.
   */
  function backToVisiting(c) {
    const info = c.visitorKey ? visitingNow(c.visitorKey) : null;
    if (!info || ambient) return false;
    custs.delete(c.id);
    visitors.set(info.key, { key: info.key, x: c.x, y: c.y, tx: c.x, ty: c.y, flip: c.flip, phase: "in", moving: false, seed: visitors.size + 1, name: info.name, look: info.look, endsAt: info.endsAt });
    syncVisitors(freeVisitors(), false);
    return true;
  }

  function leave(c) {
    seatOf.delete(c.id);
    if (backToVisiting(c)) return;
    c.phase = "leave";
    go(c, DOOR);
  }

  /** Bring the cats in line with the orders. `initial` places them without walking in. */
  function sync(nextOrders, count, initial = false, nextVisitors = [], nextBaristas = []) {
    orders = nextOrders;
    baristaCount = count;
    lastVisitors = nextVisitors ?? [];
    syncCare();
    // One cat per customer: an order whose customer's cat is visiting uses that cat, it does not bring a second one.
    // Only an order that still has (or is about to get) a cat can hold one: a finished order whose cat already went
    // back to visiting must not keep the customer's next order from using it.
    const isSeatedDineIn = (o) => o.status === "done" && o.fulfilment === "dine_in";
    const allowedCats = selectOrdersForCats(orders);
    const wantsCat = (o) => allowedCats.has(o.id);
    const claims = ambient ? new Map() : claimVisitors(orders.filter(wantsCat), visitorView(lastVisitors, clock()));
    const preparing = orders.filter((o) => o.status === "preparing").sort((a, b) => a.updatedAt - b.updatedAt || a.id - b.id).map((o) => o.id);
    assignment = assignBaristas(assignment, preparing, count);

    // seats first, oldest order first (including dine-in orders still seated & sipping after a wall reload)
    const active = orders.filter((o) => isActive(o) && allowedCats.has(o.id)).sort((a, b) => a.id - b.id);
    const needSeat = orders.filter((o) => allowedCats.has(o.id)).sort((a, b) => a.id - b.id);
    for (const o of needSeat) {
      if (seatOf.has(o.id)) {
        if (o.table >= 1 && o.table <= TABLES.length && Math.floor(seatOf.get(o.id) / 2) + 1 !== o.table) {
          const used = new Set(seatOf.values());
          const base = (o.table - 1) * 2;
          if (!used.has(base)) seatOf.set(o.id, base);
          else if (!used.has(base + 1)) seatOf.set(o.id, base + 1);
        }
        continue;
      }
      const seat = freeSeat(o.table);
      if (seat >= 0) seatOf.set(o.id, seat);
    }
    waitSlots = assignSlots(waitSlots, active.filter((o) => !seatOf.has(o.id)).map((o) => o.id), WAIT.length);

    const isOnlineOrder = (o) => o.series === "W" || o.fulfilment === "delivery" || o.fulfilment === "pickup";
    const defaultOrderCoat = (o) => {
      if (o.fulfilment === "delivery") return { coat: "tuxedo", hat: "visor", neck: "bandana" };
      if (isOnlineOrder(o)) return { coat: "calico", hat: "visor" };
      return coatFor(o.id);
    };

    const seen = new Set();
    for (const o of orders) {
      if (!allowedCats.has(o.id)) continue;
      seen.add(o.id);
      let c = custs.get(o.id);
      const claim = claims.get(o.id) ?? null;
      const online = isOnlineOrder(o);
      const delivery = o.fulfilment === "delivery";
      if (!c && (isActive(o) || (isSeatedDineIn(o) && seatOf.has(o.id)))) {
        // The visiting cat itself becomes the order's cat and walks from where it stands; anyone else comes in by the door.
        const walking = claim ? visitors.get(claim) : null;
        const catName = walking?.name || (claim ? visitingNow(claim)?.name : null) || o.name || "";
        const alreadySipping = isSeatedDineIn(o);
        c = {
          id: o.id,
          coat: o.look ?? walking?.look ?? defaultOrderCoat(o),
          online,
          delivery,
          x: walking?.x ?? DOOR.x,
          y: walking?.y ?? DOOR.y,
          tx: DOOR.x,
          ty: DOOR.y,
          phase: alreadySipping ? "finish" : "in",
          cup: alreadySipping,
          dineIn: alreadySipping,
          flip: walking?.flip ?? false,
          leaveAt: alreadySipping ? Infinity : 0,
          snap: (initial && !walking) || alreadySipping,
          visitorKey: claim,
          catName,
        };
        if (walking) visitors.delete(claim);
        if (alreadySipping) {
          const seat = seatOf.get(o.id);
          if (seat !== undefined) go(c, SEATS[seat]);
        }
        custs.set(o.id, c);
      } else if (c) {
        c.online = online;
        c.delivery = delivery;
        if (c.phase !== "leave" && claim !== c.visitorKey) {
          if (claim) {
            // A cat was assigned after the order was placed: the stand-in is replaced by the real cat, which walks over from its spot.
            const walking = visitors.get(claim);
            if (walking) { c.x = walking.x; c.y = walking.y; c.flip = walking.flip; visitors.delete(claim); }
            c.visitorKey = claim;
            c.catName = walking?.name || visitingNow(claim)?.name || c.catName || o.name || "";
          } else if (c.visitorKey && isActive(o)) {
            // The cat was taken off the order: it goes back to visiting and a plain cat keeps the seat.
            const info = visitingNow(c.visitorKey);
            if (info) visitors.set(info.key, { key: info.key, x: c.x, y: c.y, tx: c.x, ty: c.y, flip: c.flip, phase: "in", moving: false, seed: visitors.size + 1, name: info.name, look: info.look, endsAt: info.endsAt });
            c.visitorKey = null;
            c.catName = o.name || "";
          }
        }
        if (c.visitorKey) {
          const info = visitingNow(c.visitorKey);
          if (info?.name) c.catName = info.name;
        } else if (o.name && !c.catName) {
          c.catName = o.name;
        }
        c.coat = o.look ?? (c.visitorKey ? c.coat : defaultOrderCoat(o));
      }
      if (!c) continue;
      if (isActive(o)) {
        c.phase = "in";
        if (o.status !== "serving") c.cup = false;
        const seat = seatOf.get(o.id);
        const slot = waitSlots.get(o.id);
        if (!c.customSpot) {
          go(c, seat !== undefined ? SEATS[seat] : slot >= 0 ? WAIT[slot] : { x: 20 + (o.id % 6) * 17, y: 150 });
        }
      } else if (o.status === "done") {
        const dineIn = o.fulfilment === "dine_in";
        if (dineIn && o.table >= 1 && o.table <= TABLES.length && seatOf.has(o.id) && Math.floor(seatOf.get(o.id) / 2) + 1 !== o.table) {
          const used = new Set(seatOf.values());
          const base = (o.table - 1) * 2;
          const nextSeat = !used.has(base) ? base : !used.has(base + 1) ? base + 1 : -1;
          if (nextSeat >= 0) {
            seatOf.set(o.id, nextSeat);
            go(c, SEATS[nextSeat]);
          }
        }
        if (c.phase === "in") {
          c.cup = true;
          c.phase = "finish";
          c.dineIn = dineIn;
          c.leaveAt = dineIn ? Infinity : t + rand(1, 2);
        } else {
          c.dineIn = dineIn;
        }
      } else if (c.phase !== "leave") {
        c.cup = false;
        leave(c);
      }
      if (c.snap) { c.x = c.tx; c.y = c.ty; c.snap = false; if (o.status === "serving") c.cup = true; }
    }
    for (const c of custs.values()) if (!seen.has(c.id) && c.phase !== "leave") leave(c);

    const profiles = Array.isArray(nextBaristas) ? nextBaristas : [];
    const targetCount = count > 0 && profiles.length > 0 ? Math.min(3, profiles.length) : count;
    baristaCount = targetCount;
    while (baristas.length < targetCount) {
      const i = baristas.length;
      baristas.push({ x: STATIONS[i], tx: STATIONS[i], nextMove: t + rand(2, 6), coat: BARISTA_COATS[i % BARISTA_COATS.length], look: null, name: "" });
    }
    baristas.length = Math.min(baristas.length, targetCount);
    baristas.forEach((b, i) => {
      const prof = profiles[i];
      b.look = prof?.look ?? null;
      b.name = typeof prof?.name === "string" ? prof.name : "";
    });
    // A cat that is at a seat for its order is not also standing on a visiting spot.
    syncVisitors(ambient ? [] : freeVisitors(), initial);
  }

  /** Visiting cats: the ones on the list stand on their spot, a new one walks in, one gone walks out. */
  function syncVisitors(list, initial) {
    const here = visitorView(list, clock());
    visitSlots = assignSlots(visitSlots, here.map((v) => v.key), VISIT_SPOTS.length);
    const seen = new Set();
    for (const info of here) {
      const slot = visitSlots.get(info.key);
      if (slot < 0) continue;
      seen.add(info.key);
      let v = visitors.get(info.key);
      const isNew = !v;
      if (!v) {
        v = { key: info.key, x: DOOR.x, y: DOOR.y, tx: DOOR.x, ty: DOOR.y, flip: false, phase: "in", moving: false, seed: visitors.size + 1, slot };
        visitors.set(info.key, v);
        if (initial) { v.x = VISIT_SPOTS[slot].x; v.y = VISIT_SPOTS[slot].y; v.flip = VISIT_SPOTS[slot].flip; }
      }
      const slotChanged = v.slot !== slot;
      v.slot = slot;
      v.name = info.name; v.look = info.look; v.endsAt = info.endsAt; v.phase = "in";
      if (v.customSpot) {
        v.spot = v.customSpot;
      } else {
        v.spot = VISIT_SPOTS[slot];
        if (isNew || slotChanged) go(v, VISIT_SPOTS[slot]);
      }
    }
    for (const v of visitors.values()) if (!seen.has(v.key) && v.phase !== "leave") { v.phase = "leave"; go(v, DOOR); }
  }

  /** Move toward the target; returns true once there. */
  function walk(e, dt) {
    const dx = e.tx - e.x, dy = e.ty - e.y;
    const dist = Math.hypot(dx, dy);
    e.moving = dist > 0.5;
    if (!e.moving) { e.x = e.tx; e.y = e.ty; return true; }
    const move = Math.min(dist, WALK * dt);
    e.x += (dx / dist) * move; e.y += (dy / dist) * move;
    if (Math.abs(dx) > 0.5) e.flip = dx < 0;
    return false;
  }

  /** Where the server stands to hand a drink to this customer. */
  function besideOf(c) {
    const seat = SEATS[seatOf.get(c.id)];
    if (!seat) return { x: Math.min(126, c.tx + 13), y: c.ty };
    return { x: seat.table.x, y: seat.table.y + 7 };
  }

  /** Obstacle-free waypoint routing for the server cat so it never walks over sofas, tables, or the stage. */
  function buildServerRoute(from, to) {
    const pts = [];
    const push = (x, y) => {
      const prev = pts[pts.length - 1] ?? from;
      if (Math.hypot(x - prev.x, y - prev.y) > 2) pts.push({ x, y });
    };
    const fromOut = from.x >= 184;
    const toOut = to.x >= 184;
    const IN_AISLE = 135; // front indoor aisle, clear of all 3 indoor tables and the red sofa
    const IN_TOP = 110;   // upper indoor lane (left of the sofa, x <= 128)
    const OUT_MID = 109;  // horizontal grass lane between Out 1/2 (y=94) and Out 3/4 (y=124)

    const leaveIndoorToDoor = () => {
      if (from.y < 126 && from.x <= 128) { push(from.x, IN_TOP); push(128, IN_TOP); push(128, IN_AISLE); }
      else push(from.x, IN_AISLE);
      push(178, IN_AISLE);
      push(178, 114);
      push(192, OUT_MID);
    };
    const leaveOutdoorToDoor = () => {
      if (from.y < 98) { push(from.x < 224 ? 192 : from.x > 250 ? 280 : 236, from.y); push(from.x < 224 ? 192 : from.x > 250 ? 280 : 236, OUT_MID); }
      else if (from.y > 116) { push(from.x < 224 ? 192 : from.x > 250 ? 280 : 236, OUT_MID); }
      push(192, OUT_MID);
      push(178, 114);
      push(178, IN_AISLE);
    };

    if (!fromOut && !toOut) {
      if (from.x <= 128 && to.x <= 128 && from.y <= 116 && to.y <= 116) {
        push(to.x, to.y);
      } else {
        if (from.y <= 116 && from.x <= 128) { push(from.x, IN_TOP); push(Math.min(128, Math.max(18, from.x)), IN_AISLE); }
        else if (from.y < IN_AISLE) push(from.x, IN_AISLE);
        if (to.y <= 116 && to.x <= 128) { push(128, IN_AISLE); push(128, IN_TOP); push(to.x, to.y); }
        else { push(to.x, IN_AISLE); push(to.x, to.y); }
      }
    } else if (!fromOut && toOut) {
      leaveIndoorToDoor();
      if (to.y < 98) {
        const laneX = to.x < 204 ? 192 : to.x > 268 ? 280 : 236;
        push(laneX, OUT_MID); push(laneX, to.y); push(to.x, to.y);
      } else if (to.y > 116) {
        const laneX = to.x < 224 ? 192 : to.x > 250 ? 280 : 236;
        push(laneX, OUT_MID); push(laneX, to.y); push(to.x, to.y);
      } else {
        push(to.x, OUT_MID); push(to.x, to.y);
      }
    } else if (fromOut && !toOut) {
      leaveOutdoorToDoor();
      if (to.y <= 116 && to.x <= 128) { push(128, IN_AISLE); push(128, IN_TOP); push(to.x, to.y); }
      else { push(to.x, IN_AISLE); push(to.x, to.y); }
    } else {
      // outdoor -> outdoor along open lanes
      if (from.y < 98 || from.y > 116) {
        const exitX = from.x < 204 ? 192 : from.x > 268 ? 280 : 236;
        push(exitX, from.y); push(exitX, OUT_MID);
      }
      if (to.y < 98 || to.y > 116) {
        const enterX = to.x < 204 ? 192 : to.x > 268 ? 280 : 236;
        push(enterX, OUT_MID); push(enterX, to.y); push(to.x, to.y);
      } else {
        push(to.x, OUT_MID); push(to.x, to.y);
      }
    }
    if (!pts.length) pts.push({ x: to.x, y: to.y });
    return pts;
  }

  function goServer(to) {
    server.route = buildServerRoute({ x: server.x, y: server.y }, to);
    const first = server.route.shift();
    if (first) go(server, first);
  }

  function walkServer(dt) {
    if (!walk(server, dt)) return false;
    if (server.route.length > 0) {
      const next = server.route.shift();
      go(server, next);
      return false;
    }
    return true;
  }

  const sendHome = () => {
    server.job = null; server.carrying = false; server.chore = null; server.choreStage = 0; server.choreUntil = 0;
    server.state = "return"; goServer(SERVER_HOME);
  };

  const SWEEP_SPOTS = [
    { x: 32, y: 110 }, { x: 64, y: 110 }, { x: 96, y: 110 }, { x: 122, y: 110 },
    { x: 75, y: 135 }, { x: 128, y: 135 },
    { x: 194, y: 109 }, { x: 236, y: 109 }, { x: 236, y: 90 }, { x: 236, y: 126 },
  ];

  function pickServerChore() {
    const r = Math.random();
    if (r < 0.32) {
      // sweep open floor walkways only (never over tables, sofa, or stage)
      const spot = SWEEP_SPOTS[Math.floor(Math.random() * SWEEP_SPOTS.length)];
      server.chore = "sweep"; server.choreStage = 0; server.state = "chore";
      goServer(spot);
    } else if (r < 0.64) {
      // wipe a table from the front edge (never overlapping the table or sofa)
      const tb = TABLES[Math.floor(Math.random() * TABLES.length)];
      server.chore = "wipe_table"; server.choreStage = 0; server.state = "chore";
      goServer({ x: tb.x, y: tb.y + 7 });
    } else if (r < 0.84) {
      // take out trash from beside the counter out through the glass door to the outdoor gate
      server.chore = "trash"; server.choreStage = 0; server.state = "chore";
      goServer({ x: 24, y: 108 });
    } else {
      // water the patio bushes beside the fence
      const bush = Math.random() < 0.5 ? { x: 194, y: 74 } : { x: 279, y: 74 };
      server.chore = "water_plants"; server.choreStage = 0; server.state = "chore";
      goServer(bush);
    }
  }

  function stepServer(dt) {
    const arrived = walkServer(dt);
    if (server.state === "idle" || server.state === "chore") {
      const next = orders.filter((o) => o.status === "serving").sort((a, b) => a.updatedAt - b.updatedAt)
        .map((o) => custs.get(o.id)).find((c) => c && c.phase === "in" && !c.cup && !c.moving);
      if (next) {
        server.chore = null; server.choreStage = 0;
        server.job = next.id; server.state = "toTray"; goServer(TRAY);
        return;
      }
      if (server.state === "idle") {
        if (server.nextChore === undefined) server.nextChore = t + rand(2.5, 5.5);
        if (t > server.nextChore) pickServerChore();
        return;
      }
      // execute chore stages
      if (server.chore === "trash") {
        if (server.choreStage === 0 && arrived) {
          server.choreStage = 1; // picked up bag, walk cleanly through the glass door to the outdoor edge
          goServer({ x: 280, y: 109 });
        } else if (server.choreStage === 1 && arrived) {
          server.choreStage = 2; server.choreUntil = t + 0.9; // drop bag outside
        } else if (server.choreStage === 2 && t > server.choreUntil) {
          server.nextChore = t + rand(5, 10);
          sendHome();
        }
        return;
      }
      if (server.choreStage === 0 && arrived) {
        server.choreStage = 1;
        server.choreUntil = t + rand(3.2, 5.5);
      } else if (server.choreStage === 1 && t > server.choreUntil) {
        if (server.chore === "sweep" && Math.random() < 0.45) {
          // sweep a second safe open-floor spot before heading back
          server.choreStage = 0;
          const nextSpot = SWEEP_SPOTS[Math.floor(Math.random() * SWEEP_SPOTS.length)];
          goServer(nextSpot);
        } else {
          server.nextChore = t + rand(4, 9);
          sendHome();
        }
      }
      return;
    }
    if (server.state === "return") {
      if (arrived) { server.state = "idle"; server.flip = false; }
      return;
    }
    const target = custs.get(server.job);
    if (!target || target.phase !== "in" || target.cup) return sendHome(); // the order was undone, cancelled or finished
    if (server.state === "toTray") {
      if (arrived) { server.carrying = true; server.state = "toCust"; goServer(besideOf(target)); }
      return;
    }
    if (arrived && !target.moving) { target.cup = true; sendHome(); }
  }

  function pickIdleAction(e, { canWander = false, canNap = false } = {}) {
    const r = Math.random();
    e.actAt = t;
    e.lookFlip = undefined;
    if (canWander && r < 0.25 && e.spot) {
      e.act = "wander";
      e.tx = Math.max(16, Math.min(272, Math.round(e.spot.x + rand(-8, 8))));
      e.ty = Math.max(84, Math.min(149, Math.round(e.spot.y + rand(-4, 4))));
      e.nextAct = t + rand(3, 6);
      return;
    }
    if (canNap && r < 0.36) {
      e.act = "nap";
      e.nextAct = t + rand(4.5, 7.5);
      return;
    }
    if (canNap && r < 0.52) {
      e.act = "loaf";
      e.nextAct = t + rand(4, 7);
      return;
    }
    if (r < 0.58) {
      e.act = "look";
      e.lookFlip = !e.flip;
      e.nextAct = t + rand(1.4, 2.4);
    } else if (r < 0.74) {
      e.act = "hop";
      e.nextAct = t + rand(1.8, 3.2);
    } else if (r < 0.9) {
      e.act = "happy";
      e.nextAct = t + rand(2.2, 4.0);
    } else {
      e.act = "idle";
      e.nextAct = t + rand(2.5, 5.5);
    }
  }

  function step(dt) {
    for (const c of custs.values()) {
      if (!walk(c, dt)) { c.act = "idle"; continue; }
      const seat = SEATS[seatOf.get(c.id)];
      if (seat && !c.customSpot && c.phase !== "leave") c.flip = seat.flip;
      if (c.phase === "finish" && !c.dineIn && t > c.leaveAt) leave(c);
      else if (c.phase === "leave") custs.delete(c.id);
      else if ((c.phase === "in" || (c.phase === "finish" && c.dineIn)) && t > (c.nextAct ?? 0)) {
        if (c.nextAct === undefined) c.nextAct = t + rand(1.5, 4.5);
        else pickIdleAction(c, { canWander: !seat && waitSlots.get(c.id) >= 0, canNap: c.phase === "finish" });
      }
    }
    for (const v of visitors.values()) {
      // a visit that ends between two feeds still ends on time, by the till's clock
      if (v.phase === "in" && v.endsAt <= clock()) { v.phase = "leave"; go(v, DOOR); }
      if (!walk(v, dt)) { v.act = "idle"; continue; }
      if (v.phase === "leave") visitors.delete(v.key);
      else {
        if (v.spot && v.act !== "wander" && v.act !== "look") v.flip = v.spot.flip;
        if (t > (v.nextAct ?? 0)) {
          if (v.nextAct === undefined) v.nextAct = t + rand(1.5, 4.5);
          else pickIdleAction(v, { canWander: true, canNap: true });
        }
      }
    }
    for (const n of campCats) {
      if (!walk(n, dt)) { n.act = "idle"; continue; }
      if (n.spot && n.act !== "wander" && n.act !== "look") n.flip = n.spot.flip;
      if (t > n.nextAct) pickIdleAction(n, { canWander: true, canNap: true });
    }
    if (baristaCount > 0) stepServer(dt);
    baristas.forEach((b, i) => {
      const working = assignment[i] != null;
      if (working) {
        b.tx = STATIONS[i]; b.chore = null; b.choreStage = 0;
      } else if (t > b.nextMove) {
        const r = Math.random();
        if (r < 0.35) {
          b.chore = "wipe_counter"; b.choreStage = 0;
          b.tx = Math.round(rand(58, 152));
          b.nextMove = t + rand(4, 7);
        } else if (r < 0.65) {
          b.chore = "espresso"; b.choreStage = 0;
          b.tx = 48;
          b.nextMove = t + rand(4, 7);
        } else if (r < 0.85) {
          b.chore = "fridge"; b.choreStage = 0;
          b.tx = 32;
          b.nextMove = t + rand(6, 9);
        } else {
          b.chore = null; b.choreStage = 0;
          b.tx = STATIONS[i] + Math.round(rand(-9, 9));
          b.nextMove = t + rand(3, 6);
        }
      }
      const dx = b.tx - b.x;
      b.moving = Math.abs(dx) > 0.5;
      if (b.moving) { b.x += Math.sign(dx) * Math.min(Math.abs(dx), 18 * dt); b.flip = dx < 0; }
      else {
        b.x = b.tx;
        if (!working && b.chore === "fridge" && b.choreStage === 0) {
          b.choreStage = 1; b.tx = 118; // carry milk carton to pitcher
        } else if (!working && b.chore === "fridge" && b.choreStage === 1) {
          b.chore = null; b.choreStage = 0;
        }
      }
      if ((working || (!b.moving && b.chore === "espresso")) && Math.random() < dt * 5) steam.push({ x: b.x + rand(-3, 6), y: BARISTA_TOP + 5, life: 1 });
    });
    if (assignment.some((id) => id != null) && Math.random() < dt * 6) steam.push({ x: rand(29, 45), y: 57, life: 1 });
    for (let i = steam.length - 1; i >= 0; i--) {
      const p = steam[i];
      p.y -= 9 * dt; p.x += Math.sin((t + i) * 3) * 4 * dt; p.life -= dt * 0.9;
      if (p.life <= 0) steam.splice(i, 1);
    }
    if (steam.length > 60) steam.splice(0, steam.length - 60);
  }

  const blink = (seed) => ((t * 1000 + seed * 733) % 4200) < 140;

  function drawIncursionPortal(cx, cy, r) {
    const pulse = Math.sin(t * 2.6) * 0.8;
    const outerR = Math.max(3, Math.round(r + pulse * 0.6));
    ctx.fillStyle = "rgba(34, 197, 94, 0.25)";
    ctx.fillRect(cx - outerR - 2, cy - outerR - 1, (outerR + 2) * 2, (outerR + 1) * 2);
    // swirling emerald & gold pixel ring
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + t * 1.4;
      const px = Math.round(cx + Math.cos(ang) * outerR);
      const py = Math.round(cy + Math.sin(ang) * (outerR * 0.72));
      ctx.fillStyle = a % 3 === 0 ? "#f5c451" : a % 2 === 0 ? "#4ade80" : "#16a34a";
      ctx.fillRect(px, py, 2, 2);
    }
    // dark rift core + bright center spark
    ctx.fillStyle = "#04120c";
    ctx.fillRect(cx - Math.max(1, outerR - 2), cy - Math.max(1, Math.round(outerR * 0.5) - 1), Math.max(2, (outerR - 2) * 2), Math.max(2, Math.round(outerR * 0.5) * 2));
    ctx.fillStyle = Math.floor(t * 4) % 2 === 0 ? "#dcfce7" : "#4ade80";
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
  }

  function drawSkyBackdrop() {
    const sky = skyFor(manilaHour(), theme);
    const S = theme.sky;
    // indoor window sky (x: 152..178, y: 8..34)
    ctx.save();
    ctx.beginPath(); ctx.rect(152, 8, 26, 26); ctx.clip();
    ctx.fillStyle = sky.top; ctx.fillRect(152, 8, 26, 17);
    ctx.fillStyle = sky.low; ctx.fillRect(152, 25, 26, 9);
    if (sky.stars) {
      ctx.fillStyle = "#ffffff";
      for (const [x, y] of [[156, 13], [164, 16], [173, 12], [160, 21]]) {
        if (Math.floor(t * 1.5 + x) % 5) ctx.fillRect(x, y, 1, 1);
      }
      if (theme.effects.incursionPortal) {
        drawIncursionPortal(170, 16, 4);
      } else {
        ctx.fillStyle = S.moon; ctx.fillRect(171, 14, 3, 3);
      }
    } else {
      ctx.fillStyle = S.cloud;
      for (const [speed, y, w] of [[2.2, 14, 9], [1.4, 21, 7]]) {
        const x = 146 + ((t * speed + y * 5) % 40);
        ctx.fillRect(Math.round(x), y, w, 2); ctx.fillRect(Math.round(x) + 2, y - 1, w - 4, 1);
      }
    }
    ctx.restore();

    // outdoor al fresco sky (x: 184..288, y: 0..56), matching the exact same atmosphere as the window
    ctx.save();
    ctx.beginPath(); ctx.rect(184, 0, 104, 56); ctx.clip();
    ctx.fillStyle = sky.top; ctx.fillRect(184, 0, 104, 34);
    ctx.fillStyle = sky.low; ctx.fillRect(184, 34, 104, 22);
    if (sky.stars) {
      ctx.fillStyle = "#ffffff";
      for (const [x, y] of [[194, 8], [212, 15], [228, 6], [244, 18], [260, 10], [276, 20], [202, 26], [238, 29], [268, 32]]) {
        if (Math.floor(t * 1.5 + x) % 5) ctx.fillRect(x, y, 1, 1);
      }
      if (theme.effects.incursionPortal) {
        drawIncursionPortal(258, 19, 8);
      } else {
        ctx.fillStyle = S.moon; ctx.fillRect(264, 10, 6, 6);
      }
    } else {
      ctx.fillStyle = S.cloud;
      for (const [speed, y, w] of [[2.2, 11, 16], [1.4, 23, 12], [1.8, 34, 14]]) {
        const x = 176 + ((t * speed + y * 7) % 124);
        ctx.fillRect(Math.round(x), y, w, 3); ctx.fillRect(Math.round(x) + 3, y - 2, w - 6, 2);
      }
    }
    ctx.restore();
  }

  function drawWindowOverlays() {
    const S = theme.sky;
    ctx.fillStyle = INK; ctx.fillRect(165, 10, 1, 24); ctx.fillRect(152, 21, 26, 1);
    if (!drawSpriteCat(164, 34, "cream", { state: "sleep_loaf", size: 18, seed: 99 })) {
      drawLoaf(ctx, 155, 26, "cream", Math.floor(t / 1.6) % 2);
    }
    drawZzz(170, 20);

    // festoon patio string lights
    ctx.save();
    ctx.beginPath(); ctx.rect(184, 0, 104, 53); ctx.clip();
    ctx.fillStyle = INK;
    for (let px = 184; px < 288; px += 2) {
      const sag = Math.round(Math.sin(((px - 184) / 104) * Math.PI) * 7);
      ctx.fillRect(px, 5 + sag, 2, 1);
    }
    const bulbs = [196, 214, 234, 254, 274];
    bulbs.forEach((bx, bi) => {
      const sag = Math.round(Math.sin(((bx - 184) / 104) * Math.PI) * 7);
      ctx.fillStyle = INK; ctx.fillRect(bx, 6 + sag, 1, 2);
      ctx.fillStyle = S.bulbColors[bi % S.bulbColors.length]; ctx.fillRect(bx - 1, 8 + sag, 3, 2);
      ctx.fillStyle = S.bulbCore; ctx.fillRect(bx, 8 + sag, 1, 1);
    });
    ctx.restore();
  }

  function drawZzz(x, y) {
    const phase = (t * 0.6) % 1;
    ctx.globalAlpha = 1 - phase;
    drawText(ctx, "Z", x + Math.round(phase * 3), y - Math.round(phase * 6), "#5b79c9");
    ctx.globalAlpha = 1;
  }

  function drawMusicNote(x, y, colour, doubleNote) {
    ctx.fillStyle = colour;
    if (doubleNote) {
      ctx.fillRect(x, y + 3, 2, 2);
      ctx.fillRect(x + 3, y + 2, 2, 2);
      ctx.fillRect(x + 1, y, 1, 4);
      ctx.fillRect(x + 4, y - 1, 1, 4);
      ctx.fillRect(x + 1, y - 1, 4, 1);
    } else {
      ctx.fillRect(x, y + 3, 2, 2);
      ctx.fillRect(x + 1, y, 1, 4);
      ctx.fillRect(x + 2, y, 2, 1);
      ctx.fillRect(x + 3, y + 1, 1, 1);
    }
  }

  /** Acoustic instruments resting on the al fresco wooden stage (no NPC band cat). */
  function drawAcousticBand() {
    const R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const ST = theme.stage;
    const cx = 236, cy = 68;
    const mx = cx + 7;

    R("rgba(26,35,64,.16)", cx - 5, cy - 1, 7, 2);
    R(INK, cx - 2, cy - 10, 2, 4); R(ST.guitarNeck, cx - 2, cy - 9, 1, 3); // guitar neck leaning
    R(INK, cx - 4, cy - 6, 6, 5);
    R(ST.guitarBody, cx - 3, cy - 5, 4, 3);
    R(ST.guitarHole, cx - 2, cy - 4, 2, 1); // soundhole
    // mic stand on stage
    R(INK, mx - 2, cy - 1, 5, 1);
    R("#3b4459", mx, cy - 10, 1, 9);
    R(INK, mx - 2, cy - 11, 3, 2);
    R("#cfd8eb", mx - 1, cy - 11, 1, 1);
  }

  function drawTable(tb) {
    const R = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const TB = theme.table;
    const outdoor = tb.x >= 184;
    if (useSpriteCafe()) {
      const sp = outdoor ? tableCampImg : tb.x > 130 ? tableSofaImg : tableRoundImg;
      if (spriteReady(sp)) {
        const sw = sp.naturalWidth, sh = sp.naturalHeight;
        const sx = Math.round(tb.x - sw / 2);
        const sy = tb.y + 1 - sh;
        R("rgba(26,35,64,.16)", sx + 2, tb.y, sw - 4, 2);
        ctx.drawImage(sp, sx, sy);
        if (outdoor && (theme.lighting.alwaysOn || skyFor(manilaHour(), theme).phase !== "day")) {
          // tiny lit camp lantern resting on the slatted wooden tabletop
          R(INK, tb.x - 1, sy - 2, 3, 4);
          R(TB.lanternOuter, tb.x, sy - 1, 1, 2);
          R(TB.lanternInner, tb.x, sy, 1, 1);
        }
        return;
      }
    }
    R("rgba(26,35,64,.14)", tb.x - 7, tb.y, 14, 2);
    if (outdoor) {
      // wooden camp table
      R(INK, tb.x - 5, tb.y - 7, 2, 7); R(INK, tb.x + 3, tb.y - 7, 2, 7);
      R(TB.leg, tb.x - 4, tb.y - 7, 1, 6); R(TB.leg, tb.x + 3, tb.y - 7, 1, 6);
      R(INK, tb.x - 8, tb.y - 12, 16, 5);
      R(TB.campTop, tb.x - 7, tb.y - 11, 14, 2);
      R(TB.campEdge, tb.x - 7, tb.y - 9, 14, 1);
      if (theme.lighting.alwaysOn || skyFor(manilaHour(), theme).phase !== "day") {
        // tiny lit camp lantern on the table
        R(INK, tb.x - 1, tb.y - 16, 3, 4);
        R(TB.lanternOuter, tb.x, tb.y - 15, 1, 2);
        R(TB.lanternInner, tb.x, tb.y - 14, 1, 1);
      }
    } else if (tb.x > 130) {
      // flat long wooden table in front of the sofa (In 3)
      R("rgba(26,35,64,.14)", tb.x - 13, tb.y, 26, 2);
      R(INK, tb.x - 11, tb.y - 7, 2, 7); R(INK, tb.x + 9, tb.y - 7, 2, 7);
      R(INK, tb.x - 14, tb.y - 11, 28, 4); R(TB.indoorTop, tb.x - 13, tb.y - 10, 26, 2);
      R(TB.indoorEdge, tb.x - 13, tb.y - 8, 26, 1);
    } else {
      // flat circular wooden tables on black pedestal (In 1 & In 2)
      R(INK, tb.x - 1, tb.y - 7, 2, 7); R(INK, tb.x - 4, tb.y - 1, 8, 2);
      R(INK, tb.x - 7, tb.y - 12, 14, 4); R(INK, tb.x - 8, tb.y - 11, 16, 2);
      R(TB.indoorTop, tb.x - 6, tb.y - 11, 12, 2);
      R(TB.indoorEdge, tb.x - 7, tb.y - 10, 14, 1);
    }
  }

  function drawHeart(x, y, age) {
    if (age < 0 || age > 1.4) return;
    const dy = Math.round(age * 5);
    ctx.globalAlpha = Math.max(0, 1 - age / 1.4);
    ctx.fillStyle = "#ff5c8a";
    ctx.fillRect(x, y - dy, 2, 1);
    ctx.fillRect(x + 3, y - dy, 2, 1);
    ctx.fillRect(x, y + 1 - dy, 5, 2);
    ctx.fillRect(x + 1, y + 3 - dy, 3, 1);
    ctx.fillRect(x + 2, y + 4 - dy, 1, 1);
    ctx.globalAlpha = 1;
  }

  function hopOffset(e) {
    if (e.moving || e.act !== "hop") return 0;
    const age = t - (e.actAt ?? t);
    if (age < 0 || age > 0.7) return 0;
    return Math.abs(Math.round(Math.sin(age * Math.PI * 3) * 2));
  }

  function themedCustLook(c) {
    const body = (typeof c.coat === "object" && c.coat?.body) ? c.coat.body : bodyFor(c.id);
    if (typeof c.coat !== "string") return { ...c.coat, body };
    const pool = theme.costumes?.randomCustomers;
    if (!pool?.length) return { coat: c.coat, body };
    const outfit = pool[Math.abs(c.id) % pool.length];
    return { coat: c.coat, body, ...outfit };
  }

  function themedStaffLook(baseLook, defaultBody = "classic") {
    const body = (typeof baseLook === "object" && baseLook?.body) ? baseLook.body : defaultBody;
    const staffCostume = theme.costumes?.staff;
    if (!staffCostume) {
      return { look: typeof baseLook === "string" ? { coat: baseLook, body } : { ...baseLook, body }, apron: true };
    }
    const coat = typeof baseLook === "string" ? baseLook : baseLook?.coat ?? "tuxedo";
    return { look: { coat, body, ...staffCostume }, apron: false };
  }

  function drawCust(c) {
    const hop = hopOffset(c);
    const bob = (c.moving ? Math.floor(t * 7 + c.id) % 2 : 0) + hop;
    const cx = Math.round(c.x), cy = Math.round(c.y);
    const x = cx - 7, y = cy - CAT_H - bob;
    const flip = !c.moving && c.act === "look" && c.lookFlip !== undefined ? c.lookFlip : c.flip;
    const look = themedCustLook(c), wash = careOf(c.visitorKey, c.moving);
    if (!c.moving && (c.act === "nap" || c.act === "loaf")) {
      const sleeping = c.act === "nap";
      ctx.fillStyle = "rgba(26,35,64,.14)"; ctx.fillRect(cx - 8, cy - 1, 16, 2);
      drawSpriteCat(cx, cy, look, { state: sleeping ? "sleep_loaf" : "awake_loaf", flip, blink: blink(c.id), seed: c.id, ...wash });
      if (sleeping) drawZzz(cx + 4, cy - 14);
      if (c.cup) {
        const seat = SEATS[seatOf.get(c.id)];
        if (seat) drawCup(ctx, cx + (seat.flip ? -12 : 9), cy - 17);
      }
      return;
    }
    ctx.fillStyle = "rgba(26,35,64,.14)"; ctx.fillRect(cx - 7, cy - 1, 14, 2);
    if (c.delivery) drawDeliveryBag(ctx, x, y, flip);
    const sipping = !c.moving && (c.act === "sip" || (c.cup && ((t * 1000 + c.id * 911) % 5200) < 900));
    const state = c.moving ? "walk" : c.act === "sip" ? "sip" : (c.act === "happy" || c.act === "hop") ? "happy" : "idle";
    if (!drawSpriteCat(cx, cy - hop, look, { state, flip, blink: blink(c.id), seed: c.id, ...wash })) {
      drawCat(ctx, x, y, look, { flip, blink: blink(c.id) });
    }
    if (c.online && !c.delivery && !c.cup) drawOnlinePhone(ctx, x, y, flip);
    if (!c.moving && c.act === "happy") drawHeart(cx - 2, cy - 22 - hop, t - (c.actAt ?? t));
    if (!c.moving && c.act === "sip") drawSipSteam(cx, cy - 16, c.id);
    if (!c.cup || c.act === "sip") return;
    const seat = c.moving ? null : SEATS[seatOf.get(c.id)];
    if (seat && !sipping) drawCup(ctx, cx + (seat.flip ? -12 : 9), cy - 17);
    else drawCup(ctx, flip ? x - 2 : x + CAT_W - 2, y + (sipping ? 5 : 9));
  }

  function drawSipSteam(cx, y, seed) {
    const phase = (t * 0.9 + seed * 0.37) % 1;
    ctx.globalAlpha = Math.max(0, 1 - phase) * 0.85;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(Math.round(cx + Math.sin(phase * 6.28) * 1.5), Math.round(y - phase * 6), 1, 2);
    ctx.globalAlpha = 1;
  }

  function drawVisitor(v) {
    const cx = Math.round(v.x), cy = Math.round(v.y);
    const vBody = v.look?.body ?? bodyFor(v.key), wash = careOf(v.key, v.moving);
    if (!v.moving && (v.act === "nap" || v.act === "loaf")) {
      const sleeping = v.act === "nap";
      ctx.fillStyle = "rgba(26,35,64,.14)"; ctx.fillRect(cx - 7, cy - 1, 14, 2);
      if (!drawSpriteCat(cx, cy, v.look, { state: sleeping ? "sleep_loaf" : "awake_loaf", body: vBody, blink: blink(200 + v.seed), seed: v.seed, ...wash })) {
        drawLoaf(ctx, cx - 7, cy - 8, v.look?.coat ?? "cream", Math.floor(t / 1.4) % 2);
      }
      if (sleeping) drawZzz(cx + 4, cy - 14);
      return;
    }
    const hop = hopOffset(v);
    const bob = (v.moving ? Math.floor(t * 7 + v.seed) % 2 : 0) + hop;
    const x = cx - 7, y = cy - CAT_H - bob;
    const flip = !v.moving && v.act === "look" && v.lookFlip !== undefined ? v.lookFlip : v.flip;
    ctx.fillStyle = "rgba(26,35,64,.14)"; ctx.fillRect(x + 1, cy - 1, 12, 2);
    const state = v.moving ? "walk" : v.act === "sip" ? "sip" : (v.act === "happy" || v.act === "hop") ? "happy" : "idle";
    if (!drawSpriteCat(cx, cy - hop, v.look, { state, body: vBody, flip, blink: blink(200 + v.seed), seed: v.seed, ...wash })) {
      drawCat(ctx, x, y, v.look, { flip, blink: blink(200 + v.seed), body: vBody });
    }
    if (!v.moving && v.act === "happy") drawHeart(cx - 2, cy - 22 - hop, t - (v.actAt ?? t));
    if (!v.moving && v.act === "sip") drawSipSteam(cx, cy - 16, v.seed);
  }

  /** Patio / al fresco ambient camp cat using the unified pure pixel-art Fat Cat animations. */
  function drawCampCat(n) {
    const coatKey = n.look?.coat ?? "ginger";
    const flip = !n.moving && n.act === "look" && n.lookFlip !== undefined ? n.lookFlip : n.flip;
    const hop = hopOffset(n);
    const cx = Math.round(n.x), cy = Math.round(n.y);
    ctx.fillStyle = "rgba(26,35,64,.16)"; ctx.fillRect(cx - 7, cy - 1, 14, 2);
    if (!n.moving && n.act === "nap") {
      drawSpriteCat(cx, cy, coatKey, { state: "sleep_loaf", flip, seed: n.seed });
      drawZzz(cx + 4, cy - 14);
      return;
    }
    if (!n.moving && n.act === "loaf") {
      drawSpriteCat(cx, cy, coatKey, { state: "awake_loaf", flip, blink: blink(300 + n.seed), seed: n.seed });
      return;
    }
    const state = n.moving ? "walk" : (n.act === "happy" || n.act === "hop") ? "happy" : "idle";
    drawSpriteCat(cx, cy - hop, coatKey, { state, flip, blink: blink(300 + n.seed), seed: n.seed });
    if (!n.moving && n.act === "happy") drawHeart(cx - 2, cy - 22 - hop, t - (n.actAt ?? t));
  }

  function drawServer() {
    const busyChore = !server.moving && server.state === "chore" && server.choreStage === 1;
    const sweepDx = busyChore && server.chore === "sweep" ? Math.round(Math.sin(t * 9) * 2) : 0;
    const bob = server.moving ? Math.floor(t * 7) % 2 : busyChore ? Math.floor(t * 5) % 2 : 0;
    const cx = Math.round(server.x), cy = Math.round(server.y);
    const x = cx - 7, y = cy - CAT_H - bob;
    ctx.fillStyle = "rgba(26,35,64,.14)"; ctx.fillRect(x + 1, cy - 1, 12, 2);
    const srv = themedStaffLook("white");
    const srvState = server.moving ? "walk" : busyChore ? "barista_pour" : "barista_idle";
    if (!drawSpriteCat(cx, cy, srv.look, { state: srvState, apron: srv.apron, flip: server.flip, blink: blink(77), seed: 77 })) {
      drawCat(ctx, x, y, srv.look, { apron: srv.apron, flip: server.flip, blink: blink(77) });
    }
    if (server.carrying) {
      drawCup(ctx, server.flip ? x - 2 : x + CAT_W - 2, y + 8);
      return;
    }
    const pawX = server.flip ? x - 2 : x + CAT_W - 1;
    if (server.state === "chore" && server.chore === "sweep") {
      // broom
      const bx = pawX + sweepDx;
      ctx.fillStyle = "#8a572a"; ctx.fillRect(bx, y + 5, 1, 8);
      ctx.fillStyle = INK; ctx.fillRect(bx - 1, y + 13, 3, 1);
      ctx.fillStyle = AMBER; ctx.fillRect(bx - 1, y + 14, 3, 2);
      if (busyChore && Math.floor(t * 4) % 2 === 0) {
        ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.fillRect(bx + (sweepDx > 0 ? -3 : 3), y + 14, 2, 1);
      }
    } else if (busyChore && server.chore === "wipe_table") {
      // wiping cloth + clean sparkle
      const wx = Math.round(server.x) + Math.round(Math.sin(t * 10) * 3) - 1;
      ctx.fillStyle = "#ffffff"; ctx.fillRect(wx, Math.round(server.y) - 18, 3, 2);
      ctx.fillStyle = "#9ec2ff"; ctx.fillRect(wx, Math.round(server.y) - 17, 3, 1);
      if (Math.floor(t * 4) % 2 === 0) {
        ctx.fillStyle = "#fff7d6"; ctx.fillRect(wx + 2, Math.round(server.y) - 21, 1, 2); ctx.fillRect(wx + 1, Math.round(server.y) - 20, 3, 1);
      }
    } else if (server.state === "chore" && server.chore === "trash" && server.choreStage === 1) {
      // tied trash bag
      ctx.fillStyle = INK; ctx.fillRect(pawX - 1, y + 9, 4, 5);
      ctx.fillStyle = "#3a4563"; ctx.fillRect(pawX, y + 10, 2, 3);
      ctx.fillStyle = AMBER; ctx.fillRect(pawX, y + 9, 2, 1);
    } else if (busyChore && server.chore === "water_plants") {
      // blue watering can + droplets
      ctx.fillStyle = INK; ctx.fillRect(pawX - 1, y + 9, 4, 3);
      ctx.fillStyle = BLUE; ctx.fillRect(pawX, y + 10, 2, 1);
      const dropY = y + 12 + (Math.floor(t * 6) % 3);
      ctx.fillStyle = "#7cc4ff"; ctx.fillRect(pawX + (server.flip ? -2 : 3), dropY, 1, 2);
    }
  }

  function draw() {
    const sx = canvas.width / W, sy = canvas.height / H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const spriteCafe = useSpriteCafe();
    if (spriteCafe) {
      drawSkyBackdrop();
      ctx.drawImage(roomBgImg, 0, 0);
      drawWindowOverlays();
    } else {
      ctx.drawImage(room, 0, 0);
      drawSkyBackdrop();
      drawWindowOverlays();
    }

    // tickets waiting on the rail
    const queued = orders.filter((o) => o.status === "queued").sort((a, b) => a.id - b.id).slice(0, MAX_TICKETS);
    // Each ticket is as wide as its number needs, and the row stops where the rail ends (the board lists the rest).
    let x = 61;
    for (const [i, o] of queued.entries()) {
      const label = ambient ? "" : String(o.label ?? o.id % 1000);
      const w = Math.max(13, textWidth(label) + 4);
      if (x + w > RAIL_END) break;
      const sway = Math.round(Math.sin(t * 2 + i) * 0.6);
      ctx.fillStyle = INK; ctx.fillRect(x + sway, 29, w, 11);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x + 1 + sway, 29, w - 2, 10);
      ctx.fillStyle = theme.ticket.clip; ctx.fillRect(x + Math.floor(w / 2) - 1 + sway, 28, 3, 2);
      if (ambient) {
        ctx.fillStyle = theme.ticket.ambientLine; ctx.fillRect(x + 3 + sway, 32, 7, 1); ctx.fillRect(x + 3 + sway, 34, 5, 1); ctx.fillRect(x + 3 + sway, 36, 6, 1);
      } else {
        drawText(ctx, label, x + sway + 2, 32, theme.ticket.text);
      }
      x += w + 2;
    }

    // baristas, then the counter in front of them
    baristas.forEach((b, i) => {
      const working = assignment[i] != null && !b.moving;
      const choreActive = !working && !b.moving && b.chore != null;
      const bob = (working || choreActive) ? Math.floor(t * 6 + i) % 2 : b.moving ? Math.floor(t * 7 + i) % 2 : 0;
      const cx = Math.round(b.x);
      const x = cx - 7;
      const bar = themedStaffLook(b.look ?? b.coat, BARISTA_BODIES[i % BARISTA_BODIES.length]);
      const barState = b.moving ? "walk" : (working || choreActive) ? "barista_pour" : "barista_idle";
      if (!drawSpriteCat(cx, BARISTA_TOP + CAT_H + 1, bar.look, { state: barState, apron: bar.apron, flip: b.flip, blink: blink(100 + i), seed: 100 + i })) {
        drawCat(ctx, x, BARISTA_TOP - bob, bar.look, { apron: bar.apron, flip: b.flip, blink: blink(100 + i) });
      }
      if (working) drawCup(ctx, x + CAT_W - 3, BARISTA_TOP + 6 + (Math.floor(t * 3 + i) % 2));
      else if (b.chore === "fridge" && b.choreStage === 1) {
        // carrying milk carton from fridge to pitcher
        ctx.fillStyle = INK; ctx.fillRect(x + CAT_W - 2, BARISTA_TOP + 7, 4, 5);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(x + CAT_W - 1, BARISTA_TOP + 8, 2, 3);
        ctx.fillStyle = BLUE; ctx.fillRect(x + CAT_W - 1, BARISTA_TOP + 9, 2, 1);
      } else if (choreActive && b.chore === "wipe_counter") {
        const wx = cx + Math.round(Math.sin(t * 9 + i) * 3) - 1;
        ctx.fillStyle = "#ffffff"; ctx.fillRect(wx, BARISTA_TOP + 11, 3, 2);
      }
    });
    if (spriteCafe) {
      ctx.drawImage(counterFgImg, 0, 0);
    } else {
      paintCounter(ctx, theme);
    }
    if (baristaCount === 0) {
      if (!drawSpriteCat(106, 76, "tuxedo", { state: "sleep_loaf", size: 20, seed: 88 })) {
        drawLoaf(ctx, 96, 67, "tuxedo", Math.floor(t / 1.8) % 2);
      }
      drawZzz(116, 60);
    }

    // finished drinks wait on the tray for the server
    let onTray = 0;
    for (const o of orders) {
      if (o.status !== "serving" || custs.get(o.id)?.cup || (server.carrying && server.job === o.id)) continue;
      drawCup(ctx, 148 + (onTray++ % 4) * 7, 68);
    }

    for (const p of steam) {
      ctx.globalAlpha = Math.max(0, p.life) * 0.8;
      ctx.fillStyle = "#ffffff"; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
    }
    ctx.globalAlpha = 1;

    // floor: tables, acoustic stage band, customers and the server, back to front
    const things = [
      { y: 70, draw: drawAcousticBand },
      ...TABLES.map((tb) => ({ y: tb.y - 0.5, draw: () => drawTable(tb) })),
      ...[...custs.values()].map((c) => ({ y: c.y, draw: () => drawCust(c) })),
      ...[...visitors.values()].map((v) => ({ y: v.y, draw: () => drawVisitor(v) })),
      ...campCats.map((n) => ({ y: n.y, draw: () => drawCampCat(n) })),
    ];
    if (baristaCount > 0) things.push({ y: server.y, draw: drawServer });
    things.sort((a, b) => a.y - b.y).forEach((th) => th.draw());
    if (theme.effects.arcaneEmbers) drawArcaneEmbers();
    drawLighting(skyFor(manilaHour(), theme));
  }

  function drawArcaneEmbers() {
    // Gentle rising emerald & gold arcane embers in the outdoor camp and near the portal
    for (let i = 0; i < 12; i++) {
      const cycle = (t * (0.14 + (i % 4) * 0.035) + i * 0.27) % 1;
      const baseX = i < 9 ? 190 + ((i * 23) % 92) : 154 + ((i * 7) % 22);
      const x = Math.round(baseX + Math.sin(cycle * Math.PI * 2 + i) * 3);
      const y = Math.round((i < 9 ? 142 : 42) - cycle * (i < 9 ? 96 : 26));
      ctx.globalAlpha = cycle < 0.2 ? cycle / 0.2 : Math.max(0, (1 - cycle) * 0.9);
      ctx.fillStyle = i % 3 === 0 ? "#f5c451" : i % 2 === 0 ? "#4ade80" : "#bbf7d0";
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function drawLighting(sky) {
    const L = theme.lighting;
    if (!L.alwaysOn && sky.phase === "day") return;
    const warmPool = (cx, cy, rx, ry, outer, inner) => {
      const r = Math.max(rx, ry);
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.55, outer);
      grad.addColorStop(1, L.poolFade);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    const lampCone = (lx, outerColor, innerColor) => {
      ctx.fillStyle = outerColor;
      ctx.beginPath();
      ctx.moveTo(lx - 4, 10);
      ctx.lineTo(lx + 5, 10);
      ctx.lineTo(lx + 26, 62);
      ctx.lineTo(lx - 25, 62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = innerColor;
      ctx.beginPath();
      ctx.moveTo(lx - 2, 10);
      ctx.lineTo(lx + 3, 10);
      ctx.lineTo(lx + 14, 48);
      ctx.lineTo(lx - 13, 48);
      ctx.closePath();
      ctx.fill();
    };

    if (!L.alwaysOn && sky.phase === "afternoon") {
      // warm golden-hour wash indoors & outdoors
      ctx.fillStyle = "rgba(255, 168, 76, 0.12)";
      ctx.fillRect(0, 0, 181, H);
      ctx.fillStyle = "rgba(255, 152, 64, 0.15)";
      ctx.fillRect(184, 53, 104, H - 53);
      // golden sunbeam from indoor window
      ctx.fillStyle = "rgba(255, 224, 145, 0.12)";
      ctx.beginPath();
      ctx.moveTo(152, 10); ctx.lineTo(178, 10); ctx.lineTo(164, 76); ctx.lineTo(128, 76);
      ctx.closePath(); ctx.fill();
      for (const lx of [66, 102, 136]) lampCone(lx, "rgba(255, 210, 115, 0.12)", "rgba(255, 240, 185, 0.14)");
      for (const bx of [196, 214, 234, 254, 274]) {
        const sag = Math.round(Math.sin(((bx - 184) / 104) * Math.PI) * 7);
        warmPool(bx, 9 + sag, 4, 4, "rgba(255, 210, 100, 0.22)", "rgba(255, 242, 185, 0.25)");
      }
      for (const tb of TABLES.slice(3)) warmPool(tb.x, tb.y - 12, 11, 7, "rgba(255, 198, 92, 0.12)", "rgba(255, 235, 165, 0.14)");
      return;
    }

    if (!L.alwaysOn && sky.phase === "dawn") {
      ctx.fillStyle = "rgba(125, 148, 225, 0.12)";
      ctx.fillRect(0, 0, 181, H);
      ctx.fillStyle = "rgba(110, 132, 210, 0.16)";
      ctx.fillRect(184, 53, 104, H - 53);
      for (const lx of [66, 102, 136]) lampCone(lx, "rgba(255, 210, 115, 0.10)", "rgba(255, 240, 185, 0.12)");
      for (const bx of [196, 214, 234, 254, 274]) {
        const sag = Math.round(Math.sin(((bx - 184) / 104) * Math.PI) * 7);
        warmPool(bx, 9 + sag, 4, 4, "rgba(255, 210, 100, 0.18)", "rgba(255, 242, 185, 0.20)");
      }
      return;
    }

    // night mode (or always-on themed lighting like Marvel Doomsday)
    ctx.fillStyle = L.indoorWash;
    ctx.fillRect(0, 0, 181, H);
    ctx.fillStyle = L.outdoorWash;
    ctx.fillRect(184, 53, 104, H - 53);

    for (const lx of [66, 102, 136]) {
      lampCone(lx, L.lampOuter, L.lampInner);
      warmPool(lx, 11, 5, 4, L.poolOuter, L.poolInner);
    }
    // left corner floor lamp glow
    warmPool(3, 48, 12, 18, L.poolOuter, L.poolInner);
    // subtle counter POS screen glow
    warmPool(85, 67, 8, 5, L.tabletOuter, L.tabletInner);
    // outdoor festoon string light glow
    for (const bx of [196, 214, 234, 254, 274]) {
      const sag = Math.round(Math.sin(((bx - 184) / 104) * Math.PI) * 7);
      warmPool(bx, 9 + sag, 6, 5, L.poolOuter, L.poolInner);
    }
    // outdoor camp table lantern pools
    for (const tb of TABLES.slice(3)) {
      warmPool(tb.x, tb.y - 11, 14, 9, L.poolOuter, L.poolInner);
    }
    // footlight glow across the al fresco acoustic stage
    for (const sx of [219, 236, 253]) {
      warmPool(sx, 65, 13, 10, L.poolOuter, L.poolInner);
    }
    if (theme.effects.incursionPortal) {
      warmPool(258, 19, 22, 16, "rgba(34, 197, 94, 0.22)", "rgba(187, 247, 208, 0.26)");
    }
  }

  // ---------- labels ----------
  function tag(key, cls, text, x, y) {
    let el = tags.get(key);
    if (!el) {
      el = document.createElement("div");
      tagLayer.append(el);
      tags.set(key, el);
    }
    if (el.className !== cls) el.className = cls;
    if (el.textContent !== text) el.textContent = text;
    el.style.left = `${(x / W) * 100}%`;
    el.style.top = `${(y / H) * 100}%`;
    el.dataset.live = "1";
  }

  function label() {
    for (const el of tags.values()) el.dataset.live = "";
    const byId = new Map(orders.map((o) => [o.id, o]));
    if (!ambient) {
      for (const c of custs.values()) {
        const topY = c.y - CAT_H + Math.min(0, catBounds(themedCustLook(c)).y0) - 2;
        if (c.phase === "in" && !c.cup) {
          const orderTag = byId.get(c.id)?.label ?? String(c.id);
          const text = c.catName ? `${c.catName} · #${orderTag}` : orderTag;
          tag(`c${c.id}`, "tag", text, c.x, topY);
        } else if ((c.phase === "in" || c.phase === "finish") && c.cup && c.catName) {
          tag(`c${c.id}`, "tag visitor", c.catName, c.x, topY);
        }
      }
    }
    for (const v of visitors.values()) {
      if (v.phase !== "in") continue;
      const vLook = { ...(v.look ?? {}), body: v.look?.body ?? bodyFor(v.key) };
      tag(`v${v.key}`, "tag visitor", v.name, v.x, v.y - CAT_H + Math.min(0, catBounds(vLook).y0) - 2);
    }
    baristas.forEach((b, i) => {
      const o = byId.get(assignment[i]);
      if (o) {
        const drink = o.items?.length ? itemsLabel([o.items[Math.floor(t / 2.5) % o.items.length]]) : "";
        const bubble = ambient ? (drink || "Brewing") : (drink ? `${o.label ?? o.id} · ${drink}` : String(o.label ?? o.id));
        tag(`b${i}`, "tag bubble", bubble, b.x, BARISTA_TOP - 3 - (i % 2) * 9);
      } else if (b.name) {
        tag(`bn${i}`, "tag barista", b.name, b.x, BARISTA_TOP + Math.min(0, catBounds(b.look ?? b.coat).y0) - 2);
      }
    });
    for (const [key, el] of tags) if (!el.dataset.live) { el.remove(); tags.delete(key); }
  }

  let paused = false;
  function frame(now) {
    if (paused) {
      raf = 0;
      return;
    }
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    t += dt;
    step(dt);
    draw();
    label();
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  function setPaused(on) {
    const next = Boolean(on);
    if (next === paused) return;
    paused = next;
    if (paused) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    } else if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function setTheme(nextId) {
    const next = resolveTheme(nextId);
    if (next.id === theme.id) return theme.id;
    theme = next;
    paintRoom(roomCtx, theme);
    return theme.id;
  }

  const lastCatActionAt = new Map();

  /**
   * Apply a remote user action command to their cat inside the live cafe.
   * Matches by visitorKey / customerId first, then case-insensitive cat name.
   */
  function triggerCatAction(payload) {
    if (!payload || typeof payload !== "object") return false;
    const action = typeof payload.action === "string" ? payload.action : "";
    if (!CAT_ACTIONS.includes(action)) return false;

    const cid = typeof payload.customerId === "string" && payload.customerId ? payload.customerId : null;
    const cname = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim().toLowerCase() : null;
    if (!cid && !cname) return false;

    const activeVisitors = [...visitors.values()].filter((v) => v.phase !== "leave");
    const activeCusts = [...custs.values()].filter((c) => c.phase !== "leave");
    const target =
      (cid && activeVisitors.find((v) => v.key === cid)) ||
      (cid && activeCusts.find((c) => c.visitorKey === cid)) ||
      (cname && activeVisitors.find((v) => (v.name ?? "").toLowerCase() === cname)) ||
      (cname && activeCusts.find((c) => (c.catName ?? "").toLowerCase() === cname)) ||
      null;
    if (!target) return false;

    const rateKey = cid ?? cname;
    const prevAt = lastCatActionAt.get(rateKey) ?? -Infinity;
    if (t - prevAt < 0.22) return false;
    lastCatActionAt.set(rateKey, t);

    target.actAt = t;
    target.lookFlip = undefined;
    if (action === "move") {
      const dir = payload.dir;
      const stepX = dir === "left" ? -22 : dir === "right" ? 22 : 0;
      const stepY = dir === "up" ? -14 : dir === "down" ? 14 : 0;
      if (stepX === 0 && stepY === 0) return false;
      const baseX = target.moving ? target.tx : target.x;
      const baseY = target.moving ? target.ty : target.y;
      const nx = Math.max(16, Math.min(272, Math.round(baseX + stepX)));
      const ny = Math.max(84, Math.min(148, Math.round(baseY + stepY)));
      target.tx = nx;
      target.ty = ny;
      if (stepX !== 0) target.flip = stepX < 0;
      target.customSpot = { x: nx, y: ny, flip: target.flip };
      target.spot = target.customSpot;
      target.act = "wander";
      target.nextAct = t + 14;
      return true;
    }
    if (action === "wander") {
      const nx = Math.max(18, Math.min(270, Math.round(target.x + rand(-24, 24))));
      const ny = Math.max(84, Math.min(148, Math.round(target.y + rand(-12, 12))));
      target.tx = nx;
      target.ty = ny;
      target.flip = nx < target.x;
      target.customSpot = { x: nx, y: ny, flip: target.flip };
      target.spot = target.customSpot;
      target.act = "wander";
      target.nextAct = t + 10;
      return true;
    }
    // Stop walking in place for stationary expressive actions
    target.tx = target.x;
    target.ty = target.y;
    target.moving = false;
    if (target.customSpot) {
      target.customSpot = { x: Math.round(target.x), y: Math.round(target.y), flip: target.flip };
      target.spot = target.customSpot;
    }
    target.act = action;
    if (action === "look") {
      target.lookFlip = !target.flip;
      target.flip = target.lookFlip;
      if (target.customSpot) target.customSpot.flip = target.flip;
      target.nextAct = t + 3.5;
    } else if (action === "sip") {
      target.nextAct = t + 7;
    } else if (action === "loaf") {
      target.nextAct = t + 10;
    } else if (action === "nap") {
      target.nextAct = t + 12;
    } else if (action === "happy") {
      target.nextAct = t + 4.5;
    } else if (action === "hop") {
      target.nextAct = t + 2.2;
    } else {
      target.nextAct = t + 6;
    }
    return true;
  }

  return {
    sync,
    setTheme,
    setPaused,
    setAmbient(on) { ambient = Boolean(on); },
    triggerCatAction,
    /** Where every floor cat is right now. Read-only; for checks and debugging, never for drawing. */
    cats() {
      return {
        customers: [...custs.values()].map((c) => ({ id: c.id, name: c.catName ?? "", x: Math.round(c.x), y: Math.round(c.y), phase: c.phase, visitorKey: c.visitorKey ?? null })),
        visitors: [...visitors.values()].map((v) => ({ key: v.key, name: v.name, x: Math.round(v.x), y: Math.round(v.y), phase: v.phase })),
      };
    },
    destroy() { cancelAnimationFrame(raf); for (const el of tags.values()) el.remove(); tags.clear(); },
  };
}
