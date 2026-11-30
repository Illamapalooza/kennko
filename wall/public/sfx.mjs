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
  };
  return sfx;
}
