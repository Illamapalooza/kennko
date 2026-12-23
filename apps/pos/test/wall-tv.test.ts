import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { nodeFiles } from '../server/node-files.ts'
import { openNodeSqlite } from '../server/node-sqlite.ts'
import type { TillConfig } from '../till/host.ts'
import { builtInMenu } from '../till/menu.ts'
import { createTill } from '../till/till.ts'
import { buildWallTvQueue, normalizeWallTv, parseYouTubeInput } from '../till/wall-tv.ts'

const T = Date.UTC(2026, 10, 22, 2, 0)
const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function makeTill(fetchFn?: typeof fetch) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kennko-wall-tv-'))
  tempDirs.push(dir)
  const sql = openNodeSqlite(path.join(dir, 'pos.db'))
  const files = nodeFiles(dir)
  const config: TillConfig = {
    staffPin: '',
    managerPin: '',
    shop: { name: 'Kennko Coffee', address: 'Butuan', phone: '', receiptFooter: 'Thanks' },
    discounts: [],
    apiUrl: '',
    firstRun: 'pins',
  }
  const till = createTill({
    sql,
    open: openNodeSqlite,
    files,
    fetch:
      fetchFn ??
      ((async () => new Response(JSON.stringify({ title: 'Cozy Cafe Jazz', author_name: 'Cafe Music' }), { status: 200 })) as typeof fetch),
    config,
    baseMenu: builtInMenu(T),
    host: 'node',
    backup: () => 'ok',
    now: () => T,
    timers: {
      set: ((fn: (...a: any[]) => void, ms?: number) => setTimeout(fn, ms)) as typeof setTimeout,
      clear: ((id: any) => clearTimeout(id)) as typeof clearTimeout,
    },
  })
  return { till, sql }
}

describe('Wall TV YouTube parser, playlist normalizer & till endpoint', () => {
  it('parses watch, short, live, shorts, playlist, and raw IDs', () => {
    expect(parseYouTubeInput('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toEqual({
      videoId: 'jfKfPfyJRdk',
      playlistId: null,
    })
    expect(parseYouTubeInput('https://youtu.be/jfKfPfyJRdk?si=abc')).toEqual({
      videoId: 'jfKfPfyJRdk',
      playlistId: null,
    })
    expect(parseYouTubeInput('https://www.youtube.com/live/4xDzrJKXOOY?feature=share')).toEqual({
      videoId: '4xDzrJKXOOY',
      playlistId: null,
    })
    expect(parseYouTubeInput('https://youtube.com/shorts/dQw4w9WgXcQ')).toEqual({
      videoId: 'dQw4w9WgXcQ',
      playlistId: null,
    })
    expect(parseYouTubeInput('https://www.youtube.com/playlist?list=PL1234567890abcdef')).toEqual({
      videoId: null,
      playlistId: 'PL1234567890abcdef',
    })
    expect(parseYouTubeInput('https://www.youtube.com/watch?v=jfKfPfyJRdk&list=PL1234567890abcdef')).toEqual({
      videoId: 'jfKfPfyJRdk',
      playlistId: 'PL1234567890abcdef',
    })
    expect(parseYouTubeInput('jfKfPfyJRdk')).toEqual({
      videoId: 'jfKfPfyJRdk',
      playlistId: null,
    })
  })

  it('rejects non-YouTube URLs and malformed IDs', () => {
    expect(parseYouTubeInput('')).toBeNull()
    expect(parseYouTubeInput('https://vimeo.com/123456789')).toBeNull()
    expect(parseYouTubeInput('https://www.youtube.com/watch?v=short')).toBeNull()
    expect(parseYouTubeInput('not a link at all')).toBeNull()
  })

  it('normalizes legacy WallTvState into tracks and builds ordered playback queue', () => {
    const bad = normalizeWallTv({ enabled: true, url: 'bad', videoId: 'bad', playlistId: null })
    expect(bad.enabled).toBe(false)
    expect(bad.tracks).toEqual([])

    const migrated = normalizeWallTv({
      enabled: true,
      url: 'https://youtu.be/jfKfPfyJRdk',
      videoId: 'jfKfPfyJRdk',
      playlistId: null,
    })
    expect(migrated.tracks).toHaveLength(1)
    expect(migrated.tracks[0]?.videoId).toBe('jfKfPfyJRdk')
    expect(buildWallTvQueue(migrated)).toEqual(['jfKfPfyJRdk'])
  })

  it('manages playlist add, reorder, play, next/prev, remove, and broadcasts queue to wall feed', async () => {
    const { till, sql } = makeTill()
    try {
      const wallFrames: string[] = []
      const stopWall = till.followWall((frame) => wallFrames.push(frame))

      // Rejects turning ON with empty playlist
      const emptyOn = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { enabled: true },
        client: '1.1.1.1',
      })
      expect(emptyOn.status).toBe(400)

      // Add 2 videos to playlist (auto-fetches oEmbed title)
      const add1 = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { action: 'add', url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
        client: '1.1.1.1',
      })
      expect(add1.status).toBe(200)
      const tv1 = (add1.body as any).wallTv
      expect(tv1.tracks).toHaveLength(1)
      expect(tv1.tracks[0].title).toBe('Cozy Cafe Jazz · Cafe Music')

      const add2 = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { action: 'add', url: 'https://youtu.be/4xDzrJKXOOY', title: 'Bossa Nova Cafe' },
        client: '1.1.1.1',
      })
      expect(add2.status).toBe(200)
      const tv2 = (add2.body as any).wallTv
      expect(tv2.tracks).toHaveLength(2)
      expect(tv2.tracks[1].title).toBe('Bossa Nova Cafe')

      // Turn ON and verify wall feed receives ordered queue starting at currentIndex 0
      const onRes = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { enabled: true, muted: true, layout: 'stage' },
        client: '1.1.1.1',
      })
      expect(onRes.status).toBe(200)
      await new Promise((r) => setTimeout(r, 20))
      const frame1 = JSON.parse(wallFrames[wallFrames.length - 1]!)
      expect(frame1.wallTv).toMatchObject({
        enabled: true,
        videoId: 'jfKfPfyJRdk',
        queue: ['jfKfPfyJRdk', '4xDzrJKXOOY'],
        muted: true,
        layout: 'stage',
      })

      // Next advances to track 2 and rotates queue
      const nextRes = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { action: 'next' },
        client: '1.1.1.1',
      })
      expect(nextRes.status).toBe(200)
      expect((nextRes.body as any).wallTv.currentIndex).toBe(1)
      expect((nextRes.body as any).wallTv.videoId).toBe('4xDzrJKXOOY')

      // Move track 2 up to position 0 (keeps currentIndex following active track!)
      const track2Id = tv2.tracks[1].id
      const moveRes = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { action: 'move', trackId: track2Id, dir: 'up' },
        client: '1.1.1.1',
      })
      expect((moveRes.body as any).wallTv.currentIndex).toBe(0)
      expect((moveRes.body as any).wallTv.tracks[0].videoId).toBe('4xDzrJKXOOY')

      // Remove track 1 leaves track 2 active
      const rem1 = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { action: 'remove', trackId: tv1.tracks[0].id },
        client: '1.1.1.1',
      })
      expect((rem1.body as any).wallTv.tracks).toHaveLength(1)
      expect((rem1.body as any).wallTv.enabled).toBe(true)

      // Removing last track automatically turns Wall TV OFF
      const rem2 = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { action: 'remove', trackId: track2Id },
        client: '1.1.1.1',
      })
      expect((rem2.body as any).wallTv.tracks).toHaveLength(0)
      expect((rem2.body as any).wallTv.enabled).toBe(false)

      stopWall()
    } finally {
      sql.close()
    }
  })
})
