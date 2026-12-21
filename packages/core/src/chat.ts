import type { PrepStatus } from './order-status.ts'

export type PublicWallActivityItem = {
  id: number
  number: number
  series: 'C' | 'W'
  label?: string
  isMine?: boolean
  items?: { name: string; qty: number }[]
  fulfilment?: string
  prepStatus: PrepStatus
  createdAt?: number
  updatedAt?: number
}

export type ChatThreadStatus = 'open' | 'resolved'
export type ChatSenderRole = 'customer' | 'staff'

export type ChatMessage = {
  id: string
  threadId: string
  senderRole: ChatSenderRole
  senderName: string
  body: string
  createdAt: string
}

export type ChatActiveOrder = {
  number: number
  series: 'C' | 'W'
  label: string
  prepStatus: PrepStatus
  fulfilment: string
}

export type ChatThreadSummary = {
  id: string
  customerUserId: string
  customerName: string
  status: ChatThreadStatus
  unread: boolean
  lastMessageAt: string
  lastCustomerMessageAt: string | null
  lastMessageBody: string | null
  lastMessageRole: ChatSenderRole | null
  lastMessageId: string | null
  activeOrder: ChatActiveOrder | null
}

export type CustomerChatSnapshot = {
  openNow: boolean
  barBusy: boolean
  closingTime: string | null
  threadId: string | null
  status: ChatThreadStatus
  hasUnread: boolean
  messages: ChatMessage[]
}

export type StaffChatThreadsSnapshot = {
  openNow: boolean
  barBusy: boolean
  unreadCount: number
  threads: ChatThreadSummary[]
}

export const BARISTA_QUICK_REPLIES = [
  'Yes, available!',
  'Sorry, sold out today!',
  'Preparing your order now ☕',
  'Busy at the bar — give us 5–10 mins!',
  'Ready for pickup!',
] as const

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Formats a chat timestamp in Asia/Manila (UTC+8):
 * - Today: "2:45 PM"
 * - Yesterday: "Yesterday · 2:45 PM"
 * - Earlier this year: "Dec 12 · 2:45 PM"
 * - Earlier year: "Dec 12, 2025 · 2:45 PM"
 */
export function formatChatTimestamp(iso: string, nowMs: number = Date.now()): string {
  const d = new Date(iso)
  const ms = d.getTime()
  if (Number.isNaN(ms)) return ''

  const time = d.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  })

  const msgDay = Math.floor((ms + MANILA_OFFSET_MS) / DAY_MS)
  const today = Math.floor((nowMs + MANILA_OFFSET_MS) / DAY_MS)
  const diffDays = today - msgDay

  if (diffDays === 0) return time
  if (diffDays === 1) return `Yesterday · ${time}`

  const msgYear = new Date(ms + MANILA_OFFSET_MS).getUTCFullYear()
  const nowYear = new Date(nowMs + MANILA_OFFSET_MS).getUTCFullYear()
  const datePart = d.toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    ...(msgYear !== nowYear ? { year: 'numeric' } : {}),
    timeZone: 'Asia/Manila',
  })
  return `${datePart} · ${time}`
}
