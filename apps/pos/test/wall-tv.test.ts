import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { nodeFiles } from '../server/node-files.ts'
import { openNodeSqlite } from '../server/node-sqlite.ts'
import type { TillConfig } from '../till/host.ts'
import { builtInMenu } from '../till/menu.ts'
import { createTill } from '../till/till.ts'
import { parseYouTubeInput, normalizeWallTv } from '../till/wall-tv.ts'

const T = Date.UTC(2026, 10, 22, 2, 0)
const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function makeTill() {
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
    fetch: (async () => new Response(JSON.stringify({}), { status: 503 })) as typeof fetch,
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

describe('Wall TV YouTube parser, normalizer & till endpoint', () => {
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

  it('normalizes WallTvState safely and disables TV if media IDs are missing', () => {
    expect(normalizeWallTv({ enabled: true, url: 'bad', videoId: 'bad', playlistId: null })).toEqual({
      enabled: false,
      url: 'bad',
      videoId: null,
      playlistId: null,
      muted: false,
      layout: 'full',
      updatedAt: 0,
    })
  })

  it('saves, validates, and broadcasts Wall TV state to both tablets and the wall feed', async () => {
    const { till, sql } = makeTill()
    try {
      const wallFrames: string[] = []
      const stopWall = till.followWall((frame) => wallFrames.push(frame))

      // Rejects invalid URL when turning ON
      const bad = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { enabled: true, url: 'https://example.com/not-youtube' },
        client: '1.1.1.1',
      })
      expect(bad.status).toBe(400)

      // Turns ON with a valid YouTube link
      const onRes = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { enabled: true, url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', muted: true, layout: 'stage' },
        client: '1.1.1.1',
      })
      expect(onRes.status).toBe(200)
      expect((onRes.body as any).wallTv).toMatchObject({
        enabled: true,
        videoId: 'jfKfPfyJRdk',
        playlistId: null,
        muted: true,
        layout: 'stage',
      })

      // Wait a microtask for async wallSnapshot() broadcast
      await new Promise((r) => setTimeout(r, 20))
      const latestWall = JSON.parse(wallFrames[wallFrames.length - 1]!)
      expect(latestWall.wallTv).toMatchObject({
        enabled: true,
        videoId: 'jfKfPfyJRdk',
        muted: true,
        layout: 'stage',
      })

      // Turns OFF cleanly while remembering the last URL
      const offRes = await till.request({
        method: 'POST',
        path: '/api/wall/tv',
        body: { enabled: false },
        client: '1.1.1.1',
      })
      expect(offRes.status).toBe(200)
      expect((offRes.body as any).wallTv).toMatchObject({
        enabled: false,
        videoId: 'jfKfPfyJRdk',
        url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      })

      stopWall()
    } finally {
      sql.close()
    }
  })
})
