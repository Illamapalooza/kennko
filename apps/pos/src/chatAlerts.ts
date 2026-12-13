import type { ChatThreadSummary } from '@kennko/core'

/**
 * Given the previously seen unread customer message IDs and the latest thread list,
 * returns the updated set and whether a chime should play (at least one genuinely new
 * unread customer message appeared since the last poll).
 */
export function nextChatAlerts(
  seen: Set<string>,
  threads: ChatThreadSummary[],
  initialized: boolean,
): { nextSeen: Set<string>; shouldChime: boolean } {
  const nextSeen = new Set(seen)
  let shouldChime = false
  for (const t of threads) {
    if (!t.unread || t.lastMessageRole !== 'customer' || !t.lastMessageId) continue
    if (!nextSeen.has(t.lastMessageId)) {
      nextSeen.add(t.lastMessageId)
      if (initialized) shouldChime = true
    }
  }
  return { nextSeen, shouldChime }
}
