-- Run this only if you already ran 01_schema.sql before portal users were added.
create table if not exists fin.users (
  id             bigserial primary key,
  username       text not null unique,
  full_name      text,
  password_hash  text not null,
  role           text not null default 'agent' check (role in ('admin','agent')),
  active         boolean not null default true,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now()
);
