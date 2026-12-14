import Link from 'next/link';
import { q } from '@/lib/db';
import { aed, ago, PIPELINE_LABEL } from '@/lib/format';
import { Empty, LeadCell, PageHead, Pipe, Score, Stage, Temp } from '@/components/ui';

export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const where: string[] = [];
  const params: unknown[] = [];
  if (sp.pipeline) { params.push(sp.pipeline); where.push(`pipeline = $${params.length}`); }
  if (sp.temp) { params.push(sp.temp); where.push(`temperature = $${params.length}`); }
  if (sp.flag) where.push('compliance_flag');
  if (sp.q) {
    params.push(`%${sp.q}%`);
    where.push(`(name ilike $${params.length} or email ilike $${params.length} or company ilike $${params.length} or product_interest ilike $${params.length})`);
  }
  const rows = await q(
    `select id, name, email, company, product_interest, investment_type, pipeline, stage, score, temperature, est_value, ai_paused, compliance_flag,
            last_inbound_at, owner
       from fin.leads ${where.length ? 'where ' + where.join(' and ') : ''}
      order by coalesce(last_inbound_at, created_at) desc limit 300`,
    params,
  );

  const chip = (key: string, val: string | undefined, label: string) => {
    const next = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    const active = sp[key] === val || (!val && !sp[key]);
    if (val) next.set(key, val); else next.delete(key);
    return <Link key={key + label} href={`/leads?${next}`} className={active ? 'chip active' : 'chip'}>{label}</Link>;
  };

  return (
    <div className="page">
      <PageHead title="Investors" sub={`${rows.length} contacts · new enquiries and existing investors`} />
      <div className="toolbar">
        <div className="chips">
          {chip('pipeline', undefined, 'All')}
          {Object.entries(PIPELINE_LABEL).map(([k, v]) => chip('pipeline', k, v))}
        </div>
        <div className="chips">
          {chip('temp', undefined, 'Any')}
          {['Hot', 'Warm', 'Cold'].map((t) => chip('temp', t, t))}
        </div>
        <form className="search">
          {sp.pipeline ? <input type="hidden" name="pipeline" value={sp.pipeline} /> : null}
          <input name="q" defaultValue={sp.q} placeholder="Search name, email, fund" />
        </form>
      </div>
      <section className="card flush fill">
        <div className="card-body">
        {rows.length ? (
          <table className="table">
            <thead>
              <tr><th>Contact</th><th>Pipeline</th><th>Stage</th><th>Fund interest</th><th className="num">Est. value</th><th>Temp</th><th>Score</th><th>Last email</th></tr>
            </thead>
            <tbody>
              {rows.map((l: any) => (
                <tr key={l.id}>
                  <td>
                    <LeadCell id={l.id} name={l.name} email={l.email} sub={l.company || l.email} />
                    {l.compliance_flag ? <span className="flag inline">Compliance</span> : l.ai_paused ? <span className="flag soft inline">AI paused</span> : null}
                  </td>
                  <td><Pipe p={l.pipeline} /></td>
                  <td><Stage s={l.stage} /></td>
                  <td className="muted">{l.product_interest || '-'}{l.investment_type ? <span className="small block">{l.investment_type}</span> : null}</td>
                  <td className="num">{l.est_value ? aed(l.est_value) : '-'}</td>
                  <td><Temp t={l.temperature} /></td>
                  <td><Score n={l.score} /></td>
                  <td className="muted small nowrap">{ago(l.last_inbound_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>No contacts match.</Empty>}
        </div>
      </section>
    </div>
  );
}
