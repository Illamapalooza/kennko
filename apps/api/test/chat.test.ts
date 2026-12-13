import { randomUUID } from 'node:crypto'
import type { CustomerChatSnapshot, StaffChatThreadsSnapshot } from '@kennko/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/create-app.js'
import { fakeAuthAdmin, fakeProofs, inlineDefer } from './fakes.js'
import { startTestDb, type TestDb } from './pg.js'
import { seedDevice } from './sync-helpers.js'

let currentNow = new Date('2026-12-12T04:00:00Z') // 12:00 PM Manila
let db: TestDb
let app: ReturnType<typeof createApp>

const CUSTOMER_A = randomUUID()
const CUSTOMER_B = randomUUID()
const STAFF_USER = randomUUID()
let deviceToken = ''

beforeAll(async () => {
  db = await startTestDb()
  const auth = fakeAuthAdmin({
    [CUSTOMER_A]: { email: 'alice@example.com', emailConfirmed: true, name: 'Alice' },
    [CUSTOMER_B]: { email: 'bob@example.com', emailConfirmed: true, name: 'Bob' },
  })

  await db.sql`insert into auth.users (id, email, email_confirmed_at) values (${STAFF_USER}, 'ken@kennko.test', now())`
  await db.sql`insert into staff (user_id, email, full_name, role) values (${STAFF_USER}, 'ken@kennko.test', 'Barista Ken', 'barista')`
  const dev = await seedDevice(db.sql, 'Counter POS')
  deviceToken = dev.token

  app = createApp({
    sql: db.sql,
    verifyUser: async (token) => {
      if (token === 'tok-a') return { userId: CUSTOMER_A }
      if (token === 'tok-b') return { userId: CUSTOMER_B }
      if (token === 'tok-staff') return { userId: STAFF_USER }
      throw new Error('bad token')
    },
    proofs: fakeProofs(),
    authAdmin: auth,
    now: () => currentNow,
    push: null,
    defer: inlineDefer,
    webKey: null,
  })
})

afterAll(async () => {
  await db.stop()
})

describe('Barista Chat API', () => {
  it('rejects unauthenticated requests on customer, staff, and device routes', async () => {
    expect((await app.request('/v1/me/chat')).status).toBe(401)
    expect((await app.request('/v1/chat/threads')).status).toBe(401)
    expect((await app.request('/v1/sync/chat/threads')).status).toBe(401)
  })

  it('keeps threads private per customer and lets POS device + staff reply', async () => {
    // Customer A sends a message
    const sendA = await app.request('/v1/me/chat/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Hi! May oat milk pa ba?' }),
    })
    expect(sendA.status).toBe(201)
    const sentA = (await sendA.json()) as { threadId: string; message: { id: string; senderName: string } }
    expect(sentA.message.senderName).toBe('Alice')

    // Customer B sees an empty chat (cannot see A's messages)
    const getB = await app.request('/v1/me/chat', {
      headers: { Authorization: 'Bearer tok-b' },
    })
    expect(getB.status).toBe(200)
    const snapB = (await getB.json()) as CustomerChatSnapshot
    expect(snapB.threadId).toBeNull()
    expect(snapB.messages).toEqual([])

    // POS tablet lists threads and sees 1 unread
    const posList = await app.request('/v1/sync/chat/threads', {
      headers: { Authorization: `Bearer ${deviceToken}` },
    })
    expect(posList.status).toBe(200)
    const listBody = (await posList.json()) as StaffChatThreadsSnapshot
    expect(listBody.unreadCount).toBe(1)
    expect(listBody.threads).toHaveLength(1)
    expect(listBody.threads[0]!.customerName).toBe('Alice')
    expect(listBody.threads[0]!.unread).toBe(true)

    // POS replies as Barista Ken
    currentNow = new Date(currentNow.getTime() + 5000)
    const replyRes = await app.request(`/v1/sync/chat/threads/${sentA.threadId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${deviceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Yes, available!', senderName: 'Barista Ken' }),
    })
    expect(replyRes.status).toBe(201)

    // Customer A sees the reply and hasUnread = true until read
    const getA = await app.request('/v1/me/chat', {
      headers: { Authorization: 'Bearer tok-a' },
    })
    const snapA = (await getA.json()) as CustomerChatSnapshot
    expect(snapA.messages).toHaveLength(2)
    expect(snapA.messages[1]!.senderRole).toBe('staff')
    expect(snapA.messages[1]!.senderName).toBe('Barista Ken')
    expect(snapA.hasUnread).toBe(true)

    currentNow = new Date(currentNow.getTime() + 1000)
    await app.request('/v1/me/chat/read', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-a' },
    })
    const getAAfterRead = (await (
      await app.request('/v1/me/chat', { headers: { Authorization: 'Bearer tok-a' } })
    ).json()) as CustomerChatSnapshot
    expect(getAAfterRead.hasUnread).toBe(false)

    // Staff resolves the thread; customer replying reopens it automatically
    const resolveRes = await app.request(`/v1/chat/threads/${sentA.threadId}/status`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-staff', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved' }),
    })
    expect(resolveRes.status).toBe(200)

    currentNow = new Date(currentNow.getTime() + 2000)
    const reopenSend = await app.request('/v1/me/chat/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Thanks! Ordering now.' }),
    })
    expect(reopenSend.status).toBe(201)

    const openList = (await (
      await app.request('/v1/chat/threads?status=open', { headers: { Authorization: 'Bearer tok-staff' } })
    ).json()) as StaffChatThreadsSnapshot
    expect(openList.threads).toHaveLength(1)
    expect(openList.threads[0]!.status).toBe('open')
  })

  it('toggles barBusy and rejects customer messages when closed', async () => {
    const busyRes = await app.request('/v1/sync/chat/busy', {
      method: 'POST',
      headers: { Authorization: `Bearer ${deviceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ barBusy: true }),
    })
    expect(busyRes.status).toBe(200)
    expect(await busyRes.json()).toEqual({ barBusy: true })

    const snap = (await (
      await app.request('/v1/me/chat', { headers: { Authorization: 'Bearer tok-a' } })
    ).json()) as CustomerChatSnapshot
    expect(snap.barBusy).toBe(true)

    await db.sql`update shop_settings set is_open = false where id = 1`
    const closedSend = await app.request('/v1/me/chat/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Hello?' }),
    })
    expect(closedSend.status).toBe(409)
  })
})
