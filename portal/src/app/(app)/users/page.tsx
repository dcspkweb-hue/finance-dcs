import { q } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { ago } from '@/lib/format';
import { Avatar, PageHead } from '@/components/ui';
import { CreateUserForm, ResetPasswordForm, UserControls } from './forms';

export default async function Users() {
  const me = await requireAdmin();
  const users = await q('select id, username, full_name, role, active, last_login_at, created_at from fin.users order by active desc, role, username');
  return (
    <div className="page">
      <PageHead title="Users" sub="Who can sign in to the portal. Stored in Postgres; passwords are hashed." />
      <div className="grid2" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
        <section className="card flush">
          <div className="card-body">
            <table className="table">
              <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Reset password</th></tr></thead>
              <tbody>
                {users.map((u: any) => (
                  <tr key={u.id}>
                    <td>
                      <span className="leadcell">
                        <Avatar name={u.full_name} email={u.username} />
                        <span><span className="leadcell-name">{u.full_name || u.username}</span><span className="muted small block">@{u.username}{Number(u.id) === me.id ? ' · you' : ''}</span></span>
                      </span>
                    </td>
                    <td colSpan={2}><UserControls id={Number(u.id)} role={u.role} active={u.active} self={Number(u.id) === me.id} /></td>
                    <td className="muted small nowrap">{u.last_login_at ? ago(u.last_login_at) : 'never'}</td>
                    <td><ResetPasswordForm id={Number(u.id)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Add user</h3></div>
          <div className="card-body">
            <CreateUserForm />
            <h4>Roles</h4>
            <ul className="plain small">
              <li><b>Admin</b>: everything, plus Users and AI Settings</li>
              <li><b>Agent</b>: investors, inbox, pipeline, handoffs, meetings</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
