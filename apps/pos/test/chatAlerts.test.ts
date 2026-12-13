import { describe, expect, it } from 'vitest'
import type { ChatThreadSummary } from '@kennko/core'
import { nextChatAlerts } from '../src/chatAlerts.ts'

function thread(over: Partial<ChatThreadSummary> = {}): ChatThreadSummary {
  return {
    id: 't1',
    customerUserId: 'u1',
    customerName: 'Alice',
    status: 'open',
    unread: true,
    lastMessageAt: '2026-12-12T04:00:00Z',
    lastCustomerMessageAt: '2026-12-12T04:00:00Z',
    lastMessageBody: 'Hi!',
    lastMessageRole: 'customer',
    lastMessageId: 'm1',
    activeOrder: null,
    ...over,
  }
}

describe('nextChatAlerts', () => {
  it('seeds initial unread messages without chiming, then chimes once per new customer message', () => {
    const first = nextChatAlerts(new Set(), [thread({ lastMessageId: 'm1' })], false)
    expect(first.shouldChime).toBe(false)
    expect(first.nextSeen.has('m1')).toBe(true)

    // Same message again -> no chime
    const second = nextChatAlerts(first.nextSeen, [thread({ lastMessageId: 'm1' })], true)
    expect(second.shouldChime).toBe(false)

    // Staff reply -> no chime
    const third = nextChatAlerts(
      second.nextSeen,
      [thread({ lastMessageId: 'm2', lastMessageRole: 'staff', unread: false })],
      true,
    )
    expect(third.shouldChime).toBe(false)

    // New customer message -> chimes once
    const fourth = nextChatAlerts(third.nextSeen, [thread({ lastMessageId: 'm3' })], true)
    expect(fourth.shouldChime).toBe(true)

    const fifth = nextChatAlerts(fourth.nextSeen, [thread({ lastMessageId: 'm3' })], true)
    expect(fifth.shouldChime).toBe(false)
  })
})
