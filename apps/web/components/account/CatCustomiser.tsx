'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { checkCatName, COSMETIC_SLOTS, shownLook, type CatLook, type CosmeticSlot, type CosmeticView, type MeView } from '@kennko/core'
import { buyCosmetic, saveCat } from '@/app/account/cat-actions'
import { catLabel, draftLook, messNote, shopRows, SLOT_LABELS } from '@/app/account/cat'
import { CatCanvas } from './CatCanvas'

type Customer = NonNullable<MeView['customer']>

/** The mess this phone last showed, so a cat that comes back clean is seen having its bath. */
const SEEN_MESS = 'kennko.cat-mess'

export function CatCustomiser({ cat, owned, points, catalogue }: {
  cat: Customer['cat']
  owned: string[]
  points: number
  catalogue: CosmeticView[]
}) {
  const [name, setName] = useState(cat.name)
  const [look, setLook] = useState<CatLook>(cat.look)
  const [showOnWall, setShowOnWall] = useState(cat.showOnWall)
  const [slot, setSlot] = useState<CosmeticSlot>('coat')
  const [previewItem, setPreviewItem] = useState<{ slot: CosmeticSlot; key: string; name: string } | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const [bathFrom, setBathFrom] = useState(0)
  const mess = cat.mess ?? 0

  useEffect(() => {
    try {
      const was = Number(localStorage.getItem(SEEN_MESS))
      localStorage.setItem(SEEN_MESS, String(mess))
      if (mess === 0 && [1, 2, 3].includes(was)) setBathFrom(was)
    } catch {
      // No storage (a private window): the cat is simply clean, without the bath.
    }
  }, [mess])

  const rows = useMemo(() => shopRows(catalogue, owned, points), [catalogue, owned, points])
  const names = useMemo(() => Object.fromEntries(catalogue.map((c) => [c.key, c.name])), [catalogue])
  const items = rows.find((r) => r.slot === slot)!.items
  const nameCheck = checkCatName(name)
  const dirty = name !== cat.name || showOnWall !== cat.showOnWall || JSON.stringify(look) !== JSON.stringify(cat.look)
  const displayedLook = previewItem ? draftLook(look, previewItem.slot, previewItem.key) : look

  function save() {
    const f = new FormData()
    f.set('name', name)
    for (const s of COSMETIC_SLOTS) f.set(s, look[s] ?? '')
    if (showOnWall) f.set('showOnWall', 'on')
    setMessage(null)
    start(async () => {
      const r = await saveCat(f)
      setMessage({ ok: r.ok, text: r.ok ? 'Saved.' : r.message })
    })
  }

  function buy(id: string) {
    setMessage(null)
    start(async () => {
      const r = await buyCosmetic(id)
      setConfirming(null)
      if (r.ok) setPreviewItem(null)
      setMessage({ ok: r.ok, text: r.ok ? 'It is yours. Tap it to try it on.' : r.message })
    })
  }

  function togglePreview(itemSlot: CosmeticSlot, key: string, itemName: string) {
    setPreviewItem((cur) => (cur && cur.slot === itemSlot && cur.key === key ? null : { slot: itemSlot, key, name: itemName }))
  }

  return (
    <section className="panel account-card cat-panel" aria-labelledby="cat-h">
      <h2 className="panel-title" id="cat-h">Your cat</h2>

      {cat.hiddenByAdmin ? (
        <p className="account-note" role="status">Kennko has paused your cat on the wall for now.</p>
      ) : cat.visitEndsAt ? (
        <p className="account-note" role="status">
          Your cat is at Kennko. It stays until you take it out.
        </p>
      ) : null}

      <div className="cat-stage">
        <CatCanvas look={shownLook(displayedLook, mess)} bathFrom={bathFrom} label={catLabel(nameCheck.ok ? nameCheck.name : cat.name, displayedLook, names)} />
      </div>
      {mess ? (
        <div className="account-note">
          <p>{messNote(cat.name, mess, cat.playToClean)}</p>
          <p className="account-guest">
            {cat.playToClean ? <Link href="/play">Play in the Arcade</Link> : 'Each order gets them one step cleaner. At the counter, show your Kennko card so it counts.'}
          </p>
        </div>
      ) : bathFrom ? (
        <p className="account-note" role="status">All clean. Thanks for taking care of {cat.name}!</p>
      ) : null}
      {previewItem ? (
        <div className="cat-preview-bar" role="status">
          <span>Previewing <strong>{previewItem.name}</strong></span>
          <button type="button" className="quiet-btn cat-preview-clear" onClick={() => setPreviewItem(null)}>
            Clear preview
          </button>
        </div>
      ) : null}
      <p className="cat-points">Arcade points: <strong>{points}</strong></p>
      <p className="account-guest" style={{ marginTop: -6 }}>Earned in the Arcade. Outfits use arcade points only.</p>

      <div className="cat-field">
        <label htmlFor="cat-name">Cat name</label>
        <input
          id="cat-name"
          type="text"
          value={name}
          maxLength={16}
          aria-invalid={!nameCheck.ok}
          aria-describedby="cat-name-hint"
          onChange={(e) => setName(e.target.value)}
        />
        <p id="cat-name-hint" className={nameCheck.ok ? 'account-guest' : 'cat-bad'}>
          {nameCheck.ok ? 'Looks good.' : nameCheck.message}
        </p>
      </div>

      <div className="cat-tabs" role="tablist" aria-label="Cat slots">
        {COSMETIC_SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            id={`cat-tab-${s}`}
            aria-selected={slot === s}
            aria-controls="cat-items"
            className="cat-tab"
            onClick={() => { setSlot(s); setConfirming(null) }}
          >
            {SLOT_LABELS[s]}
          </button>
        ))}
      </div>

      <div id="cat-items" role="tabpanel" aria-labelledby={`cat-tab-${slot}`} className="cat-grid">
        {slot !== 'coat' ? (
          <button
            type="button"
            className="cat-item"
            aria-pressed={!look[slot] && (!previewItem || previewItem.slot !== slot)}
            onClick={() => {
              if (previewItem?.slot === slot) setPreviewItem(null)
              setLook(draftLook(look, slot, null))
            }}
          >
            <span className="cat-item-name">None</span>
          </button>
        ) : null}
        {items.map((it) => {
          const thumbLook = draftLook(slot === 'coat' ? { coat: it.key } : { coat: look.coat }, slot, it.key)
          const isPreviewing = previewItem?.slot === slot && previewItem?.key === it.key
          return (
          <div key={it.key} className="cat-cell">
            {it.state === 'equippable' ? (
              <button
                type="button"
                className="cat-item"
                aria-pressed={look[slot] === it.key && !isPreviewing}
                onClick={() => {
                  if (previewItem?.slot === slot) setPreviewItem(null)
                  setLook(draftLook(look, slot, it.key))
                }}
              >
                <span className="cat-thumb" aria-hidden="true">
                  <CatCanvas look={thumbLook} label="" scale={3} />
                </span>
                <span className="cat-item-name">{it.name}</span>
              </button>
            ) : confirming === it.id ? (
              <div className="cat-item cat-confirm">
                <span className="cat-thumb" aria-hidden="true">
                  <CatCanvas look={thumbLook} label="" scale={3} />
                </span>
                <span className="cat-item-name">{it.name}</span>
                <span className="cat-confirm-q">Spend {it.price} points?</span>
                <span className="cat-confirm-row">
                  <button type="button" className="sheet-add" disabled={pending} onClick={() => buy(it.id)}>Yes, buy</button>
                  <button type="button" className="quiet-btn" onClick={() => setConfirming(null)}>Cancel</button>
                </span>
              </div>
            ) : (
              <div className={`cat-item cat-shop${isPreviewing ? ' is-previewing' : ''}`}>
                <span className="cat-thumb" aria-hidden="true">
                  <CatCanvas look={thumbLook} label="" scale={3} />
                </span>
                <span className="cat-item-name">{it.name}</span>
                <span className="price-chip">{it.price} points</span>
                <div className="cat-shop-actions">
                  <button
                    type="button"
                    className="quiet-btn cat-preview-btn"
                    aria-pressed={isPreviewing}
                    onClick={() => togglePreview(slot, it.key, it.name)}
                  >
                    {isPreviewing ? 'Previewing' : 'Preview'}
                  </button>
                  {it.state === 'buy' ? (
                    <button
                      type="button"
                      className="quiet-btn"
                      onClick={() => {
                        setPreviewItem({ slot, key: it.key, name: it.name })
                        setConfirming(it.id)
                      }}
                    >
                      Buy
                    </button>
                  ) : null}
                </div>
                {it.state === 'short' ? (
                  <span className="cat-short">{it.shortBy}</span>
                ) : null}
              </div>
            )}
          </div>
          )
        })}
      </div>

      <label className="check-row cat-switch">
        <input type="checkbox" role="switch" checked={showOnWall} onChange={(e) => setShowOnWall(e.target.checked)} />
        <span>Show me on the wall</span>
      </label>

      <button type="button" className="sheet-add cat-save" disabled={pending || !nameCheck.ok || !dirty} onClick={save}>
        {pending ? 'Saving…' : 'Save my cat'}
      </button>
      {message ? (
        <p className={message.ok ? 'account-note' : 'order-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>
      ) : null}
    </section>
  )
}
