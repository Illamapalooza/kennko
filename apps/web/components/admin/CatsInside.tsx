'use client'

import { useState, useTransition } from 'react'
import { shownLook, type CatLook, type CatMess } from '@kennko/core'
import { cleanCat, takeAllCatsOut, takeCatOut } from '@/app/admin/cats/actions'
import { catLabel } from '@/app/account/cat'
import { CatCanvas } from '@/components/account/CatCanvas'

export type CatInside = { key: string; name: string; look: CatLook | null; since: string; onWall: boolean; mess?: CatMess }

const STAGE = ['', 'Scruffy', 'Dirty', 'Very messy'] as const

/** The cats in the cafe now, each with a button to take it out, and one for all of them at closing time. */
export function CatsInside({ cats }: { cats: CatInside[] }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  const run = (what: string, job: () => ReturnType<typeof takeCatOut>, done: (removed: number) => string) =>
    start(async () => {
      setBusy(what)
      setMessage(null)
      const r = await job()
      setMessage(r.ok ? { ok: true, text: done(r.removed) } : { ok: false, text: r.message })
      setBusy(null)
      setAsking(false)
    })

  return (
    <>
      {message ? (
        <p className={message.ok ? 'cats-note' : 'admin-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>
      ) : null}
      {cats.length === 0 ? (
        <p>No cats are in right now.</p>
      ) : (
        <>
          <ul className="cats-list">
            {cats.map((cat) => (
              <li key={cat.key} className="section-card cats-row">
                <div className="cosmetic-preview">
                  {cat.look ? <CatCanvas look={shownLook(cat.look, cat.mess)} label={catLabel(cat.name, cat.look, {})} scale={3} /> : null}
                </div>
                <div className="cats-who">
                  <strong>{cat.name}</strong>
                  <span className="report-note">Came in {cat.since}</span>
                  {cat.onWall ? null : <span className="report-pill">Not shown on the wall</span>}
                  {cat.mess ? <span className="report-pill">{STAGE[cat.mess]}</span> : null}
                </div>
                <div className="cats-do">
                  {cat.mess ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={pending}
                      aria-label={`Clean ${cat.name}`}
                      onClick={() => run(`clean ${cat.key}`, () => cleanCat(cat.key), () => `${cat.name} is clean.`)}
                    >
                      {busy === `clean ${cat.key}` ? 'Cleaning…' : 'Clean this cat'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={pending}
                    aria-label={`Take ${cat.name} out`}
                    onClick={() => run(cat.key, () => takeCatOut(cat.key), () => `${cat.name} went home.`)}
                  >
                    {busy === cat.key ? 'Taking out…' : 'Take out'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {asking ? (
            <div className="section-card cats-ask" role="group" aria-label="Take all cats out">
              <p><strong>Take every cat out?</strong> Customers can scan the wall to come back in.</p>
              <div className="attention-actions">
                <button type="button" className="btn btn-primary" disabled={pending}
                  onClick={() => run('all', takeAllCatsOut, (n) => (n === 1 ? '1 cat went home.' : `${n} cats went home.`))}>
                  {busy === 'all' ? 'Taking them out…' : 'Take all out'}
                </button>
                <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => setAsking(false)}>Keep them</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => { setMessage(null); setAsking(true) }}>
              Take all cats out
            </button>
          )}
        </>
      )}
    </>
  )
}
