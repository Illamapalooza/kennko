import type { PrepStatus } from './order-status.ts'

export type PublicWallActivityItem = {
  id: number
  number: number
  series: 'C' | 'W'
  label?: string
  items: { name: string; qty: number }[]
  fulfilment: string
  prepStatus: PrepStatus
  createdAt: number
  updatedAt: number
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
