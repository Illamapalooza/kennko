import { useMemo, useState } from 'react'
import { api, type WallTvLayout, type WallTvState } from '../api.ts'
import { Modal } from './Modal.tsx'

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

export function WallTvModal({
  current,
  notify,
  onClose,
}: {
  current?: WallTvState
  notify: (msg: string) => void
  onClose: () => void
}) {
  const [urlInput, setUrlInput] = useState('')
  const [busy, setBusy] = useState(false)

  const enabled = Boolean(current?.enabled)
  const tracks = current?.tracks ?? []
  const currentIndex = current?.currentIndex ?? 0
  const activeTrack = tracks[currentIndex] ?? null
  const muted = Boolean(current?.muted)
  const shuffle = Boolean(current?.shuffle)
  const layout: WallTvLayout = current?.layout === 'stage' ? 'stage' : 'full'
  const parsed = useMemo(() => parsePreview(urlInput), [urlInput])
  const canSkip = tracks.length > 1 || Boolean(activeTrack?.playlistId)

  async function send(
    patch: Parameters<typeof api.setWallTv>[0],
    toastMsg?: string,
    opts?: { clearInput?: boolean; closeAfter?: boolean },
  ) {
    setBusy(true)
    try {
      await api.setWallTv(patch)
      if (opts?.clearInput) setUrlInput('')
      if (toastMsg) notify(toastMsg)
      if (opts?.closeAfter) onClose()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update Kennko Wall TV.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Kennko Wall TV" onClose={onClose}>
      <div className="stack" style={{ gap: 12, minWidth: 0 }}>
        {/* Live status banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 12,
            background: enabled ? '#eef4ff' : '#f8fafc',
            border: enabled ? '2px solid #0055FF' : '2px solid #dbe4ff',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 14 }}>
              {enabled ? 'Playing on Kennko Wall' : 'TV Mode OFF · Cat Cafe live'}
            </div>
            {activeTrack ? (
              <div
                className="muted"
                style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {enabled ? 'Now: ' : 'Ready: '}
                {activeTrack.title}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: 12 }}>
                Add YouTube videos or playlists below — auto-plays next in order.
              </div>
            )}
          </div>
          <span
            style={{
              flex: 'none',
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 900,
              background: enabled ? '#0055FF' : '#cbd5e1',
              color: enabled ? '#fff' : '#0f172a',
            }}
          >
            {enabled ? 'LIVE' : 'OFF'}
          </span>
        </div>

        {/* Quick playback & projector controls */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          <button
            type="button"
            className="btn btn-quiet"
            style={{ padding: '8px 6px', fontSize: 13 }}
            disabled={busy || !enabled || !canSkip}
            onClick={() => void send({ action: 'prev' }, 'Previous video')}
            title="Previous video"
          >
            ⏮ Prev
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            style={{ padding: '8px 6px', fontSize: 13 }}
            disabled={busy || !enabled || !canSkip}
            onClick={() => void send({ action: 'next' }, 'Skipped to next video')}
            title="Next video"
          >
            Next ⏭
          </button>
          <button
            type="button"
            className={shuffle ? 'btn btn-primary' : 'btn btn-quiet'}
            style={{ padding: '8px 6px', fontSize: 13 }}
            disabled={busy}
            onClick={() => void send({ shuffle: !shuffle }, !shuffle ? 'Shuffle ON' : 'Shuffle OFF')}
            title="Toggle shuffle"
          >
            🔀 {shuffle ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            className={!muted ? 'btn btn-primary' : 'btn btn-quiet'}
            style={{ padding: '8px 6px', fontSize: 13 }}
            disabled={busy}
            onClick={() => void send({ muted: !muted }, !muted ? 'Wall TV muted' : 'Wall TV sound ON')}
            title="Toggle sound"
          >
            {muted ? '🔇 Mute' : '🔊 On'}
          </button>
        </div>

        {/* Add YouTube link to playlist */}
        <div className="stack" style={{ gap: 6, minWidth: 0 }}>
          <span style={{ fontWeight: 800, fontSize: 13 }}>Add YouTube Video or Playlist Link</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste youtube.com or youtu.be link…"
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 42,
                padding: '8px 10px',
                borderRadius: 10,
                border: '2px solid #cbd5e1',
                fontSize: 14,
              }}
            />
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 'none', padding: '0 14px' }}
              disabled={busy || !parsed}
              onClick={() =>
                void send(
                  { action: 'add', url: urlInput.trim(), playNow: tracks.length === 0 && enabled },
                  'Added to Wall TV playlist!',
                  { clearInput: true },
                )
              }
            >
              + Add
            </button>
          </div>
          {urlInput.trim() ? (
            <span className="muted" style={{ fontSize: 12 }}>
              {parsed
                ? `Valid YouTube link (${[parsed.videoId ? `Video: ${parsed.videoId}` : null, parsed.playlistId ? 'Playlist' : null].filter(Boolean).join(' · ')})`
                : 'Not a recognized YouTube link yet.'}
            </span>
          ) : null}
        </div>

        {/* Shop Playlist */}
        <div className="stack" style={{ gap: 6, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 13 }}>
              Playlist ({tracks.length}) {tracks.length > 1 ? '· auto-plays next' : ''}
            </span>
            <button
              type="button"
              className="btn btn-quiet"
              style={{ fontSize: 12, padding: '4px 10px', height: 'auto' }}
              disabled={busy}
              onClick={() =>
                void send(
                  { layout: layout === 'full' ? 'stage' : 'full' },
                  layout === 'full' ? 'Keeping Order Board visible.' : 'Switched to Full Screen.',
                )
              }
            >
              {layout === 'full' ? 'Layout: Full Screen' : 'Layout: Keep Orders'}
            </button>
          </div>

          {tracks.length === 0 ? (
            <div
              className="muted"
              style={{
                padding: '14px 12px',
                borderRadius: 12,
                border: '2px dashed #cbd5e1',
                textAlign: 'center',
                fontSize: 13,
              }}
            >
              No videos in your playlist yet. Paste any YouTube video or playlist link above and tap <b>+ Add</b>.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gap: 6,
                maxHeight: 220,
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {tracks.map((tr, i) => {
                const isActive = i === currentIndex
                return (
                  <div
                    key={tr.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 10,
                      border: isActive ? '2px solid #0055FF' : '1.5px solid #dbe4ff',
                      background: isActive ? '#eef4ff' : '#ffffff',
                      minWidth: 0,
                    }}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void send({ action: 'play', trackId: tr.id }, `Playing: ${tr.title}`)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flex: 1,
                        minWidth: 0,
                        background: 'transparent',
                        border: 0,
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: 'inherit',
                        font: 'inherit',
                      }}
                    >
                      {tr.videoId ? (
                        <img
                          src={`https://i.ytimg.com/vi/${tr.videoId}/default.jpg`}
                          alt=""
                          width={48}
                          height={36}
                          style={{ borderRadius: 6, objectFit: 'cover', flex: 'none', background: '#0d1b3d' }}
                        />
                      ) : (
                        <span
                          style={{
                            width: 48,
                            height: 36,
                            borderRadius: 6,
                            background: '#0055FF',
                            color: '#fff',
                            fontSize: 11,
                            fontWeight: 900,
                            display: 'grid',
                            placeItems: 'center',
                            flex: 'none',
                          }}
                        >
                          LIST
                        </span>
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 800,
                            fontSize: 13,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {i + 1}. {tr.title}
                        </div>
                        <div className="muted" style={{ fontSize: 11 }}>
                          {isActive && enabled ? '▶ Playing on wall' : tr.playlistId ? 'YouTube Playlist · Tap to play' : 'Tap to play'}
                        </div>
                      </div>
                    </button>
                    <div style={{ display: 'flex', gap: 4, flex: 'none' }}>
                      <button
                        type="button"
                        className="btn btn-quiet"
                        style={{ padding: '4px 7px', minHeight: 30, fontSize: 12 }}
                        disabled={busy || i === 0}
                        onClick={() => void send({ action: 'move', trackId: tr.id, dir: 'up' })}
                        aria-label="Move up"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet"
                        style={{ padding: '4px 7px', minHeight: 30, fontSize: 12 }}
                        disabled={busy || i === tracks.length - 1}
                        onClick={() => void send({ action: 'move', trackId: tr.id, dir: 'down' })}
                        aria-label="Move down"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet"
                        style={{ padding: '4px 7px', minHeight: 30, fontSize: 12 }}
                        disabled={busy}
                        onClick={() => void send({ action: 'remove', trackId: tr.id }, 'Removed from playlist')}
                        aria-label="Remove"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Main Wall TV ON / OFF button */}
        {enabled ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ background: 'var(--amber)', color: 'var(--ink)' }}
            disabled={busy}
            onClick={() => void send({ enabled: false }, 'Wall TV turned OFF — back to Cat Cafe!', { closeAfter: true })}
          >
            Turn Wall TV OFF (Back to Cat Cafe)
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || (tracks.length === 0 && !parsed)}
            onClick={() =>
              tracks.length === 0 && parsed
                ? void send({ action: 'add', url: urlInput.trim(), playNow: true }, 'Kennko Wall TV turned ON!', {
                    clearInput: true,
                    closeAfter: true,
                  })
                : void send({ enabled: true }, 'Kennko Wall TV turned ON!', { closeAfter: true })
            }
          >
            Turn Wall TV ON ({tracks.length > 0 ? `${tracks.length} in playlist` : 'Play link'})
          </button>
        )}
      </div>
    </Modal>
  )
}
