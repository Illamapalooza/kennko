import { useCallback, useEffect, useRef, useState } from 'react'
import { BARISTA_QUICK_REPLIES, type ChatMessage, type ChatThreadStatus, type ChatThreadSummary } from '@kennko/core'
import { api } from '../api.ts'

const THREAD_POLL_MS = 3_000
const LIST_POLL_MS = 5_000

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

export function Chat({
  senderName,
  notify,
  onUnreadChange,
}: {
  senderName: string
  notify: (msg: string) => void
  onUnreadChange: (count: number) => void
}) {
  const [filter, setFilter] = useState<'open' | 'resolved'>('open')
  const [threads, setThreads] = useState<ChatThreadSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [barBusy, setBarBusy] = useState(false)
  const [offline, setOffline] = useState(false)
  const [loadingThreads, setLoadingThreads] = useState(true)
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const loadThreads = useCallback(async () => {
    try {
      const res = await api.chatThreads(filter)
      setOffline(Boolean(res.offline))
      setBarBusy(Boolean(res.barBusy))
      setThreads(res.threads)
      onUnreadChange(res.unreadCount)
      setSelectedId((prev) => {
        if (prev && res.threads.some((t) => t.id === prev)) return prev
        return res.threads[0]?.id ?? null
      })
    } catch {
      setOffline(true)
    } finally {
      setLoadingThreads(false)
    }
  }, [filter, onUnreadChange])

  const loadMessages = useCallback(async (threadId: string) => {
    try {
      const res = await api.chatMessages(threadId)
      setMessages(res.messages)
    } catch {
      /* keep last messages */
    } finally {
      setLoadingMsgs(false)
    }
  }, [])

  useEffect(() => {
    setLoadingThreads(true)
    loadThreads()
    const timer = setInterval(loadThreads, LIST_POLL_MS)
    return () => clearInterval(timer)
  }, [loadThreads])

  useEffect(() => {
    if (!selectedId) {
      setMessages([])
      return
    }
    setLoadingMsgs(true)
    loadMessages(selectedId)
    const timer = setInterval(() => loadMessages(selectedId), THREAD_POLL_MS)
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
    try {
      const { message } = await api.sendChatMessage(selectedId, text.trim(), senderName)
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]))
      setDraft('')
      loadThreads()
    } catch (err: any) {
      notify(err?.message || 'Could not send reply.')
    } finally {
      setSending(false)
    }
  }

  const toggleStatus = async (threadId: string, next: ChatThreadStatus) => {
    try {
      await api.setChatThreadStatus(threadId, next)
      notify(next === 'resolved' ? 'Conversation resolved.' : 'Conversation reopened.')
      await loadThreads()
    } catch (err: any) {
      notify(err?.message || 'Could not update conversation.')
    }
  }

  const toggleBusy = async () => {
    const next = !barBusy
    setBarBusy(next)
    try {
      await api.setChatBarBusy(next)
      notify(next ? 'Customers now see "Bar is busy (5–10 mins)".' : 'Bar busy notice cleared.')
    } catch (err: any) {
      setBarBusy(!next)
      notify(err?.message || 'Could not update busy status.')
    }
  }

  return (
    <section className="pos-chat">
      <header className="pos-chat-bar">
        <div className="pos-chat-filters">
          <button
            type="button"
            className={`pos-chat-pill${filter === 'open' ? ' is-on' : ''}`}
            onClick={() => setFilter('open')}
          >
            Open
          </button>
          <button
            type="button"
            className={`pos-chat-pill${filter === 'resolved' ? ' is-on' : ''}`}
            onClick={() => setFilter('resolved')}
          >
            Resolved
          </button>
        </div>

        <div className="pos-chat-actions">
          {offline ? <span className="pos-chat-offline">Offline — reconnecting…</span> : null}
          <button
            type="button"
            className={`pos-chat-busy${barBusy ? ' is-on' : ''}`}
            onClick={toggleBusy}
            disabled={offline}
          >
            {barBusy ? 'Bar is busy: ON' : 'Bar is busy: OFF'}
          </button>
        </div>
      </header>

      <div className="pos-chat-grid">
        <aside className="pos-chat-list" aria-label="Customer conversations">
          {loadingThreads && threads.length === 0 ? (
            <p className="pos-chat-empty">Loading messages…</p>
          ) : threads.length === 0 ? (
            <p className="pos-chat-empty">
              {filter === 'open' ? 'No open customer inquiries right now.' : 'No resolved conversations yet.'}
            </p>
          ) : (
            threads.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`pos-chat-thread${t.id === selectedId ? ' is-selected' : ''}${t.unread ? ' is-unread' : ''}`}
                onClick={() => setSelectedId(t.id)}
              >
                <div className="pos-chat-thread-top">
                  <strong>{t.customerName}</strong>
                  <span>{formatTime(t.lastMessageAt)}</span>
                </div>
                {t.activeOrder ? (
                  <span className="pos-chat-order-chip">
                    Order {t.activeOrder.label} · {STAGE_LABEL[t.activeOrder.prepStatus] ?? t.activeOrder.prepStatus}
                  </span>
                ) : null}
                <p className="pos-chat-preview">
                  {t.lastMessageRole === 'staff' ? 'You: ' : ''}
                  {t.lastMessageBody ?? 'No messages yet'}
                </p>
              </button>
            ))
          )}
        </aside>

        <div className="pos-chat-pane">
          {!selected ? (
            <p className="pos-chat-empty">Pick a customer conversation on the left to reply.</p>
          ) : (
            <>
              <div className="pos-chat-pane-head">
                <div>
                  <h2>{selected.customerName}</h2>
                  {selected.activeOrder ? (
                    <span className="pos-chat-order-chip">
                      Order {selected.activeOrder.label} · {STAGE_LABEL[selected.activeOrder.prepStatus] ?? selected.activeOrder.prepStatus}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="pos-chat-resolve"
                  onClick={() => toggleStatus(selected.id, selected.status === 'open' ? 'resolved' : 'open')}
                >
                  {selected.status === 'open' ? 'Mark resolved' : 'Reopen'}
                </button>
              </div>

              <div ref={listRef} className="pos-chat-messages">
                {loadingMsgs && messages.length === 0 ? (
                  <p className="pos-chat-empty">Loading conversation…</p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`pos-chat-msg ${m.senderRole === 'staff' ? 'is-staff' : 'is-customer'}`}
                    >
                      <div className="pos-chat-bubble">
                        <span className="pos-chat-who">{m.senderName}</span>
                        <p>{m.body}</p>
                        <time>{formatTime(m.createdAt)}</time>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pos-chat-quick">
                {BARISTA_QUICK_REPLIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending || offline}
                    onClick={() => sendBody(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                className="pos-chat-form"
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
                  disabled={sending || offline}
                  placeholder={`Reply as ${senderName}…`}
                />
                <button type="submit" disabled={sending || offline || !draft.trim()}>
                  {sending ? '…' : 'Send'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
