alter table workspaces add column if not exists access_key_hash text;

create unique index if not exists workspaces_access_key_hash_uidx on workspaces (access_key_hash);
