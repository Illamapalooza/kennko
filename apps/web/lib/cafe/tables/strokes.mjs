// A drawn Dream card: each line is [ink, thickness, x, y, x, y, ...] on a 120 by 170 card.
export const INKS = ["#0d1b3d", "#0055ff", "#f77293", "#eb5d1b", "#fdc631", "#7fd1ae"];
export const INK_NAMES = ["Ink", "Blue", "Pink", "Orange", "Yellow", "Green"];
/** Points on one card. Eight hands of drawings still have to fit through the shop's channel. */
export const POINTS_MAX = 700;
export const lineAttrs = ([ink, w, ...pts]) => ({ d: `M${pts[0]} ${pts[1]}${pts.length > 2 ? `L${pts.slice(2).join(" ")}` : "h.1"}`, stroke: INKS[ink] ?? INKS[0], width: Number(w) });
export const strokePath = (line) => { const a = lineAttrs(line); return `<path d="${a.d}" fill="none" stroke="${a.stroke}" stroke-width="${a.width}" stroke-linecap="round" stroke-linejoin="round"/>`; };
