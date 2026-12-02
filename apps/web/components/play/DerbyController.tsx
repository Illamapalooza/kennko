'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import { CatCanvas } from '@/components/account/CatCanvas'
import { catLabel } from '@/app/account/cat'
import { getBrowserClient } from '@/lib/supabase/client'

type ArcadeGame = 'derby' | 'catch' | 'pour'

type RacerState = {
  id: string
  name: string
  lane: number
  progress: number
  score?: number
  rank: number
  boosted: boolean
  usedBoost: boolean
  locked?: boolean
  roundResult?: string | null
  finishedMs: number | null
  isBot: boolean
}

type WallDerbyState = {
  game?: ArcadeGame
  phase: 'idle' | 'lobby' | 'countdown' | 'racing' | 'podium' | 'cooldown'
  raceId: string | null
  remainingMs: number
  round?: number | null
  totalRounds?: number | null
  drink?: { name: string; targetMin: number; targetMax: number } | null
  winner: { id: string; name: string; finishTimeMs?: number; score?: number; isBot: boolean } | null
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
  arcadePoints?: number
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

function gameLabel(g: ArcadeGame): string {
  if (g === 'catch') return 'Bean Catch'
  if (g === 'pour') return 'Perfect Pour'
  return 'Kennko Cat Derby'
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
    game: 'derby',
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
  const [pouring, setPouring] = useState(false)

  const pendingTapsRef = useRef(0)
  const pendingBoostRef = useRef(false)
  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserClient>['channel']> | null>(null)

  const activeGame: ArcadeGame = wallState.game === 'catch' || wallState.game === 'pour' ? wallState.game : 'derby'
  const me = wallState.racers.find((r) => !r.isBot && r.id === cat.customerId) ?? null
  const inRace = Boolean(me)

  useEffect(() => {
    if (inRace) setJoining(false)
  }, [inRace])

  useEffect(() => {
    if (wallState.phase === 'idle' || wallState.phase === 'lobby') {
      setLocalTaps(0)
      setBoostSent(false)
      setPouring(false)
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

    ch.on('broadcast', { event: 'derby_race_result' }, ({ payload }) => {
      const data = payload as { entries?: { customerId?: string }[] } | null
      if (!data?.entries?.some((e) => e.customerId === cat.customerId)) return
      void fetch('/api/derby/races', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((res: { rewards?: RewardPayload[] } | null) => {
          const mine = res?.rewards?.find((r) => r.customerId === cat.customerId)
          if (!mine) return
          setTodayPoints(mine.todayPointsEarned)
          setWins(mine.derbyWins)
          setLastAward(mine.pointsAwarded)
          if (mine.unlockedScarfNow) {
            setUnlockedScarf(true)
            setJustUnlocked(true)
          }
        })
        .catch(() => { /* best effort */ })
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

  // Batch taps every 100ms during Cat Derby racing.
  useEffect(() => {
    if (activeGame !== 'derby' || wallState.phase !== 'racing' || !inRace) return
    const timer = setInterval(() => {
      const taps = pendingTapsRef.current
      const boost = pendingBoostRef.current
      if (taps === 0 && !boost) return
      pendingTapsRef.current = 0
      pendingBoostRef.current = false
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'derby_input',
        payload: { raceId: wallState.raceId, customerId: cat.customerId, taps, boost },
      })
    }, 100)
    return () => clearInterval(timer)
  }, [activeGame, wallState.phase, wallState.raceId, inRace, cat.customerId])

  function sendDirectInput(payload: Record<string, unknown>) {
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'derby_input',
      payload: { raceId: wallState.raceId, customerId: cat.customerId, ...payload },
    })
  }

  function handleJoin() {
    if (!connected) return
    setJoining(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15)
    const sendJoin = () =>
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'derby_join',
        payload: { customerId: cat.customerId, name: cat.name, look: cat.look },
      })
    sendJoin()
    setTimeout(() => {
      setJoining((still) => {
        if (still) sendJoin()
        return still
      })
    }, 1500)
  }

  function handleDerbyTap() {
    if (wallState.phase !== 'racing' || !me || me.finishedMs !== null) return
    pendingTapsRef.current += 1
    setLocalTaps((n) => n + 1)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10)
  }

  function handleDerbyBoost() {
    if (wallState.phase !== 'racing' || !me || boostSent || me.usedBoost || me.finishedMs !== null) return
    pendingBoostRef.current = true
    setBoostSent(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([20, 30, 35])
  }

  function handleCatchMove(dir: -1 | 0 | 1) {
    if (wallState.phase !== 'racing' || !inRace) return
    sendDirectInput({ dir })
  }

  function handleCatchDash() {
    if (wallState.phase !== 'racing' || !inRace) return
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(20)
    sendDirectInput({ dash: true })
  }

  function handlePour(on: boolean) {
    if (wallState.phase !== 'racing' || !me || me.locked) return
    setPouring(on)
    if (on && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
    sendDirectInput({ pouring: on })
  }

  const secondsLeft = Math.max(0, Math.ceil(wallState.remainingMs / 1000))
  const canJoin = connected && (wallState.phase === 'idle' || wallState.phase === 'lobby') && !inRace
  const isPlaying = connected && wallState.phase === 'racing' && Boolean(me)

  let padTitle = joining ? 'Joining Wall…' : `Join ${gameLabel(activeGame)}`
  let padSub = connected
    ? joining
      ? 'Connecting your cat to the Kennko Wall…'
      : 'Tap to line your cat up on the wall!'
    : 'Connecting to Kennko Wall…'

  if (wallState.phase === 'lobby' && inRace) {
    padTitle = `Lane ${(me?.lane ?? 0) + 1} Ready!`
    padSub = `${wallState.racers.length}/6 cats lined up · Waiting for full lobby or barista Start`
  } else if (wallState.phase === 'lobby' && !inRace) {
    padTitle = joining ? 'Joining Wall…' : 'Join Game!'
    padSub = `${wallState.racers.length}/6 cats lined up · Waiting for full lobby or barista Start`
  } else if (wallState.phase === 'countdown') {
    padTitle = `${Math.max(1, secondsLeft)}…`
    padSub = inRace ? 'Get your thumb ready!' : 'Game starting on the wall…'
  } else if (wallState.phase === 'racing' && !me) {
    padTitle = 'Game in Progress'
    padSub = 'Watch the wall — next round soon'
  } else if (wallState.phase === 'podium') {
    padTitle = wallState.winner ? `${wallState.winner.name} Wins!` : 'Finished!'
    padSub =
      lastAward !== null
        ? `+${lastAward} pts earned (${todayPoints}/${dailyPointCap} today)`
        : 'Great round!'
  } else if (wallState.phase === 'cooldown') {
    padTitle = `Next Game in ${secondsLeft}s`
    padSub = 'Sip your coffee while the cats catch their breath'
  }

  const hudBadge = me
    ? activeGame === 'derby'
      ? `${ordinal(me.rank)} · ${Math.round(me.progress)}%`
      : `${ordinal(me.rank)} · ${me.score ?? 0} pts`
    : connected
      ? 'Live on Wall'
      : 'Connecting…'

  return (
    <div className="play-wrap">
      <div className="play-game-badge">{gameLabel(activeGame)}</div>

      <div className="play-hud">
        <CatCanvas look={cat.look} label={catLabel(cat.name, cat.look, {})} scale={4} />
        <div className="play-hud-info">
          <div className="play-hud-top">
            <span className="play-cat-name">{cat.name}</span>
            <span className="play-rank-pill">{hudBadge}</span>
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
          🎉 You unlocked the exclusive Checkered Scarf! <Link href="/account">Equip it on {cat.name}</Link>
        </div>
      ) : null}

      {/* Game-specific active controls when playing */}
      {isPlaying && activeGame === 'catch' ? (
        <>
          <div className="play-dpad">
            <button
              type="button"
              className="play-pad"
              onPointerDown={() => handleCatchMove(-1)}
              onPointerUp={() => handleCatchMove(0)}
              onPointerLeave={() => handleCatchMove(0)}
              onPointerCancel={() => handleCatchMove(0)}
            >
              <span className="play-pad-title">◀</span>
              <span className="play-pad-sub">LEFT</span>
            </button>
            <button
              type="button"
              className="play-pad"
              onPointerDown={() => handleCatchMove(1)}
              onPointerUp={() => handleCatchMove(0)}
              onPointerLeave={() => handleCatchMove(0)}
              onPointerCancel={() => handleCatchMove(0)}
            >
              <span className="play-pad-title">▶</span>
              <span className="play-pad-sub">RIGHT</span>
            </button>
          </div>
          <button type="button" className="play-boost" onClick={handleCatchDash}>
            ⚡ Speed Dash
          </button>
        </>
      ) : isPlaying && activeGame === 'pour' ? (
        <button
          type="button"
          className={`play-pad${pouring ? ' is-pressed' : ''}`}
          disabled={Boolean(me?.locked)}
          onPointerDown={() => handlePour(true)}
          onPointerUp={() => handlePour(false)}
          onPointerLeave={() => { if (pouring) handlePour(false) }}
          onPointerCancel={() => { if (pouring) handlePour(false) }}
        >
          <span>
            <span className="play-pad-title">
              {me?.locked ? (me.roundResult ?? 'LOCKED!') : pouring ? 'POURING…' : 'HOLD TO POUR'}
            </span>
            <span className="play-pad-sub">
              {wallState.drink ? `${wallState.drink.name} · Round ${wallState.round ?? 1}/${wallState.totalRounds ?? 5}` : 'Release in the green target zone!'}
            </span>
          </span>
        </button>
      ) : (
        <>
          <button
            type="button"
            className="play-pad"
            disabled={!canJoin && !(isPlaying && me?.finishedMs === null)}
            onClick={canJoin ? handleJoin : handleDerbyTap}
          >
            <span>
              <span className="play-pad-title">
                {isPlaying && me ? (me.finishedMs !== null ? 'Finished!' : 'TAP!') : padTitle}
              </span>
              <span className="play-pad-sub">
                {isPlaying && me
                  ? me.finishedMs !== null
                    ? `Crossed in ${(me.finishedMs / 1000).toFixed(2)}s!`
                    : `${localTaps} taps · Keep going!`
                  : padSub}
              </span>
            </span>
          </button>

          <button
            type="button"
            className="play-boost"
            disabled={!(isPlaying && activeGame === 'derby' && me?.finishedMs === null && !boostSent && !me?.usedBoost)}
            onClick={handleDerbyBoost}
          >
            {boostSent || me?.usedBoost ? '⚡ Espresso Boost Used' : '⚡ Espresso Boost (1/1)'}
          </button>
        </>
      )}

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
          <h2>🏆 Today&apos;s Arcade Leaders</h2>
          <ol>
            {initialLeaderboard.todayFastest.map((r, i) => (
              <li key={`${r.catName}-${i}`}>
                <span>{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} {r.catName}</span>
                <span>{typeof r.arcadePoints === 'number' ? `${r.arcadePoints} pts` : r.bestTimeMs ? `${(r.bestTimeMs / 1000).toFixed(2)}s` : '—'}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  )
}
