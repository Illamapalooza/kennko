// Paw Pickleball, seen from the side: singles with two cats, doubles with four. Cats run to the ball by themselves;
// a tap swings, and how high the ball is decides the shot. Zero DOM/network dependencies.
export const COURT = { left: 14, right: 274, net: 144, ground: 134, tape: 113, kitchen: 38 };
const REACH_X = 24;
const REACH_Y = 46;
const GRAVITY = 260;
const RUN = 82;
const SWING_S = 0.4;
const MISS_S = 0.85; // a swing at nothing costs this long, so mashing the button does not pay
const LIVE_S = 0.1; // a swing just too early still connects if the ball arrives this soon after
const SERVE_S = 0.9;
const LATE_S = 0.15; // a ball that just bounced twice can still be scooped up, so a slow connection does not lose it
/** Why the last rally ended. */
export const WHY = { none: 0, out: 1, kitchen: 2, missed: 3 };
export const WHY_TEXT = ["", "Out!", "In the kitchen!", "Missed it!"];
/** Ball heights, from the ground: under `drop` is a soft drop shot, over `smash` a smash, over `long` flies out. */
const HEIGHT = { drop: 9, smash: 21, long: 38 };

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dir = (team) => (team === 0 ? 1 : -1); // the way each team hits
export const teamOf = (lane) => lane % 2;
/** How far a spot is from the net, on the given team's side. */
const depth = (team, x) => (COURT.net - x) * dir(team);
const atDepth = (team, d) => COURT.net - dir(team) * d;
const home = (s, i) => atDepth(teamOf(i), s.x.length > 2 ? (s.front[i] ? 50 : 106) : 88);
const inKitchen = (s, i) => depth(teamOf(i), s.x[i]) < COURT.kitchen;

/** Sends the ball to a spot `far` behind the net on the other side, always high enough to clear the tape. */
function hit(s, team, far, seconds) {
  const b = s.b;
  const land = atDepth(1 - team, far);
  let time = seconds;
  for (;; time += 0.04) {
    b.vx = (land - b.x) / time;
    b.vy = (COURT.ground - b.y - (GRAVITY * time * time) / 2) / time;
    const over = (COURT.net - b.x) / b.vx;
    if (time > 2 || over <= 0 || b.y + b.vy * over + (GRAVITY * over * over) / 2 < COURT.tape - 5) break;
  }
  s.land = land;
  s.to = 1 - team;
  s.bounced = false;
  s.late = 0;
  s.hits += 1;
}

/** What a tap would do for this cat now: null when the ball is out of reach. */
export function shotFor(s, i) {
  if (s.wait > 0 || s.to !== teamOf(i) || Math.abs(s.b.x - s.x[i]) > REACH_X) return null;
  const high = COURT.ground - s.b.y;
  if (high > REACH_Y) return null;
  // About to touch the ground counts as bounced: nobody can tell the two apart, least of all on a slow connection.
  if (!s.bounced && high >= Math.max(HEIGHT.drop, s.b.vy * 0.12) && inKitchen(s, i)) return "kitchen";
  return high > HEIGHT.long ? "long" : high > HEIGHT.smash ? "smash" : high < HEIGHT.drop ? "drop" : "drive";
}

/** The cat that goes for the ball: in doubles the front cat takes the short ones. */
const chaser = (s) => {
  const near = depth(s.to, s.land) < 66;
  return s.x.findIndex((_, i) => teamOf(i) === s.to && (s.x.length === 2 || s.front[i] === near));
};

export const pickleball = {
  id: "pickleball", title: "Paw Pickleball", how: "Tap to swing. Hit it high to smash. In the kitchen, let it bounce first.", party: true, teams: true,
  init: (rand, cats = 2, last = null) => {
    // Teams take turns to serve, and team mates swap places every round.
    const serve = last ? 1 - last.serve : rand() < 0.5 ? 0 : 1;
    const flip = last ? !last.flip : rand() < 0.5;
    const s = { x: [], front: [], swing: [], live: [], b: { x: 0, y: 0, vx: 0, vy: 0 }, to: 1 - serve, land: 0, bounced: false, late: 0, hits: 0, wait: SERVE_S, serve, flip, why: WHY.none };
    for (let i = 0; i < cats; i++) { s.front.push(cats > 2 && (i < 2) === flip); s.swing.push(0); s.live.push(0); s.x.push(0); }
    for (let i = 0; i < cats; i++) s.x[i] = home(s, i);
    const server = s.x.findIndex((_, i) => teamOf(i) === serve && !s.front[i]);
    s.b.x = s.x[server] + dir(serve) * 10;
    s.b.y = COURT.ground - 14;
    s.land = s.b.x;
    return s;
  },
  step(s, dt, inp, rand) {
    s.swing.forEach((n, i) => { s.swing[i] = Math.max(0, n - dt); });
    if (s.wait > 0) {
      s.wait = Math.max(0, s.wait - dt);
      if (s.wait === 0) hit(s, s.serve, 84 + rand() * 24, 1.25);
      return null;
    }

    const run = chaser(s);
    s.x.forEach((x, i) => {
      const team = teamOf(i);
      // Stand just behind where it lands, then follow it off the bounce.
      const goal = i === run ? (s.bounced ? s.b.x : s.land) - dir(team) * 9 : home(s, i);
      const next = x + clamp(goal - x, -RUN * dt, RUN * dt);
      s.x[i] = atDepth(team, clamp(depth(team, next), 12, 136));
    });

    // Both team mates may swing at once; the one nearer the ball gets it.
    const fresh = s.x.map((_, i) => inp[i].pressed && s.swing[i] === 0);
    fresh.forEach((yes, i) => { s.live[i] = yes ? LIVE_S : Math.max(0, s.live[i] - dt); if (yes) s.swing[i] = MISS_S; });
    const order = s.x.map((_, i) => i).filter((i) => s.live[i] > 0).sort((a, b) => Math.abs(s.x[a] - s.b.x) - Math.abs(s.x[b] - s.b.x));
    for (const i of order) {
      const shot = shotFor(s, i);
      // A swing that is only waiting for the ball is never turned into a mistake.
      if (!shot || (!fresh[i] && (shot === "kitchen" || shot === "long"))) continue;
      s.live[i] = 0;
      s.swing[i] = SWING_S;
      const team = teamOf(i);
      if (shot === "kitchen") { s.why = WHY.kitchen; return 1 - team; }
      if (shot === "long") hit(s, team, 150, 1.2);
      else if (shot === "smash") hit(s, team, 84 + rand() * 38, 0.6);
      else if (shot === "drop") hit(s, team, 14 + rand() * 18, 0.95);
      else hit(s, team, 78 + rand() * 46, 1.1);
    }

    // The whole flight speeds up as a rally goes on, so its shape stays easy to read.
    if (s.late > 0) {
      s.late += dt;
      if (s.late < LATE_S) return null;
      s.why = WHY.missed;
      return 1 - s.to;
    }
    const t = dt * Math.min(2.3, 1.05 + s.hits * 0.1);
    const b = s.b;
    b.x += b.vx * t;
    b.vy += GRAVITY * t;
    b.y += b.vy * t;
    if (b.y < COURT.ground || b.vy < 0) return null;
    b.y = COURT.ground;
    if (s.bounced) { s.late = dt; return null; }
    if (b.x < COURT.left || b.x > COURT.right) { s.why = WHY.out; return s.to; }
    s.bounced = true;
    b.vy *= -0.62;
    b.vx *= 0.6;
    return null;
  },
  bot(s, i, rand) {
    const shot = s.swing[i] === 0 ? shotFor(s, i) : null;
    return rand() < ({ smash: 0.1, drive: 0.075, drop: 0.09, long: 0.004, kitchen: 0.004 }[shot] ?? 0);
  },
};
