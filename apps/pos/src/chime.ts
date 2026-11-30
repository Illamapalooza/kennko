/**
 * Cat & meme sound effects for the Kennko POS till.
 * The POS tablet drives the shop speaker, so serving/ready and online order
 * alerts play real cat/meme MP3 clips bundled in /sfx/*.mp3 via Web Audio.
 */
export type PosSound = 'serving' | 'online' | 'join' | 'preparing' | 'done'

const MUTE_KEY = 'kennko-pos-sfx-muted'

const CLIPS: Record<PosSound, { url: string; gain: number }> = {
  serving:   { url: '/sfx/serving.mp3',   gain: 1.0 },
  online:    { url: '/sfx/online.mp3',    gain: 0.95 },
  join:      { url: '/sfx/join.mp3',      gain: 0.75 },
  preparing: { url: '/sfx/preparing.mp3', gain: 0.65 },
  done:      { url: '/sfx/done.mp3',      gain: 0.8 },
}

let ctx: AudioContext | null = null
const buffers = new Map<PosSound, AudioBuffer>()
const loading = new Map<PosSound, Promise<AudioBuffer | null>>()
const active = new Map<PosSound, AudioBufferSourceNode>()

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) {
    ctx = new Ctor()
    preloadAll()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function loadClip(c: AudioContext, kind: PosSound): Promise<AudioBuffer | null> {
  const existing = buffers.get(kind)
  if (existing) return Promise.resolve(existing)
  const pending = loading.get(kind)
  if (pending) return pending
  if (typeof fetch !== 'function') return Promise.resolve(null)

  const p = fetch(CLIPS[kind].url)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((arr) => (arr ? c.decodeAudioData(arr) : null))
    .then((buf) => {
      if (buf) buffers.set(kind, buf)
      loading.delete(kind)
      return buf
    })
    .catch(() => {
      loading.delete(kind)
      return null
    })
  loading.set(kind, p)
  return p
}

function preloadAll(): void {
  if (!ctx) return
  for (const kind of Object.keys(CLIPS) as PosSound[]) {
    void loadClip(ctx, kind)
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { ensureContext() }, { once: true, passive: true })
}

export function isSfxMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setSfxMuted(muted: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (muted) localStorage.setItem(MUTE_KEY, '1')
    else localStorage.removeItem(MUTE_KEY)
  } catch { /* ignore */ }
}

export function playCatSound(kind: PosSound): void {
  if (isSfxMuted()) return
  const c = ensureContext()
  if (!c) return

  const startBuffer = (buf: AudioBuffer | null) => {
    if (!buf || isSfxMuted()) return
    try {
      const prev = active.get(kind)
      if (prev) {
        try { prev.stop() } catch { /* ignore */ }
      }
      const src = c.createBufferSource()
      const gain = c.createGain()
      src.buffer = buf
      gain.gain.setValueAtTime(CLIPS[kind].gain, c.currentTime)
      src.connect(gain).connect(c.destination)
      active.set(kind, src)
      src.onended = () => {
        if (active.get(kind) === src) active.delete(kind)
      }
      src.start(0)
    } catch { /* ignore */ }
  }

  const cached = buffers.get(kind)
  if (cached) startBuffer(cached)
  else void loadClip(c, kind).then(startBuffer)
}

/** Backwards-compatible alias for incoming online order alerts. */
export function playChime(): void {
  playCatSound('online')
}
