'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { daysText, packsText, stockText, toBuy, type StockEventKind, type StockItem, type StockStatus } from '@kennko/core'
import { randomUuid } from '@kennko/core/portable-crypto'
import { tapStock, undoStock } from '@/app/admin/stock/actions'

const LABELS: Record<StockStatus, string> = { out: 'Out', low: 'Low', soon: 'Running low', ok: 'Enough' }

const shoppingList = (items: StockItem[]) => items.map((i) => `${i.name}: ${packsText(i.usualPacks, i.unit)}`).join('\n')

export function StockBoard({ stock, isOwner }: { stock: StockItem[]; isOwner: boolean }) {
  const [copied, setCopied] = useState<string | null>(null)
  const buy = toBuy(stock)
  const enough = stock.filter((i) => i.status === 'ok')

  async function copy() {
    try {
      await navigator.clipboard.writeText(shoppingList(buy))
      setCopied('Copied.')
    } catch {
      setCopied("Couldn't copy on this browser.")
    }
  }

  if (stock.length === 0) {
    return (
      <section className="section-card">
        <p className="stock-empty">
          {isOwner ? 'Nothing on the list yet. Add the first thing you restock below, like milk or beans.' : 'Nothing on the list yet. The owner adds what to track.'}
        </p>
      </section>
    )
  }

  return (
    <>
      <section className="section-card">
        <div className="stock-head">
          <h2>To buy</h2>
          {buy.length > 0 ? (
            <button type="button" className="btn btn-secondary" onClick={copy}>Copy list</button>
          ) : null}
        </div>
        {copied ? <p className="report-note" role="status">{copied}</p> : null}
        {buy.length === 0 ? <p className="stock-empty">Nothing right now.</p> : <ul className="stock-rows">{buy.map((i) => <Row key={i.id} item={i} />)}</ul>}
      </section>
      {enough.length > 0 ? (
        <section className="section-card stock-section">
          <h2>Enough for now</h2>
          <ul className="stock-rows">{enough.map((i) => <Row key={i.id} item={i} />)}</ul>
        </section>
      ) : null}
    </>
  )
}

/** After this long, the same tap is taken as a new one. */
const UNSURE_MS = 5 * 60_000

function Row({ item }: { item: StockItem }) {
  const [bought, setBought] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  // The same tap tried again after an error keeps its id, so it cannot count twice.
  const unsure = useRef<{ kind: StockEventKind; packs: number | null; eventId: string; at: number } | null>(null)
  const days = daysText(item.daysLeft, item.status)
  const lastEventId = item.lastTap?.eventId

  // A fresh list that shows the tap settles it: it did count.
  useEffect(() => {
    if (!lastEventId || unsure.current?.eventId !== lastEventId) return
    unsure.current = null
    setBought(null)
    setError(null)
  }, [lastEventId])

  function tap(kind: StockEventKind, packs: number | null) {
    const last = unsure.current
    const eventId = last && Date.now() - last.at < UNSURE_MS && last.kind === kind && last.packs === packs ? last.eventId : randomUuid()
    unsure.current = { kind, packs, eventId, at: Date.now() }
    setError(null)
    start(async () => {
      try {
        const res = await tapStock(item.id, eventId, kind, packs)
        if (!res.ok) {
          if (res.code === 'UNDONE') unsure.current = null
          return setError(res.message)
        }
        unsure.current = null
        setBought(null)
      } catch {
        setError("Couldn't reach the server. Try again.")
      }
    })
  }

  function undo(eventId: string) {
    unsure.current = null
    setError(null)
    start(async () => {
      try {
        const res = await undoStock(item.id, eventId)
        if (!res.ok) setError(res.message)
      } catch {
        setError("Couldn't reach the server. Try again.")
      }
    })
  }

  function saveBought(e: React.FormEvent) {
    e.preventDefault()
    const n = Number((bought ?? '').trim())
    if (!Number.isInteger(n * 2) || n <= 0 || n > 1000) return setError('Use a whole or half number, like 12.')
    tap('bought', n)
  }

  return (
    <li className="stock-row" aria-label={item.name}>
      <div className="stock-what">
        <strong>{item.name}</strong> <span className={`stock-pill stock-pill-${item.status}`}>{LABELS[item.status]}</span>
        <div className="stock-est">
          {stockText(item)}
          {days ? `, lasts ${days}` : ''}. Usually buy {packsText(item.usualPacks, item.unit)}.
          {item.linked ? null : ' Sales do not lower this until the owner chooses its drinks.'}
        </div>
      </div>
      {bought === null ? (
        <div className="stock-actions">
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setBought(String(item.usualPacks))}>Bought</button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => tap('low', null)}>Low</button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => tap('out', null)}>Out</button>
          {item.lastTap ? (
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => undo(item.lastTap!.eventId)}>
              Undo {item.lastTap.kind}
            </button>
          ) : null}
        </div>
      ) : (
        <form className="stock-actions" onSubmit={saveBought}>
          <input className="admin-input stock-count" aria-label={`How many bought (${item.unit})`} inputMode="decimal" value={bought} autoFocus onChange={(e) => setBought(e.target.value)} />
          <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Add'}</button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => setBought(null)}>Cancel</button>
        </form>
      )}
      {error ? <p className="admin-error stock-error" role="alert">{error}</p> : null}
    </li>
  )
}
