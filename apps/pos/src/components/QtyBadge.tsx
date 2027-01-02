/** High-contrast quantity pill for drink/item counts across Orders, History, and modals. */
export function QtyBadge({ quantity, compact = false }: { quantity: number; compact?: boolean }) {
  const multi = quantity > 1
  return (
    <span
      className={`qty-badge${multi ? ' qty-badge-multi' : ''}${compact ? ' qty-badge-compact' : ''}`}
      aria-label={`${quantity} times`}
    >
      {quantity}×
    </span>
  )
}
