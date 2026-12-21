alter table workspaces add column if not exists sync_token text;
alter table workspaces add column if not exists last_synced_at timestamptz;
alter table workspaces add column if not exists companion_version text;
alter table workspaces add column if not exists device_name text;

create unique index if not exists workspaces_sync_token_uidx on workspaces (sync_token);
