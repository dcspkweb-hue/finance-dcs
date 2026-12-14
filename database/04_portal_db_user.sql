-- Optional but recommended: a limited database user for the Vercel portal.
-- It can only read/write the CRM (fin schema), not n8n's own tables.
-- Change the password, run once (e.g. from an n8n Postgres node), then use it in DATABASE_URL on Vercel.
create role crm_portal login password 'CHANGE-ME-STRONG-PASSWORD';
grant usage on schema fin to crm_portal;
grant select, insert, update, delete on all tables in schema fin to crm_portal;
grant usage, select on all sequences in schema fin to crm_portal;
grant execute on all functions in schema fin to crm_portal;
alter default privileges in schema fin grant select, insert, update, delete on tables to crm_portal;
alter default privileges in schema fin grant usage, select on sequences to crm_portal;
