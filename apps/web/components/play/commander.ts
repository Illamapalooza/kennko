export type CommanderTable = { port?: number; id: string; online: number; free: number; markers: string[]; open: boolean }

// A random marker identifies this browser in one lobby. It grants no seat access.
const memory = new Map<string, string>()
export function browserMarker(customer: string, table: string) {
  const key = 'kennko-commander:' + customer
  try {
    const saved = localStorage.getItem(key)
    if (saved?.startsWith(table + '/')) return saved.slice(table.length + 1)
  } catch { /* private browsing */ }
  const id = key + '/' + table
  const marker = memory.get(id) ?? crypto.randomUUID()
  memory.set(id, marker)
  try { localStorage.setItem(key, table + '/' + marker) } catch { /* use memory */ }
  return marker
}

export function commanderAction(table: CommanderTable | undefined, marker: string | null) {
  if (marker && Array.isArray(table?.markers) && table.markers.includes(marker)) return 'Resume table'
  return table && table.online > 0 ? 'Join table' : 'Start table'
}
