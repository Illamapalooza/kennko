import type { Metadata } from 'next'
import { WallPlayerClient } from './WallPlayerClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Kennko Wall TV',
  robots: { index: false, follow: false },
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/

type SearchParams = Promise<{ v?: string; list?: string; queue?: string; muted?: string; shuffle?: string }>

export default async function WallPlayerPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams
  const videoId = typeof sp.v === 'string' && VIDEO_ID_RE.test(sp.v) ? sp.v : null
  const playlistId = typeof sp.list === 'string' && PLAYLIST_ID_RE.test(sp.list) ? sp.list : null
  const queue =
    typeof sp.queue === 'string'
      ? sp.queue
          .split(',')
          .map((s) => s.trim())
          .filter((s) => VIDEO_ID_RE.test(s))
          .slice(0, 50)
      : []
  const muted = sp.muted === '1' || sp.muted === 'true'
  const shuffle = sp.shuffle === '1' || sp.shuffle === 'true'

  return (
    <WallPlayerClient
      videoId={videoId}
      playlistId={playlistId}
      initialQueue={queue}
      initialMuted={muted}
      initialShuffle={shuffle}
    />
  )
}
