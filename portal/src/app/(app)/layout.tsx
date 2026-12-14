import { requireUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { AutoRefresh, Nav } from '@/components/client';
import { logout } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const c = await one(`
    select (select company_name from fin.settings where id = 1) as company,
           (select auto_send from fin.settings where id = 1) as auto_send,
           (select count(*)::int from fin.emails where status = 'needs_human' and direction = 'in') as drafts,
           (select count(*)::int from fin.handoffs where status = 'open') as handoffs,
           (select count(*)::int from fin.meetings where status = 'scheduled' and starts_at > now()) as meetings`);

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <div className="brand-mark">{(c?.company || 'G')[0]}</div>
          <div>
            <div className="brand-name">{c?.company}</div>
            <div className="brand-sub">Mutual Funds CRM · Dubai</div>
          </div>
        </div>
        <Nav isAdmin={user.role === 'admin'} counts={{ '/inbox': c?.drafts || 0, '/handoffs': c?.handoffs || 0, '/meetings': c?.meetings || 0 }} />
        <div className="side-foot">
          <AutoRefresh seconds={30} />
          <div className="ai-state">
            <span className={c?.auto_send ? 'dot on' : 'dot'} />
            AI {c?.auto_send ? 'auto-replying' : 'drafting only'}
          </div>
          <div className="row between">
            <span className="small" title={`@${user.username}`}>{user.name} · {user.role}</span>
            <form action={logout}><button className="link small">Sign out</button></form>
          </div>
        </div>
      </aside>
      <main className="main">
        {children}
      </main>
    </div>
  );
}
