'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** Loads the page's data again when the customer comes back to it, so a stamp or voucher used at the counter shows. */
export function RefreshOnReturn() {
  const router = useRouter()
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [router])
  return null
}
