import Link from 'next/link';
import { q, one } from '@/lib/db';
import { aed, actorLabel, ago, stageLabel, STAGES } from '@/lib/format';
import { Bars, Empty, Kpi, LeadCell, PageHead, Score, Stage, Temp } from '@/components/ui';

const OPEN = `pipeline = 'funds' and stage not in ('invested','lost')`;

export default async function Dashboard() {
  const [k, funnel, funds, types, daily, hot, ready, feed] = await Promise.all([
    one(`
      select
        count(*) filter (where ${OPEN})::int as open_leads,
        count(*) filter (where ${OPEN} and score >= (select hot_score from fin.settings where id=1))::int as hot,
        coalesce(sum(est_value) filter (where ${OPEN}),0) as pipeline_value,
        coalesce(sum(est_value) filter (where pipeline = 'funds' and stage = 'invested'),0) as invested_value,
        count(*) filter (where stage = 'invested')::int as invested,
        count(*) filter (where pipeline = 'investor')::int as investors,
        count(*) filter (where ${OPEN} and ready_to_invest)::int as ready,
        count(*) filter (where created_at > now() - interval '7 days')::int as new_7d,
        count(*) filter (where compliance_flag)::int as flagged,
        (select count(*)::int from fin.emails where direction='in' and created_at > now() - interval '7 days') as in_7d,
        (select count(*)::int from fin.emails where direction='out' and sent_by like 'ai:%' and created_at > now() - interval '7 days') as ai_out_7d,
        (select count(*)::int from fin.emails where direction='out' and created_at > now() - interval '7 days') as out_7d,
        (select count(*)::int from fin.emails where status='needs_human' and direction='in') as drafts,
        (select count(*)::int from fin.handoffs where status='open') as handoffs,
        (select count(*)::int from fin.handoffs where status='open' and priority='Urgent') as urgent
      from fin.leads`),
    q(`select stage, count(*)::int n from fin.leads where pipeline = 'funds' group by 1`),
    q(`select coalesce(product_interest,'Not yet known') p, count(*)::int n, coalesce(sum(est_value),0) v
         from fin.leads where pipeline is not null group by 1 order by 2 desc limit 8`),
    q(`select coalesce(investment_type,'Not yet known') t, count(*)::int n from fin.leads where pipeline = 'funds' group by 1 order by 2 desc`),
    q(`select to_char(d, 'DD') as day, (select count(*)::int from fin.emails e where e.direction='in' and (e.created_at at time zone 'Asia/Dubai')::date = d) as n
         from generate_series((now() at time zone 'Asia/Dubai')::date - 13, (now() at time zone 'Asia/Dubai')::date, interval '1 day') d`),
    q(`select id, name, email, company, product_interest, investment_type, stage, score, temperature, est_value
         from fin.leads where ${OPEN} order by score desc, updated_at desc limit 12`),
    q(`select id, name, email, product_interest, investment_type, investable_amount, stage, updated_at
         from fin.leads where ${OPEN} and ready_to_invest order by updated_at desc limit 12`),
    q(`select a.*, l.name, l.email from fin.activities a join fin.leads l on l.id = a.lead_id order by a.created_at desc limit 30`),
  ]);

  const aiRate = k?.out_7d ? Math.round((k.ai_out_7d / k.out_7d) * 100) : 0;
  const maxDaily = Math.max(1, ...daily.map((d: any) => d.n));
  const funnelRows = STAGES.funds.filter((s) => s !== 'lost').map((s) => ({
    label: stageLabel(s), value: funnel.find((f: any) => f.stage === s)?.n || 0,
  }));

  return (
    <div className="page">
      <PageHead title="Dashboard" sub="Every investor email the AI desk handled from Gmail, in one place." />

      <div className="kpis">
        <Kpi label="Open pipeline" value={aed(k?.pipeline_value)} hint={`${k?.open_leads} prospective investors`} tone="gold" />
        <Kpi label="Ready to invest" value={k?.ready} hint="waiting for application link" tone="red" />
        <Kpi label="Hot leads" value={k?.hot} hint="reply to these today" />
        <Kpi label="AI handled (7d)" value={`${aiRate}%`} hint={`${k?.ai_out_7d} of ${k?.out_7d} replies by AI`} tone="green" />
        <Kpi label="Needs you" value={(k?.drafts || 0) + (k?.handoffs || 0)} hint={`${k?.drafts} drafts · ${k?.handoffs} handoffs (${k?.urgent} urgent)`} />
        <Kpi label="Invested" value={aed(k?.invested_value)} hint={`${k?.invested} converted · ${k?.investors} investors`} />
      </div>

      {k?.flagged ? (
        <Link href="/leads?flag=1" className="banner">⚠ {k.flagged} contact{k.flagged > 1 ? 's' : ''} held for compliance review - AI will not auto-reply to them.</Link>
      ) : null}

      <div className="dash">
        <section className="card">
          <div className="card-head"><h3>New investor funnel</h3></div>
          <div className="card-body"><Bars rows={funnelRows} /></div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Interest by fund</h3></div>
          <div className="card-body"><Bars rows={funds.map((f: any) => ({ label: f.p, value: f.n }))} /></div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Emails · 14 days</h3><span className="muted small">{k?.in_7d} this week</span></div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ flex: 1, minHeight: 70 }}>
              <div className="spark">
                {daily.map((d: any, i: number) => (
                  <div key={i} className="spark-col" title={`${d.n} emails`}>
                    <span className="spark-bar" style={{ height: `${(d.n / maxDaily) * 100}%` }} />
                    <span className="spark-lbl">{d.day}</span>
                  </div>
                ))}
              </div>
            </div>
            <Bars rows={types.map((t: any) => ({ label: t.t, value: t.n }))} />
          </div>
        </section>
        <section className="card rows2">
          <div className="card-head"><h3>Live activity</h3></div>
          <div className="card-body">
            <ul className="feed">
              {feed.map((a: any) => (
                <li key={a.id}>
                  <span className={`feed-dot t-${a.type}`} />
                  <span>
                    <Link href={`/leads/${a.lead_id}`}><b>{a.name || a.email}</b></Link>{' '}
                    <span className="muted">{actorLabel(a.actor)}:</span> {String(a.content || '').slice(0, 90)}
                  </span>
                  <span className="muted small nowrap">{ago(a.created_at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="card span2">
          <div className="card-head"><h3>Hottest prospects</h3><Link href="/leads?pipeline=funds" className="link small">All →</Link></div>
          <div className="card-body">
            {hot.length ? (
              <table className="table">
                <tbody>
                  {hot.map((l: any) => (
                    <tr key={l.id}>
                      <td><LeadCell id={l.id} name={l.name} email={l.email} sub={[l.product_interest, l.investment_type].filter(Boolean).join(' · ') || l.email} /></td>
                      <td><Stage s={l.stage} /></td>
                      <td className="num">{l.est_value ? aed(l.est_value) : '-'}</td>
                      <td><Temp t={l.temperature} /></td>
                      <td><Score n={l.score} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>No open enquiries yet. Send a test email to the connected Gmail.</Empty>}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Ready to invest</h3><Link href="/handoffs" className="link small">Handoffs →</Link></div>
          <div className="card-body">
            {ready.length ? ready.map((r: any) => (
              <Link key={r.id} href={`/leads/${r.id}`} className="meet">
                <span className="grow">
                  <span className="row between gap"><b className="nowrap">{r.name || r.email}</b><Stage s={r.stage} /></span>
                  <span className="muted small block">{r.product_interest || 'Fund'} · {r.investable_amount || '-'}</span>
                </span>
              </Link>
            )) : <Empty>Nobody waiting.</Empty>}
          </div>
        </section>
      </div>
    </div>
  );
}
