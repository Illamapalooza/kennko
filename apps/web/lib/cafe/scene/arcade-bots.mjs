// Computer cats for every arcade game. Whoever referees a match drives them: Player 1's phone when the host starts
// with an empty seat, or the wall itself in its demo. Cat Derby's own computer cats live in ./derby.mjs.
import { isMicroGame, microBotInput } from "./micro-duel.mjs";
import { tankBotInput } from "./tanks.mjs";

/** Call step(engine, dtMs) once per frame, before the engine's own tick. */
export function createBotDriver(game, ids, rand = Math.random) {
  const cats = ids.map((id) => ({ id, memo: {}, wait: 0, aim: 0 }));

  function play(cat, eng, snap) {
    if (isMicroGame(game)) {
      const lane = snap.racers.findIndex((r) => r.id === cat.id);
      if (lane >= 0 && snap.micro) eng.input({ customerId: cat.id, ...microBotInput(snap.micro, lane, cat.memo, rand) });
      return 0;
    }
    if (game === "tanks") { eng.input(tankBotInput(snap, cat.id, cat.memo, rand)); return 90 + rand() * 160; }
    if (game === "tug" || game === "derby") {
      eng.input({ customerId: cat.id, taps: 1, boost: snap.remainingMs < 14_000 });
      return 120 + rand() * 70;
    }
    if (game === "hockey") {
      const me = snap.racers.find((r) => r.id === cat.id);
      if (!me || !snap.puck) return 100;
      const mine = me.lane === 0 ? snap.puck.x < 55 : snap.puck.x > 45;
      if (!mine) cat.aim = (rand() - 0.5) * 34; // each rally it misjudges by a little
      const gap = (mine ? snap.puck.y + cat.aim : 50) - me.y;
      eng.input({ customerId: cat.id, dir: Math.abs(gap) < 5 ? 0 : Math.sign(gap) });
      return 90;
    }
    if (game === "twin") {
      const me = snap.racers.find((r) => r.id === cat.id);
      const turn = snap.step === (me?.lane === 0 ? "brew" : "finish");
      if (!turn) { cat.memo.ready = false; return 60; }
      if (!cat.memo.ready) { cat.memo.ready = true; return 550 + rand() * 600; }
      cat.memo.ready = false;
      eng.input({ customerId: cat.id, choice: me.lane === 0 ? snap.ticket.base : snap.ticket.finish });
    }
    return 60;
  }

  return {
    step(eng, dtMs) {
      let snap = null;
      for (const cat of cats) {
        cat.wait -= dtMs;
        if (cat.wait > 0) continue;
        snap ??= eng.snapshot();
        if (snap.phase !== "racing") return;
        cat.wait = play(cat, eng, snap);
      }
    },
  };
}
