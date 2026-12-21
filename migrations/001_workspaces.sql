create table if not exists workspaces (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists workspaces_updated_at_idx on workspaces (updated_at);
