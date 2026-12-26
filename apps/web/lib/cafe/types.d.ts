declare module '@/lib/cafe/scene/scene.mjs' {
  export function createScene(
    canvas: HTMLCanvasElement,
    tagLayer: HTMLElement,
    options?: { manilaHour?: () => number; clock?: () => number; theme?: string },
  ): {
    sync(orders: unknown[], baristas: number, initial?: boolean, visitors?: unknown[], baristaCats?: unknown[]): void
    setTheme(themeId?: string): string
    setAmbient(on: boolean): void
    destroy(): void
  }
}

declare module '@/lib/cafe/scene/logic.mjs' {
  export type WallBoardOrder = {
    id: number
    number: number
    series: 'C' | 'W'
    label?: string
    isMine?: boolean
    name: string
    items: { name: string; qty: number }[]
    status: 'queued' | 'preparing' | 'serving' | 'done' | 'cancelled'
    fulfilment?: string
    prepStatus?: string
    createdAt: number
    updatedAt: number
  }
  export function boardView(
    orders: WallBoardOrder[],
    cap: number,
  ): {
    queued: { shown: WallBoardOrder[]; more: number }
    preparing: { shown: WallBoardOrder[]; more: number }
    serving: { shown: WallBoardOrder[]; more: number }
  }
  export function deliveryView(orders: WallBoardOrder[]): WallBoardOrder[]
  export function itemsLabel(items: { name: string; qty: number }[]): string
}

declare module '@/lib/cafe/tables/link.mjs' {
  export type TableRow = { id: string; game: string; phase: 'lobby' | 'play' | 'over'; host: string; players: number; max: number }
  export type TableList = { tables: TableRow[]; busy: boolean }
  export type TableView = {
    table: string
    game: string
    title: string
    kind: 'board' | 'party' | 'night'
    phase: 'lobby' | 'play' | 'over'
    own: boolean
    seat: number
    hosting: boolean
    plays: boolean
    players: { name: string; look: Record<string, string> }[]
    host: string
    min: number
    max: number
    shown: boolean
    /** Whether this table has the wall, or could. Missing on a wall from before games could run side by side. */
    wall?: 'here' | 'free' | 'taken'
    /** Off the wall: what the wall would show, which everyone at the table may see. */
    all?: string
    /** Computer cats that will join when it starts, for games where the owner may choose. */
    bots?: number
    /** Phones that have gone quiet. covered: the computer is playing for that cat. */
    quiet?: { seat: number; name: string; covered: boolean }[]
    html?: string
    control?: string
    over?: boolean
    /** It ended too quickly to earn anything. */
    short?: boolean
    setup?: boolean
    turn?: boolean
    left: number | null
    result?: { raceId: string; entries: { customerId: string; rank: number }[] }
  }
  export type Seat = {
    say(m: Record<string, unknown>): Promise<unknown>
    here(): Promise<unknown>
    receive(event: string, payload: unknown): Promise<unknown>
    close(): void
  }
  export function canSeal(): boolean
  export function createSeat(options: {
    send(event: string, payload: unknown): void
    me: { id: string; name: string; look: unknown }
    store?: Pick<Storage, 'getItem' | 'setItem'> | null
    onList?(list: TableList): void
    onView?(view: TableView | null): void
    onNote?(text: string): void
  }): Seat
}

declare module '@/lib/cafe/tables/faces.mjs' {
  export function setFaces(el: HTMLElement, players: { look: Record<string, string> }[]): void
}

declare module '@/lib/cafe/tables/strokes.mjs' {
  export const INKS: string[]
  export const INK_NAMES: string[]
  export const POINTS_MAX: number
  export function lineAttrs(line: number[]): { d: string; stroke: string; width: number }
}

declare module '@/lib/cafe/tables/sign.mjs' {
  export function createSigner(send: (event: string, payload: Record<string, unknown>) => void): {
    send(event: string, payload: Record<string, unknown>): Promise<unknown>
  }
}
