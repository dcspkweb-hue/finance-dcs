import Link from 'next/link';
import { q } from '@/lib/db';
import { actorLabel, TZ } from '@/lib/format';
import { Empty, PageHead } from '@/components/ui';
import { MeetingStatus } from '@/components/client';

const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const dayName = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long' }).format(d);
const time = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true }).format(d);

export default async function Meetings({ searchParams }: { searchParams: Promise<{ past?: string }> }) {
  const { past } = await searchParams;
  const rows = await q(
    `select m.*, l.name, l.email from fin.meetings m join fin.leads l on l.id = m.lead_id
      where ${past ? 'm.starts_at < now()' : "m.starts_at >= now() - interval '1 hour'"}
      order by m.starts_at ${past ? 'desc' : 'asc'} limit 300`);
  const groups = new Map<string, any[]>();
  for (const m of rows) {
    const k = dayKey(new Date(m.starts_at));
    groups.set(k, [...(groups.get(k) || []), m]);
  }
  return (
    <div className="page">
      <PageHead title="Meetings" sub="Google Meet meetings booked by the AI (only when the investor asked) or by your team. Dubai time."
        right={
          <div className="chips">
            <Link href="/meetings" className={!past ? 'chip active' : 'chip'}>Upcoming</Link>
            <Link href="/meetings?past=1" className={past ? 'chip active' : 'chip'}>Past</Link>
          </div>
        } />
      <section className="card fill">
        <div className="card-body">
          {groups.size ? [...groups.entries()].map(([k, list]) => (
            <div key={k} style={{ marginBottom: 14 }}>
              <h3 style={{ margin: '4px 0 8px' }}>{dayName(new Date(list[0].starts_at))}</h3>
              {list.map((m: any) => (
                <div key={m.id} className="meet">
                  <span className="meet-time">{time(new Date(m.starts_at))}</span>
                  <span className="grow">
                    <Link href={`/leads/${m.lead_id}`}><b>{m.name || m.email}</b></Link>
                    <span className="muted small block">
                      {m.topic || 'Meeting'} · {m.booked_by?.startsWith('ai:') ? 'booked by AI' : actorLabel(m.booked_by)}{m.notes ? ` · ${m.notes}` : ''}
                    </span>
                  </span>
                  {m.meet_link ? <a href={m.meet_link} target="_blank" rel="noreferrer" className="btn small">Join Meet</a> : null}
                  <MeetingStatus id={m.id} status={m.status} />
                </div>
              ))}
            </div>
          )) : <Empty>No meetings{past ? ' in the past 60 days' : ' coming up'}.</Empty>}
        </div>
      </section>
    </div>
  );
}
