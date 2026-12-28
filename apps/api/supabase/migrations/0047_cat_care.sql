-- Messy cats. An order makes a cat one step cleaner and a game after an order makes it clean; both are read from what is
-- already saved, so only two columns are new.
-- Safe on the live database: only adds columns. Every cat already here gets the moment this runs, so all start clean.

-- When a cat was last cleaned by staff, or when it began.
alter table cats add column if not exists cared_at timestamptz not null default now();

-- When a game was saved, on the server's clock. ended_at is the phone's, which can be wrong.
alter table derby_entries add column if not exists created_at timestamptz not null default now();
