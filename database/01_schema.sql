-- =====================================================================
-- MUTUAL FUNDS CRM (DUBAI DEMO) - all communication by Gmail only
-- Schema: fin   (lives next to your existing "crm" schema, nothing shared)
-- Run once on your Postgres (Railway). Safe to run again.
-- =====================================================================

create extension if not exists pgcrypto;
create schema if not exists fin;

-- ---------------------------------------------------------------------
-- Settings (one row) - the portal edits these, n8n reads them
-- ---------------------------------------------------------------------
create table if not exists fin.settings (
  id            int primary key default 1 check (id = 1),
  company_name  text    not null default 'Gulf Horizon Asset Management',
  auto_send     boolean not null default true,   -- AI sends replies itself; false = drafts wait for approval in portal
  followups_on  boolean not null default true,   -- AI follow-up after 2 days of silence
  hot_score     int     not null default 50,
  alert_email   text,
  updated_at    timestamptz not null default now()
);
insert into fin.settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Leads / clients
-- pipeline: funds    (new investor enquiries)
--           investor (existing investors - service requests)
-- funds stages:    new, contacted, qualified, fund_info_sent, kyc_pending, application_received, invested, lost
-- investor stages: active
-- ---------------------------------------------------------------------
create table if not exists fin.leads (
  id                  uuid primary key default gen_random_uuid(),
  name                text,
  email               text unique,
  phone               text,
  company             text,
  role                text,
  city_country        text,
  language            text,
  client_type         text,          -- Individual | Joint | Corporate
  pipeline            text check (pipeline in ('funds','investor')),
  stage               text not null default 'new',
  product_interest    text,          -- fund category: Money Market, Fixed Income, Sukuk, Balanced, Equity, Sharia Equity, Global Equity
  investment_type     text,          -- Lump sum | Monthly plan
  goal                text,          -- Growth, Income, Capital preservation, Retirement, Education, Other
  horizon             text,          -- how long they plan to stay invested
  requirement_summary text,
  investable_amount   text,          -- in the customer's own words (lump sum or monthly)
  amount_band         text,          -- <100K | 100K-1M | 1M-5M | 5M+   (AED)
  est_value           numeric,       -- AED, derived from amount_band (for pipeline value)
  timeline            text,
  risk_profile        text,          -- Conservative | Balanced | Growth
  decision_maker      boolean,
  uae_resident        boolean,
  ready_to_invest     boolean not null default false,  -- asked how to invest / apply / open an account
  temperature         text default 'Cold',
  score               int  not null default 0,
  compliance_flag     boolean not null default false,
  ai_notes            text,
  ai_paused           boolean not null default false,
  owner               text,
  source              text not null default 'email',
  next_follow_up      timestamptz,
  followups_sent      int not null default 0,
  hot_alerted_at      timestamptz,
  last_inbound_at     timestamptz,
  last_outbound_at    timestamptz,
  extra               jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists fin_leads_stage_idx on fin.leads (pipeline, stage);
create index if not exists fin_leads_updated_idx on fin.leads (updated_at desc);

create table if not exists fin.emails (
  id                 bigserial primary key,
  lead_id            uuid references fin.leads(id) on delete cascade,
  direction          text not null check (direction in ('in','out')),
  gmail_message_id   text unique,
  gmail_thread_id    text,
  from_addr          text,
  to_addr            text,
  cc                 text,
  subject            text,
  body_text          text,
  body_html          text,
  has_attachments    boolean not null default false,
  status             text not null default 'new',  -- new | auto_replied | needs_human | replied | archived | sent
  ai_category        text,
  ai_suggested_reply text,
  sent_by            text,
  created_at         timestamptz not null default now()
);
create index if not exists fin_emails_lead_idx on fin.emails (lead_id, created_at);
create index if not exists fin_emails_status_idx on fin.emails (status);

create table if not exists fin.activities (
  id         bigserial primary key,
  lead_id    uuid references fin.leads(id) on delete cascade,
  type       text not null,     -- message | stage_change | note | ai_update | handoff | followup
  channel    text,
  direction  text,
  actor      text,              -- customer | ai:funds | ai:investor_service | ai:followup | user:<name> | system
  -- type also: meeting
  content    text,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists fin_activities_lead_idx on fin.activities (lead_id, created_at desc);

create table if not exists fin.handoffs (
  id           bigserial primary key,
  lead_id      uuid references fin.leads(id) on delete cascade,
  channel      text,
  reason       text not null,
  last_message text,
  priority     text not null default 'Normal',  -- Normal | Urgent
  status       text not null default 'open',    -- open | resolved
  raised_by    text,
  alerted_at   timestamptz,
  resolved_at  timestamptz,
  resolved_by  text,
  created_at   timestamptz not null default now()
);
create index if not exists fin_handoffs_open_idx on fin.handoffs (status, created_at desc);

-- Google Meet meetings (booked by the AI only when the investor asks for a meeting)
create table if not exists fin.meetings (
  id             bigserial primary key,
  lead_id        uuid references fin.leads(id) on delete cascade,
  topic          text,
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  meet_link      text,
  gcal_event_id  text,
  notes          text,
  status         text not null default 'scheduled', -- scheduled | done | cancelled | no_show
  booked_by      text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists fin_meetings_start_idx on fin.meetings (starts_at);

-- =====================================================================
-- Helpers
-- =====================================================================

create or replace function fin.stage_order(p_pipeline text, p_stage text)
returns int language sql immutable as $$
  select case p_pipeline
    when 'funds' then array_position(array['new','contacted','qualified','fund_info_sent','kyc_pending','application_received','invested'], p_stage)
    else null end;
$$;

create or replace function fin.band_value(p_band text)
returns numeric language sql immutable as $$
  select case p_band
    when '<100K'   then 50000
    when '100K-1M' then 500000
    when '1M-5M'   then 2500000
    when '5M+'     then 7500000
    else null end;
$$;

-- Score 0-100. Hot when >= settings.hot_score (default 50)
create or replace function fin.compute_score(l fin.leads)
returns int language plpgsql stable as $$
declare s int := 0;
begin
  s := s + case l.amount_band when '5M+' then 35 when '1M-5M' then 25 when '100K-1M' then 15 when '<100K' then 5 else 0 end;
  if l.ready_to_invest then s := s + 20; end if;
  if l.investment_type = 'Monthly plan' then s := s + 5; end if;
  if nullif(l.timeline,'') is not null then s := s + 5; end if;
  if nullif(l.horizon,'') is not null then s := s + 5; end if;
  if nullif(l.risk_profile,'') is not null then s := s + 5; end if;
  if l.uae_resident then s := s + 5; end if;
  s := s + case l.temperature when 'Hot' then 15 when 'Warm' then 5 else 0 end;
  if exists (select 1 from fin.meetings m where m.lead_id = l.id and m.status = 'scheduled' and m.starts_at > now()) then s := s + 10; end if;
  return least(s, 100);
end $$;

-- Log any message to the timeline and keep last_inbound/outbound fresh
create or replace function fin.log_message(p_lead uuid, p_channel text, p_direction text, p_actor text, p_content text, p_meta jsonb)
returns bigint language plpgsql as $$
declare v_id bigint;
begin
  insert into fin.activities (lead_id, type, channel, direction, actor, content, meta)
  values (p_lead, 'message', p_channel, p_direction, p_actor, p_content, coalesce(p_meta, '{}'::jsonb))
  returning id into v_id;
  if p_direction = 'in' then
    update fin.leads set last_inbound_at = now(), updated_at = now() where id = p_lead;
  else
    update fin.leads set last_outbound_at = now(), updated_at = now() where id = p_lead;
  end if;
  return v_id;
end $$;

-- Find or create a lead from an email address
create or replace function fin.upsert_lead_by_email(p_email text, p_name text)
returns setof fin.leads language plpgsql as $$
declare v_id uuid;
begin
  insert into fin.leads (email, name, source, last_inbound_at)
  values (lower(p_email), nullif(p_name, ''), 'email', now())
  on conflict (email) do update
    set name = coalesce(fin.leads.name, excluded.name),
        last_inbound_at = now(), updated_at = now()
  returning id into v_id;
  return query select * from fin.leads where id = v_id;
end $$;

-- First routing decision from the classifier
create or replace function fin.assign_pipeline(p_lead uuid, p_pipeline text, p_actor text)
returns setof fin.leads language plpgsql as $$
begin
  update fin.leads
     set pipeline = p_pipeline,
         client_type = coalesce(client_type, 'Individual'),
         stage = case when pipeline is null then 'new' else stage end,
         updated_at = now()
   where id = p_lead and pipeline is null;
  if found then
    insert into fin.activities (lead_id, type, actor, content)
    values (p_lead, 'stage_change', p_actor, 'Routed to ' || p_pipeline || ' pipeline');
  end if;
  return query select * from fin.leads where id = p_lead;
end $$;

-- AI saves what it learned. Empty strings never erase data. Stage can only move forward.
create or replace function fin.ai_update_lead(p_lead uuid, p_data jsonb, p_actor text)
returns text language plpgsql as $$
declare
  l fin.leads;
  v text;
  changed text[] := '{}';
  new_stage text;
  b text;
begin
  select * into l from fin.leads where id = p_lead for update;
  if not found then return 'lead not found'; end if;

  -- plain text fields
  foreach v in array array['name','phone','company','role','city_country','language','product_interest','investment_type','goal','horizon',
                            'requirement_summary','investable_amount','timeline','risk_profile','client_type'] loop
    if nullif(trim(coalesce(p_data->>v, '')), '') is not null then
      changed := array_append(changed, v);
    end if;
  end loop;

  update fin.leads set
    name                = coalesce(nullif(trim(p_data->>'name'),''), name),
    phone               = coalesce(nullif(regexp_replace(coalesce(p_data->>'phone',''), '[^0-9+]', '', 'g'),''), phone),
    company             = coalesce(nullif(trim(p_data->>'company'),''), company),
    role                = coalesce(nullif(trim(p_data->>'role'),''), role),
    city_country        = coalesce(nullif(trim(p_data->>'city_country'),''), city_country),
    language            = coalesce(nullif(trim(p_data->>'language'),''), language),
    client_type         = coalesce(nullif(trim(p_data->>'client_type'),''), client_type),
    product_interest    = coalesce(nullif(trim(p_data->>'product_interest'),''), product_interest),
    investment_type     = coalesce(nullif(trim(p_data->>'investment_type'),''), investment_type),
    goal                = coalesce(nullif(trim(p_data->>'goal'),''), goal),
    horizon             = coalesce(nullif(trim(p_data->>'horizon'),''), horizon),
    requirement_summary = coalesce(nullif(trim(p_data->>'requirement_summary'),''), requirement_summary),
    investable_amount   = coalesce(nullif(trim(p_data->>'investable_amount'),''), investable_amount),
    timeline            = coalesce(nullif(trim(p_data->>'timeline'),''), timeline),
    risk_profile        = coalesce(nullif(trim(p_data->>'risk_profile'),''), risk_profile),
    temperature         = coalesce(nullif(initcap(trim(p_data->>'temperature')),''), temperature),
    decision_maker      = case lower(coalesce(p_data->>'decision_maker','')) when 'yes' then true when 'no' then false else decision_maker end,
    uae_resident        = case lower(coalesce(p_data->>'uae_resident',''))   when 'yes' then true when 'no' then false else uae_resident end,
    ready_to_invest     = ready_to_invest or lower(coalesce(p_data->>'ready_to_invest','')) = 'yes',
    compliance_flag     = compliance_flag or lower(coalesce(p_data->>'compliance_flag','')) = 'yes',
    ai_notes            = case when nullif(trim(p_data->>'ai_notes'),'') is null then ai_notes
                               else concat_ws(E'\n', ai_notes, to_char(now() at time zone 'Asia/Dubai', 'DD Mon') || ': ' || trim(p_data->>'ai_notes')) end,
    updated_at          = now()
  where id = p_lead;

  -- amount band (only the four allowed values)
  b := trim(coalesce(p_data->>'amount_band',''));
  if b in ('<100K','100K-1M','1M-5M','5M+') then
    update fin.leads set amount_band = b, est_value = fin.band_value(b) where id = p_lead;
    changed := array_append(changed, 'amount_band');
  end if;

  -- stage: AI may only set "qualified" or "fund_info_sent", and only forward
  new_stage := lower(trim(coalesce(p_data->>'stage','')));
  select * into l from fin.leads where id = p_lead;
  if new_stage in ('qualified','fund_info_sent') and l.pipeline = 'funds'
     and coalesce(fin.stage_order(l.pipeline, l.stage), 0) < fin.stage_order(l.pipeline, new_stage) then
    update fin.leads set stage = new_stage where id = p_lead;
    insert into fin.activities (lead_id, type, actor, content) values (p_lead, 'stage_change', p_actor, l.stage || ' -> ' || new_stage);
  end if;

  if array_length(changed, 1) > 0 then
    insert into fin.activities (lead_id, type, actor, content, meta)
    values (p_lead, 'ai_update', p_actor, 'AI updated: ' || array_to_string(changed, ', '), p_data);
  end if;

  update fin.leads set score = fin.compute_score(fin.leads.*) where id = p_lead;
  return 'saved';
end $$;

-- AI hands the conversation to a human
create or replace function fin.raise_handoff(p_lead uuid, p_channel text, p_reason text, p_last text, p_priority text, p_actor text)
returns text language plpgsql as $$
begin
  if exists (select 1 from fin.handoffs where lead_id = p_lead and status = 'open' and reason = p_reason) then
    return 'already with the team';
  end if;
  insert into fin.handoffs (lead_id, channel, reason, last_message, priority, raised_by)
  values (p_lead, p_channel, p_reason, p_last, case when p_priority ilike 'urgent' then 'Urgent' else 'Normal' end, p_actor);
  insert into fin.activities (lead_id, type, actor, content)
  values (p_lead, 'handoff', p_actor, '[' || case when p_priority ilike 'urgent' then 'Urgent' else 'Normal' end || '] ' || p_reason);
  return 'handed to the team';
end $$;

-- Called by the AI after Google Calendar created the event with a Meet link
create or replace function fin.log_meeting(p_lead uuid, p_topic text, p_start text, p_meet_link text, p_event_id text, p_notes text, p_actor text)
returns text language plpgsql as $$
declare t timestamptz;
begin
  begin t := p_start::timestamptz; exception when others then return 'FAILED: start must be ISO 8601 with +04:00 offset'; end;
  insert into fin.meetings (lead_id, topic, starts_at, ends_at, meet_link, gcal_event_id, notes, booked_by)
  values (p_lead, nullif(p_topic,''), t, t + interval '30 minutes', nullif(p_meet_link,''), nullif(p_event_id,''), nullif(p_notes,''), p_actor);
  insert into fin.activities (lead_id, type, actor, content, meta)
  values (p_lead, 'meeting', p_actor,
          'Google Meet booked: ' || to_char(t at time zone 'Asia/Dubai', 'Dy DD Mon, HH12:MI AM') || ' GST - ' || coalesce(nullif(p_topic,''), 'Meeting'),
          jsonb_build_object('meet_link', p_meet_link));
  update fin.leads set score = fin.compute_score(fin.leads.*), updated_at = now() where id = p_lead;
  return 'logged';
end $$;

-- After the AI replied: new -> contacted
create or replace function fin.mark_contacted(p_lead uuid)
returns void language sql as $$
  update fin.leads set stage = 'contacted', updated_at = now()
   where id = p_lead and stage = 'new' and pipeline = 'funds';
$$;

-- After every email turn: rescore, detect hot, collect un-alerted handoffs
create or replace function fin.after_turn(p_lead uuid)
returns table (became_hot boolean, score int, handoff_count int, handoffs jsonb, lead jsonb)
language plpgsql as $$
declare
  l fin.leads;
  v_hot int;
  v_became boolean := false;
  v_h jsonb;
begin
  select hot_score into v_hot from fin.settings where id = 1;
  update fin.leads set score = fin.compute_score(fin.leads.*) where id = p_lead;
  select * into l from fin.leads where id = p_lead;
  if l.score >= v_hot and l.hot_alerted_at is null and l.pipeline = 'funds' then
    update fin.leads set hot_alerted_at = now(), temperature = 'Hot' where id = p_lead;
    v_became := true;
  end if;
  with h as (
    update fin.handoffs set alerted_at = now()
     where lead_id = p_lead and alerted_at is null
     returning priority, reason, last_message
  ) select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb) into v_h from h;

  return query select v_became, l.score, jsonb_array_length(v_h), v_h,
    jsonb_build_object('id', l.id, 'name', l.name, 'email', l.email, 'phone', l.phone, 'company', l.company,
                       'pipeline', l.pipeline, 'stage', l.stage, 'product_interest', l.product_interest,
                       'investment_type', l.investment_type, 'goal', l.goal, 'horizon', l.horizon,
                       'requirement_summary', l.requirement_summary, 'investable_amount', l.investable_amount,
                       'amount_band', l.amount_band, 'est_value', l.est_value, 'risk_profile', l.risk_profile,
                       'timeline', l.timeline, 'temperature', l.temperature, 'score', l.score,
                       'uae_resident', l.uae_resident, 'ready_to_invest', l.ready_to_invest, 'compliance_flag', l.compliance_flag,
                       'language', l.language, 'city_country', l.city_country, 'ai_paused', l.ai_paused,
                       'created_at', to_char(l.created_at at time zone 'Asia/Dubai', 'YYYY-MM-DD HH24:MI'),
                       'updated_at', to_char(now() at time zone 'Asia/Dubai', 'YYYY-MM-DD HH24:MI'));
end $$;

-- Leads that went quiet: we wrote last, 2+ days ago, max 2 follow-ups
create or replace function fin.followup_candidates()
returns table (lead_id uuid, name text, email text, pipeline text, stage text, product_interest text,
               requirement_summary text, followups_sent int, reply_to_message_id text, subject text, last_out text)
language sql stable as $$
  select l.id, l.name, l.email, l.pipeline, l.stage, l.product_interest, l.requirement_summary, l.followups_sent,
         (select e.gmail_message_id from fin.emails e where e.lead_id = l.id and e.direction = 'in' order by e.created_at desc limit 1),
         (select e.subject from fin.emails e where e.lead_id = l.id and e.direction = 'in' order by e.created_at desc limit 1),
         (select left(e.body_text, 1500) from fin.emails e where e.lead_id = l.id and e.direction = 'out' order by e.created_at desc limit 1)
    from fin.leads l, fin.settings s
   where s.id = 1 and s.followups_on
     and l.ai_paused = false and l.compliance_flag = false
     and coalesce(l.extra->>'demo','') <> 'true'
     and l.pipeline = 'funds'
     and l.stage in ('contacted','qualified','fund_info_sent')
     and l.followups_sent < 2
     and l.last_outbound_at < now() - interval '2 days'
     and (l.last_inbound_at is null or l.last_inbound_at < l.last_outbound_at)
     and not exists (select 1 from fin.handoffs h where h.lead_id = l.id and h.status = 'open')
     and exists (select 1 from fin.emails e where e.lead_id = l.id and e.direction = 'in')
   order by l.score desc
   limit 10;
$$;

-- Rows for the Google Sheets sync (Dubai time, plain text)
create or replace view fin.sheet_meetings as
  select m.id as meeting_id, l.name, l.email, m.topic,
         to_char(m.starts_at at time zone 'Asia/Dubai', 'YYYY-MM-DD HH24:MI') as start_gst,
         m.meet_link, m.status, m.booked_by, m.notes,
         to_char(m.created_at at time zone 'Asia/Dubai', 'YYYY-MM-DD HH24:MI') as booked_at
    from fin.meetings m join fin.leads l on l.id = m.lead_id
   where m.starts_at > now() - interval '60 days';

create or replace view fin.sheet_handoffs as
  select h.id as handoff_id, l.name, l.email, h.priority, h.reason, h.last_message, h.status, h.raised_by,
         to_char(h.created_at at time zone 'Asia/Dubai', 'YYYY-MM-DD HH24:MI') as raised_at,
         coalesce(to_char(h.resolved_at at time zone 'Asia/Dubai', 'YYYY-MM-DD HH24:MI'), '') as resolved_at
    from fin.handoffs h join fin.leads l on l.id = h.lead_id
   where h.created_at > now() - interval '60 days';

-- Portal users (passwords are scrypt hashes, never plain text)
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
