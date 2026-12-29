create table if not exists users (
  id serial primary key,
  name text not null,
  name_key text not null unique,
  pass text not null,
  coins integer not null default 100 check (coins >= 0),
  xp integer not null default 0,
  look jsonb not null,
  daily_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user on sessions(user_id);
create table if not exists friends (
  a integer not null references users(id) on delete cascade,
  b integer not null references users(id) on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a <> b)
);
create index if not exists friends_b on friends(b);
create table if not exists owned (
  user_id integer not null references users(id) on delete cascade,
  item text not null,
  bought_at timestamptz not null default now(),
  primary key (user_id, item)
);
create table if not exists matches (
  id uuid primary key,
  mode text not null,
  players integer not null,
  seconds integer not null,
  ended_at timestamptz not null default now()
);
create table if not exists match_players (
  match_id uuid not null references matches(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  place integer not null,
  won boolean not null,
  kills integer not null,
  deaths integer not null,
  score text not null,
  coins integer not null,
  primary key (match_id, user_id)
);
create index if not exists match_players_user on match_players(user_id);
create table if not exists stats (
  user_id integer not null references users(id) on delete cascade,
  mode text not null,
  played integer not null default 0,
  wins integer not null default 0,
  kills integer not null default 0,
  deaths integer not null default 0,
  primary key (user_id, mode)
);
create table if not exists parkour (
  user_id integer not null references users(id) on delete cascade,
  course text not null,
  ms integer not null,
  at timestamptz not null default now(),
  primary key (user_id, course)
);
-- Mundo de Supervivencia de cada cuenta: bloques comprimidos y el resto del estado en JSON.
create table if not exists worlds (
  user_id integer primary key references users(id) on delete cascade,
  data bytea not null,
  state jsonb not null,
  day integer not null default 1,
  best integer not null default 1,
  updated_at timestamptz not null default now()
);
-- El Nether de cada mundo, si ya se ha pisado. Se añade aparte para no tocar los mundos que ya existían.
alter table worlds add column if not exists nether bytea;
create index if not exists parkour_rank on parkour(course, ms);
