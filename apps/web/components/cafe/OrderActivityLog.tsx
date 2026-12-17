'use client'

import type { PublicWallActivityItem } from '@kennko/core'
import { itemsLabel } from '@/lib/cafe/scene/logic.mjs'

const STATUS_LABEL: Record<string, string> = {
  placed: 'Queued',
  preparing: 'Preparing',
  ready: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
}

const FULFILMENT_LABEL: Record<string, string> = {
  dine_in: 'Dine-in',
  takeout: 'Takeout',
  pickup: 'Pickup',
  delivery: 'Delivery',
}

export function formatRelativeTime(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000))
  if (diffSec < 45) return 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  return `${diffHr}h ago`
}

function ticketLabel(item: PublicWallActivityItem): string {
  return item.label || `#${item.number}`
}

export function OrderActivityLog({
  items,
  nowMs,
  simulating = false,
}: {
  items: PublicWallActivityItem[]
  nowMs: number
  simulating?: boolean
}) {
  return (
    <section className="cafe-activity" aria-label="Recent order activity">
      <header className="cafe-activity-head">
        <div>
          <h2>Order Activity</h2>
          <p>Today&rsquo;s recent pours at Kennko Butuan</p>
        </div>
        <span className="cafe-activity-count">
          {simulating ? 'Simulated' : items.length > 0 ? `Last ${items.length}` : 'Waiting for first pour'}
        </span>
      </header>

      {items.length === 0 ? (
        <p className="cafe-activity-empty">
          First pour of the day is coming up — check back as orders roll in!
        </p>
      ) : (
        <ol className="cafe-activity-list">
          {items.map((o) => (
            <li key={`${o.series}-${o.id}-${o.createdAt}`} className="cafe-activity-row">
              <span className="cafe-activity-ticket">{ticketLabel(o)}</span>
              <div className="cafe-activity-body">
                <strong className="cafe-activity-items">{itemsLabel(o.items) || 'Drink order'}</strong>
                <span className="cafe-activity-sub">
                  {FULFILMENT_LABEL[o.fulfilment] ?? o.fulfilment} · {formatRelativeTime(o.updatedAt || o.createdAt, nowMs)}
                </span>
              </div>
              <span className={`cafe-activity-status is-${o.prepStatus}`}>
                {STATUS_LABEL[o.prepStatus] ?? o.prepStatus}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
