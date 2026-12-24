// The Zoomies Cup tracks: closed curves through a few points, on a 360x190 picture. Zero DOM/network dependencies.
// Each point along a track knows which way it runs and how fast a cat can take it, worked out from how sharply it bends.

/** How fast a cat can ever run, and how many pixels a second a pace of 1 is. */
export const TOP_PACE = 0.4;
export const PACE_PX = 560;
const STEP = 3; // pixels between two points along a track

const GRASS = ["#a8dcb0", "#95cfa0"];
const SAND = ["#f6e3b4", "#ead296"];
const TILES = ["#cfe0ff", "#bcd2fb"];
const BLOSSOM = ["#ffdfe4", "#ffcbd3"];

const DRAWN = [
  { name: "The Loop", laps: 3, ground: GRASS, path: [[110, 155], [250, 155], [315, 104], [250, 53], [110, 53], [45, 104]] },
  { name: "Croissant", laps: 2, ground: SAND, path: [[60, 140], [44, 90], [90, 50], [180, 44], [270, 50], [316, 90], [300, 140], [262, 152], [240, 116], [180, 100], [120, 116], [98, 152]] },
  { name: "Figure Eight", laps: 2, ground: TILES, path: [[145, 127], [180, 101], [250, 52], [312, 66], [312, 138], [250, 152], [180, 101], [110, 52], [48, 66], [48, 138], [110, 152]] },
  { name: "Cat Head", laps: 2, ground: BLOSSOM, path: [[180, 158], [90, 150], [44, 112], [48, 46], [108, 72], [180, 66], [252, 72], [312, 46], [316, 112], [270, 150]] },
  { name: "Zigzag", laps: 2, ground: GRASS, path: [[50, 156], [40, 100], [62, 48], [104, 62], [122, 112], [160, 116], [178, 64], [222, 50], [246, 104], [282, 104], [300, 52], [326, 96], [310, 156], [180, 158]] },
  { name: "Hairpin Bay", laps: 2, ground: SAND, path: [[60, 50], [290, 46], [322, 72], [290, 94], [130, 90], [112, 108], [134, 124], [296, 122], [320, 140], [292, 158], [70, 158], [40, 104]] },
  { name: "Bean", laps: 2, ground: TILES, path: [[70, 60], [130, 46], [176, 84], [230, 96], [296, 72], [324, 112], [290, 154], [190, 156], [90, 150], [42, 108]] },
];

/** A smooth closed curve through every point of the path (centripetal Catmull-Rom), cut into equal steps. */
function smooth(path) {
  const n = path.length;
  const fine = [];
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((k) => path[(i + k + n) % n]);
    const gap = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
    const t1 = gap(p0, p1);
    const t2 = t1 + gap(p1, p2);
    const t3 = t2 + gap(p2, p3);
    for (let k = 0; k < 40; k++) {
      const t = t1 + ((t2 - t1) * k) / 40;
      fine.push([0, 1].map((c) => {
        const mix = (a, b, ta, tb) => ((tb - t) * a + (t - ta) * b) / (tb - ta);
        const a1 = mix(p0[c], p1[c], 0, t1);
        const a2 = mix(p1[c], p2[c], t1, t2);
        const a3 = mix(p2[c], p3[c], t2, t3);
        return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
      }));
    }
  }
  const far = [0];
  fine.forEach((p, i) => { const q = fine[(i + 1) % fine.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const length = far[fine.length];
  const count = Math.round(length / STEP);
  let k = 0;
  const points = Array.from({ length: count }, (_, i) => {
    const want = (i * length) / count;
    while (far[k + 1] < want) k += 1;
    const f = (want - far[k]) / (far[k + 1] - far[k]);
    const [a, b] = [fine[k], fine[(k + 1) % fine.length]];
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f };
  });
  return { points, length };
}

function build({ name, laps, ground, path }) {
  const { points, length } = smooth(path);
  const n = points.length;
  const get = (i) => points[(i + n * 4) % n];
  points.forEach((p, i) => {
    const [a, b] = [get(i - 1), get(i + 1)];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    p.dx = (b.x - a.x) / d;
    p.dy = (b.y - a.y) / d;
  });
  // How much the track turns over the 24 pixels around each point gives the size of the bend there.
  const bend = points.map((_, i) => {
    const [a, b] = [get(i - 4), get(i + 4)];
    return Math.abs(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy)) / (8 * STEP);
  });
  points.forEach((p, i) => { p.pace = Math.max(0.17, Math.min(TOP_PACE + 0.01, 0.036 * Math.sqrt(1 / Math.max(1e-4, bend[i])))); });
  // The emptiest spot of the picture holds the lap board.
  let board = [180, 107];
  let room = 0;
  for (let y = 52; y <= 160; y += 6) {
    for (let x = 28; x <= 332; x += 6) {
      const near = Math.min(...points.map((p) => Math.hypot((p.x - x) * 0.95, p.y - y)));
      if (near > room) { room = near; board = [x, y]; }
    }
  }
  const index = (u) => (((u % 1) + 1) % 1) * n;
  return {
    name, laps, ground, length, points, board, room,
    pace: (u) => points[Math.floor(index(u)) % n].pace,
    /** Where a cat is after u laps, `side` pixels to the right of the middle line. */
    at(u, side = 0) {
      const f = index(u);
      const a = points[Math.floor(f) % n];
      const b = points[(Math.floor(f) + 1) % n];
      const k = f - Math.floor(f);
      const mix = (key) => a[key] + (b[key] - a[key]) * k;
      return { x: mix("x") - mix("dy") * side, y: mix("y") + mix("dx") * side, dx: mix("dx"), dy: mix("dy") };
    },
  };
}

export const TRACKS = DRAWN.map(build);
/** Any number gives a track, so a damaged message can never point at one that is not there. */
export const trackOf = (map) => TRACKS[Math.abs(Math.trunc(map)) % TRACKS.length] ?? TRACKS[0];
