'use client';

import { useActionState, useTransition } from 'react';
import { createUser, resetPassword, updateUser } from '@/app/actions';

export function CreateUserForm() {
  const [state, action, pending] = useActionState(createUser, null);
  return (
    <form action={action} className="form" key={state?.ok || 'form'}>
      <label>Full name<input name="full_name" className="input" placeholder="e.g. Sara Ahmed" /></label>
      <label>Username<input name="username" className="input" placeholder="sara" required /></label>
      <label>Password<input name="password" type="password" className="input" placeholder="min 8 characters" autoComplete="new-password" required /></label>
      <label>Role
        <select name="role" className="select" defaultValue="agent"><option value="agent">Agent</option><option value="admin">Admin</option></select>
      </label>
      <button className="btn primary" disabled={pending}>{pending ? 'Saving...' : 'Create user'}</button>
      {state?.error ? <div className="alert error">{state.error}</div> : null}
      {state?.ok ? <div className="alert ok">{state.ok}</div> : null}
    </form>
  );
}

export function ResetPasswordForm({ id }: { id: number }) {
  const [state, action, pending] = useActionState(resetPassword, null);
  return (
    <form action={action} className="row gap">
      <input type="hidden" name="id" value={id} />
      <input name="password" type="password" className="input" placeholder="new password" autoComplete="new-password" style={{ width: 150, padding: '5px 9px' }} required />
      <button className="btn small" disabled={pending}>Set</button>
      {state?.error ? <span className="small" style={{ color: 'var(--red)' }}>{state.error}</span> : null}
      {state?.ok ? <span className="small" style={{ color: 'var(--green)' }}>✓</span> : null}
    </form>
  );
}

export function UserControls({ id, role, active, self }: { id: number; role: string; active: boolean; self: boolean }) {
  const [pending, start] = useTransition();
  return (
    <span className="row gap">
      <select className="select small" value={role} disabled={pending || self}
        onChange={(e) => start(() => updateUser(id, { role: e.target.value as 'admin' | 'agent' }))}>
        <option value="agent">Agent</option>
        <option value="admin">Admin</option>
      </select>
      <button className={active ? 'btn small' : 'btn small warn'} disabled={pending || self}
        onClick={() => start(() => updateUser(id, { active: !active }))}>
        {active ? 'Active · disable' : 'Disabled · enable'}
      </button>
    </span>
  );
}
