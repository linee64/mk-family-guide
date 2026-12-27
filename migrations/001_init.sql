create table if not exists mk_store (
  id text primary key,
  payload jsonb not null
);
