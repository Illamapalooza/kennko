import styles from './PerksCard.module.css'

export type PerksSlot = { stamped: boolean; date?: string | null }

/** One tilted takeaway cup, as printed on the paper perks card. Solid when stamped, an outline when not. */
function Cup({ filled }: { filled: boolean }) {
  return (
    <svg className={styles.cup} viewBox="0 0 24 36" aria-hidden="true">
      <path d="M13 2 L15 10" className={styles.straw} />
      <path
        d="M5 10 H19 L17 34 H7 Z"
        className={filled ? styles.cupOn : styles.cupOff}
      />
      <path d="M4 10 H20" className={filled ? styles.lidOn : styles.lidOff} />
    </svg>
  )
}

/**
 * The Kennko perks card, drawn like the printed one: KENNKO on top, PERKS CARD below, ten stamp cups in two rows of five,
 * with a Free Upsize voucher on the 5th stamp and a Free Drink voucher on the 10th stamp.
 * Each cup fills ONLY when that stamp itself has been earned (so the 4th stamp never fills the 5th cup).
 */
export function PerksCard({ slots, freeDrinkReady = false, label }: { slots: PerksSlot[]; freeDrinkReady?: boolean; label: string }) {
  const cups: PerksSlot[] = Array.from({ length: 10 }, (_, i) => slots[i] ?? { stamped: false, date: null })
  const fifth = cups[4]!
  const tenth = cups[9]!
  const voucherReady = freeDrinkReady || fifth.stamped
  const freeReady = freeDrinkReady || tenth.stamped
  const cell = (s: PerksSlot, i: number) => (
    <li key={i} className={styles.slot}>
      <Cup filled={s.stamped} />
      {s.date ? <span className={styles.date}>{s.date}</span> : null}
    </li>
  )
  return (
    <figure className={styles.card} aria-label={label}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.wordmark} src="/brand/wordmark-white.png" alt="Kennko" width={895} height={497} />
      <ol className={styles.grid}>
        {cups.slice(0, 4).map(cell)}
        <li className={voucherReady ? `${styles.slot} ${styles.reward} ${styles.rewardReady}` : `${styles.slot} ${styles.reward}`}>
          <Cup filled={voucherReady} />
          <span className={styles.rewardText}>Free upsize</span>
          {fifth.date ? <span className={styles.date}>{fifth.date}</span> : null}
        </li>
        {cups.slice(5, 9).map((s, i) => cell(s, i + 5))}
        <li className={freeReady ? `${styles.slot} ${styles.reward} ${styles.rewardReady}` : `${styles.slot} ${styles.reward}`}>
          <Cup filled={freeReady} />
          <span className={styles.rewardText}>Free drink</span>
          {tenth.date ? <span className={styles.date}>{tenth.date}</span> : null}
        </li>
      </ol>
      <figcaption className={styles.caption}>Perks card</figcaption>
    </figure>
  )
}
