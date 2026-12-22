export type WallTvLayout = 'full' | 'stage'

export type WallTvState = {
  enabled: boolean
  url: string
  videoId: string | null
  playlistId: string | null
  muted: boolean
  layout: WallTvLayout
  updatedAt: number
}

export const DEFAULT_WALL_TV: WallTvState = {
  enabled: false,
  url: '',
  videoId: null,
  playlistId: null,
  muted: false,
  layout: 'full',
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

export function normalizeWallTv(raw: unknown): WallTvState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WALL_TV }
  const r = raw as Record<string, unknown>
  const url = typeof r.url === 'string' ? r.url.trim().slice(0, 500) : ''
  const videoId = typeof r.videoId === 'string' && VIDEO_ID_RE.test(r.videoId) ? r.videoId : null
  const playlistId = typeof r.playlistId === 'string' && PLAYLIST_ID_RE.test(r.playlistId) ? r.playlistId : null
  const hasMedia = Boolean(videoId || playlistId)
  return {
    enabled: Boolean(r.enabled) && hasMedia,
    url,
    videoId,
    playlistId,
    muted: Boolean(r.muted),
    layout: r.layout === 'stage' ? 'stage' : 'full',
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? Math.floor(r.updatedAt) : 0,
  }
}
