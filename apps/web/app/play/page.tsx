import Link from 'next/link'
import type { Metadata } from 'next'
import { TABLE_GAMES, WALL_GAMES, type ShownLook } from '@kennko/core'
import { getCurrentCustomer } from '@/lib/auth/customer'
import { userFetch } from '@/lib/api/client'
import { getEnv } from '@/lib/env'
import { OrderNav } from '@/components/order/OrderNav'
import { DerbyController, type LeaderboardRow } from '@/components/play/DerbyController'
import '../order/order.css'
import '../account/account.css'
import '@/lib/cafe/tables/tables.css'
import './play.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Kennko Arcade',
  robots: { index: false, follow: false },
}

type JoinResponse =
  | { eligible: false; reason: 'NOT_CHECKED_IN' | 'HIDDEN' }
  | {
      eligible: true
      channel: string
      visitEndsAt: string
      cat: { customerId: string; name: string; look: ShownLook }
      todayPointsEarned: number
      dailyPointCap: number
      derbyWins: number
      scarfWinsRequired: number
      unlockedScarf: boolean
    }

type LeaderboardResponse = {
  todayFastest: LeaderboardRow[]
  weeklyChamps: LeaderboardRow[]
}

export default async function PlayPage() {
  const customer = await getCurrentCustomer()

  if (!customer) {
    return (
      <Shell signedIn={false}>
        <div className="panel account-card">
          <h1>Arcade</h1>
          <p className="checkout-sub">Cat games you play on your phone and everyone watches on the wall. Sign in, then walk your cat into the shop to play.</p>
          <ArcadeLineup />
          <Link className="btn btn-primary" href="/auth/sign-in?next=/play">Sign in</Link>
        </div>
      </Shell>
    )
  }

  let joinData: JoinResponse | null = null
  let notJoined = false
  try {
    const res = await userFetch('/v1/derby/join', { method: 'POST' })
    if (res.status === 404) {
      notJoined = true
    } else if (res.ok) {
      joinData = (await res.json()) as JoinResponse
    }
  } catch {
    // unreachable handled below
  }

  if (notJoined) {
    return (
      <Shell signedIn name={customer.name}>
        <div className="panel account-card">
          <h1>Get your Kennko cat first</h1>
          <p className="checkout-sub">Your pixel cat comes with your Kennko card. Get one, walk your cat in, and play the Arcade.</p>
          <Link className="btn btn-primary" href="/account">Get my Kennko card</Link>
        </div>
      </Shell>
    )
  }

  if (!joinData) {
    return (
      <Shell signedIn name={customer.name}>
        <div className="panel account-card">
          <h1>Arcade</h1>
          <p className="order-error" role="alert">We could not reach Kennko right now. Try again in a moment.</p>
        </div>
      </Shell>
    )
  }

  if (!joinData.eligible) {
    return (
      <Shell signedIn name={customer.name}>
        <div className="panel account-card">
          <h1>Arcade</h1>
          {joinData.reason === 'HIDDEN' ? (
            <p className="account-note" role="status">Kennko has paused your cat on the wall for now.</p>
          ) : (
            <p className="checkout-sub">
              The Arcade opens once your cat is in the shop. Scan the QR code at Kennko and tap Walk my cat in.
            </p>
          )}
          <ArcadeLineup />
          <Link className="btn btn-primary" href="/account">Go to my profile</Link>
        </div>
      </Shell>
    )
  }

  let leaderboard: LeaderboardResponse = { todayFastest: [], weeklyChamps: [] }
  try {
    const env = getEnv()
    if (env.apiUrl) {
      const lbRes = await fetch(`${env.apiUrl.replace(/\/+$/, '')}/v1/derby/leaderboard`, { cache: 'no-store' })
      if (lbRes.ok) leaderboard = (await lbRes.json()) as LeaderboardResponse
    }
  } catch {
    // non-fatal
  }

  return (
    <Shell signedIn name={customer.name}>
      <DerbyController
        channel={joinData.channel}
        cat={joinData.cat}
        initialTodayPoints={joinData.todayPointsEarned}
        dailyPointCap={joinData.dailyPointCap}
        initialWins={joinData.derbyWins}
        scarfWinsRequired={joinData.scarfWinsRequired}
        initialUnlockedScarf={joinData.unlockedScarf}
        initialLeaderboard={leaderboard}
      />
    </Shell>
  )
}

/** What is waiting behind the check-in. */
function ArcadeLineup() {
  return (
    <ul className="arcade-lineup" aria-label="Games in the Arcade">
      {[...WALL_GAMES, ...TABLE_GAMES].map((g) => (
        <li key={g.id}><span aria-hidden="true">{g.icon}</span> {g.title}</li>
      ))}
    </ul>
  )
}

function Shell({ children, signedIn, name }: { children: React.ReactNode; signedIn: boolean; name?: string }) {
  return (
    <div className="order-shell">
      <div className="order-main order-main-nav">
        <OrderNav place="arcade" signedIn={signedIn} customerName={name} />
      </div>
      <div className="account stack">{children}</div>
    </div>
  )
}
