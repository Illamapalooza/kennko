import { CARD_SIZE, stampCircles } from '@/app/account/me'
import { PerksCard } from '@/components/site/PerksCard'
import { COMPLETED_CARDS_XL_MILESTONE, type MeView } from '@kennko/core'

type Customer = NonNullable<MeView['customer']>

/** The digital stamp card, drawn like the printed perks card, or the notice for someone on a paper card. */
export function StampCard({ customer }: { customer: Customer }) {
  if (!customer.card) {
    return (
      <section className="panel stamp-panel" aria-labelledby="stamps-h">
        <h2 className="panel-title" id="stamps-h">Stamp card</h2>
        <p>You&apos;re on a paper card. Your stamps are on the card in your wallet.</p>
      </section>
    )
  }
  const { circles, freeDrinkReady } = stampCircles(customer.card)
  const stamped = freeDrinkReady ? CARD_SIZE : circles.filter((c) => c.date).length
  const completedCards = customer.card.completedCards ?? 0
  const towardXl = completedCards % COMPLETED_CARDS_XL_MILESTONE
  return (
    <section className="panel stamp-panel" aria-labelledby="stamps-h">
      <h2 className="panel-title" id="stamps-h">Stamp card</h2>
      {freeDrinkReady ? <p className="free-drink">Free drink ready</p> : null}
      <PerksCard
        label={freeDrinkReady ? `Perks card: ${CARD_SIZE} of ${CARD_SIZE} stamps, free drink ready` : `Perks card: ${stamped} of ${CARD_SIZE} stamps`}
        slots={circles.map((c) => ({ stamped: c.filled, date: c.date }))}
        freeDrinkReady={freeDrinkReady}
      />
      <p className="stamp-help">
        {freeDrinkReady
          ? 'Free drink voucher unlocked on your 10th! Use it in Vouchers at the counter or when ordering online.'
          : stamped >= 5 && customer.card.upsizeUsed
            ? `Free upsize used. Your stamps stay: ${CARD_SIZE - stamped} more for a free drink voucher on your 10th.`
            : stamped >= 5
              ? `Free upsize voucher unlocked on your 5th! Collect ${CARD_SIZE - stamped} more stamp${CARD_SIZE - stamped === 1 ? '' : 's'} for a free drink voucher on your 10th.`
              : 'Free upsize voucher on your 5th · Free drink voucher on your 10th · Free XL drink voucher every 5 completed cards.'}
      </p>
      <p className="stamp-help" style={{ marginTop: 4, opacity: 0.85 }}>
        {completedCards > 0 && towardXl === 0
          ? `${completedCards} loyalty cards completed — Free XL Drink voucher unlocked in Vouchers!`
          : `Loyalty cards completed: ${towardXl} of ${COMPLETED_CARDS_XL_MILESTONE} toward a Free XL Drink voucher${completedCards >= COMPLETED_CARDS_XL_MILESTONE ? ` (${completedCards} total)` : ''}.`}
      </p>
    </section>
  )
}
