'use client'

import { useState, useTransition } from 'react'
import type { StockSetup as Setup, StockSetupItem } from '@kennko/core'
import { removeIngredient, saveIngredient } from '@/app/admin/stock/actions'
import type { StockFormFields } from '@/app/admin/stock/form'

const EMPTY: StockFormFields = {
  name: '', unit: '', drinksPerPack: '', usualPacks: '', lowPacks: '1', onHandPacks: '', itemIds: [], useOptionIds: [], skipOptionIds: [],
}
const fieldsOf = (i: StockSetupItem): StockFormFields => ({
  name: i.name,
  unit: i.unit,
  drinksPerPack: String(i.drinksPerPack),
  drinksPerPackWas: String(i.drinksPerPack),
  usualPacks: String(i.usualPacks),
  lowPacks: String(i.lowPacks),
  onHandPacks: '',
  itemIds: i.itemIds,
  useOptionIds: i.useOptionIds,
  skipOptionIds: i.skipOptionIds,
})

/** Rows grouped by a heading, in the order they come. */
function grouped<T>(rows: T[], heading: (row: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>()
  for (const row of rows) out.set(heading(row), [...(out.get(heading(row)) ?? []), row])
  return [...out]
}

/** The owner's list of what is tracked, and what each thing goes into. */
export function StockSetup({ setup }: { setup: Setup }) {
  // null: closed. 'new' or an ingredient id: the form that is open.
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section className="section-card stock-section">
      <div className="stock-head">
        <h2>What we track</h2>
        {open !== 'new' ? <button type="button" className="btn btn-primary" onClick={() => setOpen('new')}>Add ingredient</button> : null}
      </div>
      {open === 'new' ? <IngredientForm setup={setup} item={null} onClose={() => setOpen(null)} /> : null}
      <ul className="stock-rows">
        {setup.ingredients.map((i) =>
          open === i.id ? (
            <li key={i.id}><IngredientForm setup={setup} item={i} onClose={() => setOpen(null)} /></li>
          ) : (
            <li key={i.id} className="stock-row">
              <div className="stock-what">
                <strong>{i.name}</strong>
                <div className="stock-est">One {i.unit} makes about {i.drinksPerPack} drinks</div>
              </div>
              <div className="stock-actions">
                <button type="button" className="btn btn-secondary" aria-label={`Edit ${i.name}`} onClick={() => setOpen(i.id)}>Edit</button>
              </div>
            </li>
          ),
        )}
      </ul>
    </section>
  )
}

function IngredientForm({ setup, item, onClose }: { setup: Setup; item: StockSetupItem | null; onClose: () => void }) {
  const [form, setForm] = useState<StockFormFields>(() => (item ? fieldsOf(item) : EMPTY))
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [pending, start] = useTransition()
  const unit = form.unit.trim().toLowerCase() || 'pack'

  const text = (key: 'name' | 'unit' | 'drinksPerPack' | 'usualPacks' | 'lowPacks' | 'onHandPacks') => ({
    className: 'admin-input',
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  })
  const without = (list: string[], ids: string[]) => list.filter((id) => !ids.includes(id))

  function toggleItems(ids: string[], on: boolean) {
    setForm((f) => ({ ...f, itemIds: on ? [...without(f.itemIds, ids), ...ids] : without(f.itemIds, ids) }))
  }
  // An add-on either uses it or replaces it, so choosing one side clears the other.
  function toggleOption(side: 'useOptionIds' | 'skipOptionIds', id: string) {
    const other = side === 'useOptionIds' ? 'skipOptionIds' : 'useOptionIds'
    setForm((f) => ({ ...f, [side]: f[side].includes(id) ? without(f[side], [id]) : [...f[side], id], [other]: without(f[other], [id]) }))
  }

  function run(work: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    setError(null)
    start(async () => {
      try {
        const res = await work()
        if (res.ok) onClose()
        else setError(res.message)
      } catch {
        setError("Couldn't reach the server. Try again.")
      }
    })
  }

  const chip = (key: string, label: string, on: boolean, toggle: () => void) => (
    <button key={key} type="button" className="stock-chip" aria-pressed={on} onClick={toggle}>{label}</button>
  )
  const optionChips = (side: 'useOptionIds' | 'skipOptionIds') =>
    grouped(setup.options, (o) => o.group).map(([group, options]) => (
      <div key={group} role="group" aria-label={group}>
        <h4>{group}</h4>
        <div className="stock-chips">{options.map((o) => chip(o.id, o.name, form[side].includes(o.id), () => toggleOption(side, o.id)))}</div>
      </div>
    ))

  return (
    <form
      className="stock-form"
      aria-label={item ? `Edit ${item.name}` : 'Add ingredient'}
      onSubmit={(e) => {
        e.preventDefault()
        run(() => saveIngredient(item?.id ?? null, form))
      }}
    >
      <div className="stock-fields">
        <label><span>Name</span><input {...text('name')} placeholder="Milk" /></label>
        <label><span>Bought in</span><input {...text('unit')} placeholder="carton" /></label>
        <label><span>Drinks one {unit} makes</span><input {...text('drinksPerPack')} inputMode="decimal" placeholder="6" /></label>
        <label><span>Usually buy</span><input {...text('usualPacks')} inputMode="decimal" placeholder="12" /></label>
        <label><span>Low means</span><input {...text('lowPacks')} inputMode="decimal" placeholder="1" /></label>
        <label>
          <span>{item ? 'There now (blank keeps the estimate)' : 'There now'}</span>
          <input {...text('onHandPacks')} inputMode="decimal" placeholder={item ? '' : '3'} />
        </label>
      </div>
      <p className="report-note">Count a medium as one drink. A rough guess is fine: it corrects itself as staff tap Low and Out.</p>

      <fieldset>
        <legend>Drinks that use it</legend>
        {grouped(setup.items, (i) => i.category).map(([category, items]) => {
          const ids = items.map((i) => i.id)
          const all = ids.every((id) => form.itemIds.includes(id))
          return (
            <div key={category} role="group" aria-label={category}>
              <h4>
                {category}
                <button type="button" className="stock-all" onClick={() => toggleItems(ids, !all)}>{all ? 'Clear' : 'Choose all'}</button>
              </h4>
              <div className="stock-chips">
                {items.map((i) => chip(i.id, i.name, form.itemIds.includes(i.id), () => toggleItems([i.id], !form.itemIds.includes(i.id))))}
              </div>
            </div>
          )
        })}
      </fieldset>

      <fieldset>
        <legend>Add-ons that use it</legend>
        {optionChips('useOptionIds')}
      </fieldset>

      <fieldset>
        <legend>Add-ons that replace it</legend>
        <p className="report-note">For milk, choose oat and soy: those drinks then use no milk.</p>
        {optionChips('skipOptionIds')}
      </fieldset>

      {error ? <p className="admin-error" role="alert">{error}</p> : null}
      <div className="stock-actions">
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn btn-secondary" disabled={pending} onClick={onClose}>Cancel</button>
        {item && !removing ? <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => setRemoving(true)}>Stop tracking</button> : null}
        {item && removing ? (
          <button type="button" className="btn btn-secondary stock-remove" disabled={pending} onClick={() => run(() => removeIngredient(item.id))}>
            Yes, stop tracking {item.name}
          </button>
        ) : null}
      </div>
    </form>
  )
}
