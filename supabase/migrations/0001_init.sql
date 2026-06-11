-- Tonight MVP — schema, RLS, indexes, storage.
-- Core insight: items (canonical thing) vs endorsements (who recommended it).
-- Every table is scoped to the owning user via RLS (user_id = auth.uid()).

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type source_type as enum (
  'manual', 'whatsapp_group', 'screenshot', 'link',
  'in_person', 'newsletter', 'instagram', 'tiktok'
);

create type capture_method as enum (
  'manual', 'paste_link', 'whatsapp_export', 'screenshot', 'voice'
);

create type capture_status as enum ('pending', 'confirmed', 'discarded');

create type item_category as enum ('restaurant', 'movie', 'event', 'date_idea');

create type feedback_action as enum (
  'went_loved', 'went_meh', 'dismissed', 'saved_for_later'
);

-- ---------------------------------------------------------------------------
-- profiles  (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  home_lat    double precision,
  home_lng    double precision,
  novelty_pref real not null default 0.5 check (novelty_pref >= 0 and novelty_pref <= 1),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- sources  (where a capture came from)
-- ---------------------------------------------------------------------------
create table sources (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  type       source_type not null,
  name       text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- captures  (raw, pre-resolution input)
-- ---------------------------------------------------------------------------
create table captures (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  source_id          uuid references sources (id) on delete set null,
  raw_text           text,
  raw_url            text,
  image_path         text,                 -- path in the `screenshots` storage bucket
  capture_method     capture_method not null,
  status             capture_status not null default 'pending',
  confidence         real,
  suggested_category item_category,
  suggested_entity   text,
  sentiment          real,                 -- -1..1 from the classifier
  context_note       text,                 -- e.g. surrounding thread snippet
  created_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- items  (the canonical, enriched thing)
-- ---------------------------------------------------------------------------
create table items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  category      item_category not null,
  name          text not null,
  canonical_ref text,                       -- place_id / tmdb_id, used for dedupe
  address       text,
  lat           double precision,
  lng           double precision,
  price_tier    smallint check (price_tier between 1 and 4),
  hours_json    jsonb,                       -- normalized open-hours, see _shared/hours.ts
  link          text,
  image_url     text,
  expires_at    timestamptz,                 -- events / pop-ups decay
  visited       boolean not null default false,
  created_at    timestamptz not null default now()
);

-- One canonical_ref per user → dedupe target. NULLs are allowed (un-resolvable items).
create unique index items_user_canonical_uniq
  on items (user_id, canonical_ref)
  where canonical_ref is not null;

-- ---------------------------------------------------------------------------
-- endorsements  (links an item to a source; many per item)
-- ---------------------------------------------------------------------------
create table endorsements (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  item_id     uuid not null references items (id) on delete cascade,
  source_id   uuid references sources (id) on delete set null,
  capture_id  uuid references captures (id) on delete set null,
  sentiment   real,                          -- -1..1
  note        text,
  endorsed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- feedback
-- ---------------------------------------------------------------------------
create table feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    uuid not null references items (id) on delete cascade,
  action     feedback_action not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- events_log  (instrumentation)
-- ---------------------------------------------------------------------------
create table events_log (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  event_type   text not null,
  payload_json jsonb,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes (user_id, category, canonical_ref + common access paths)
-- ---------------------------------------------------------------------------
create index sources_user_idx        on sources (user_id);
create index captures_user_idx       on captures (user_id);
create index captures_user_status_idx on captures (user_id, status);
create index items_user_idx          on items (user_id);
create index items_user_category_idx on items (user_id, category);
create index items_canonical_idx     on items (canonical_ref);
create index endorsements_item_idx   on endorsements (item_id);
create index endorsements_user_idx   on endorsements (user_id);
create index feedback_user_item_idx  on feedback (user_id, item_id);
create index events_log_user_idx     on events_log (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Auto-create a profile row when a new auth user appears
-- ---------------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security — every table scoped to user_id = auth.uid()
-- ---------------------------------------------------------------------------
alter table profiles     enable row level security;
alter table sources      enable row level security;
alter table captures     enable row level security;
alter table items        enable row level security;
alter table endorsements enable row level security;
alter table feedback     enable row level security;
alter table events_log   enable row level security;

-- profiles keyed on id (= auth.uid)
create policy "own profile (select)" on profiles for select using (id = auth.uid());
create policy "own profile (insert)" on profiles for insert with check (id = auth.uid());
create policy "own profile (update)" on profiles for update using (id = auth.uid());

-- Generic owner policies for the user_id tables.
do $$
declare t text;
begin
  foreach t in array array[
    'sources','captures','items','endorsements','feedback','events_log'
  ] loop
    execute format(
      'create policy "own rows (select)" on %I for select using (user_id = auth.uid());', t);
    execute format(
      'create policy "own rows (insert)" on %I for insert with check (user_id = auth.uid());', t);
    execute format(
      'create policy "own rows (update)" on %I for update using (user_id = auth.uid());', t);
    execute format(
      'create policy "own rows (delete)" on %I for delete using (user_id = auth.uid());', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Storage bucket for screenshots (private; owner-scoped access)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('screenshots', 'screenshots', false)
on conflict (id) do nothing;

-- Path convention: <user_id>/<filename>. Restrict to the owning user.
create policy "screenshots: own read"
  on storage.objects for select
  using (bucket_id = 'screenshots' and owner = auth.uid());

create policy "screenshots: own write"
  on storage.objects for insert
  with check (bucket_id = 'screenshots' and owner = auth.uid());

create policy "screenshots: own delete"
  on storage.objects for delete
  using (bucket_id = 'screenshots' and owner = auth.uid());
