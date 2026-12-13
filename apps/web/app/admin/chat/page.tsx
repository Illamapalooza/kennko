import type { StaffChatThreadsSnapshot } from '@kennko/core'
import { staffFetch } from '@/lib/api/client'
import { getCurrentStaff } from '@/lib/auth/session'
import { AdminChatClient } from './AdminChatClient'
import './chat.css'

export const dynamic = 'force-dynamic'

async function loadInitialThreads(): Promise<StaffChatThreadsSnapshot> {
  try {
    const res = await staffFetch('/v1/chat/threads?status=open', { timeoutMs: 5000 })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as StaffChatThreadsSnapshot
  } catch {
    return { openNow: true, barBusy: false, unreadCount: 0, threads: [] }
  }
}

export default async function AdminChatPage() {
  const [initial, staff] = await Promise.all([loadInitialThreads(), getCurrentStaff()])
  const staffName = staff?.fullName?.trim() || 'Kennko Staff'
  return <AdminChatClient initial={initial} staffName={staffName} />
}
