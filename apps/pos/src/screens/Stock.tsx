import { useEffect, useState } from 'react'
import { daysText, packsText, stockText, toBuy, type StockEventKind, type StockItem, type StockStatus } from '@kennko/core'
import { randomUuid } from '@kennko/core/portable-crypto'
import { ApiError, api } from '../api.ts'
import { Modal } from '../components/Modal.tsx'

type Props = {
  stock: StockItem[] | null
  /** Why the list could not be refreshed, if it could not. */
  note: string | null
  reload: () => Promise<void>
  onChange: (item: StockItem) => void
}

type Tap = { id: string; kind: StockEventKind; packs: number | null }

const PILLS: Record<StockStatus, { text: string; className: string }> = {
  out: { text: 'Out', className: 'pill pill-voided' },
  low: { text: 'Low', className: 'pill pill-amber' },
  soon: { text: 'Running low', className: 'pill pill-amber' },
  ok: { text: 'Enough', className: 'pill pill-open' },
}

const tapText = (i: StockItem): string => {
  const tap = i.lastTap!
  const who = tap.byName ? ` by ${tap.byName.trim().split(/\s+/)[0]}` : ''
  if (tap.kind === 'bought') return `Bought ${packsText(tap.packs ?? 0, i.unit)}${who}`
  if (tap.kind === 'count') return `Counted ${packsText(tap.packs ?? 0, i.unit)}${who}`
  return `Marked ${tap.kind}${who}`
}

// Per ingredient, a tap whose answer was lost: it may have counted, so trying it again soon must send the same id.
// Outside the screen, so leaving the tab and coming back does not forget it.
const unsure = new Map<string, Tap & { eventId: string; at: number }>()
/** After this long, the same tap is taken as a new one. */
const UNSURE_MS = 5 * 60_000

/**
 * What to buy, and one tap to say something was bought, is low or is out. Nobody counts: sales lower the estimate and
 * the taps correct it. Selling is never blocked from here.
 */
export function Stock({ stock, note, reload, onChange }: Props) {
  const [asking, setAsking] = useState<{ item: StockItem; kind: 'bought' | 'count' } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ id: string; text: string } | null>(null)

  useEffect(() => { reload() }, [reload])

  // A fresh list that shows the tap settles it: it did count.
  useEffect(() => {
    for (const item of stock ?? []) {
      const last = unsure.get(item.id)
      if (!last || item.lastTap?.eventId !== last.eventId) continue
      unsure.delete(item.id)
      setAsking((a) => (a?.item.id === item.id ? null : a))
      setError((e) => (e?.id === item.id ? null : e))
    }
  }, [stock])

  const run = async (id: string, work: () => Promise<StockItem>) => {
    setBusy(id)
    setError(null)
    try {
      onChange(await work())
      return true
    } catch (err) {
      setError({ id, text: err instanceof Error ? err.message : 'That did not work.' })
      // A clear no is over; only a missing answer is worth sending again as the same tap.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) unsure.delete(id)
      else void reload()
      return false
    } finally {
      setBusy(null)
    }
  }

  const tap = async (t: Tap) => {
    const last = unsure.get(t.id)
    const again = last && Date.now() - last.at < UNSURE_MS && last.kind === t.kind && last.packs === t.packs
    const eventId = again ? last.eventId : randomUuid()
    unsure.set(t.id, { ...t, eventId, at: Date.now() })
    if (await run(t.id, () => api.stockTap(t.id, eventId, t.kind, t.packs))) {
      unsure.delete(t.id)
      setAsking(null)
    }
  }

  if (stock === null) {
    return (
      <div className="page">
        <header className="page-head"><h1>Stock</h1></header>
        {note ? <p className="note-amber" role="status">{note}</p> : <p className="muted">Loading stock…</p>}
        {note ? <div><button type="button" className="btn btn-outline" onClick={() => reload()}>Try again</button></div> : null}
      </div>
    )
  }

  const buy = toBuy(stock)
  const enough = stock.filter((i) => i.status === 'ok')

  const tile = (item: StockItem) => {
    const days = daysText(item.daysLeft, item.status)
    const pill = PILLS[item.status]
    const waiting = busy === item.id
    return (
      <li key={item.id} className={`card stock-tile stock-${item.status}`} aria-label={item.name}>
        <div className="stock-top">
          <h3>{item.name}</h3>
          <span className={pill.className}>{pill.text}</span>
        </div>
        <button type="button" className="stock-left" disabled={waiting} onClick={() => { setError(null); setAsking({ item, kind: 'count' }) }}>
          <b>{stockText(item)}</b>
          <small>{days ? `Lasts ${days}. ` : ''}Tap to correct</small>
        </button>
        <div className="stock-taps">
          <button type="button" className="btn btn-primary" disabled={waiting} onClick={() => { setError(null); setAsking({ item, kind: 'bought' }) }}>Bought</button>
          <button type="button" className="btn btn-amber" disabled={waiting} onClick={() => tap({ id: item.id, kind: 'low', packs: null })}>Low</button>
          <button type="button" className="btn btn-ghost-danger" disabled={waiting} onClick={() => tap({ id: item.id, kind: 'out', packs: null })}>Out</button>
        </div>
        {error?.id === item.id && !asking ? <p className="error" role="alert">{error.text}</p> : null}
        {item.lastTap ? (
          <p className="stock-last">
            <span>{tapText(item)}</span>
            <button type="button" className="link" disabled={waiting} onClick={() => { unsure.delete(item.id); void run(item.id, () => api.stockUndo(item.id, item.lastTap!.eventId)) }}>Undo</button>
          </p>
        ) : null}
      </li>
    )
  }

  return (
    <div className="page">
      <header className="page-head"><h1>Stock</h1></header>
      {note ? <p className="note-amber" role="status">{note} Showing the last list.</p> : null}
      {stock.length === 0 ? (
        <section className="card"><p>Nothing to track yet. The owner adds milk, beans and the rest on the website, in Admin under Stock.</p></section>
      ) : null}
      {buy.length > 0 ? (
        <section className="stock-group">
          <h2>To buy</h2>
          <ul className="stock-grid">{buy.map(tile)}</ul>
        </section>
      ) : null}
      {enough.length > 0 ? (
        <section className="stock-group">
          <h2>{buy.length > 0 ? 'Enough for now' : 'Enough of everything'}</h2>
          <ul className="stock-grid">{enough.map(tile)}</ul>
        </section>
      ) : null}
      {asking ? (
        <PacksDialog
          key={`${asking.item.id}:${asking.kind}`}
          item={asking.item}
          kind={asking.kind}
          busy={busy !== null}
          error={error?.id === asking.item.id ? error.text : ''}
          onClose={() => setAsking(null)}
          onSubmit={(packs) => tap({ id: asking.item.id, kind: asking.kind, packs })}
        />
      ) : null}
    </div>
  )
}

function PacksDialog({ item, kind, busy, error, onClose, onSubmit }: {
  item: StockItem
  kind: 'bought' | 'count'
  busy: boolean
  error: string
  onClose: () => void
  onSubmit: (packs: number) => void
}) {
  const bought = kind === 'bought'
  const [packs, setPacks] = useState(() => (bought ? item.usualPacks : Math.max(0, Math.round(item.packs * 2) / 2)))
  const min = bought ? 0.5 : 0
  // Whole packs, with halves only near the end, where half a carton matters.
  const down = packs <= 1 ? packs - 0.5 : Math.ceil(packs) - 1
  const up = packs < 1 ? packs + 0.5 : Math.floor(packs) + 1
  return (
    <Modal title={bought ? `Bought ${item.name}` : `${item.name} left`} onClose={onClose}>
      <p className="muted">{bought ? 'How many came in?' : 'Roughly how many are there now?'}</p>
      <div className="stock-stepper">
        <button type="button" className="btn btn-outline" aria-label="Fewer" disabled={busy || down < min} onClick={() => setPacks(Math.max(min, down))}>−</button>
        <output aria-live="polite">{packsText(packs, item.unit)}</output>
        <button type="button" className="btn btn-outline" aria-label="More" disabled={busy || up > 1000} onClick={() => setPacks(up)}>+</button>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button type="button" className="btn btn-primary btn-big btn-block" disabled={busy} onClick={() => onSubmit(packs)}>
        {busy ? 'Saving…' : bought ? `Add ${packsText(packs, item.unit)}` : 'Save'}
      </button>
    </Modal>
  )
}
