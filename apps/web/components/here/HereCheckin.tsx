'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import type { CatLook } from '@kennko/core'
import { checkIn, leaveWall } from '@/app/here/actions'
import { checkinMessage, type CheckinResult } from '@/app/here/here'
import { catLabel } from '@/app/account/cat'
import { CatCanvas } from '@/components/account/CatCanvas'

/** The cat and one button. The visit starts only when the customer taps it, never on page load. */
export function HereCheckin({
  code,
  name,
  look,
  hidden = false,
  initialEndsAt = null,
}: {
  code: string
  name: string
  look: CatLook
  hidden?: boolean
  initialEndsAt?: string | null
}) {
  const [result, setResult] = useState<CheckinResult | null>(null)
  const [activeEndsAt, setActiveEndsAt] = useState<string | null>(initialEndsAt)
  const [leaveNotice, setLeaveNotice] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const message = result ? checkinMessage(result, name, code, hidden) : null
  const done = result?.status === 'ok'
  const isOnWall = done || (activeEndsAt !== null && Date.parse(activeEndsAt) > Date.now())

  return (
    <>
      <div className="cat-stage here-stage">
        <CatCanvas look={look} label={catLabel(name, look, {})} scale={10} />
      </div>
      {!done ? (
        <button
          type="button"
          className="btn btn-primary here-go"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setResult(null)
              setLeaveNotice(null)
              const res = await checkIn(code)
              setResult(res)
              if (res.status === 'ok') setActiveEndsAt(res.endsAt)
            })
          }
        >
          {pending ? 'Walking in…' : 'Walk my cat in'}
        </button>
      ) : null}
      {message ? (
        <div className={message.tone === 'good' ? 'account-note here-msg' : 'order-error here-msg'} role={message.tone === 'good' ? 'status' : 'alert'}>
          <p className="here-title">{message.title}</p>
          {message.detail ? <p>{message.detail}</p> : null}
          {message.link ? <p><Link href={message.link.href}>{message.link.label}</Link></p> : null}
        </div>
      ) : null}
      {leaveNotice ? (
        <div className="account-note here-msg" role="status">
          <p className="here-title">{leaveNotice}</p>
        </div>
      ) : null}
      {isOnWall && !hidden ? (
        <Link className="btn btn-primary here-go" href="/play">
          Open the Arcade
        </Link>
      ) : null}
      {isOnWall ? (
        <button
          type="button"
          className="btn btn-secondary here-go"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setLeaveNotice(null)
              const res = await leaveWall()
              if (!res.ok) {
                setLeaveNotice(res.message)
                return
              }
              setResult(null)
              setActiveEndsAt(null)
              setLeaveNotice(`${name} has walked off the Kennko wall.`)
            })
          }
          style={{ background: '#ffffff', color: '#b3261e', border: '1.5px solid #fca5a5' }}
        >
          {pending ? 'Removing…' : `Remove ${name} from wall`}
        </button>
      ) : null}
    </>
  )
}
