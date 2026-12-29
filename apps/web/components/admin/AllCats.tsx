'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { shownLook, type CustomerCat } from '@kennko/core'
import { catLabel, MESS_LABELS } from '@/app/account/cat'
import { CatCanvas } from '@/components/account/CatCanvas'

/** Lower case without spaces or dashes, so a card code is found however it is typed. */
const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, '')

/** Cats whose name, owner, card code or state contains what was typed. */
export function findCats(cats: CustomerCat[], query: string): CustomerCat[] {
  const wanted = plain(query)
  if (!wanted) return cats
  return cats.filter((c) => [c.name, c.displayName, c.publicCode, MESS_LABELS[c.mess]].some((text) => plain(text).includes(wanted)))
}

/** A searchable catalogue of every customer's cat, with its owner and how clean it is. */
export function AllCats({ cats }: { cats: CustomerCat[] }) {
  const [query, setQuery] = useState('')
  const shown = useMemo(() => findCats(cats, query), [cats, query])
  if (cats.length === 0) return <p>No customer has a cat yet.</p>
  const counts = MESS_LABELS.map((label, mess) => ({ label, n: shown.filter((c) => c.mess === mess).length }))
  return (
    <>
      <div className="menu-toolbar cats-search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by cat, owner, card code or state"
          aria-label="Search cats"
        />
      </div>
      <p className="cats-note" role="status">
        {shown.length === 0
          ? `No cat matches “${query.trim()}”.`
          : counts.filter((s) => s.n > 0).map((s) => `${s.n} ${s.label.toLowerCase()}`).join(', ')}
      </p>
      <ul className="cats-grid">
        {shown.map((cat) => (
          <li key={cat.customerId} className="section-card cats-card">
            <div className="cats-photo">
              {cat.look ? <CatCanvas look={shownLook(cat.look, cat.mess)} label={catLabel(cat.name, cat.look, {})} scale={4} still /> : null}
            </div>
            <div className="cats-who">
              <strong>{cat.name}</strong>
              <Link href={`/admin/customers/${cat.customerId}`}>{cat.displayName}</Link>
              <span className="report-note">{cat.publicCode}</span>
            </div>
            <div className="cats-state">
              <span className={cat.mess ? 'report-pill' : 'report-pill is-clean'}>{MESS_LABELS[cat.mess]}</span>
              {cat.inCafe ? <span className="report-pill is-clean">In the cafe</span> : null}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
