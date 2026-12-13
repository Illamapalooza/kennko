-- Barista live chat (1-on-1 authenticated customer <-> staff) and "Bar is busy" status flag.

alter table shop_settings
  add column if not exists bar_busy boolean not null default false;

grant update (bar_busy) on shop_settings to kennko_api;

create table if not exists chat_threads (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null unique,
  status text not null default 'open' check (status in ('open', 'resolved')),
  last_message_at timestamptz not null default now(),
  last_customer_message_at timestamptz,
  last_staff_read_at timestamptz,
  last_customer_read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_threads_status_last
  on chat_threads (status, last_message_at desc);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references chat_threads(id) on delete cascade,
  sender_role text not null check (sender_role in ('customer', 'staff')),
  sender_name text not null,
  sender_staff_id uuid references staff(id) on delete set null,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_thread_created
  on chat_messages (thread_id, created_at asc);

alter table chat_threads  enable row level security;
alter table chat_messages enable row level security;

revoke all on chat_threads, chat_messages from anon, authenticated;

grant select, insert, update on chat_threads  to kennko_api;
grant select, insert         on chat_messages to kennko_api;

create policy "api reads chat_threads"   on chat_threads  for select to kennko_api using (true);
create policy "api inserts chat_threads" on chat_threads  for insert to kennko_api with check (true);
create policy "api updates chat_threads" on chat_threads  for update to kennko_api using (true) with check (true);

create policy "api reads chat_messages"   on chat_messages for select to kennko_api using (true);
create policy "api inserts chat_messages" on chat_messages for insert to kennko_api with check (true);
