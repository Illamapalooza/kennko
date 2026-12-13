'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { ChatMessage, CustomerChatSnapshot } from '@kennko/core'
import './barista-chat.css'

const OPEN_POLL_MS = 3_000
const CLOSED_POLL_MS = 20_000
const MAX_LEN = 500

function formatMsgTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  })
}

export function BaristaChatWidget({
  signedIn,
  place,
}: {
  signedIn: boolean
  place: 'cafe' | 'order'
}) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [snap, setSnap] = useState<CustomerChatSnapshot | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [needsSignIn, setNeedsSignIn] = useState(!signedIn)
  const listRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = useCallback(() => {
    const el = listRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [])

  const fetchChat = useCallback(async (markRead: boolean) => {
    if (!signedIn) return
    try {
      const res = await fetch('/api/chat', { cache: 'no-store' })
      if (res.status === 401) {
        setNeedsSignIn(true)
        return
      }
      if (!res.ok) return
      const data = (await res.json()) as CustomerChatSnapshot
      setNeedsSignIn(false)
      setSnap(data)
      setMessages(data.messages)
      if (markRead && data.hasUnread) {
        fetch('/api/chat/read', { method: 'POST' }).catch(() => {})
        setSnap((prev) => (prev ? { ...prev, hasUnread: false } : prev))
      }
    } catch {
      /* keep last state */
    } finally {
      setLoading(false)
    }
  }, [signedIn])

  // Initial load & polling (faster when open, slower when closed, paused when tab hidden).
  useEffect(() => {
    if (!signedIn) return
    if (open) {
      setLoading((prev) => (snap === null ? true : prev))
      fetchChat(true)
    } else {
      fetchChat(false)
    }

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      fetchChat(open)
    }, open ? OPEN_POLL_MS : CLOSED_POLL_MS)

    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, open, fetchChat])

  useEffect(() => {
    if (open) scrollToBottom()
  }, [open, messages.length, scrollToBottom])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setError('')
    try {
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        message?: ChatMessage
        error?: string
        code?: string
      }
      if (res.status === 401) {
        setNeedsSignIn(true)
        return
      }
      if (!res.ok || !data.message) {
        setError((data as { message?: string }).message || data.error || 'Could not send message.')
        return
      }
      setDraft('')
      setMessages((prev) => (prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]))
      setTimeout(scrollToBottom, 20)
    } catch {
      setError('Connection issue — please try again.')
    } finally {
      setSending(false)
    }
  }

  const nextPath = place === 'order' ? '/order' : '/cafe'
  const isClosed = snap !== null && !snap.openNow
  const isBusy = Boolean(snap?.barBusy && snap?.openNow)
  const hasUnread = Boolean(!open && snap?.hasUnread)

  return (
    <div className={`bchat-root is-${place}`}>
      {open ? (
        <section className="bchat-panel" role="dialog" aria-label="Chat with Kennko baristas">
          <header className="bchat-head">
            <div className="bchat-head-title">
              <span className={`bchat-dot${isClosed ? ' is-off' : isBusy ? ' is-busy' : ''}`} aria-hidden="true" />
              <div>
                <strong>Ask a Barista</strong>
                <p>
                  {needsSignIn
                    ? 'Private chat with our bar team'
                    : isClosed
                      ? 'Kennko is closed right now'
                      : isBusy
                        ? 'Bar is busy · 5–10 min replies'
                        : 'Live · Replies from the counter'}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="bchat-close"
              onClick={() => setOpen(false)}
              aria-label="Close barista chat"
            >
              ×
            </button>
          </header>

          {needsSignIn ? (
            <div className="bchat-signin">
              <p className="bchat-signin-title">Sign in to message our baristas</p>
              <p className="bchat-signin-copy">
                Private 1-on-1 chat straight to the counter — ask about drink availability, milk options, or your order status.
              </p>
              <Link href={`/account?next=${encodeURIComponent(nextPath)}`} className="bchat-signin-btn">
                Sign in to chat
              </Link>
            </div>
          ) : (
            <>
              {isBusy ? (
                <div className="bchat-banner is-busy" role="status">
                  Bar is busy making drinks — replies may take 5–10 mins.
                </div>
              ) : null}
              {isClosed ? (
                <div className="bchat-banner is-closed" role="status">
                  Kennko is closed right now. Chat reopens when we&rsquo;re back!
                </div>
              ) : null}

              <div ref={listRef} className="bchat-messages" aria-live="polite">
                {loading && messages.length === 0 ? (
                  <p className="bchat-empty">Loading chat…</p>
                ) : messages.length === 0 ? (
                  <p className="bchat-empty">
                    Need oat milk info, ice tweaks, or an order update? Send a private message straight to our baristas on shift.
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`bchat-msg ${m.senderRole === 'customer' ? 'is-me' : 'is-staff'}`}
                    >
                      <div className="bchat-bubble">
                        {m.senderRole === 'staff' ? (
                          <span className="bchat-sender">{m.senderName}</span>
                        ) : null}
                        <p>{m.body}</p>
                        <time>{formatMsgTime(m.createdAt)}</time>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {error ? (
                <p className="bchat-error" role="alert">
                  {error}
                </p>
              ) : null}

              <form className="bchat-form" onSubmit={send}>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={MAX_LEN}
                  disabled={sending || isClosed}
                  placeholder={isClosed ? 'Shop is closed' : 'Ask our baristas…'}
                  aria-label="Message to Kennko baristas"
                />
                <button type="submit" disabled={sending || isClosed || !draft.trim()}>
                  {sending ? '…' : 'Send'}
                </button>
              </form>
            </>
          )}
        </section>
      ) : null}

      <button
        type="button"
        className={`bchat-fab${open ? ' is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? 'Close barista chat' : 'Ask a barista'}
      >
        <span className="bchat-fab-icon" aria-hidden="true">☕</span>
        <span>{open ? 'Close chat' : 'Ask Barista'}</span>
        {hasUnread ? <span className="bchat-unread-dot" aria-label="Unread reply" /> : null}
      </button>
    </div>
  )
}
