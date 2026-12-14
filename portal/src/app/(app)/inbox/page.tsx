import Link from 'next/link';
import { q } from '@/lib/db';
import { actorLabel, ago, stageLabel } from '@/lib/format';
import { Avatar, Empty, PageHead, Pipe } from '@/components/ui';

const TABS = [
  { k: 'needs_human', label: 'Needs approval' },
  { k: 'auto_replied', label: 'AI replied' },
  { k: 'all', label: 'All emails' },
  { k: 'archived', label: 'Archived / spam' },
];

export default async function Inbox({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: raw } = await searchParams;
  const tab = TABS.some((t) => t.k === raw) ? raw! : 'needs_human';
  const rows = await q(
    `select e.id, e.lead_id, e.direction, e.subject, e.body_text, e.status, e.ai_suggested_reply, e.sent_by, e.created_at, e.ai_category,
            l.name, l.email, l.pipeline,
            (select o.sent_by from fin.emails o where o.lead_id = e.lead_id and o.direction = 'out' and o.created_at >= e.created_at order by o.created_at limit 1) as replied_by
       from fin.emails e left join fin.leads l on l.id = e.lead_id
      where e.direction = 'in' ${tab === 'all' ? '' : 'and e.status = $1'}
      order by e.created_at desc limit 200`,
    tab === 'all' ? [] : [tab],
  );
  const counts = await q(`select status, count(*)::int n from fin.emails where direction = 'in' group by 1`);
  const n = (k: string) => (k === 'all' ? counts.reduce((a: number, c: any) => a + c.n, 0) : counts.find((c: any) => c.status === k)?.n || 0);

  return (
    <div className="page">
      <PageHead title="Inbox" sub="Every investor email that reached the connected Gmail, and what the AI did with it." />
      <div className="chips">
        {TABS.map((t) => (
          <Link key={t.k} href={`/inbox?tab=${t.k}`} className={tab === t.k ? 'chip active' : 'chip'}>{t.label} <b>{n(t.k)}</b></Link>
        ))}
      </div>
      <section className="card flush fill">
        <div className="card-body">
        {rows.length ? rows.map((e: any) => (
          <Link key={e.id} href={`/leads/${e.lead_id}`} className="inbox-row">
            <div className="inbox-who">
              <span className="leadcell">
                <Avatar name={e.name} email={e.email} />
                <span><span className="leadcell-name">{e.name || e.email}</span><span className="muted small block">{ago(e.created_at)}</span></span>
              </span>
            </div>
            <div className="inbox-body">
              <div><b>{e.subject}</b> <span className="muted">- {String(e.body_text || '').slice(0, 140)}</span></div>
              {e.status === 'needs_human' && e.ai_suggested_reply ? (
                <div className="inbox-draft"><span className="ai-tag">AI draft</span> {String(e.ai_suggested_reply).slice(0, 160)}...</div>
              ) : null}
            </div>
            <div className="inbox-meta">
              <Pipe p={e.pipeline} />
              <span className={`status s-${e.status}`}>{stageLabel(e.status)}</span>
              {e.replied_by ? <span className="muted small">by {actorLabel(e.replied_by)}</span> : null}
            </div>
          </Link>
        )) : <Empty>{tab === 'needs_human' ? 'Nothing waiting. The AI handled everything.' : 'No emails here.'}</Empty>}
        </div>
      </section>
    </div>
  );
}
