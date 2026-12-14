import Link from 'next/link';
import { q } from '@/lib/db';
import { actorLabel, ago } from '@/lib/format';
import { Empty, LeadCell, PageHead } from '@/components/ui';
import { ResolveButton } from '@/components/client';

export default async function Handoffs({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const resolved = show === 'resolved';
  const rows = await q(
    `select h.*, l.name, l.email, l.company from fin.handoffs h join fin.leads l on l.id = h.lead_id
      where h.status = $1 order by (h.priority = 'Urgent') desc, h.created_at desc limit 200`,
    [resolved ? 'resolved' : 'open'],
  );
  return (
    <div className="page">
      <PageHead title="Handoffs" sub="Emails the AI passed to your team: ready to invest, redemptions, fund documents and fees, complaints, compliance."
        right={
          <div className="chips">
            <Link href="/handoffs" className={!resolved ? 'chip active' : 'chip'}>Open</Link>
            <Link href="/handoffs?show=resolved" className={resolved ? 'chip active' : 'chip'}>Resolved</Link>
          </div>
        } />
      <section className="card flush fill">
        <div className="card-body">
        {rows.length ? (
          <table className="table">
            <thead><tr><th>Priority</th><th>Contact</th><th>Reason</th><th>Raised</th><th></th></tr></thead>
            <tbody>
              {rows.map((h: any) => (
                <tr key={h.id}>
                  <td><span className={h.priority === 'Urgent' ? 'prio urgent' : 'prio'}>{h.priority}</span></td>
                  <td><LeadCell id={h.lead_id} name={h.name} email={h.email} sub={h.company} /></td>
                  <td><b>{h.reason}</b>{h.last_message ? <div className="muted small">“{String(h.last_message).slice(0, 140)}”</div> : null}</td>
                  <td className="muted small nowrap">{actorLabel(h.raised_by)}<br />{ago(h.created_at)}</td>
                  <td>{h.status === 'open' ? <ResolveButton id={h.id} /> : <span className="muted small">by {h.resolved_by}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>{resolved ? 'Nothing resolved yet.' : 'No open handoffs.'}</Empty>}
        </div>
      </section>
    </div>
  );
}
