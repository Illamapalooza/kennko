import { CARD_SIZE, stampCircles } from '@/app/account/me'
import { PerksCard } from '@/components/site/PerksCard'
import { COMPLETED_CARDS_XL_MILESTONE, STAMP_VOUCHER_10TH, STAMP_VOUCHER_5TH, type MeView } from '@kennko/core'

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
  const freeDrinkUnlocked = freeDrinkReady || stamped >= STAMP_VOUCHER_10TH
  const completedCards = customer.card.completedCards ?? 0
  const towardXl = completedCards % COMPLETED_CARDS_XL_MILESTONE
  const toFreeDrink = Math.max(0, STAMP_VOUCHER_10TH - stamped)
  return (
    <section className="panel stamp-panel" aria-labelledby="stamps-h">
      <h2 className="panel-title" id="stamps-h">Stamp card</h2>
      {freeDrinkUnlocked ? <p className="free-drink">Free drink ready</p> : null}
      <PerksCard
        label={freeDrinkUnlocked ? `Perks card: ${stamped} of ${CARD_SIZE} stamps, free drink ready` : `Perks card: ${stamped} of ${CARD_SIZE} stamps`}
        slots={circles.map((c) => ({ stamped: c.filled, date: c.date }))}
        freeDrinkReady={freeDrinkReady}
      />
      <p className="stamp-help">
        {freeDrinkUnlocked
          ? 'Free drink voucher unlocked for your 10th drink! Use it in Vouchers at the counter or when ordering online.'
          : stamped >= STAMP_VOUCHER_5TH && customer.card.upsizeUsed
            ? `Free upsize used. Your stamps stay: ${toFreeDrink} more drink${toFreeDrink === 1 ? '' : 's'} to unlock your free 10th drink.`
            : stamped >= STAMP_VOUCHER_5TH
              ? `Free upsize voucher unlocked for your 5th drink! Collect ${toFreeDrink} more stamp${toFreeDrink === 1 ? '' : 's'} to unlock your free 10th drink.`
              : 'Free upsize on your 5th drink (unlocks after 4) · Free drink on your 10th (unlocks after 9) · Free XL drink every 5 completed cards.'}
      </p>
      <p className="stamp-help" style={{ marginTop: 4, opacity: 0.85 }}>
        {completedCards > 0 && towardXl === 0
          ? `${completedCards} loyalty cards completed — Free XL Drink voucher unlocked in Vouchers!`
          : `Loyalty cards completed: ${towardXl} of ${COMPLETED_CARDS_XL_MILESTONE} toward a Free XL Drink voucher${completedCards >= COMPLETED_CARDS_XL_MILESTONE ? ` (${completedCards} total)` : ''}.`}
      </p>
    </section>
  )
}
