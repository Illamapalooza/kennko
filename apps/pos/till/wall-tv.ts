export type WallTvLayout = 'full' | 'stage'
export type WallTvSkipDir = 'next' | 'prev'

export type WallTvTrack = {
  id: string
  url: string
  videoId: string | null
  playlistId: string | null
  title: string
}

export type WallTvState = {
  enabled: boolean
  url: string
  videoId: string | null
  playlistId: string | null
  tracks: WallTvTrack[]
  currentIndex: number
  shuffle: boolean
  muted: boolean
  layout: WallTvLayout
  skipNonce: number
  skipDir: WallTvSkipDir | null
  updatedAt: number
}

export const MAX_WALL_TV_TRACKS = 50

export const DEFAULT_WALL_TV: WallTvState = {
  enabled: false,
  url: '',
  videoId: null,
  playlistId: null,
  tracks: [],
  currentIndex: 0,
  shuffle: false,
  muted: false,
  layout: 'full',
  skipNonce: 0,
  skipDir: null,
  updatedAt: 0,
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
])

/**
 * Extracts a YouTube video ID and/or playlist ID from a URL or bare 11-char video ID.
 * Returns null if the input is not a recognized YouTube video or playlist.
 */
export function parseYouTubeInput(raw: string): { videoId: string | null; playlistId: string | null } | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (VIDEO_ID_RE.test(trimmed)) {
    return { videoId: trimmed, playlistId: null }
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    return null
  }
  const host = parsed.hostname.toLowerCase()
  if (!YOUTUBE_HOSTS.has(host)) return null

  let videoId: string | null = null
  const listParam = parsed.searchParams.get('list')?.trim() ?? ''
  const playlistId = PLAYLIST_ID_RE.test(listParam) ? listParam : null

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? ''
    if (VIDEO_ID_RE.test(seg)) videoId = seg
  } else {
    const vParam = parsed.searchParams.get('v')?.trim() ?? ''
    if (VIDEO_ID_RE.test(vParam)) {
      videoId = vParam
    } else {
      const segs = parsed.pathname.split('/').filter(Boolean)
      if (segs.length >= 2 && (segs[0] === 'embed' || segs[0] === 'shorts' || segs[0] === 'live' || segs[0] === 'v')) {
        const candidate = segs[1] ?? ''
        if (VIDEO_ID_RE.test(candidate)) videoId = candidate
      }
    }
  }

  if (!videoId && !playlistId) return null
  return { videoId, playlistId }
}

export function fallbackTrackTitle(parsed: { videoId: string | null; playlistId: string | null }): string {
  if (parsed.playlistId && !parsed.videoId) return 'YouTube Playlist'
  if (parsed.playlistId && parsed.videoId) return `YouTube Playlist (${parsed.videoId})`
  return parsed.videoId ? `YouTube Video (${parsed.videoId})` : 'YouTube'
}

export function canonicalYouTubeUrl(parsed: { videoId: string | null; playlistId: string | null }): string {
  if (parsed.videoId && parsed.playlistId) {
    return `https://www.youtube.com/watch?v=${parsed.videoId}&list=${parsed.playlistId}`
  }
  if (parsed.videoId) return `https://www.youtube.com/watch?v=${parsed.videoId}`
  if (parsed.playlistId) return `https://www.youtube.com/playlist?list=${parsed.playlistId}`
  return ''
}

/** Best-effort YouTube oEmbed title lookup (no API key needed, short timeout). */
export async function resolveYouTubeTitle(
  parsed: { videoId: string | null; playlistId: string | null },
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const targetUrl = canonicalYouTubeUrl(parsed)
  if (!targetUrl) return fallbackTrackTitle(parsed)
  try {
    const res = await fetchFn(`https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`, {
      signal: AbortSignal.timeout(3000),
      headers: { accept: 'application/json' },
    })
    if (!res.ok) return fallbackTrackTitle(parsed)
    const data = (await res.json()) as { title?: unknown; author_name?: unknown }
    if (typeof data?.title === 'string' && data.title.trim()) {
      const title = data.title.trim().slice(0, 90)
      const author = typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 40) : ''
      return author && !title.toLowerCase().includes(author.toLowerCase()) ? `${title} · ${author}` : title
    }
  } catch {
    /* offline or oEmbed unavailable — keep clean fallback title */
  }
  return fallbackTrackTitle(parsed)
}

function cleanTrack(raw: unknown, fallbackIdx: number): WallTvTrack | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const videoId = typeof r.videoId === 'string' && VIDEO_ID_RE.test(r.videoId) ? r.videoId : null
  const playlistId = typeof r.playlistId === 'string' && PLAYLIST_ID_RE.test(r.playlistId) ? r.playlistId : null
  if (!videoId && !playlistId) return null
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 64) : `t-${fallbackIdx}-${videoId ?? playlistId}`
  const url = typeof r.url === 'string' && r.url.trim() ? r.url.trim().slice(0, 500) : canonicalYouTubeUrl({ videoId, playlistId })
  const title =
    typeof r.title === 'string' && r.title.trim()
      ? r.title.trim().slice(0, 120)
      : fallbackTrackTitle({ videoId, playlistId })
  return { id, url, videoId, playlistId, title }
}

/** Ordered list of playable single-video IDs starting at currentIndex so the projector can auto-advance cleanly. */
export function buildWallTvQueue(state: WallTvState): string[] {
  if (state.tracks.length === 0) return state.videoId ? [state.videoId] : []
  const active = state.tracks[state.currentIndex] ?? state.tracks[0]
  if (active?.playlistId && !active.videoId) return []
  const ordered: string[] = []
  const seen = new Set<string>()
  for (let offset = 0; offset < state.tracks.length; offset++) {
    const track = state.tracks[(state.currentIndex + offset) % state.tracks.length]
    if (track?.videoId && !seen.has(track.videoId)) {
      seen.add(track.videoId)
      ordered.push(track.videoId)
    }
  }
  return ordered
}

export function normalizeWallTv(raw: unknown): WallTvState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WALL_TV }
  const r = raw as Record<string, unknown>
  const rawTracks = Array.isArray(r.tracks) ? r.tracks : []
  const tracks: WallTvTrack[] = []
  for (let i = 0; i < rawTracks.length && tracks.length < MAX_WALL_TV_TRACKS; i++) {
    const t = cleanTrack(rawTracks[i], i)
    if (t) tracks.push(t)
  }

  // Migrate legacy single-link state into tracks[0] ONLY when tracks was never stored (undefined).
  const legacyUrl = typeof r.url === 'string' ? r.url.trim().slice(0, 500) : ''
  const legacyVideoId = typeof r.videoId === 'string' && VIDEO_ID_RE.test(r.videoId) ? r.videoId : null
  const legacyPlaylistId = typeof r.playlistId === 'string' && PLAYLIST_ID_RE.test(r.playlistId) ? r.playlistId : null
  if (!Array.isArray(r.tracks) && (legacyVideoId || legacyPlaylistId)) {
    tracks.push({
      id: `t-0-${legacyVideoId ?? legacyPlaylistId}`,
      url: legacyUrl || canonicalYouTubeUrl({ videoId: legacyVideoId, playlistId: legacyPlaylistId }),
      videoId: legacyVideoId,
      playlistId: legacyPlaylistId,
      title: fallbackTrackTitle({ videoId: legacyVideoId, playlistId: legacyPlaylistId }),
    })
  }

  const rawIdx = typeof r.currentIndex === 'number' && Number.isInteger(r.currentIndex) ? r.currentIndex : 0
  const currentIndex = tracks.length > 0 ? Math.max(0, Math.min(tracks.length - 1, rawIdx)) : 0
  const active = tracks[currentIndex] ?? null
  const hasMedia = Boolean(active)

  return {
    enabled: Boolean(r.enabled) && hasMedia,
    url: active?.url ?? '',
    videoId: active?.videoId ?? null,
    playlistId: active?.playlistId ?? null,
    tracks,
    currentIndex,
    shuffle: Boolean(r.shuffle),
    muted: Boolean(r.muted),
    layout: r.layout === 'stage' ? 'stage' : 'full',
    skipNonce: typeof r.skipNonce === 'number' && Number.isFinite(r.skipNonce) && r.skipNonce >= 0 ? Math.floor(r.skipNonce) : 0,
    skipDir: r.skipDir === 'next' || r.skipDir === 'prev' ? r.skipDir : null,
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? Math.floor(r.updatedAt) : 0,
  }
}
