import { useEffect, useState } from 'react'
import { daysText, type Menu, packsText, stockText, toBuy, type StockEventKind, type StockItem, type StockStatus } from '@kennko/core'
import { randomUuid } from '@kennko/core/portable-crypto'
import { ApiError, api } from '../api.ts'
import { Modal } from '../components/Modal.tsx'

type Props = {
  menu: Menu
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
export function Stock({ menu, stock, note, reload, onChange }: Props) {
  const [asking, setAsking] = useState<{ item: StockItem; kind: 'bought' | 'count' } | null>(null)
  const [adding, setAdding] = useState(false)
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
          <small>{days ? `Lasts ${days}. ` : ''}{item.linked ? '' : 'Sales do not lower this. '}Tap to correct</small>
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
      <header className="page-head">
        <h1>Stock</h1>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Add item</button>
      </header>
      {note ? <p className="note-amber" role="status">{note} Showing the last list.</p> : null}
      {stock.length === 0 ? (
        <section className="card"><p>Nothing here yet. Tap Add item for each thing you restock, like milk or beans.</p></section>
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
      {adding ? <AddDialog menu={menu} reload={reload} onClose={() => setAdding(false)} onAdded={(item) => { onChange(item); setAdding(false) }} /> : null}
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

const UNITS = ['carton', 'bag', 'bottle', 'can', 'pack', 'box', 'pouch']

/** Something new to keep an eye on. Name, pack and how many is enough; choosing drinks lets sales lower it. */
function AddDialog({ menu, reload, onClose, onAdded }: { menu: Menu; reload: () => Promise<void>; onClose: () => void; onAdded: (item: StockItem) => void }) {
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('carton')
  const [packs, setPacks] = useState(1)
  const [itemIds, setItemIds] = useState<string[]>([])
  const [drinks, setDrinks] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const toggle = (ids: string[], on: boolean) => setItemIds((all) => [...all.filter((id) => !ids.includes(id)), ...(on ? ids : [])])
  const save = async () => {
    const perPack = Number(drinks)
    if (!name.trim()) return setError('Give it a name, like Milk.')
    if (itemIds.length > 0 && !(perPack >= 0.1 && perPack <= 10_000)) return setError(`Guess how many drinks one ${unit} makes. A rough number is fine.`)
    setBusy(true)
    setError('')
    try {
      // With no drinks chosen the number is not used; the owner sets it when linking drinks.
      onAdded(await api.stockAdd({ name: name.trim(), unit, packs, itemIds, drinksPerPack: itemIds.length > 0 ? perPack : 10 }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not save. Try again.')
      setBusy(false)
      void reload()
    }
  }

  return (
    <Modal
      title="Add item"
      onClose={() => { if (!busy) onClose() }}
      footer={(
        <>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button type="button" className="btn btn-primary btn-big btn-block" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Add to stock'}</button>
        </>
      )}
    >
      <div className="field">
        <h3><label htmlFor="stock-name">Name</label></h3>
        <input id="stock-name" className="input" maxLength={40} placeholder="Milk" value={name} onChange={(e) => { setName(e.target.value); setError('') }} />
      </div>
      <div className="field">
        <h3>Bought in</h3>
        <div className="stock-chips" role="group" aria-label="Bought in">
          {UNITS.map((u) => <button key={u} type="button" className="chip" aria-pressed={unit === u} onClick={() => setUnit(u)}>{u}</button>)}
        </div>
      </div>
      <div className="field">
        <h3>There now</h3>
        <Stepper packs={packs} unit={unit} min={0} busy={busy} onChange={setPacks} />
      </div>
      <div className="field">
        <h3>Drinks that use it (optional)</h3>
        <p className="muted">Choose them and sales will lower the count for you.</p>
        {menu.categories.filter((c) => c.items.length > 0).map((c) => {
          const ids = c.items.map((i) => i.id)
          const all = ids.every((id) => itemIds.includes(id))
          return (
            <div key={c.id} className="stock-drinks" role="group" aria-label={c.name}>
              <div className="stock-last"><span>{c.name}</span><button type="button" onClick={() => toggle(ids, !all)}>{all ? 'Clear' : 'Choose all'}</button></div>
              <div className="stock-chips">
                {c.items.map((i) => {
                  const on = itemIds.includes(i.id)
                  return <button key={i.id} type="button" className="chip" aria-pressed={on} onClick={() => toggle([i.id], !on)}>{i.name}</button>
                })}
              </div>
            </div>
          )
        })}
      </div>
      {itemIds.length > 0 ? (
        <div className="field">
          <h3><label htmlFor="stock-drinks">Drinks one {unit} makes, roughly</label></h3>
          <input id="stock-drinks" className="input" inputMode="decimal" placeholder="6" value={drinks} onChange={(e) => { setDrinks(e.target.value.replace(/[^\d.]/g, '')); setError('') }} />
        </div>
      ) : null}
    </Modal>
  )
}

function Stepper({ packs, unit, min, busy, onChange }: { packs: number; unit: string; min: number; busy: boolean; onChange: (packs: number) => void }) {
  // Whole packs, with halves only near the end, where half a carton matters.
  const down = packs <= 1 ? packs - 0.5 : Math.ceil(packs) - 1
  const up = packs < 1 ? packs + 0.5 : Math.floor(packs) + 1
  return (
    <div className="stock-stepper">
      <button type="button" className="btn btn-outline" aria-label="Fewer" disabled={busy || down < min} onClick={() => onChange(Math.max(min, down))}>−</button>
      <output aria-live="polite">{packsText(packs, unit)}</output>
      <button type="button" className="btn btn-outline" aria-label="More" disabled={busy || up > 1000} onClick={() => onChange(up)}>+</button>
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
  return (
    <Modal title={bought ? `Bought ${item.name}` : `${item.name} left`} onClose={onClose}>
      <p className="muted">{bought ? 'How many came in?' : 'Roughly how many are there now?'}</p>
      <Stepper packs={packs} unit={item.unit} min={bought ? 0.5 : 0} busy={busy} onChange={setPacks} />
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button type="button" className="btn btn-primary btn-big btn-block" disabled={busy} onClick={() => onSubmit(packs)}>
        {busy ? 'Saving…' : bought ? `Add ${packsText(packs, item.unit)}` : 'Save'}
      </button>
    </Modal>
  )
}
