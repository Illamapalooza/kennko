'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BARISTA_QUICK_REPLIES,
  type ChatMessage,
  type ChatThreadStatus,
  type ChatThreadSummary,
  type StaffChatThreadsSnapshot,
} from '@kennko/core'

const STAGE_LABEL: Record<string, string> = {
  placed: 'Queued',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  })
}

export function AdminChatClient({
  initial,
  staffName,
}: {
  initial: StaffChatThreadsSnapshot
  staffName: string
}) {
  const [filter, setFilter] = useState<'open' | 'resolved'>('open')
  const [threads, setThreads] = useState<ChatThreadSummary[]>(initial.threads)
  const [barBusy, setBarBusy] = useState(initial.barBusy)
  const [selectedId, setSelectedId] = useState<string | null>(initial.threads[0]?.id ?? null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const listRef = useRef<HTMLDivElement>(null)

  const loadThreads = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/chat/threads?status=${filter}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as StaffChatThreadsSnapshot
      setThreads(data.threads)
      setBarBusy(Boolean(data.barBusy))
      setSelectedId((prev) => {
        if (prev && data.threads.some((t) => t.id === prev)) return prev
        return data.threads[0]?.id ?? null
      })
    } catch {
      /* keep last state */
    }
  }, [filter])

  const loadMessages = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/admin/chat/threads/${encodeURIComponent(id)}/messages`, { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as { messages: ChatMessage[] }
      setMessages(data.messages)
    } catch {
      /* keep last state */
    }
  }, [])

  useEffect(() => {
    loadThreads()
    const timer = setInterval(loadThreads, 5000)
    return () => clearInterval(timer)
  }, [loadThreads])

  useEffect(() => {
    if (!selectedId) {
      setMessages([])
      return
    }
    loadMessages(selectedId)
    const timer = setInterval(() => loadMessages(selectedId), 3000)
    return () => clearInterval(timer)
  }, [selectedId, loadMessages])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, selectedId])

  const selected = threads.find((t) => t.id === selectedId) ?? null

  const sendBody = async (text: string) => {
    if (!selectedId || !text.trim() || sending) return
    setSending(true)
    setNotice('')
    try {
      const res = await fetch(`/api/admin/chat/threads/${encodeURIComponent(selectedId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text.trim(), senderName: staffName }),
      })
      const data = (await res.json().catch(() => ({}))) as { message?: ChatMessage }
      if (!res.ok || !data.message) {
        setNotice('Could not send reply.')
        return
      }
      setMessages((prev) => (prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]))
      setDraft('')
      loadThreads()
    } finally {
      setSending(false)
    }
  }

  const toggleStatus = async (id: string, status: ChatThreadStatus) => {
    const res = await fetch(`/api/admin/chat/threads/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (res.ok) {
      setNotice(status === 'resolved' ? 'Conversation resolved.' : 'Conversation reopened.')
      await loadThreads()
    }
  }

  const toggleBusy = async () => {
    const next = !barBusy
    setBarBusy(next)
    const res = await fetch('/api/admin/chat/busy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ barBusy: next }),
    })
    if (!res.ok) setBarBusy(!next)
  }

  return (
    <div className="achat-shell">
      <header className="achat-top">
        <div>
          <h1>Barista Chat</h1>
          <p>Live 1-on-1 inquiries from signed-in customers on /cafe and /order.</p>
        </div>
        <div className="achat-controls">
          <div className="achat-tabs">
            <button
              type="button"
              className={filter === 'open' ? 'is-on' : ''}
              onClick={() => setFilter('open')}
            >
              Open
            </button>
            <button
              type="button"
              className={filter === 'resolved' ? 'is-on' : ''}
              onClick={() => setFilter('resolved')}
            >
              Resolved
            </button>
          </div>
          <button type="button" className={`achat-busy${barBusy ? ' is-on' : ''}`} onClick={toggleBusy}>
            {barBusy ? 'Bar is busy: ON' : 'Bar is busy: OFF'}
          </button>
        </div>
      </header>

      {notice ? <p className="achat-notice">{notice}</p> : null}

      <div className="achat-grid">
        <aside className="achat-list">
          {threads.length === 0 ? (
            <p className="achat-empty">
              {filter === 'open' ? 'No open conversations right now.' : 'No resolved conversations yet.'}
            </p>
          ) : (
            threads.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`achat-thread${t.id === selectedId ? ' is-selected' : ''}${t.unread ? ' is-unread' : ''}`}
                onClick={() => setSelectedId(t.id)}
              >
                <div className="achat-thread-head">
                  <strong>{t.customerName}</strong>
                  <span>{formatTime(t.lastMessageAt)}</span>
                </div>
                {t.activeOrder ? (
                  <span className="achat-order">
                    Order {t.activeOrder.label} · {STAGE_LABEL[t.activeOrder.prepStatus] ?? t.activeOrder.prepStatus}
                  </span>
                ) : null}
                <p>
                  {t.lastMessageRole === 'staff' ? 'Staff: ' : ''}
                  {t.lastMessageBody ?? 'No messages yet'}
                </p>
              </button>
            ))
          )}
        </aside>

        <section className="achat-pane">
          {!selected ? (
            <p className="achat-empty">Select a customer conversation to view and reply.</p>
          ) : (
            <>
              <header className="achat-pane-head">
                <div>
                  <h2>{selected.customerName}</h2>
                  {selected.activeOrder ? (
                    <span className="achat-order">
                      Order {selected.activeOrder.label} · {STAGE_LABEL[selected.activeOrder.prepStatus] ?? selected.activeOrder.prepStatus}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="achat-resolve"
                  onClick={() => toggleStatus(selected.id, selected.status === 'open' ? 'resolved' : 'open')}
                >
                  {selected.status === 'open' ? 'Mark resolved' : 'Reopen'}
                </button>
              </header>

              <div ref={listRef} className="achat-messages">
                {messages.map((m) => (
                  <div key={m.id} className={`achat-msg ${m.senderRole === 'staff' ? 'is-staff' : 'is-customer'}`}>
                    <div className="achat-bubble">
                      <span className="achat-who">{m.senderName}</span>
                      <p>{m.body}</p>
                      <time>{formatTime(m.createdAt)}</time>
                    </div>
                  </div>
                ))}
              </div>

              <div className="achat-quick">
                {BARISTA_QUICK_REPLIES.map((q) => (
                  <button key={q} type="button" disabled={sending} onClick={() => sendBody(q)}>
                    {q}
                  </button>
                ))}
              </div>

              <form
                className="achat-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  sendBody(draft)
                }}
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={500}
                  disabled={sending}
                  placeholder={`Reply as ${staffName}…`}
                />
                <button type="submit" disabled={sending || !draft.trim()}>
                  {sending ? '…' : 'Send'}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
