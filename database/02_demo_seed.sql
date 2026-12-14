-- =====================================================================
-- DEMO DATA - fictional Dubai mutual fund investors so the portal looks alive.
-- Every row is tagged extra.demo = true. Run again to reset the demo.
-- Remove all demo rows:  delete from fin.leads where extra->>'demo' = 'true';
-- =====================================================================

delete from fin.leads where extra->>'demo' = 'true';

drop table if exists _seed;
create temp table _seed (
  k text, name text, email text, city text, lang text, ctype text, pipeline text, stage text,
  fund text, itype text, goal text, horizon text, need text, amount text, band text, timeline text, risk text,
  res boolean, ready boolean, temp text, days_ago int, notes text
);

insert into _seed values
('a','Omar Al Mansoori','omar.mansoori.demo@example.com','Dubai, UAE','English','Individual','funds','kyc_pending','Sukuk','Lump sum','Income','5+ years','Wants regular income from a Sharia-compliant fund with proceeds of a property sale.','around AED 3.5 million','1M-5M','this month','Conservative',true,true,'Hot',1,'Sharia-compliant only. Secure KYC link sent by team.'),
('b','Priya Raman','priya.raman.demo@example.com','Dubai Marina','English','Individual','funds','fund_info_sent','Balanced','Monthly plan','Education','12 years','Monthly plan for two children''s university fees.','AED 5,000 per month','<100K','January','Balanced',true,true,'Hot',2,'Asked how to start the monthly plan.'),
('c','James Whitfield','james.whitfield.demo@example.com','Abu Dhabi','English','Individual','funds','contacted','Global Equity','Lump sum','Growth',null,'Asking about global equity funds in USD.','USD 200k','100K-1M',null,null,true,false,'Warm',4,null),
('d','Fatima Al Zaabi','fatima.zaabi.demo@example.com','Sharjah','Arabic','Individual','funds','new','Money Market',null,null,null,'Asked where to park savings short term with easy withdrawal.',null,null,null,null,true,false,'Cold',0,null),
('e','Rahul Mehta','rahul.mehta.demo@example.com','Deira, Dubai','English','Corporate','funds','application_received','Money Market','Lump sum','Capital preservation','6-12 months','Trading company wants to place surplus cash in a money market fund.','AED 8 million','5M+','now','Conservative',true,true,'Hot',1,'Corporate application received, board resolution pending.'),
('f','Sarah Kim','sarah.kim.demo@example.com','JLT, Dubai','English','Individual','funds','qualified','Equity','Monthly plan','Retirement','20 years','Retirement saving plan, open to UAE and GCC equity.','AED 3,000 per month','<100K','Q1 2027','Growth',true,false,'Warm',3,null),
('g','Khalid Haddad','khalid.haddad.demo@example.com','Business Bay','English','Individual','funds','contacted','Sharia Equity','Lump sum','Growth',null,'Interested in Sharia-compliant equity fund.','AED 400k','100K-1M',null,null,true,false,'Warm',5,null),
('h','Elena Petrova','elena.petrova.demo@example.com','Palm Jumeirah','English','Individual','funds','fund_info_sent','Fixed Income','Lump sum','Income','3-5 years','Relocating from Europe, wants a fixed income fund in EUR or USD.','EUR 1.5 million','5M+','after residency visa','Conservative',false,true,'Hot',2,'Asked about minimum investment - escalated.'),
('i','Yusuf Rahimi','yusuf.rahimi.demo@example.com','Al Quoz','English','Individual','funds','new','Balanced',null,null,null,'General question about how mutual funds work.',null,null,null,null,true,false,'Cold',0,null),
('j','Aisha Noor','aisha.noor.demo@example.com','Dubai, UAE','English','Individual','investor','active','Equity','Lump sum',null,null,'Existing investor asking for her Q4 statement.',null,null,null,null,true,false,'Warm',0,'Investor since 2025.'),
('k','Daniel Okafor','daniel.okafor.demo@example.com','Lagos / Dubai','English','Individual','funds','lost','Equity','Lump sum','Growth',null,'Wanted guaranteed 20% returns. Not a fit.','USD 50k','<100K',null,null,false,false,'Cold',12,'Expected guaranteed returns.'),
('l','Mariam Siddiqui','mariam.siddiqui.demo@example.com','Al Barsha','English','Individual','funds','invested','Sukuk','Monthly plan','Retirement','15 years','Monthly sukuk fund plan.','AED 10,000 per month','100K-1M',null,'Conservative',true,true,'Hot',6,'Invested in November.'),
('m','Hamdan Al Suwaidi','hamdan.suwaidi.demo@example.com','Dubai, UAE','Arabic','Individual','investor','active','Sharia Equity','Lump sum',null,null,'Existing investor wants to redeem part of his holding.',null,null,null,null,true,false,'Warm',1,null),
('n','Chen Wei','chen.wei.demo@example.com','DMCC','English','Individual','funds','qualified','Global Equity','Lump sum','Growth','7 years','Wants diversified global equity exposure.','AED 900k','100K-1M','February','Growth',true,false,'Warm',3,null);

insert into fin.leads (name, email, city_country, language, client_type, pipeline, stage,
  product_interest, investment_type, goal, horizon, requirement_summary, investable_amount, amount_band, est_value, timeline, risk_profile,
  uae_resident, ready_to_invest, temperature, ai_notes, source, last_inbound_at, last_outbound_at,
  hot_alerted_at, created_at, updated_at, extra)
select name, email, city, lang, ctype, pipeline, stage, fund, itype, goal, horizon, need, amount, band, fin.band_value(band),
       timeline, risk, res, ready, temp, notes, 'email',
       now() - make_interval(days => days_ago, hours => 3),
       case when stage = 'new' then null else now() - make_interval(days => days_ago, hours => 2) end,
       case when temp = 'Hot' then now() - make_interval(days => days_ago) end,
       now() - make_interval(days => days_ago + 3), now() - make_interval(days => days_ago),
       jsonb_build_object('demo', true, 'k', k)
  from _seed;

-- one inbound per lead; AI reply for those already contacted
insert into fin.emails (lead_id, direction, gmail_message_id, gmail_thread_id, from_addr, to_addr, subject, body_text, status, ai_category, created_at)
select l.id, 'in', 'demo-in-' || (l.extra->>'k'), 'demo-th-' || (l.extra->>'k'), l.email, 'demo-inbox@example.com',
       case when l.pipeline = 'investor' then 'Request regarding my investment' else coalesce(l.product_interest, 'Mutual fund') || ' fund enquiry' end,
       'Hello, ' || l.requirement_summary || ' Could you advise on next steps?',
       case when l.stage = 'new' or l.pipeline = 'investor' then 'needs_human' else 'auto_replied' end,
       l.pipeline, l.last_inbound_at
  from fin.leads l where l.extra->>'demo' = 'true';

update fin.emails e set ai_suggested_reply =
  'Dear ' || split_part(l.name, ' ', 1) || ',' || E'\n\n' ||
  case when l.extra->>'k' = 'j'
         then 'Thank you for your message. I have asked our investor services team to send your Q4 statement through the secure investor portal today.'
       when l.extra->>'k' = 'm'
         then 'Thank you for your message. Our investor services team will email you the redemption form and the next steps today.'
       else 'Thank you for your interest in our ' || lower(l.product_interest) || ' fund. To point you to the right fund option, could you share roughly how much you would like to invest and for how long you plan to stay invested?' || E'\n\nAll investments carry risk, including possible loss of capital.' end ||
  E'\n\nBest regards,\nInvestor Desk\nGulf Horizon Asset Management'
from fin.leads l where e.lead_id = l.id and e.status = 'needs_human' and l.extra->>'demo' = 'true';

insert into fin.emails (lead_id, direction, gmail_message_id, gmail_thread_id, from_addr, to_addr, subject, body_text, status, sent_by, created_at)
select l.id, 'out', 'demo-out-' || (l.extra->>'k'), 'demo-th-' || (l.extra->>'k'), 'demo-inbox@example.com', l.email,
       'Re: ' || coalesce(l.product_interest, 'Mutual fund') || ' fund enquiry',
       'Dear ' || split_part(l.name, ' ', 1) || ',' || E'\n\n' ||
       'Thank you for the details. ' || coalesce(l.product_interest, 'This') || ' funds are generally used by investors with a ' ||
       lower(coalesce(l.risk_profile, 'similar')) || ' risk appetite and a ' || coalesce(l.horizon, 'medium-term') ||
       ' horizon. When you are ready to go ahead, simply reply to this email and our team will send you a secure link to complete your application.' ||
       E'\n\nAll investments carry risk, including possible loss of capital.\n\nBest regards,\nInvestor Desk\nGulf Horizon Asset Management',
       'auto_replied', 'ai:funds', l.last_outbound_at
  from fin.leads l where l.extra->>'demo' = 'true' and l.last_outbound_at is not null and l.pipeline = 'funds';

-- timeline
insert into fin.activities (lead_id, type, channel, direction, actor, content, created_at)
select l.id, 'message', 'email', 'in', 'customer', 'Enquiry: ' || l.requirement_summary, l.last_inbound_at
  from fin.leads l where l.extra->>'demo' = 'true';
insert into fin.activities (lead_id, type, actor, content, created_at)
select l.id, 'stage_change', 'ai:router', 'Routed to ' || l.pipeline || ' pipeline', l.last_inbound_at + interval '1 minute'
  from fin.leads l where l.extra->>'demo' = 'true';
insert into fin.activities (lead_id, type, actor, content, created_at)
select l.id, 'ai_update', case when l.pipeline = 'funds' then 'ai:funds' else 'ai:investor_service' end,
       'AI updated: product_interest, requirement_summary' || case when l.amount_band is not null then ', amount_band' else '' end,
       l.last_inbound_at + interval '2 minutes'
  from fin.leads l where l.extra->>'demo' = 'true';
insert into fin.activities (lead_id, type, channel, direction, actor, content, created_at)
select l.id, 'message', 'email', 'out', 'ai:funds', 'AI reply sent with fund information', l.last_outbound_at
  from fin.leads l where l.extra->>'demo' = 'true' and l.last_outbound_at is not null and l.pipeline = 'funds';
insert into fin.activities (lead_id, type, actor, content, created_at)
select l.id, 'stage_change', 'user:Investor Team', 'fund_info_sent -> ' || l.stage, now() - interval '20 hours'
  from fin.leads l where l.extra->>'demo' = 'true' and l.stage in ('kyc_pending','application_received','invested','lost');

-- open handoffs
insert into fin.handoffs (lead_id, channel, reason, last_message, priority, raised_by, alerted_at, created_at)
select l.id, 'email', x.reason, x.msg, x.pri, x.by, now(), now() - make_interval(hours => x.h)
  from (values
    ('j','Existing investor requests Q4 statement','Can you send my Q4 statement please?','Normal','ai:investor_service', 2),
    ('m','Redemption request - send redemption form','أرغب في استرداد جزء من استثماري','Urgent','ai:investor_service', 1),
    ('h','Asked for minimum investment and fees','What is the minimum investment and the management fee?','Normal','ai:funds', 5),
    ('a','Ready to invest - send secure KYC link','How do I proceed with the application?','Urgent','ai:funds', 20)
  ) as x(k, reason, msg, pri, by, h)
  join fin.leads l on l.extra->>'k' = x.k and l.extra->>'demo' = 'true';


-- demo Google Meet meetings (next working days, Dubai time)
with d as (
  select (current_date + g)::date as day from generate_series(1, 10) g where extract(isodow from current_date + g) < 6
)
insert into fin.meetings (lead_id, topic, starts_at, ends_at, meet_link, gcal_event_id, booked_by)
select l.id, x.topic,
       ((select day from d order by day offset x.dayn limit 1) + x.tm) at time zone 'Asia/Dubai',
       ((select day from d order by day offset x.dayn limit 1) + x.tm + interval '30 minutes') at time zone 'Asia/Dubai',
       x.link, 'demo-evt-' || x.k, 'ai:funds'
  from (values
    ('b','Monthly education plan - Balanced fund', 0, time '11:00', 'https://meet.google.com/demo-priya-plan'),
    ('h','Fixed income fund options', 1, time '14:30', 'https://meet.google.com/demo-elena-fixed'),
    ('n','Global equity fund questions', 2, time '10:00', 'https://meet.google.com/demo-chen-global')
  ) as x(k, topic, dayn, tm, link)
  join fin.leads l on l.extra->>'k' = x.k and l.extra->>'demo' = 'true';

update fin.leads set score = fin.compute_score(fin.leads.*) where extra->>'demo' = 'true';

drop table if exists _seed;
