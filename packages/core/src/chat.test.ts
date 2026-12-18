import { describe, expect, it } from 'vitest'
import { formatChatTimestamp } from './chat.ts'

describe('formatChatTimestamp', () => {
  // 2026-12-18 14:55 Manila = 2026-12-18T06:55:00Z
  const nowMs = Date.parse('2026-12-18T06:55:00Z')

  it('shows time only for messages sent today (Manila)', () => {
    const out = formatChatTimestamp('2026-12-18T01:30:00Z', nowMs) // 9:30 AM Manila
    expect(out).toMatch(/9:30\s*AM/i)
    expect(out).not.toContain('Yesterday')
    expect(out).not.toContain('Dec')
  })

  it('shows Yesterday for messages sent yesterday (Manila)', () => {
    const out = formatChatTimestamp('2026-12-17T15:15:00Z', nowMs) // Dec 17 11:15 PM Manila
    expect(out).toMatch(/^Yesterday · 11:15\s*PM$/i)
  })

  it('shows month and day for older messages in the same year', () => {
    const out = formatChatTimestamp('2026-12-12T06:05:00Z', nowMs) // Dec 12 2:05 PM Manila
    expect(out).toMatch(/^Dec 12 · 2:05\s*PM$/i)
  })

  it('includes year for messages from a previous year', () => {
    const out = formatChatTimestamp('2025-11-05T00:00:00Z', nowMs) // Nov 5, 2025 8:00 AM Manila
    expect(out).toContain('2025')
    expect(out).toMatch(/8:00\s*AM/i)
  })
})
