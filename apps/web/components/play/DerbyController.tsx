'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import { CatCanvas } from '@/components/account/CatCanvas'
import { catLabel } from '@/app/account/cat'
import { getBrowserClient } from '@/lib/supabase/client'
import { SoloArcade } from './SoloArcade'

type ArcadeGame = 'derby' | 'catch' | 'pour' | 'tug' | 'hockey' | 'twin'
type PlayMode = 'solo' | 'duel' | 'party'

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
  mode?: 'duel' | 'party'
  maxPlayers?: number
  roomCode?: string | null
  phase: 'idle' | 'lobby' | 'countdown' | 'racing' | 'podium' | 'cooldown'
  raceId: string | null
  remainingMs: number
  round?: number | null
  totalRounds?: number | null
  drink?: { name: string; targetMin: number; targetMax: number } | null
  rope?: number | null
  ticket?: { name: string; base: string; finish: string } | null
  step?: 'brew' | 'finish' | null
  teamScore?: number | null
  combo?: number | null
  ordersDone?: number | null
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

const PARTY_GAMES: { id: ArcadeGame; title: string; icon: string; desc: string }[] = [
  { id: 'derby', title: 'Cat Derby', icon: '🏁', desc: 'Tap fast to sprint to the finish' },
  { id: 'catch', title: 'Bean Catch', icon: '☕', desc: 'Move left & right to catch beans' },
  { id: 'pour', title: 'Perfect Pour', icon: '🥛', desc: 'Hold to pour into the target zone' },
]

const DUEL_GAMES: { id: ArcadeGame; title: string; icon: string; desc: string }[] = [
  { id: 'tug', title: 'Tug-of-Brew', icon: '🪢', desc: '1v1 rapid-tap tug-of-war' },
  { id: 'hockey', title: 'Air Hockey', icon: '🏒', desc: '1v1 paddle duel · first to 5' },
  { id: 'twin', title: 'Twin Baristas', icon: '🤝', desc: '2P co-op rush-hour orders' },
  ...PARTY_GAMES,
]

function gameLabel(g: ArcadeGame): string {
  if (g === 'catch') return 'Bean Catch'
  if (g === 'pour') return 'Perfect Pour'
  if (g === 'tug') return 'Tug-of-Brew'
  if (g === 'hockey') return 'Cafe Air Hockey'
  if (g === 'twin') return 'Twin Baristas'
  return 'Cat Derby'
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
  const [playMode, setPlayMode] = useState<PlayMode>('duel')
  const [selectedGame, setSelectedGame] = useState<ArcadeGame>('tug')
  const [roomCodeInput, setRoomCodeInput] = useState('')

  const pendingTapsRef = useRef(0)
  const pendingBoostRef = useRef(false)
  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserClient>['channel']> | null>(null)

  const VALID_WALL_GAMES: ArcadeGame[] = ['derby', 'catch', 'pour', 'tug', 'hockey', 'twin']
  const activeGame: ArcadeGame =
    wallState.game && VALID_WALL_GAMES.includes(wallState.game) ? wallState.game : 'derby'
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

  // Batch taps every 100ms during Cat Derby and Tug-of-Brew racing.
  useEffect(() => {
    if ((activeGame !== 'derby' && activeGame !== 'tug') || wallState.phase !== 'racing' || !inRace) return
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
    const chosenGame: ArcadeGame = wallState.phase === 'idle' ? selectedGame : activeGame
    const chosenMode = wallState.phase === 'idle' ? (playMode === 'duel' ? 'duel' : 'party') : (wallState.mode ?? 'party')
    const cleanCode = roomCodeInput.trim().toUpperCase().slice(0, 4)
    const sendJoin = () =>
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'derby_join',
        payload: {
          customerId: cat.customerId,
          name: cat.name,
          look: cat.look,
          game: chosenGame,
          mode: chosenMode,
          ...(cleanCode ? { roomCode: cleanCode } : {}),
        },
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

  const shownGame: ArcadeGame = wallState.phase === 'idle' ? selectedGame : activeGame
  let padTitle = joining ? 'Opening Lobby…' : 'Open Lobby'
  let padSub = connected
    ? joining
      ? `Starting ${gameLabel(shownGame)} on the Kennko Wall…`
      : `Start ${gameLabel(shownGame)} and line your cat up on the wall!`
    : 'Connecting to Kennko Wall…'

  if (wallState.phase === 'lobby' && inRace) {
    padTitle = `Lane ${(me?.lane ?? 0) + 1} Ready!`
    padSub = `${wallState.racers.length}/6 cats in ${gameLabel(activeGame)} · Waiting for players or barista Start`
  } else if (wallState.phase === 'lobby' && !inRace) {
    padTitle = joining ? 'Joining Lobby…' : `Join ${gameLabel(activeGame)} Lobby`
    padSub = `${wallState.racers.length}/6 cats lined up · Tap to join!`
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
      <div className="play-game-badge">
        {wallState.phase === 'idle' ? 'Kennko Wall Arcade' : gameLabel(activeGame)}
      </div>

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

      {wallState.phase === 'idle' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }} role="tablist" aria-label="Play mode">
            {(
              [
                { id: 'solo', label: '1P Solo' },
                { id: 'duel', label: '2P Duel' },
                { id: 'party', label: '6P Party' },
              ] as const
            ).map((m) => {
              const active = playMode === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setPlayMode(m.id)
                    if (m.id === 'duel' && !DUEL_GAMES.some((g) => g.id === selectedGame)) setSelectedGame('tug')
                    if (m.id === 'party' && !PARTY_GAMES.some((g) => g.id === selectedGame)) setSelectedGame('derby')
                  }}
                  style={{
                    minHeight: 42,
                    borderRadius: 999,
                    border: active ? '2px solid #0d1b3d' : '2px solid #dbe4ff',
                    background: active ? '#0055FF' : '#ffffff',
                    color: active ? '#ffffff' : '#0f172a',
                    fontWeight: 900,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                  }}
                >
                  {m.label}
                </button>
              )
            })}
          </div>

          {playMode === 'solo' ? (
            <SoloArcade
              cat={cat}
              onReward={(mine) => {
                setTodayPoints(mine.todayPointsEarned)
                setWins(mine.derbyWins)
                setLastAward(mine.pointsAwarded)
                if (mine.unlockedScarfNow) {
                  setUnlockedScarf(true)
                  setJustUnlocked(true)
                }
              }}
            />
          ) : (
            <div style={{ display: 'grid', gap: 8 }} role="group" aria-label="Choose a game">
              <p style={{ margin: 0, fontWeight: 700, fontSize: '0.9rem', opacity: 0.8 }}>
                {playMode === 'duel' ? '1. Pick a 2P game (auto-starts at 2/2 on the wall)' : '1. Choose a Party game'}
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {(playMode === 'duel' ? DUEL_GAMES : PARTY_GAMES).map((g) => {
                  const active = selectedGame === g.id
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedGame(g.id)}
                      style={{
                        border: active ? '2px solid #0055FF' : '2px solid #dbe4ff',
                        background: active ? '#eef4ff' : '#ffffff',
                        color: '#0f172a',
                        borderRadius: 14,
                        padding: '10px 8px',
                        textAlign: 'center',
                        cursor: 'pointer',
                        display: 'grid',
                        gap: 4,
                      }}
                    >
                      <span style={{ fontSize: '1.35rem', lineHeight: 1 }}>{g.icon}</span>
                      <strong style={{ fontSize: '0.82rem' }}>{g.title}</strong>
                      <span style={{ fontSize: '0.68rem', opacity: 0.72, lineHeight: 1.2 }}>{g.desc}</span>
                    </button>
                  )
                })}
              </div>
              {playMode === 'duel' ? (
                <input
                  type="text"
                  maxLength={4}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="Optional 4-letter Room Code (leave blank to create)"
                  aria-label="Room code"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '2px solid #dbe4ff',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.12em',
                  }}
                />
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {justUnlocked ? (
        <div className="play-banner" role="status">
          🎉 You unlocked the exclusive Checkered Scarf! <Link href="/account">Equip it on {cat.name}</Link>
        </div>
      ) : null}

      {wallState.phase === 'lobby' && wallState.roomCode ? (
        <div className="play-banner" role="status">
          2P Room Code: <strong>{wallState.roomCode}</strong> · Tell Player 2 to join!
        </div>
      ) : null}

      {/* Game-specific active controls when playing (hidden while in phone Solo 1P mode) */}
      {wallState.phase === 'idle' && playMode === 'solo' ? null : isPlaying && activeGame === 'hockey' ? (
        <div className="play-dpad">
          <button
            type="button"
            className="play-pad"
            onPointerDown={() => sendDirectInput({ dir: -1 })}
            onPointerUp={() => sendDirectInput({ dir: 0 })}
            onPointerLeave={() => sendDirectInput({ dir: 0 })}
            onPointerCancel={() => sendDirectInput({ dir: 0 })}
          >
            <span className="play-pad-title">▲</span>
            <span className="play-pad-sub">UP</span>
          </button>
          <button
            type="button"
            className="play-pad"
            onPointerDown={() => sendDirectInput({ dir: 1 })}
            onPointerUp={() => sendDirectInput({ dir: 0 })}
            onPointerLeave={() => sendDirectInput({ dir: 0 })}
            onPointerCancel={() => sendDirectInput({ dir: 0 })}
          >
            <span className="play-pad-title">▼</span>
            <span className="play-pad-sub">DOWN</span>
          </button>
        </div>
      ) : isPlaying && activeGame === 'twin' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div className="play-banner" role="status">
            <strong>{wallState.ticket?.name ?? 'Order'}</strong> ·{' '}
            {me?.lane === 0
              ? wallState.step === 'brew'
                ? 'YOUR TURN: Pick the Base!'
                : 'Waiting for Player 2 to finish…'
              : wallState.step === 'finish'
                ? 'YOUR TURN: Add the Finish!'
                : 'Waiting for Player 1 to brew…'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {(me?.lane === 0
              ? [
                  { id: 'espresso', label: '☕ Espresso' },
                  { id: 'matcha', label: '🍵 Matcha' },
                  { id: 'choco', label: '🍫 Choco' },
                ]
              : [
                  { id: 'milk', label: '🥛 Milk' },
                  { id: 'ice', label: '🧊 Ice' },
                  { id: 'foam', label: '☁️ Foam' },
                ]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                className="play-pad"
                style={{ minHeight: 74 }}
                onClick={() => sendDirectInput({ choice: btn.id })}
              >
                <span className="play-pad-title" style={{ fontSize: '1rem' }}>{btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : isPlaying && activeGame === 'catch' ? (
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

          {isPlaying && (activeGame === 'derby' || activeGame === 'tug') ? (
            <button
              type="button"
              className="play-boost"
              disabled={!(me?.finishedMs === null && !boostSent && !me?.usedBoost)}
              onClick={handleDerbyBoost}
            >
              {boostSent || me?.usedBoost ? '⚡ Espresso Boost Used' : '⚡ Espresso Boost (1/1)'}
            </button>
          ) : null}
        </>
      )}

      <div className="play-meta">
        <div className="play-stat">
          <strong>{todayPoints} / {dailyPointCap}</strong>
          <span>Arcade games today</span>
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
