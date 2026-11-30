'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import { CatCanvas } from '@/components/account/CatCanvas'
import { catLabel } from '@/app/account/cat'
import { getBrowserClient } from '@/lib/supabase/client'

type RacerState = {
  id: string
  name: string
  lane: number
  progress: number
  rank: number
  boosted: boolean
  usedBoost: boolean
  finishedMs: number | null
  isBot: boolean
}

type WallDerbyState = {
  phase: 'idle' | 'lobby' | 'countdown' | 'racing' | 'podium' | 'cooldown'
  raceId: string | null
  remainingMs: number
  winner: { id: string; name: string; finishTimeMs: number; isBot: boolean } | null
  racers: RacerState[]
}

type RewardPayload = {
  customerId: string
  rank: number
  pointsAwarded: number
  todayPointsEarned: number
  derbyWins: number
  unlockedScarfNow: boolean
}

export type LeaderboardRow = {
  catName: string
  bestTimeMs?: number
  wins?: number
}

export type DerbyControllerProps = {
  channel: string
  cat: { customerId: string; name: string; look: CatLook }
  initialTodayPoints: number
  dailyPointCap: number
  initialWins: number
  scarfWinsRequired: number
  initialUnlockedScarf: boolean
  initialLeaderboard: {
    todayFastest: LeaderboardRow[]
    weeklyChamps: LeaderboardRow[]
  }
}

function ordinal(n: number): string {
  if (n === 1) return '1st'
  if (n === 2) return '2nd'
  if (n === 3) return '3rd'
  return `${n}th`
}

export function DerbyController({
  channel: channelName,
  cat,
  initialTodayPoints,
  dailyPointCap,
  initialWins,
  scarfWinsRequired,
  initialUnlockedScarf,
  initialLeaderboard,
}: DerbyControllerProps) {
  const [connected, setConnected] = useState(false)
  const [wallState, setWallState] = useState<WallDerbyState>({
    phase: 'idle',
    raceId: null,
    remainingMs: 0,
    winner: null,
    racers: [],
  })
  const [todayPoints, setTodayPoints] = useState(initialTodayPoints)
  const [wins, setWins] = useState(initialWins)
  const [unlockedScarf, setUnlockedScarf] = useState(initialUnlockedScarf)
  const [justUnlocked, setJustUnlocked] = useState(false)
  const [lastAward, setLastAward] = useState<number | null>(null)
  const [localTaps, setLocalTaps] = useState(0)
  const [boostSent, setBoostSent] = useState(false)
  const [joining, setJoining] = useState(false)

  const pendingTapsRef = useRef(0)
  const pendingBoostRef = useRef(false)
  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserClient>['channel']> | null>(null)

  const me = wallState.racers.find((r) => !r.isBot && r.id === cat.customerId) ?? null
  const inRace = Boolean(me)

  useEffect(() => {
    if (inRace) setJoining(false)
  }, [inRace])

  // Reset local per-race counters when a new race starts or returns to idle.
  useEffect(() => {
    if (wallState.phase === 'idle' || wallState.phase === 'lobby') {
      setLocalTaps(0)
      setBoostSent(false)
      pendingTapsRef.current = 0
      pendingBoostRef.current = false
      if (wallState.phase === 'lobby') {
        setLastAward(null)
        setJustUnlocked(false)
      }
    }
  }, [wallState.phase, wallState.raceId])

  useEffect(() => {
    const supabase = getBrowserClient()
    const ch = supabase.channel(channelName, {
      config: { broadcast: { self: false, ack: false } },
    })
    channelRef.current = ch

    ch.on('broadcast', { event: 'derby_state' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        setWallState(payload as WallDerbyState)
      }
    })

    ch.on('broadcast', { event: 'derby_rewards' }, ({ payload }) => {
      const list = (payload as { rewards?: RewardPayload[] } | null)?.rewards
      const mine = list?.find((r) => r.customerId === cat.customerId)
      if (!mine) return
      setTodayPoints(mine.todayPointsEarned)
      setWins(mine.derbyWins)
      setLastAward(mine.pointsAwarded)
      if (mine.unlockedScarfNow) {
        setUnlockedScarf(true)
        setJustUnlocked(true)
      }
    })

    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setConnected(true)
        void ch.send({ type: 'broadcast', event: 'derby_ping', payload: { customerId: cat.customerId } })
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        setConnected(false)
      }
    })

    return () => {
      channelRef.current = null
      void supabase.removeChannel(ch)
    }
  }, [channelName, cat.customerId])

  // Batch taps every 100ms during active racing.
  useEffect(() => {
    if (wallState.phase !== 'racing' || !inRace) return
    const timer = setInterval(() => {
      const taps = pendingTapsRef.current
      const boost = pendingBoostRef.current
      if (taps === 0 && !boost) return
      pendingTapsRef.current = 0
      pendingBoostRef.current = false
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'derby_input',
        payload: {
          raceId: wallState.raceId,
          customerId: cat.customerId,
          taps,
          boost,
        },
      })
    }, 100)
    return () => clearInterval(timer)
  }, [wallState.phase, wallState.raceId, inRace, cat.customerId])

  function handleJoin() {
    if (!connected) return
    setJoining(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15)
    const sendJoin = () =>
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'derby_join',
        payload: {
          customerId: cat.customerId,
          name: cat.name,
          look: cat.look,
        },
      })
    sendJoin()
    // Retry once after 1.5s if the wall hasn't confirmed yet
    setTimeout(() => {
      setJoining((still) => {
        if (still) sendJoin()
        return still
      })
    }, 1500)
  }

  function handleTap() {
    if (wallState.phase !== 'racing' || !inRace || me?.finishedMs !== null) return
    pendingTapsRef.current += 1
    setLocalTaps((n) => n + 1)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10)
  }

  function handleBoost() {
    if (wallState.phase !== 'racing' || !inRace || boostSent || me?.usedBoost || me?.finishedMs !== null) return
    pendingBoostRef.current = true
    setBoostSent(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([20, 30, 35])
  }

  const secondsLeft = Math.max(0, Math.ceil(wallState.remainingMs / 1000))
  const canJoin = connected && (wallState.phase === 'idle' || wallState.phase === 'lobby') && !inRace
  const canTap = connected && wallState.phase === 'racing' && inRace && me?.finishedMs === null
  const canBoost = canTap && !boostSent && !me?.usedBoost

  let padTitle = joining ? 'Joining Wall…' : 'Join Cat Derby'
  let padSub = connected
    ? joining
      ? 'Connecting your cat to the Kennko Wall…'
      : 'Tap to line your cat up on the wall!'
    : 'Connecting to Kennko Wall…'
  if (wallState.phase === 'lobby' && inRace) {
    padTitle = `Lane ${(me?.lane ?? 0) + 1} Ready!`
    padSub = `${wallState.racers.length}/6 cats lined up · Waiting for full lobby or barista Start`
  } else if (wallState.phase === 'lobby' && !inRace) {
    padTitle = joining ? 'Joining Wall…' : 'Join Race!'
    padSub = `${wallState.racers.length}/6 cats lined up · Waiting for full lobby or barista Start`
  } else if (wallState.phase === 'countdown') {
    padTitle = `${Math.max(1, secondsLeft)}…`
    padSub = inRace ? 'Get your thumb ready!' : 'Race starting on the wall…'
  } else if (wallState.phase === 'racing') {
    padTitle = me ? (me.finishedMs !== null ? 'Finished!' : 'TAP!') : 'Race in Progress'
    padSub = me
      ? me.finishedMs !== null
        ? `Crossed in ${(me.finishedMs / 1000).toFixed(2)}s!`
        : `${localTaps} taps · Keep going!`
      : 'Watch the wall — next race soon'
  } else if (wallState.phase === 'podium') {
    padTitle = wallState.winner ? `${wallState.winner.name} Wins!` : 'Photo Finish!'
    padSub =
      lastAward !== null
        ? `+${lastAward} pts earned (${todayPoints}/${dailyPointCap} today)`
        : 'Checking final times…'
  } else if (wallState.phase === 'cooldown') {
    padTitle = `Next Race in ${secondsLeft}s`
    padSub = 'Sip your coffee while the cats catch their breath'
  }

  return (
    <div className="play-wrap">
      <div className="play-hud">
        <CatCanvas look={cat.look} label={catLabel(cat.name, cat.look, {})} scale={4} />
        <div className="play-hud-info">
          <div className="play-hud-top">
            <span className="play-cat-name">{cat.name}</span>
            <span className="play-rank-pill">
              {me ? `${ordinal(me.rank)} · ${Math.round(me.progress)}%` : connected ? 'Live on Wall' : 'Connecting…'}
            </span>
          </div>
          <div className="play-bar-track" aria-hidden="true">
            <div
              className={`play-bar-fill${me?.boosted ? ' is-boosted' : ''}`}
              style={{ width: `${Math.min(100, Math.max(0, me?.progress ?? 0))}%` }}
            />
          </div>
        </div>
      </div>

      {justUnlocked ? (
        <div className="play-banner" role="status">
          🎉 You unlocked the exclusive Checkered Scarf!{' '}
          <Link href="/account">Equip it on {cat.name}</Link>
        </div>
      ) : null}

      <button
        type="button"
        className="play-pad"
        disabled={!canJoin && !canTap}
        onClick={canJoin ? handleJoin : handleTap}
      >
        <span>
          <span className="play-pad-title">{padTitle}</span>
          <span className="play-pad-sub">{padSub}</span>
        </span>
      </button>

      <button
        type="button"
        className="play-boost"
        disabled={!canBoost}
        onClick={handleBoost}
      >
        {boostSent || me?.usedBoost ? '⚡ Espresso Boost Used' : '⚡ Espresso Boost (1/1)'}
      </button>

      <div className="play-meta">
        <div className="play-stat">
          <strong>{todayPoints} / {dailyPointCap}</strong>
          <span>Derby points today</span>
        </div>
        <div className="play-stat">
          <strong>{unlockedScarf ? 'Unlocked!' : `${wins} / ${scarfWinsRequired}`}</strong>
          <span>Checkered Scarf wins</span>
        </div>
      </div>

      {initialLeaderboard.todayFastest.length > 0 ? (
        <section className="play-lb">
          <h2>Today&apos;s Fastest Cats</h2>
          <ol>
            {initialLeaderboard.todayFastest.map((r, i) => (
              <li key={`${r.catName}-${i}`}>
                <span>#{i + 1} {r.catName}</span>
                <span>{r.bestTimeMs ? `${(r.bestTimeMs / 1000).toFixed(2)}s` : '—'}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  )
}
