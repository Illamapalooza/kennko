'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CatLook } from '@kennko/core'
import { CatCanvas } from '@/components/account/CatCanvas'
import { catLabel } from '@/app/account/cat'
import { getBrowserClient } from '@/lib/supabase/client'
import { SoloArcade } from './SoloArcade'
import { CatActionPad, type MoveDir } from './CatActionPad'
import { PhoneGameStage, type ArcadeGame, type WallGameState, type RealtimeSender } from './PhoneGameStage'
import type { CatAction } from '@kennko/cats/pixel'

type PlayMode = 'cat' | 'solo' | 'duel' | 'party'

type WallDerbyState = WallGameState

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
  const [joining, setJoining] = useState(false)
  const [closingLobby, setClosingLobby] = useState(false)
  const [playMode, setPlayMode] = useState<PlayMode>('duel')
  const [selectedGame, setSelectedGame] = useState<ArcadeGame>('tug')
  const [roomCodeInput, setRoomCodeInput] = useState('')

  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserClient>['channel']> | null>(null)
  const remotePlayerPacketsRef = useRef<Array<Record<string, unknown>>>([])
  const remoteDuelFramesRef = useRef<Array<Record<string, unknown>>>([])
  const remoteDuelInputsRef = useRef<Array<Record<string, unknown>>>([])
  const realtimeSenderRef = useRef<RealtimeSender>({
    send(event, payload) {
      void channelRef.current?.send({ type: 'broadcast', event, payload })
    },
  })

  const VALID_WALL_GAMES: ArcadeGame[] = ['derby', 'catch', 'pour', 'tug', 'hockey', 'twin']
  const activeGame: ArcadeGame =
    wallState.game && VALID_WALL_GAMES.includes(wallState.game) ? wallState.game : 'derby'
  const me = wallState.racers.find((r) => !r.isBot && r.id === cat.customerId) ?? null
  const inRace = Boolean(me)

  useEffect(() => {
    if (inRace) setJoining(false)
  }, [inRace])

  useEffect(() => {
    if (wallState.phase === 'lobby') {
      setLastAward(null)
      setJustUnlocked(false)
    } else {
      setClosingLobby(false)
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

    ch.on('broadcast', { event: 'player_state' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        remotePlayerPacketsRef.current.push(payload as Record<string, unknown>)
        if (remotePlayerPacketsRef.current.length > 48) remotePlayerPacketsRef.current.splice(0, 24)
      }
    })

    ch.on('broadcast', { event: 'duel_frame' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        remoteDuelFramesRef.current.push(payload as Record<string, unknown>)
        if (remoteDuelFramesRef.current.length > 24) remoteDuelFramesRef.current.splice(0, 12)
      }
    })

    ch.on('broadcast', { event: 'duel_input' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        remoteDuelInputsRef.current.push(payload as Record<string, unknown>)
        if (remoteDuelInputsRef.current.length > 48) remoteDuelInputsRef.current.splice(0, 24)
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

  const handleSoloReward = useCallback(
    (mine: {
      arcadePointsEarned: number
      pointsAwarded: number
      todayPointsEarned: number
      derbyWins: number
      unlockedScarfNow: boolean
    }) => {
      setTodayPoints(mine.todayPointsEarned)
      setWins(mine.derbyWins)
      setLastAward(mine.pointsAwarded)
      if (mine.unlockedScarfNow) {
        setUnlockedScarf(true)
        setJustUnlocked(true)
      }
    },
    [],
  )

  function sendCatAction(action: CatAction, dir?: MoveDir) {
    if (!connected) return
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'cat_action',
      payload: {
        customerId: cat.customerId,
        name: cat.name,
        action,
        ...(dir ? { dir } : {}),
      },
    })
  }

  function handleCloseLobby() {
    if (!connected || wallState.phase !== 'lobby') return
    setClosingLobby(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
    const sendClose = () =>
      void channelRef.current?.send({
        type: 'broadcast',
        event: 'derby_close_lobby',
        payload: {
          customerId: cat.customerId,
          raceId: wallState.raceId,
        },
      })
    sendClose()
    setTimeout(() => {
      setClosingLobby((still) => {
        if (still) sendClose()
        return still
      })
    }, 1200)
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

  const secondsLeft = Math.max(0, Math.ceil(wallState.remainingMs / 1000))
  const lobbyMins = Math.floor(secondsLeft / 60)
  const lobbySecs = String(secondsLeft % 60).padStart(2, '0')
  const lobbyTimerSuffix = secondsLeft > 0 ? ` · Closes in ${lobbyMins}:${lobbySecs}` : ''
  const maxP = wallState.maxPlayers ?? 6
  const canJoin = connected && (wallState.phase === 'idle' || wallState.phase === 'lobby') && !inRace
  const isLobbyOwner =
    wallState.phase === 'lobby' &&
    Boolean(wallState.lobbyOwnerId) &&
    wallState.lobbyOwnerId === cat.customerId

  const shownGame: ArcadeGame = wallState.phase === 'idle' ? selectedGame : activeGame
  let padTitle = joining ? 'Opening Lobby…' : 'Open Lobby'
  let padSub = connected
    ? joining
      ? `Starting ${gameLabel(shownGame)} on the Kennko Wall…`
      : `Start ${gameLabel(shownGame)} and line your cat up on the wall!`
    : 'Connecting to Kennko Wall…'

  if (wallState.phase === 'lobby' && inRace) {
    padTitle = `Lane ${(me?.lane ?? 0) + 1} Ready!`
    padSub = `${wallState.racers.length}/${maxP} cats in ${gameLabel(activeGame)} · Waiting for players${lobbyTimerSuffix}`
  } else if (wallState.phase === 'lobby' && !inRace) {
    padTitle = joining ? 'Joining Lobby…' : `Join ${gameLabel(activeGame)} Lobby`
    padSub = `${wallState.racers.length}/${maxP} cats lined up · Tap to join!${lobbyTimerSuffix}`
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }} role="tablist" aria-label="Play mode">
            {(
              [
                { id: 'cat', label: 'My Cat' },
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
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {m.label}
                </button>
              )
            })}
          </div>

          {playMode === 'cat' ? (
            <CatActionPad cat={cat} connected={connected} onAction={sendCatAction} />
          ) : playMode === 'solo' ? (
            <SoloArcade cat={cat} onReward={handleSoloReward} />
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

      {wallState.phase === 'lobby' ? (
        <div
          role="group"
          aria-label="Quick cafe cat actions while waiting"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}
        >
          {(
            [
              { id: 'sip', label: '☕ Sip' },
              { id: 'happy', label: '💖 Happy' },
              { id: 'hop', label: '🐾 Hop' },
              { id: 'loaf', label: '🍞 Loaf' },
              { id: 'nap', label: '💤 Nap' },
            ] as const
          ).map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={!connected}
              onClick={() => sendCatAction(a.id)}
              style={{
                padding: '6px 10px',
                borderRadius: 999,
                border: '2px solid #dbe4ff',
                background: '#ffffff',
                color: '#1a2340',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: connected ? 'pointer' : 'not-allowed',
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* Phone-Played Live 60fps Game Stage (Portrait + Landscape Handheld Console, projected to Kennko Wall) */}
      {inRace && (wallState.phase === 'countdown' || wallState.phase === 'racing' || wallState.phase === 'podium') ? (
        <PhoneGameStage
          game={activeGame}
          wallState={wallState}
          cat={cat}
          realtime={realtimeSenderRef.current}
          remotePlayerPacketsRef={remotePlayerPacketsRef}
          remoteDuelFramesRef={remoteDuelFramesRef}
          remoteDuelInputsRef={remoteDuelInputsRef}
        />
      ) : wallState.phase === 'idle' && (playMode === 'solo' || playMode === 'cat') ? null : (
        <div style={{ display: 'grid', gap: 8 }}>
          <button
            type="button"
            className="play-pad"
            disabled={!canJoin}
            onClick={handleJoin}
          >
            <span>
              <span className="play-pad-title">{padTitle}</span>
              <span className="play-pad-sub">{padSub}</span>
            </span>
          </button>
          {isLobbyOwner ? (
            <button
              type="button"
              disabled={!connected || closingLobby}
              onClick={handleCloseLobby}
              style={{
                minHeight: 46,
                borderRadius: 14,
                border: '2px solid #dc2626',
                background: '#fff5f5',
                color: '#b91c1c',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: connected && !closingLobby ? 'pointer' : 'not-allowed',
                opacity: connected && !closingLobby ? 1 : 0.65,
              }}
            >
              {closingLobby ? 'Closing Lobby…' : '✕ Close Lobby'}
            </button>
          ) : null}
        </div>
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
