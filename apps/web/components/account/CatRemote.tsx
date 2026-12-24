'use client'

import { useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import type { CatAction } from '@kennko/cats/pixel'
import { getBrowserClient } from '@/lib/supabase/client'
import { CatActionPad, type MoveDir } from './CatActionPad'

type CatRemoteProps = { channel: string; cat: { customerId: string; name: string; look: CatLook } }

/** Moves the customer's cat around the wall while it is walked in. */
export function CatRemote({ channel, cat }: CatRemoteProps) {
  const [connected, setConnected] = useState(false)
  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserClient>['channel']> | null>(null)

  useEffect(() => {
    const supabase = getBrowserClient()
    const ch = supabase.channel(channel, { config: { broadcast: { self: false, ack: false } } })
    channelRef.current = ch
    ch.subscribe((status) => setConnected(status === 'SUBSCRIBED'))
    return () => {
      channelRef.current = null
      void supabase.removeChannel(ch)
    }
  }, [channel])

  function send(action: CatAction, dir?: MoveDir) {
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'cat_action',
      payload: { customerId: cat.customerId, name: cat.name, action, ...(dir ? { dir } : {}) },
    })
  }

  return (
    <div style={{ marginBottom: 14 }}>
      <CatActionPad cat={cat} connected={connected} onAction={send} />
    </div>
  )
}
