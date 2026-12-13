import {
  isShopOpenNow,
  type ChatActiveOrder,
  type ChatMessage,
  type ChatSenderRole,
  type ChatThreadStatus,
  type ChatThreadSummary,
  type CustomerChatSnapshot,
  type PrepStatus,
  type StaffChatThreadsSnapshot,
} from '@kennko/core'
import type postgres from 'postgres'
import type { AuthAdmin } from '../auth-admin.js'
import { apiError } from '../http.js'
import { hit } from '../rate-limit.js'
import { readShopStatus, updateShopStatus } from '../shop/status.js'

const MAX_BODY_LEN = 500
const CUSTOMER_RATE_LIMIT_PER_MIN = 8
const MESSAGE_LIMIT = 50
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000

function manilaBusinessDay(now: Date): string {
  return new Date(now.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10)
}

function cleanBody(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length === 0) throw apiError(400, 'INVALID_BODY', 'Message cannot be empty')
  if (trimmed.length > MAX_BODY_LEN) {
    throw apiError(400, 'INVALID_BODY', `Message must be ${MAX_BODY_LEN} characters or fewer`)
  }
  return trimmed
}

type MessageRow = {
  id: string
  thread_id: string
  sender_role: ChatSenderRole
  sender_name: string
  body: string
  created_at: Date
}

function toMessage(r: MessageRow): ChatMessage {
  return {
    id: r.id,
    threadId: r.thread_id,
    senderRole: r.sender_role,
    senderName: r.sender_name,
    body: r.body,
    createdAt: new Date(r.created_at).toISOString(),
  }
}

async function resolveCustomerDisplayName(
  sql: postgres.Sql,
  authAdmin: AuthAdmin,
  userId: string,
): Promise<string> {
  const [cust] = await sql<{ display_name: string }[]>`
    select display_name from customers where id = ${userId}`
  if (cust?.display_name?.trim()) return cust.display_name.trim().slice(0, 40)

  try {
    const authUser = await authAdmin.getUser(userId)
    const metaName = authUser?.name?.trim()
    if (metaName) return metaName.slice(0, 40)
    const emailPrefix = authUser?.email?.split('@')[0]?.trim()
    if (emailPrefix) return emailPrefix.slice(0, 40)
  } catch {
    // Fall back to generic label if auth admin lookup fails.
  }
  return 'Kennko Guest'
}

export async function getCustomerChat(
  sql: postgres.Sql,
  userId: string,
  now: Date,
  afterIso?: string,
): Promise<CustomerChatSnapshot> {
  const shopStatus = await readShopStatus(sql)
  const openNow = isShopOpenNow(shopStatus, now.getTime())
  const barBusy = Boolean(shopStatus.barBusy)

  const [thread] = await sql<{
    id: string
    status: ChatThreadStatus
    last_customer_read_at: Date | null
  }[]>`
    select id, status, last_customer_read_at
    from chat_threads
    where customer_user_id = ${userId}`

  if (!thread) {
    return {
      openNow,
      barBusy,
      closingTime: shopStatus.closingTime,
      threadId: null,
      status: 'open',
      hasUnread: false,
      messages: [],
    }
  }

  const afterDate = afterIso && !Number.isNaN(Date.parse(afterIso)) ? new Date(afterIso) : null
  const rows = afterDate
    ? await sql<MessageRow[]>`
        select id, thread_id, sender_role, sender_name, body, created_at
        from chat_messages
        where thread_id = ${thread.id} and created_at > ${afterDate}
        order by created_at asc
        limit ${MESSAGE_LIMIT}`
    : (
        await sql<MessageRow[]>`
          select id, thread_id, sender_role, sender_name, body, created_at
          from chat_messages
          where thread_id = ${thread.id}
          order by created_at desc
          limit ${MESSAGE_LIMIT}`
      ).reverse()

  const [latestStaff] = await sql<{ created_at: Date }[]>`
    select created_at
    from chat_messages
    where thread_id = ${thread.id} and sender_role = 'staff'
    order by created_at desc
    limit 1`

  const hasUnread = Boolean(
    latestStaff &&
      (!thread.last_customer_read_at ||
        new Date(latestStaff.created_at).getTime() > new Date(thread.last_customer_read_at).getTime()),
  )

  return {
    openNow,
    barBusy,
    closingTime: shopStatus.closingTime,
    threadId: thread.id,
    status: thread.status,
    hasUnread,
    messages: rows.map(toMessage),
  }
}

export async function sendCustomerMessage(
  sql: postgres.Sql,
  authAdmin: AuthAdmin,
  userId: string,
  rawBody: string,
  now: Date,
): Promise<{ threadId: string; message: ChatMessage }> {
  const body = cleanBody(rawBody)
  const shopStatus = await readShopStatus(sql)
  if (!isShopOpenNow(shopStatus, now.getTime())) {
    throw apiError(409, 'SHOP_CLOSED', 'Kennko is closed right now. Chat opens when we are back!')
  }

  const ok = await hit(sql, `chat:customer:${userId}`, CUSTOMER_RATE_LIMIT_PER_MIN, now)
  if (!ok) {
    throw apiError(429, 'RATE_LIMITED', 'Please wait a moment before sending another message.')
  }

  const senderName = await resolveCustomerDisplayName(sql, authAdmin, userId)

  return sql.begin(async (tx) => {
    const [thread] = await tx<{ id: string }[]>`
      insert into chat_threads (
        customer_user_id, status, last_message_at, last_customer_message_at, last_customer_read_at, created_at, updated_at
      ) values (
        ${userId}, 'open', ${now}, ${now}, ${now}, ${now}, ${now}
      )
      on conflict (customer_user_id) do update set
        status = 'open',
        last_message_at = ${now},
        last_customer_message_at = ${now},
        last_customer_read_at = ${now},
        updated_at = ${now}
      returning id`

    const [msg] = await tx<MessageRow[]>`
      insert into chat_messages (thread_id, sender_role, sender_name, body, created_at)
      values (${thread!.id}, 'customer', ${senderName}, ${body}, ${now})
      returning id, thread_id, sender_role, sender_name, body, created_at`

    return { threadId: thread!.id, message: toMessage(msg!) }
  })
}

export async function markCustomerRead(sql: postgres.Sql, userId: string, now: Date): Promise<void> {
  await sql`
    update chat_threads
    set last_customer_read_at = ${now}, updated_at = ${now}
    where customer_user_id = ${userId}`
}

type ThreadListRow = {
  id: string
  customer_user_id: string
  status: ChatThreadStatus
  last_message_at: Date
  last_customer_message_at: Date | null
  last_staff_read_at: Date | null
  customer_name: string | null
  last_msg_id: string | null
  last_msg_body: string | null
  last_msg_role: ChatSenderRole | null
  last_customer_sender_name: string | null
}

export async function listStaffThreads(
  sql: postgres.Sql,
  statusFilter: 'open' | 'resolved' | 'all',
  now: Date,
): Promise<StaffChatThreadsSnapshot> {
  const shopStatus = await readShopStatus(sql)
  const openNow = isShopOpenNow(shopStatus, now.getTime())
  const barBusy = Boolean(shopStatus.barBusy)

  const rows =
    statusFilter === 'all'
      ? await sql<ThreadListRow[]>`
          select
            t.id,
            t.customer_user_id,
            t.status,
            t.last_message_at,
            t.last_customer_message_at,
            t.last_staff_read_at,
            c.display_name as customer_name,
            lm.id as last_msg_id,
            lm.body as last_msg_body,
            lm.sender_role as last_msg_role,
            lc.sender_name as last_customer_sender_name
          from chat_threads t
          left join customers c on c.id = t.customer_user_id
          left join lateral (
            select id, body, sender_role
            from chat_messages
            where thread_id = t.id
            order by created_at desc
            limit 1
          ) lm on true
          left join lateral (
            select sender_name
            from chat_messages
            where thread_id = t.id and sender_role = 'customer'
            order by created_at desc
            limit 1
          ) lc on true
          order by t.last_message_at desc
          limit 50`
      : await sql<ThreadListRow[]>`
          select
            t.id,
            t.customer_user_id,
            t.status,
            t.last_message_at,
            t.last_customer_message_at,
            t.last_staff_read_at,
            c.display_name as customer_name,
            lm.id as last_msg_id,
            lm.body as last_msg_body,
            lm.sender_role as last_msg_role,
            lc.sender_name as last_customer_sender_name
          from chat_threads t
          left join customers c on c.id = t.customer_user_id
          left join lateral (
            select id, body, sender_role
            from chat_messages
            where thread_id = t.id
            order by created_at desc
            limit 1
          ) lm on true
          left join lateral (
            select sender_name
            from chat_messages
            where thread_id = t.id and sender_role = 'customer'
            order by created_at desc
            limit 1
          ) lc on true
          where t.status = ${statusFilter}
          order by t.last_message_at desc
          limit 50`

  // Enrich with each customer's latest active order today (if any)
  const userIds = rows.map((r) => r.customer_user_id)
  const today = manilaBusinessDay(now)
  const activeOrders =
    userIds.length === 0
      ? []
      : await sql<{
          uid: string
          channel: string
          ticket_number: number
          prep_status: PrepStatus
          fulfilment: string
        }[]>`
          select distinct on (coalesce(customer_id, customer_user_id))
            coalesce(customer_id, customer_user_id) as uid,
            channel,
            ticket_number,
            prep_status,
            fulfilment
          from orders
          where coalesce(customer_id, customer_user_id) in ${sql(userIds)}
            and business_day = ${today}
            and prep_status in ('placed', 'preparing', 'ready', 'out_for_delivery')
          order by coalesce(customer_id, customer_user_id), created_at desc`

  const orderByUser = new Map<string, ChatActiveOrder>()
  for (const o of activeOrders) {
    const online = o.channel === 'online'
    orderByUser.set(o.uid, {
      number: o.ticket_number,
      series: online ? 'W' : 'C',
      label: online ? `W${o.ticket_number}` : `#${o.ticket_number}`,
      prepStatus: o.prep_status,
      fulfilment: o.fulfilment,
    })
  }

  let unreadCount = 0
  const threads: ChatThreadSummary[] = rows.map((r) => {
    const unread = Boolean(
      r.last_customer_message_at &&
        (!r.last_staff_read_at ||
          new Date(r.last_customer_message_at).getTime() > new Date(r.last_staff_read_at).getTime()),
    )
    if (unread) unreadCount++
    return {
      id: r.id,
      customerUserId: r.customer_user_id,
      customerName: r.customer_name?.trim() || r.last_customer_sender_name?.trim() || 'Kennko Customer',
      status: r.status,
      unread,
      lastMessageAt: new Date(r.last_message_at).toISOString(),
      lastCustomerMessageAt: r.last_customer_message_at ? new Date(r.last_customer_message_at).toISOString() : null,
      lastMessageBody: r.last_msg_body,
      lastMessageRole: r.last_msg_role,
      lastMessageId: r.last_msg_id,
      activeOrder: orderByUser.get(r.customer_user_id) ?? null,
    }
  })

  // Also count unread across all open threads when viewing 'resolved' so the badge stays accurate.
  if (statusFilter === 'resolved') {
    const [cnt] = await sql<{ n: number }[]>`
      select count(*)::int as n
      from chat_threads
      where status = 'open'
        and last_customer_message_at is not null
        and (last_staff_read_at is null or last_customer_message_at > last_staff_read_at)`
    unreadCount = cnt?.n ?? 0
  }

  return { openNow, barBusy, unreadCount, threads }
}

export async function getStaffThreadMessages(
  sql: postgres.Sql,
  threadId: string,
  now: Date,
): Promise<{ thread: { id: string; status: ChatThreadStatus; customerUserId: string }; messages: ChatMessage[] }> {
  const [thread] = await sql<{ id: string; status: ChatThreadStatus; customer_user_id: string }[]>`
    select id, status, customer_user_id from chat_threads where id = ${threadId}`
  if (!thread) throw apiError(404, 'NOT_FOUND', 'Chat thread not found')

  await sql`
    update chat_threads
    set last_staff_read_at = ${now}, updated_at = ${now}
    where id = ${threadId}`

  const rows = (
    await sql<MessageRow[]>`
      select id, thread_id, sender_role, sender_name, body, created_at
      from chat_messages
      where thread_id = ${threadId}
      order by created_at desc
      limit ${MESSAGE_LIMIT}`
  ).reverse()

  return {
    thread: { id: thread.id, status: thread.status, customerUserId: thread.customer_user_id },
    messages: rows.map(toMessage),
  }
}

export async function sendStaffMessage(
  sql: postgres.Sql,
  threadId: string,
  input: { body: string; senderName?: string; staffId?: string | null },
  now: Date,
): Promise<{ message: ChatMessage }> {
  const body = cleanBody(input.body)
  let senderName = input.senderName?.trim().slice(0, 40) || ''
  if (!senderName && input.staffId) {
    const [st] = await sql<{ full_name: string }[]>`select full_name from staff where id = ${input.staffId}`
    senderName = st?.full_name?.trim().slice(0, 40) || ''
  }
  if (!senderName) senderName = 'Kennko Barista'

  return sql.begin(async (tx) => {
    const [thread] = await tx<{ id: string }[]>`select id from chat_threads where id = ${threadId}`
    if (!thread) throw apiError(404, 'NOT_FOUND', 'Chat thread not found')

    const [msg] = await tx<MessageRow[]>`
      insert into chat_messages (thread_id, sender_role, sender_name, sender_staff_id, body, created_at)
      values (${threadId}, 'staff', ${senderName}, ${input.staffId ?? null}, ${body}, ${now})
      returning id, thread_id, sender_role, sender_name, body, created_at`

    await tx`
      update chat_threads
      set last_message_at = ${now}, last_staff_read_at = ${now}, updated_at = ${now}
      where id = ${threadId}`

    return { message: toMessage(msg!) }
  })
}

export async function setThreadStatus(
  sql: postgres.Sql,
  threadId: string,
  status: ChatThreadStatus,
  now: Date,
): Promise<{ id: string; status: ChatThreadStatus }> {
  const [row] = await sql<{ id: string; status: ChatThreadStatus }[]>`
    update chat_threads
    set status = ${status},
        last_staff_read_at = ${now},
        updated_at = ${now}
    where id = ${threadId}
    returning id, status`
  if (!row) throw apiError(404, 'NOT_FOUND', 'Chat thread not found')
  return row
}

export async function setBarBusy(sql: postgres.Sql, barBusy: boolean, now: Date): Promise<{ barBusy: boolean }> {
  const updated = await updateShopStatus(sql, { barBusy }, now)
  return { barBusy: Boolean(updated.barBusy) }
}
