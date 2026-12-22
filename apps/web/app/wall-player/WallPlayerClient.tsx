'use client'

import { useEffect, useRef, useState } from 'react'

type YTPlayer = {
  playVideo: () => void
  pauseVideo: () => void
  mute: () => void
  unMute: () => void
  setVolume: (vol: number) => void
  nextVideo: () => void
  destroy: () => void
}

type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      width?: string | number
      height?: string | number
      videoId?: string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: (ev: { target: YTPlayer }) => void
        onStateChange?: (ev: { data: number; target: YTPlayer }) => void
        onError?: (ev: { data: number; target: YTPlayer }) => void
      }
    },
  ) => YTPlayer
}

type YouTubeWindow = Window & {
  YT?: YTNamespace
  onYouTubeIframeAPIReady?: () => void
}

type WallPlayerClientProps = {
  videoId: string | null
  playlistId: string | null
  initialMuted: boolean
}

function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'))
  const w = window as YouTubeWindow
  if (w.YT?.Player) return Promise.resolve(w.YT)
  return new Promise((resolve, reject) => {
    const prev = w.onYouTubeIframeAPIReady
    w.onYouTubeIframeAPIReady = () => {
      prev?.()
      if (w.YT?.Player) resolve(w.YT)
      else reject(new Error('YouTube API unavailable'))
    }
    if (!document.querySelector('script[data-yt-iframe-api="1"]')) {
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      s.async = true
      s.dataset.ytIframeApi = '1'
      s.onerror = () => reject(new Error('Could not load YouTube player'))
      document.head.appendChild(s)
    }
  })
}

export function WallPlayerClient({ videoId, playlistId, initialMuted }: WallPlayerClientProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<YTPlayer | null>(null)
  const mutedRef = useRef(initialMuted)
  const pausedRef = useRef(false)
  const duckedRef = useRef(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!videoId && !playlistId) return
    let cancelled = false
    let skipCount = 0

    setErrorMsg(null)

    const applyAudioState = (p: YTPlayer) => {
      try {
        if (mutedRef.current) {
          p.mute()
        } else {
          p.unMute()
          p.setVolume(duckedRef.current ? 20 : 100)
        }
      } catch {
        /* ignore transient player state */
      }
    }

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return
        hostRef.current.innerHTML = ''
        const mount = document.createElement('div')
        mount.style.width = '100%'
        mount.style.height = '100%'
        hostRef.current.appendChild(mount)

        const playerVars: Record<string, string | number> = {
          autoplay: 1,
          controls: 0,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          fs: 0,
          disablekb: 1,
          loop: 1,
          mute: mutedRef.current ? 1 : 0,
          origin: window.location.origin,
        }
        if (playlistId) {
          playerVars.listType = 'playlist'
          playerVars.list = playlistId
        } else if (videoId) {
          playerVars.playlist = videoId
        }

        const player = new YT.Player(mount, {
          width: '100%',
          height: '100%',
          ...(videoId ? { videoId } : {}),
          playerVars,
          events: {
            onReady: ({ target }) => {
              if (cancelled) return
              playerRef.current = target
              applyAudioState(target)
              if (pausedRef.current) target.pauseVideo()
              else target.playVideo()
            },
            onStateChange: ({ data, target }) => {
              // 0 = ENDED: keep single videos and playlists looping cleanly.
              if (data === 0 && !pausedRef.current) {
                try {
                  target.playVideo()
                } catch {
                  /* ignore */
                }
              }
            },
            onError: ({ data, target }) => {
              if (playlistId && (data === 100 || data === 101 || data === 150) && skipCount < 8) {
                skipCount += 1
                try {
                  target.nextVideo()
                  return
                } catch {
                  /* fall through to message */
                }
              }
              if (data === 101 || data === 150) {
                setErrorMsg('This YouTube video blocks TV embedding — pick another link on the POS.')
              } else if (data === 100) {
                setErrorMsg('This YouTube video is private or unavailable.')
              } else {
                setErrorMsg(`YouTube playback error (${data}). Try another link on the POS.`)
              }
            },
          },
        })
        playerRef.current = player
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Could not reach YouTube. Check shop Wi-Fi.')
      })

    return () => {
      cancelled = true
      try {
        playerRef.current?.destroy()
      } catch {
        /* ignore */
      }
      playerRef.current = null
    }
  }, [videoId, playlistId])

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data as { type?: string; muted?: boolean; paused?: boolean; ducked?: boolean } | null
      if (!msg || typeof msg !== 'object') return
      const p = playerRef.current
      if (msg.type === 'wall-tv-mute' && typeof msg.muted === 'boolean') {
        mutedRef.current = msg.muted
        if (!p) return
        try {
          if (msg.muted) p.mute()
          else {
            p.unMute()
            p.setVolume(duckedRef.current ? 20 : 100)
          }
        } catch {
          /* ignore */
        }
      } else if (msg.type === 'wall-tv-pause' && typeof msg.paused === 'boolean') {
        pausedRef.current = msg.paused
        if (!p) return
        try {
          if (msg.paused) p.pauseVideo()
          else p.playVideo()
        } catch {
          /* ignore */
        }
      } else if (msg.type === 'wall-tv-duck' && typeof msg.ducked === 'boolean') {
        duckedRef.current = msg.ducked
        if (!p || mutedRef.current) return
        try {
          p.setVolume(msg.ducked ? 20 : 100)
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#000',
        overflow: 'hidden',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      {videoId || playlistId ? (
        <div ref={hostRef} style={{ width: '100vw', height: '100vh', display: errorMsg ? 'none' : 'block' }} />
      ) : (
        <div
          style={{
            color: '#fff',
            textAlign: 'center',
            padding: 32,
            maxWidth: 520,
            fontFamily: 'var(--font-nunito), system-ui, sans-serif',
          }}
        >
          <p style={{ fontSize: 22, fontWeight: 900, margin: '0 0 8px' }}>Kennko Wall TV</p>
          <p style={{ opacity: 0.78, margin: 0 }}>Paste a YouTube link on the POS to start playing.</p>
        </div>
      )}
      {errorMsg ? (
        <div
          role="alert"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10,
            background: '#0d1b3d',
            color: '#fff',
            display: 'grid',
            placeItems: 'center',
            padding: 32,
            textAlign: 'center',
            fontFamily: 'var(--font-nunito), system-ui, sans-serif',
          }}
        >
          <div
            style={{
              background: '#0055ff',
              border: '4px solid #ffb830',
              borderRadius: 24,
              padding: '28px 36px',
              maxWidth: 580,
            }}
          >
            <div style={{ fontSize: 26, fontWeight: 900, marginBottom: 10 }}>Kennko Wall TV</div>
            <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.4 }}>{errorMsg}</div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
