'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isWallGame, shownLook, TABLE_GAMES, WALL_GAMES, wallGameTitle, type CatMess, type ShownLook } from '@kennko/core'
import { CatCanvas } from '@/components/account/CatCanvas'
import { catLabel } from '@/app/account/cat'
import { getBrowserClient } from '@/lib/supabase/client'
import { SoloArcade } from './SoloArcade'
import { canSeal, createSeat, type Seat, type TableList, type TableView } from '@/lib/cafe/tables/link.mjs'
import { createSigner } from '@/lib/cafe/tables/sign.mjs'
import type { CommanderTable } from './commander'
import { TablePicker, TableRoom } from './TableRoom'
import { PhoneGameStage, type ArcadeGame, type WallGameState, type RealtimeSender } from './PhoneGameStage'

type PlayMode = 'solo' | 'duel' | 'party'
type Section = 'quick' | 'board' | 'party' | 'night'

const HERE_EVERY_MS = 8000
const PING_EVERY_MS = 10_000

type WallDerbyState = WallGameState

/** One quick game somewhere in the shop. cats: whose phones are in it. wall: it has the big screen. */
type RoomRow = {
  id: string
  game: string
  mode: 'duel' | 'party'
  phase: WallGameState['phase']
  code: string | null
  host: string | null
  cats: string[]
  players: number
  max: number
  wall: boolean
}
type RoomList = { commanderTable?: CommanderTable; commanderHost?: string; rooms: RoomRow[]; wall: string | null; max: number }

const NO_GAME: WallDerbyState = { game: 'derby', phase: 'idle', raceId: null, remainingMs: 0, winner: null, racers: [] }

type RewardPayload = {
  customerId: string
  rank: number
  arcadePointsEarned?: number
  pointsAwarded: number
  todayPointsEarned: number
  derbyWins: number
  unlockedScarfNow: boolean
  /** How messy the cat is after the game. Absent = an older API or wall. */
  mess?: CatMess
}

export type LeaderboardRow = {
  catName: string
  arcadePoints?: number
  bestTimeMs?: number
  wins?: number
}

export type DerbyControllerProps = {
  channel: string
  cat: { customerId: string; name: string; look: ShownLook }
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

const gamesFor = (mode: 'duel' | 'party') => WALL_GAMES.filter((g) => (g.modes as readonly string[]).includes(mode))

export function DerbyController({
  channel: channelName,
  cat: joinedCat,
  initialTodayPoints,
  dailyPointCap,
  initialWins,
  scarfWinsRequired,
  initialUnlockedScarf,
  initialLeaderboard,
}: DerbyControllerProps) {
  // A game can clean the cat while this page is open: `mess` follows the last game, and `bathFrom` plays the bath once.
  const [mess, setMess] = useState<CatMess>(joinedCat.look.mess ?? 0)
  const [bathFrom, setBathFrom] = useState(0)
  const cat = useMemo(() => {
    const { mess: _before, ...look } = joinedCat.look
    return { ...joinedCat, look: shownLook(look, mess) }
  }, [joinedCat, mess])
  const messRef = useRef(mess)
  const takeMess = useCallback((next: CatMess | undefined) => {
    if (next === undefined || next === messRef.current) return
    if (next === 0) setBathFrom(messRef.current)
    messRef.current = next
    setMess(next)
  }, [])

  const [connected, setConnected] = useState(false)
  const [wallState, setWallState] = useState<WallDerbyState>(NO_GAME)
  // null: a wall from before games could run side by side. It has one quick game at a time, on the shared channel.
  const [roomList, setRoomList] = useState<RoomList | null>(null)
  const [wantedRoom, setWantedRoom] = useState<string | null>(null) // just tapped, so its channel is ready by the time we are in
  const [todayPoints, setTodayPoints] = useState(initialTodayPoints)
  const [wins, setWins] = useState(initialWins)
  const [unlockedScarf, setUnlockedScarf] = useState(initialUnlockedScarf)
  const [justUnlocked, setJustUnlocked] = useState(false)
  const [lastAward, setLastAward] = useState<number | null>(null)
  const [joining, setJoining] = useState(false)
  const [closingLobby, setClosingLobby] = useState(false)
  const [quitting, setQuitting] = useState(false)
  const [starting, setStarting] = useState(false)
  const [playMode, setPlayMode] = useState<PlayMode>('duel')
  const [selectedGame, setSelectedGame] = useState<ArcadeGame>('tanks')
  const [roomCodeInput, setRoomCodeInput] = useState('')

  const [section, setSection] = useState<Section>('quick')
  const [tableList, setTableList] = useState<TableList | null>(null)
  const [table, setTable] = useState<TableView | null>(null)
  const [tableNote, setTableNote] = useState<string | null>(null)
  const [tableReward, setTableReward] = useState<string | null>(null)
  const seatRef = useRef<Seat | null>(null)
  const savedRaceRef = useRef<string | null>(null)

  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserClient>['channel']> | null>(null)
  const roomChannelRef = useRef<typeof channelRef.current>(null)
  const remotePlayerPacketsRef = useRef<Array<Record<string, unknown>>>([])
  const remoteDuelFramesRef = useRef<Array<Record<string, unknown>>>([])
  const remoteDuelInputsRef = useRef<Array<Record<string, unknown>>>([])
  // Signed, so no other phone in the shop can play or start a match in this cat's name.
  const [signer] = useState(() => createSigner((event, payload) => {
    const ch = event === 'derby_join' ? channelRef.current : (roomChannelRef.current ?? channelRef.current)
    void ch?.send({ type: 'broadcast', event, payload })
  }))
  const realtimeSenderRef = useRef<RealtimeSender>({ send: (event, payload) => void signer.send(event, payload) })

  const activeGame: ArcadeGame = isWallGame(wallState.game) ? wallState.game : 'derby'
  const me = wallState.racers.find((r) => !r.isBot && r.id === cat.customerId) ?? null
  const inRace = Boolean(me)

  useEffect(() => {
    if (inRace) setJoining(false)
  }, [inRace])

  useEffect(() => {
    if (!inRace) setQuitting(false)
    if (wallState.phase === 'lobby') {
      setLastAward(null)
      setJustUnlocked(false)
    } else {
      setClosingLobby(false)
      setStarting(false)
    }
  }, [wallState.phase, wallState.raceId, inRace])

  const takeReward = useCallback((mine: RewardPayload) => {
    setTodayPoints(mine.todayPointsEarned)
    setWins(mine.derbyWins)
    setLastAward(mine.pointsAwarded)
    takeMess(mine.mess)
    if (mine.unlockedScarfNow) {
      setUnlockedScarf(true)
      setJustUnlocked(true)
    }
  }, [takeMess])

  const catRef = useRef(cat)
  catRef.current = cat

  const myRoom = roomList?.rooms.find((x) => x.cats.includes(cat.customerId)) ?? null
  const roomId = myRoom?.id ?? wantedRoom
  const hasRooms = roomList !== null

  // A match's own messages: on its room's channel, or on the shared one with an older wall.
  const hearMatch = useCallback((ch: NonNullable<typeof channelRef.current>, onState: (state: WallDerbyState) => void) => {
    ch.on('broadcast', { event: 'derby_state' }, ({ payload }) => {
      if (payload && typeof payload === 'object') onState(payload as WallDerbyState)
    })
    const keep = (event: string, ref: typeof remotePlayerPacketsRef, max: number) =>
      ch.on('broadcast', { event }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return
        ref.current.push(payload as Record<string, unknown>)
        if (ref.current.length > max) ref.current.splice(0, max / 2)
      })
    keep('player_state', remotePlayerPacketsRef, 48)
    keep('duel_frame', remoteDuelFramesRef, 24)
    keep('duel_input', remoteDuelInputsRef, 48)
  }, [])

  useEffect(() => {
    if (!roomId) return
    const supabase = getBrowserClient()
    const ch = supabase.channel(`${channelName}:${roomId}`, { config: { broadcast: { self: false, ack: false } } })
    roomChannelRef.current = ch
    let heard = false
    hearMatch(ch, (state) => { heard = true; setWallState(state) })
    const ask = () => void ch.send({ type: 'broadcast', event: 'derby_ping', payload: {} })
    const asker = setInterval(() => { if (!heard) ask() }, 1000)
    ch.subscribe((status) => { if (status === 'SUBSCRIBED') ask() })
    return () => {
      clearInterval(asker)
      roomChannelRef.current = null
      void supabase.removeChannel(ch)
      for (const ref of [remotePlayerPacketsRef, remoteDuelFramesRef, remoteDuelInputsRef]) ref.current = []
      setWallState(NO_GAME)
    }
  }, [channelName, roomId, hearMatch])

  useEffect(() => {
    if (myRoom) { setWantedRoom(null); return }
    if (!wantedRoom) return
    const t = setTimeout(() => { setWantedRoom(null); setJoining(false) }, 5000) // it filled up or closed first
    return () => clearTimeout(t)
  }, [myRoom, wantedRoom])

  useEffect(() => {
    const supabase = getBrowserClient()
    const ch = supabase.channel(channelName, {
      config: { broadcast: { self: false, ack: false } },
    })
    channelRef.current = ch

    let rooms = false
    hearMatch(ch, (state) => { if (!rooms) setWallState(state) })
    ch.on('broadcast', { event: 'derby_rooms' }, ({ payload }) => {
      const list = payload as RoomList | null
      if (!Array.isArray(list?.rooms)) return
      if (!rooms) setWallState(NO_GAME) // whatever an older wall said last
      rooms = true
      setRoomList(list)
    })

    ch.on('broadcast', { event: 'derby_rewards' }, ({ payload }) => {
      const list = (payload as { rewards?: RewardPayload[] } | null)?.rewards
      const mine = list?.find((r) => r.customerId === cat.customerId)
      if (!mine) return
      takeReward(mine)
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
          takeReward(mine)
        })
        .catch(() => { /* best effort */ })
    })

    // Board and party games: a private line to the wall over the same channel.
    let store: Storage | null = null
    try { store = window.localStorage } catch { /* blocked: a reload loses the seat, nothing else */ }
    const { customerId: id, name, look } = catRef.current
    const seat = canSeal()
      ? createSeat({
          me: { id, name, look },
          store,
          send: (event, payload) => void ch.send({ type: 'broadcast', event, payload }),
          onList: setTableList,
          onView: (v) => { setTable(v); setTableNote(null) },
          onNote: setTableNote,
        })
      : null
    seatRef.current = seat
    for (const event of ['table_list', 'table_view']) ch.on('broadcast', { event }, ({ payload }) => void seat?.receive(event, payload))
    const ping = () => void ch.send({ type: 'broadcast', event: 'table_ping', payload: {} })
    let heard = false
    ch.on('broadcast', { event: 'table_list' }, () => { heard = true })
    const pinger = setInterval(() => { if (!heard) ping() }, PING_EVERY_MS)

    const refreshRooms = () => {
      if (!document.hidden) void ch.send({ type: 'broadcast', event: 'derby_ping', payload: { customerId: cat.customerId } })
    }
    document.addEventListener('visibilitychange', refreshRooms)
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setConnected(true)
        ping()
        refreshRooms()
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        setConnected(false)
      }
    })

    return () => {
      document.removeEventListener('visibilitychange', refreshRooms)
      clearInterval(pinger)
      seat?.close()
      seatRef.current = null
      channelRef.current = null
      void supabase.removeChannel(ch)
    }
  }, [channelName, cat.customerId, takeReward, hearMatch])

  const say = useCallback((m: Record<string, unknown>) => {
    setTableNote(null)
    void seatRef.current?.say(m)
  }, [])

  // At a table the phone tells the wall it is still here, and its screen stays on: people look up and talk for minutes.
  const seated = table !== null
  useEffect(() => {
    if (!seated || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null, done = false
    const stayOn = async () => {
      if (document.hidden || (lock && !lock.released)) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (done) void lock.release()
      } catch { /* low battery, or not allowed: the screen just sleeps as usual */ }
    }
    void stayOn()
    document.addEventListener('visibilitychange', stayOn)
    return () => { done = true; document.removeEventListener('visibilitychange', stayOn); void lock?.release() }
  }, [seated])
  useEffect(() => {
    if (!seated) return
    const here = () => { if (!document.hidden) void seatRef.current?.here() }
    const t = setInterval(here, HERE_EVERY_MS)
    document.addEventListener('visibilitychange', here)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', here) }
  }, [seated])

  // The wall hands the result to those who played; every phone sends it, and the first one is saved.
  const result = table?.result ?? null
  const mySeat = table?.seat ?? 0
  useEffect(() => {
    if (!result) { setTableReward(null); return }
    if (savedRaceRef.current === result.raceId) return
    savedRaceRef.current = result.raceId
    const save = async (triesLeft: number): Promise<void> => {
      try {
        const res = await fetch('/api/derby/races', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result) })
        const data = (res.ok ? await res.json() : null) as { rewards?: RewardPayload[] } | null
        const mine = data?.rewards?.find((x) => x.customerId === cat.customerId)
        if (mine) {
          takeReward(mine)
          setTableReward(mine.arcadePointsEarned ? `+${mine.arcadePointsEarned} Arcade points` : 'No points this time')
          return
        }
      } catch { /* try once more */ }
      if (triesLeft > 0) { setTimeout(() => void save(triesLeft - 1), 2500); return }
      setTableReward('Your points could not be saved')
    }
    setTimeout(() => void save(1), Math.max(0, mySeat) * 350)
  }, [result, mySeat, cat.customerId, takeReward])

  const handleSoloReward = useCallback(
    (mine: {
      arcadePointsEarned: number
      pointsAwarded: number
      todayPointsEarned: number
      derbyWins: number
      unlockedScarfNow: boolean
      mess?: CatMess
    }) => {
      takeMess(mine.mess)
      setTodayPoints(mine.todayPointsEarned)
      setWins(mine.derbyWins)
      setLastAward(mine.pointsAwarded)
      if (mine.unlockedScarfNow) {
        setUnlockedScarf(true)
        setJustUnlocked(true)
      }
    },
    [takeMess],
  )

  /** The host may start before the lobby is full; computer cats take the empty seats. */
  function handleStart() {
    if (!connected || wallState.phase !== 'lobby') return
    setStarting(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15)
    void signer.send('derby_start', { customerId: cat.customerId, raceId: wallState.raceId })
    setTimeout(() => setStarting(false), 1500) // a lost message leaves the button ready to try again
  }

  function handleCloseLobby() {
    if (!connected || wallState.phase !== 'lobby') return
    setClosingLobby(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
    const sendClose = () =>
      void signer.send('derby_close_lobby', { customerId: cat.customerId, raceId: wallState.raceId })
    sendClose()
    setTimeout(() => {
      setClosingLobby((still) => {
        if (still) sendClose()
        return still
      })
    }, 1200)
  }

  function handleQuitGame() {
    if (!connected || !inRace) return
    setQuitting(true)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
    const sendQuit = () =>
      void signer.send('derby_quit', { customerId: cat.customerId, raceId: wallState.raceId })
    sendQuit()
    setTimeout(() => {
      setQuitting((still) => {
        if (still) sendQuit()
        return still
      })
    }, 1200)
  }

  /** Puts this room on the big screen, or takes it off. */
  function handleShow() {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
    void signer.send('derby_show', { customerId: cat.customerId })
  }

  /** room: one from the list. Without it this opens a new lobby (or, on an older wall, joins the only one). */
  function handleJoin(room?: RoomRow) {
    if (!connected) return
    setJoining(true)
    if (room) setWantedRoom(room.id)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15)
    const chosenGame: ArcadeGame = wallState.phase === 'idle' ? selectedGame : activeGame
    const chosenMode = wallState.phase === 'idle' ? (playMode === 'duel' ? 'duel' : 'party') : (wallState.mode ?? 'party')
    const cleanCode = roomCodeInput.trim().toUpperCase().slice(0, 4)
    const sendJoin = () =>
      void signer.send('derby_join', {
        customerId: cat.customerId,
        name: cat.name,
        look: cat.look,
        game: room?.game ?? chosenGame,
        mode: room?.mode ?? chosenMode,
        rooms: 1,
        ...(room ? { room: room.id } : cleanCode ? { roomCode: cleanCode } : {}),
      })
    sendJoin()
    setTimeout(() => {
      setJoining((still) => {
        if (still) sendJoin()
        return still
      })
    }, 1500)
    if (!room) setTimeout(() => setJoining(false), 5000)
  }

  const secondsLeft = Math.max(0, Math.ceil(wallState.remainingMs / 1000))
  const lobbyMins = Math.floor(secondsLeft / 60)
  const lobbySecs = String(secondsLeft % 60).padStart(2, '0')
  const lobbyTimerSuffix = secondsLeft > 0 ? ` · ${wallState.autoStart ? 'Starts' : 'Closes'} in ${lobbyMins}:${lobbySecs}` : ''
  const maxP = wallState.maxPlayers ?? 6
  const partyOn = !hasRooms && Boolean(tableList?.busy)
  const lobbies = (roomList?.rooms ?? []).filter((x) => x.phase === 'lobby' && x.players < x.max && !x.cats.includes(cat.customerId))
  const allTaken = roomList !== null && roomList.rooms.length >= roomList.max
  const onWall = !hasRooms || Boolean(myRoom?.wall)
  const wallTitle = roomList?.wall ?? null
  const canJoin = connected && !partyOn && (wallState.phase === 'idle' || wallState.phase === 'lobby') && !inRace && !myRoom && !allTaken
  const isLobbyOwner =
    wallState.phase === 'lobby' &&
    Boolean(wallState.lobbyOwnerId) &&
    wallState.lobbyOwnerId === cat.customerId

  const quick = inRace || section === 'quick'
  const shownGame: ArcadeGame = wallState.phase === 'idle' ? selectedGame : activeGame
  let padTitle = joining ? 'Opening Lobby…' : 'Open Lobby'
  let padSub = connected
    ? joining
      ? `Starting ${wallGameTitle(shownGame)}…`
      : wallTitle
        ? `${wallTitle} has the wall, so this one plays on your phones`
        : `Start ${wallGameTitle(shownGame)} and line your cat up on the wall!`
    : 'Connecting to Kennko Wall…'

  if (allTaken && wallState.phase === 'idle') {
    padTitle = 'Every room is taken'
    padSub = 'Join a lobby above, or try again in a few minutes'
  } else if (partyOn && wallState.phase === 'idle') {
    padTitle = 'Wall is busy'
    padSub = 'A party game is on. Join it under Party games, or play solo'
  } else if (wallState.phase === 'lobby' && inRace) {
    padTitle = activeGame === 'tanks' || activeGame === 'wild' || activeGame === 'smash' ? 'You’re in!' : `Lane ${(me?.lane ?? 0) + 1} Ready!`
    padSub = `${wallState.racers.length}/${maxP} cats in ${wallGameTitle(activeGame)} · Waiting for players${lobbyTimerSuffix}`
  } else if (wallState.phase === 'lobby' && !inRace) {
    padTitle = joining ? 'Joining Lobby…' : `Join ${wallGameTitle(activeGame)} Lobby`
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
    // Only a wall app from before 2026-12-24 still sends this.
    padTitle = `Next Game in ${secondsLeft}s`
    padSub = 'The wall is getting ready'
  }

  const hudBadge = me
    ? activeGame === 'derby'
      ? `${ordinal(me.rank)} · ${Math.round(me.progress)}%`
      : activeGame === 'smash'
        ? `${ordinal(me.rank)} · ${me.score ?? 0} ${me.score === 1 ? 'KO' : 'KOs'}`
      : `${ordinal(me.rank)} · ${me.score ?? 0} ${activeGame === 'tanks' ? (me.score === 1 ? 'win' : 'wins') : activeGame === 'wild' ? 'damage' : 'pts'}`
    : connected
      ? (hasRooms ? 'Ready to play' : 'Live on Wall')
      : 'Connecting…'

  if (table) {
    return (
      <div className="play-wrap">
        <TableRoom view={table} reward={tableReward} note={tableNote} say={say} />
      </div>
    )
  }

  const waiting = (kind: Section) => kind === 'quick' ? lobbies.length > 0 : (tableList?.tables ?? []).some((x) => x.phase === 'lobby' && x.players < x.max && TABLE_GAMES.some((g) => g.id === x.game && g.kind === kind))

  return (
    <div className="play-wrap">
      <div className="play-game-badge">
        {wallState.phase === 'idle' || !quick ? 'Arcade' : wallGameTitle(activeGame)}
      </div>

      <div className="play-hud">
        <CatCanvas look={cat.look} bathFrom={mess ? 0 : bathFrom} label={catLabel(cat.name, cat.look, {})} scale={4} />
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

      {!inRace ? (
        <div className="arcade-sections" role="tablist" aria-label="Arcade sections">
          {(
            [
              { id: 'quick', label: 'Quick games' },
              { id: 'board', label: 'Board games' },
              { id: 'party', label: 'Party games' },
              { id: 'night', label: 'Game Night' },
            ] as const
          ).map((x) => (
            <button key={x.id} type="button" role="tab" className="arcade-section" aria-selected={section === x.id} onClick={() => setSection(x.id)}>
              {x.label}
              {waiting(x.id) ? <i className="arcade-dot" role="img" aria-label="A game is waiting for players" /> : null}
            </button>
          ))}
        </div>
      ) : null}

      {tableNote ? <p className="order-error" role="alert">{tableNote}</p> : null}

      {!inRace && section !== 'quick' ? (
        <TablePicker customer={cat.customerId} commanderTable={roomList?.commanderTable} commanderHost={roomList?.commanderHost} key={section} kind={section} list={tableList} arcadeBusy={!hasRooms && wallState.phase !== 'idle'} wallTitle={wallTitle} say={say} />
      ) : null}

      {quick && wallState.phase === 'idle' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          {lobbies.length > 0 ? (
            <ul className="table-open" aria-label="Open lobbies">
              {lobbies.map((x) => (
                <li key={x.id}>
                  <span>
                    <strong>{isWallGame(x.game) ? wallGameTitle(x.game) : 'Game'}</strong>
                    {x.host ? `${x.host} is waiting` : 'Kennko opened this'}, {x.players} of {x.max} in{x.wall ? ', on the wall' : ''}
                  </span>
                  <button type="button" className="table-btn is-go" disabled={!connected || joining} onClick={() => handleJoin(x)}>Join</button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="arcade-modes" role="tablist" aria-label="How many players">
            {(
              [
                { id: 'solo', label: 'Solo' },
                { id: 'duel', label: '2 players' },
                { id: 'party', label: 'Group' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                className="arcade-mode"
                aria-selected={playMode === m.id}
                onClick={() => {
                  setPlayMode(m.id)
                  if (m.id !== 'solo' && !gamesFor(m.id).some((g) => g.id === selectedGame)) setSelectedGame('tanks')
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {playMode === 'solo' ? (
            <SoloArcade cat={cat} onReward={handleSoloReward} />
          ) : (
            <>
              <div className="arcade-games" role="group" aria-label="Choose a game">
                {gamesFor(playMode).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className="arcade-game"
                    aria-pressed={selectedGame === g.id}
                    onClick={() => setSelectedGame(g.id)}
                  >
                    <span aria-hidden="true">{g.icon}</span>
                    {g.title}
                  </button>
                ))}
              </div>
              <p className="arcade-how" role="status">{WALL_GAMES.find((g) => g.id === selectedGame)?.how}</p>
              {playMode === 'duel' ? (
                <input
                  className="arcade-code"
                  type="text"
                  maxLength={4}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="Room code (optional)"
                  aria-label="Room code"
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {bathFrom && !mess ? (
        <div className="play-banner" role="status">🫧 {cat.name} is all clean! Thanks for playing.</div>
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
          onQuit={handleQuitGame}
          quitting={quitting}
          onWall={onWall}
          wallTitle={wallTitle}
          onShow={hasRooms ? handleShow : undefined}
        />
      ) : !quick || (wallState.phase === 'idle' && playMode === 'solo') ? null : (
        <div className={wallState.phase === 'idle' ? 'play-dock' : undefined} style={{ display: 'grid', gap: 8 }}>
          <button
            type="button"
            className={`play-pad${wallState.phase === 'idle' ? ' is-docked' : ''}`}
            disabled={!canJoin}
            onClick={() => handleJoin()}
          >
            <span>
              <span className="play-pad-title">{padTitle}</span>
              <span className="play-pad-sub">{padSub}</span>
            </span>
          </button>
          {isLobbyOwner ? (
            <button type="button" className="btn btn-primary" disabled={!connected || starting} onClick={handleStart}>
              {starting ? 'Starting…' : wallState.racers.length < 2 ? 'Start now against computer cats' : 'Start now'}
            </button>
          ) : null}
          {isLobbyOwner && hasRooms && (onWall || !wallTitle) ? (
            <button type="button" className="table-btn" aria-pressed={onWall} disabled={!connected} onClick={handleShow}>
              {onWall ? 'Take off the wall' : 'Show on wall'}
            </button>
          ) : null}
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
          ) : wallState.phase === 'lobby' && inRace ? (
            <button
              type="button"
              disabled={!connected || quitting}
              onClick={handleQuitGame}
              style={{
                minHeight: 46,
                borderRadius: 14,
                border: '2px solid #dc2626',
                background: '#fff5f5',
                color: '#b91c1c',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: connected && !quitting ? 'pointer' : 'not-allowed',
                opacity: connected && !quitting ? 1 : 0.65,
              }}
            >
              {quitting ? 'Leaving Lobby…' : '✕ Leave Lobby'}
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
