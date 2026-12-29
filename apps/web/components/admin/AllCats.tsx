import Link from 'next/link'
import { shownLook, type CustomerCat } from '@kennko/core'
import { catLabel, MESS_LABELS } from '@/app/account/cat'
import { CatCanvas } from '@/components/account/CatCanvas'

/** Every customer's cat with its owner and how clean it is. */
export function AllCats({ cats }: { cats: CustomerCat[] }) {
  if (cats.length === 0) return <p>No customer has a cat yet.</p>
  const counts = MESS_LABELS.map((label, mess) => ({ label, n: cats.filter((c) => c.mess === mess).length }))
  return (
    <>
      <p className="cats-note">{counts.filter((s) => s.n > 0).map((s) => `${s.n} ${s.label.toLowerCase()}`).join(', ')}</p>
      <ul className="cats-list">
        {cats.map((cat) => (
          <li key={cat.customerId} className="section-card cats-row">
            <div className="cosmetic-preview">
              {cat.look ? <CatCanvas look={shownLook(cat.look, cat.mess)} label={catLabel(cat.name, cat.look, {})} scale={3} still /> : null}
            </div>
            <div className="cats-who">
              <strong>{cat.name}</strong>
              <Link href={`/admin/customers/${cat.customerId}`}>{cat.displayName}</Link>
              <span className="report-note">{cat.publicCode}</span>
            </div>
            <div className="cats-state">
              {cat.inCafe ? <span className="report-pill is-clean">In the cafe</span> : null}
              <span className={cat.mess ? 'report-pill' : 'report-pill is-clean'}>{MESS_LABELS[cat.mess]}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
