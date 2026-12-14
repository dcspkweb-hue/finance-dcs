'use client';

import { useActionState } from 'react';
import { login, setupAdmin } from '@/app/actions';

export function LoginForm({ firstRun }: { firstRun: boolean }) {
  const [state, action, pending] = useActionState(firstRun ? setupAdmin : login, null);
  return (
    <form action={action} className="login-card">
      <div className="brand-mark big">◆</div>
      <h1>{firstRun ? 'Create admin account' : 'Mutual Funds CRM'}</h1>
      <p className="muted">
        {firstRun ? 'First run: this account will manage the portal and its users.' : 'AI investor desk · Gmail · Dubai'}
      </p>
      {firstRun ? <input name="name" className="input" placeholder="Full name" autoComplete="name" /> : null}
      <input name="user" className="input" placeholder="Username" autoComplete="username" defaultValue={state?.user || ''} key={state?.user || 'u'} required />
      <input name="password" type="password" className="input" placeholder={firstRun ? 'Password (min 8 characters)' : 'Password'}
        autoComplete={firstRun ? 'new-password' : 'current-password'} required />
      <button className="btn primary wide" disabled={pending}>{pending ? 'Please wait...' : firstRun ? 'Create admin & sign in' : 'Sign in'}</button>
      {state?.error ? <div className="alert error">{state.error}</div> : null}
    </form>
  );
}
