/**
 * Cat & meme sound effects for Kennko Wall.
 * Loads normalized MP3 clips from /sfx/*.mp3 into Web Audio buffers (cached in memory)
 * so playback is instant and works offline via the service worker.
 */
const CLIPS = {
  ready:     { url: "/sfx/ready.mp3",     gain: 1.0 },
  join:      { url: "/sfx/join.mp3",      gain: 0.75 },
  preparing: { url: "/sfx/preparing.mp3", gain: 0.65 },
  done:      { url: "/sfx/done.mp3",      gain: 0.8 },
  catIn:     { url: "/sfx/cat-in.mp3",    gain: 0.75 },
  catOut:    { url: "/sfx/cat-out.mp3",   gain: 0.7 },
};

export function createSfx(ctx) {
  const buffers = new Map();
  const loading = new Map();
  const active = new Map();

  const load = (kind) => {
    const spec = CLIPS[kind];
    if (!ctx || !spec) return Promise.resolve(null);
    if (buffers.has(kind)) return Promise.resolve(buffers.get(kind));
    if (loading.has(kind)) return loading.get(kind);
    const p = fetch(spec.url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        if (buf) buffers.set(kind, buf);
        loading.delete(kind);
        return buf;
      })
      .catch(() => {
        loading.delete(kind);
        return null;
      });
    loading.set(kind, p);
    return p;
  };

  // Preload all clips as soon as an AudioContext is handed in.
  if (ctx && typeof fetch === "function") {
    for (const kind of Object.keys(CLIPS)) void load(kind);
  }

  const sfx = {
    muted: false,
    volume: 0.85,
    play(kind) {
      if (!ctx || sfx.muted || !CLIPS[kind]) return;
      if (ctx.state === "suspended") ctx.resume?.().catch(() => {});

      const startBuffer = (buf) => {
        if (!buf || sfx.muted) return;
        const prev = active.get(kind);
        if (prev) {
          try { prev.stop(); } catch { /* ignore */ }
        }
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = buf;
        gain.gain.setValueAtTime(Math.max(0, Math.min(1.5, sfx.volume * CLIPS[kind].gain)), ctx.currentTime);
        src.connect(gain).connect(ctx.destination);
        active.set(kind, src);
        src.onended = () => {
          if (active.get(kind) === src) active.delete(kind);
        };
        src.start(0);
      };

      const cached = buffers.get(kind);
      if (cached) startBuffer(cached);
      else void load(kind).then(startBuffer);
    },
    /** Synthesized Web Audio arcade action SFX for Cat Derby, Bean Catch, and Perfect Pour. */
    playArcade(kind) {
      if (!ctx || sfx.muted) return;
      if (ctx.state === "suspended") ctx.resume?.().catch(() => {});
      const now = ctx.currentTime;
      const vol = Math.max(0, Math.min(1, sfx.volume * 0.35));

      const tone = (freq, start, dur, type = "triangle", endFreq = null, gainMul = 1) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + start);
        if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + start + dur);
        g.gain.setValueAtTime(0.0001, now + start);
        g.gain.linearRampToValueAtTime(vol * gainMul, now + start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };

      if (kind === "countdown") {
        tone(520, 0, 0.14, "triangle", 620);
      } else if (kind === "go") {
        tone(784, 0, 0.22, "triangle", 1046, 1.1);
        tone(1046, 0.04, 0.24, "sine", 1318, 0.9);
      } else if (kind === "boost") {
        tone(280, 0, 0.26, "sawtooth", 1180, 0.75);
        tone(560, 0.06, 0.22, "triangle", 1420, 0.7);
      } else if (kind === "catchGood") {
        tone(660, 0, 0.09, "triangle", 990);
      } else if (kind === "catchGolden") {
        tone(784, 0, 0.09, "triangle");
        tone(1046, 0.07, 0.09, "triangle");
        tone(1318, 0.14, 0.16, "sine", 1568);
      } else if (kind === "catchBad") {
        tone(310, 0, 0.2, "sawtooth", 130, 0.75);
      } else if (kind === "pourPerfect") {
        tone(880, 0, 0.1, "sine");
        tone(1318, 0.08, 0.22, "sine", 1760);
      } else if (kind === "pourGreat") {
        tone(659, 0, 0.09, "triangle");
        tone(880, 0.08, 0.15, "triangle");
      } else if (kind === "pourOverflow") {
        tone(260, 0, 0.12, "sawtooth", 160, 0.7);
        tone(180, 0.1, 0.18, "sawtooth", 95, 0.7);
      } else if (kind === "win") {
        tone(523, 0, 0.12, "triangle");
        tone(659, 0.11, 0.12, "triangle");
        tone(784, 0.22, 0.12, "triangle");
        tone(1046, 0.33, 0.35, "sine", 1046, 1.15);
      }
    },
  };
  return sfx;
}
