'use client'

import { useEffect, useRef, useState } from 'react'

type YTPlayer = {
  playVideo: () => void
  pauseVideo: () => void
  loadVideoById: (videoId: string) => void
  mute: () => void
  unMute: () => void
  setVolume: (vol: number) => void
  nextVideo: () => void
  previousVideo: () => void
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
  initialQueue: string[]
  initialMuted: boolean
  initialShuffle: boolean
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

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

export function WallPlayerClient({
  videoId,
  playlistId,
  initialQueue,
  initialMuted,
  initialShuffle,
}: WallPlayerClientProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<YTPlayer | null>(null)
  const mutedRef = useRef(initialMuted)
  const shuffleRef = useRef(initialShuffle)
  const pausedRef = useRef(false)
  const duckedRef = useRef(false)
  const queueRef = useRef<string[]>(
    initialQueue.length > 0 ? initialQueue : videoId ? [videoId] : [],
  )
  const queueIdxRef = useRef(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    const startVideoId = videoId ?? queueRef.current[0] ?? null
    if (!startVideoId && !playlistId) return
    let cancelled = false
    let skipCount = 0

    if (initialQueue.length > 0) {
      queueRef.current = [...initialQueue]
      const found = startVideoId ? queueRef.current.indexOf(startVideoId) : 0
      queueIdxRef.current = found >= 0 ? found : 0
    } else if (startVideoId) {
      queueRef.current = [startVideoId]
      queueIdxRef.current = 0
    } else {
      queueRef.current = []
      queueIdxRef.current = 0
    }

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

    const advanceQueue = (target: YTPlayer, dir: 'next' | 'prev' = 'next'): boolean => {
      const q = queueRef.current
      if (q.length <= 1) return false
      let nextIdx = queueIdxRef.current
      if (dir === 'next' && shuffleRef.current) {
        const others = q.map((_, i) => i).filter((i) => i !== queueIdxRef.current)
        nextIdx = others[Math.floor(Math.random() * others.length)] ?? 0
      } else {
        nextIdx = (queueIdxRef.current + (dir === 'next' ? 1 : -1) + q.length) % q.length
      }
      queueIdxRef.current = nextIdx
      const nextId = q[nextIdx]
      if (!nextId) return false
      setErrorMsg(null)
      target.loadVideoById(nextId)
      applyAudioState(target)
      return true
    }

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return
        hostRef.current.innerHTML = ''
        const mount = document.createElement('div')
        mount.style.width = '100%'
        mount.style.height = '100%'
        hostRef.current.appendChild(mount)

        const useNativePlaylist = Boolean(playlistId)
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
        if (useNativePlaylist && playlistId) {
          playerVars.listType = 'playlist'
          playerVars.list = playlistId
        } else if (startVideoId && queueRef.current.length <= 1) {
          playerVars.playlist = startVideoId
        }

        const player = new YT.Player(mount, {
          width: '100%',
          height: '100%',
          ...(startVideoId ? { videoId: startVideoId } : {}),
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
              // 1 = PLAYING: reset consecutive skip counter.
              if (data === 1) {
                skipCount = 0
                setErrorMsg(null)
                return
              }
              // 0 = ENDED: advance custom playlist queue, or loop single/native playlist cleanly.
              if (data === 0 && !pausedRef.current) {
                try {
                  if (!useNativePlaylist && advanceQueue(target, 'next')) return
                  target.playVideo()
                } catch {
                  /* ignore */
                }
              }
            },
            onError: ({ data, target }) => {
              if (data === 100 || data === 101 || data === 150) {
                if (useNativePlaylist && skipCount < 8) {
                  skipCount += 1
                  try {
                    target.nextVideo()
                    return
                  } catch {
                    /* fall through */
                  }
                } else if (!useNativePlaylist && queueRef.current.length > 1 && skipCount < queueRef.current.length) {
                  skipCount += 1
                  try {
                    if (advanceQueue(target, 'next')) return
                  } catch {
                    /* fall through */
                  }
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
      const msg = ev.data as {
        type?: string
        muted?: boolean
        paused?: boolean
        ducked?: boolean
        shuffle?: boolean
        dir?: 'next' | 'prev'
        queue?: unknown
      } | null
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
      } else if (msg.type === 'wall-tv-shuffle' && typeof msg.shuffle === 'boolean') {
        shuffleRef.current = msg.shuffle
      } else if (msg.type === 'wall-tv-queue' && Array.isArray(msg.queue)) {
        const clean = msg.queue.filter((x): x is string => typeof x === 'string' && VIDEO_ID_RE.test(x)).slice(0, 50)
        if (clean.length > 0) {
          const currentId = queueRef.current[queueIdxRef.current]
          queueRef.current = clean
          const idx = currentId ? clean.indexOf(currentId) : 0
          queueIdxRef.current = idx >= 0 ? idx : 0
        }
      } else if (msg.type === 'wall-tv-skip' && (msg.dir === 'next' || msg.dir === 'prev')) {
        if (!p) return
        try {
          if (playlistId) {
            if (msg.dir === 'next') p.nextVideo()
            else p.previousVideo()
          } else if (queueRef.current.length > 1) {
            const q = queueRef.current
            const nextIdx =
              msg.dir === 'next' && shuffleRef.current
                ? (q.map((_, i) => i).filter((i) => i !== queueIdxRef.current)[
                    Math.floor(Math.random() * (q.length - 1))
                  ] ?? 0)
                : (queueIdxRef.current + (msg.dir === 'next' ? 1 : -1) + q.length) % q.length
            queueIdxRef.current = nextIdx
            const nextId = q[nextIdx]
            if (nextId) p.loadVideoById(nextId)
          }
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [playlistId])

  const hasMedia = Boolean(videoId || playlistId || initialQueue.length > 0)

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
      {hasMedia ? (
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
          <p style={{ opacity: 0.78, margin: 0 }}>Add a YouTube link on the POS to start playing.</p>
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
