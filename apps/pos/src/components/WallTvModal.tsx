import { useMemo, useState } from 'react'
import { api, type WallTvLayout, type WallTvState } from '../api.ts'
import { Modal } from './Modal.tsx'

const RECENTS_KEY = 'kennko-pos-wall-tv-recents'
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

function parsePreview(raw: string): { videoId: string | null; playlistId: string | null } | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (VIDEO_ID_RE.test(trimmed)) return { videoId: trimmed, playlistId: null }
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
    if (VIDEO_ID_RE.test(vParam)) videoId = vParam
    else {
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

function loadRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())).slice(0, 5) : []
  } catch {
    return []
  }
}

function saveRecent(url: string): string[] {
  const clean = url.trim()
  if (!clean) return loadRecents()
  const next = [clean, ...loadRecents().filter((u) => u !== clean)].slice(0, 5)
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
  } catch {
    /* ignore storage quota */
  }
  return next
}

export function WallTvModal({
  current,
  notify,
  onClose,
}: {
  current?: WallTvState
  notify: (msg: string) => void
  onClose: () => void
}) {
  const [url, setUrl] = useState(() => current?.url ?? '')
  const [muted, setMuted] = useState(() => current?.muted ?? false)
  const [layout, setLayout] = useState<WallTvLayout>(() => current?.layout ?? 'full')
  const [recents, setRecents] = useState<string[]>(() => loadRecents())
  const [busy, setBusy] = useState(false)

  const enabled = Boolean(current?.enabled)
  const parsed = useMemo(() => parsePreview(url), [url])

  async function apply(patch: { enabled?: boolean; url?: string; muted?: boolean; layout?: WallTvLayout }, toastMsg: string, closeAfter = false) {
    setBusy(true)
    try {
      const res = await api.setWallTv(patch)
      if (res.wallTv.url && res.wallTv.enabled) {
        setRecents(saveRecent(res.wallTv.url))
      }
      notify(toastMsg)
      if (closeAfter) onClose()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update Kennko Wall TV.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Kennko Wall TV" onClose={onClose}>
      <div className="stack">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderRadius: 12,
            background: enabled ? '#eef4ff' : '#f8fafc',
            border: enabled ? '2px solid #0055FF' : '2px solid #dbe4ff',
            fontWeight: 800,
          }}
        >
          <span>{enabled ? 'TV Mode is ON on the projector' : 'TV Mode is OFF (Cat Cafe live)'}</span>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              fontSize: 12,
              background: enabled ? '#0055FF' : '#cbd5e1',
              color: enabled ? '#fff' : '#0f172a',
            }}
          >
            {enabled ? 'LIVE' : 'OFF'}
          </span>
        </div>

        <label className="stack" style={{ gap: 6 }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>YouTube Video or Playlist Link</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or playlist URL"
              style={{ flex: 1, minHeight: 44, padding: '8px 12px', borderRadius: 10, border: '2px solid #cbd5e1', fontSize: 15 }}
            />
            {url ? (
              <button type="button" className="btn btn-quiet" onClick={() => setUrl('')} disabled={busy}>
                Clear
              </button>
            ) : null}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            {!url.trim()
              ? 'Supports youtube.com, youtu.be, live streams, shorts, playlists, or a raw 11-char video ID.'
              : parsed
                ? `Valid YouTube link (${[parsed.videoId ? `Video: ${parsed.videoId}` : null, parsed.playlistId ? `Playlist: ${parsed.playlistId.slice(0, 14)}…` : null].filter(Boolean).join(' · ')})`
                : 'Not a recognized YouTube link yet.'}
          </span>
        </label>

        {recents.length > 0 ? (
          <div className="stack" style={{ gap: 6, minWidth: 0 }}>
            <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>Recent links</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {recents.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="btn btn-quiet"
                  style={{ fontSize: 12, padding: '6px 10px', height: 'auto', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  onClick={() => setUrl(item)}
                  disabled={busy}
                >
                  {item.replace(/^https?:\/\/(www\.)?/, '').slice(0, 34)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className={!muted ? 'btn btn-primary' : 'btn btn-quiet'}
            disabled={busy}
            onClick={() => {
              const nextMuted = !muted
              setMuted(nextMuted)
              if (enabled) {
                void apply({ muted: nextMuted }, nextMuted ? 'Wall TV muted.' : 'Wall TV sound ON.')
              }
            }}
          >
            {muted ? 'Muted (Tap for Sound)' : 'Sound ON (Tap to Mute)'}
          </button>

          <button
            type="button"
            className="btn btn-quiet"
            disabled={busy}
            onClick={() => {
              const nextLayout: WallTvLayout = layout === 'full' ? 'stage' : 'full'
              setLayout(nextLayout)
              if (enabled) {
                void apply(
                  { layout: nextLayout },
                  nextLayout === 'full' ? 'Wall TV set to Full Screen.' : 'Wall TV keeping Order Board visible.',
                )
              }
            }}
          >
            {layout === 'full' ? 'Layout: Full Screen' : 'Layout: Keep Orders'}
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !parsed}
          onClick={() =>
            void apply(
              { enabled: true, url: url.trim(), muted, layout },
              enabled ? 'Updated YouTube video on the Kennko Wall!' : 'Kennko Wall TV turned ON!',
              true,
            )
          }
        >
          {enabled ? 'Update Video on Wall' : 'Turn Wall TV ON'}
        </button>

        {enabled ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ background: 'var(--amber)', color: 'var(--ink)' }}
            disabled={busy}
            onClick={() => void apply({ enabled: false }, 'Wall TV turned OFF — back to Cat Cafe!', true)}
          >
            Turn Wall TV OFF (Back to Cat Cafe)
          </button>
        ) : null}
      </div>
    </Modal>
  )
}
