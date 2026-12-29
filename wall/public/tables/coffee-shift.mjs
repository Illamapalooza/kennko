// Only the wall owns the decks. Phone actions contain a slot and a round number.
const moves = ["Brew", "Pour", "Serve"];
const names = ["Sunrise", "Oat cloud", "Cold snap", "Honeycomb", "Midnight", "Sea salt", "Cinnamon", "Caramel", "Coconut"];
const name = (id) => moves[id % 3];
const beats = (id) => name(id + 2);
const rule = "Brew beats Serve. Serve beats Pour. Pour beats Brew.";
const score = (s) => s.names.map((n, i) => `${n} ${s.points[i]}★`).join(" · ");
function reveal(s) {
  if (!s.last) return "";
  return `<div class="cs-pair">${s.last.map((id, p) => `<div class="cs${id % 3}"><small>${s.names[p]}</small><strong>${name(id)}</strong>${names[id]}</div>`).join("")}</div><b>${s.note}</b>`;
}
export function coffeeShift(shuffle) {
  return {
    id: "shift", title: "Coffee Shift", n: [2], time: "3 to 5 min",
    how: "Pick a secret card each round. Brew beats Serve, Serve beats Pour, Pour beats Brew. First to five stars or most after nine rounds wins.",
    init() {
      const piles = [0, 1].map(() => shuffle([...names.keys(), ...names.keys()]));
      const hands = piles.map(deck => shuffle(moves.map((_, i) => deck.splice(deck.findIndex(id => id % 3 === i), 1)[0])));
      return { piles, hands, points: [0, 0], locks: [null, null], round: 1 };
    },
    who: s => s.over ? [] : [0, 1].filter(p => s.locks[p] === null),
    act(s, p, a) {
      if (s.over || s.locks[p] !== null || a.q !== s.round || ![0, 1, 2].includes(a.i)) return;
      s.locks[p] = a.i;
      if (s.locks.includes(null)) return;
      s.last = s.locks.map((slot, i) => s.hands[i][slot]);
      const diff = (s.last[0] - s.last[1] + 9) % 3;
      const win = diff === 1 ? 0 : 1;
      if (diff) s.points[win]++;
      s.note = diff ? `${s.names[win]} earns a star · ${name(s.last[win])} beats ${name(s.last[1-win])}` : "Same move · no stars";
      if (s.round === 9 || s.points.includes(5)) {
        if (s.points[0] === s.points[1]) s.over = "Draw";
        else {
          s.winner = Number(s.points[1] > s.points[0]);
          s.over = s.names[s.winner] + " wins!";
        }
        return;
      }
      s.locks.forEach((slot, i) => { s.hands[i][slot] = s.piles[i].pop(); });
      s.locks = [null, null];
      s.round++;
    },
    bot: s => ({ q: s.round, i: Math.floor(Math.random() * 3) }),
    score: (s,p) => s.points[p] + " ★",
    say: s => "Round " + s.round + " of 9 · First to 5 ★",
    board(s) {
      return `<div class="cs-game"><b>${score(s)}</b>${s.last ? `<small>Round ${s.over ? s.round : s.round-1} reveal</small>${reveal(s)}` : "<strong>Pick on your phone</strong>"}<p>${s.over || s.locks.map((v,p) => s.names[p] + (v === null ? " choosing" : " ready")).join(" · ")}</p><small>${rule}</small></div>`;
    },
    phone(s,p) {
      const hand = s.hands[p].map((id,i) => `<button class="cs${id%3}" data-a='{"i":${i},"q":${s.round}}'><strong>${name(id)}</strong> ${names[id]} · Beats ${beats(id)}</button>`).join("");
      return `<div class="cs-game"><b>${score(s)}</b>${reveal(s)}<p>${s.over || (s.locks[p] === null ? "Round "+s.round+"/9 · Tap to lock in" : "Locked in · Waiting for the other player")}</p>${!s.over && s.locks[p] === null ? hand : ""}<small>${rule} First to 5 ★ or most after 9 rounds.</small></div>`;
    },
  };
}
