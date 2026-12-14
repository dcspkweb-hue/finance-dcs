'use client';

import { useActionState } from 'react';
import { changeMyPassword } from '@/app/actions';

export function ChangePassword() {
  const [state, action, pending] = useActionState(changeMyPassword, null);
  return (
    <form action={action} className="form" key={state?.ok || 'pw'}>
      <div className="row gap">
        <input name="current" type="password" className="input grow" placeholder="Current password" autoComplete="current-password" required />
        <input name="next" type="password" className="input grow" placeholder="New password (8+)" autoComplete="new-password" required />
        <button className="btn" disabled={pending}>Change</button>
      </div>
      {state?.error ? <div className="alert error">{state.error}</div> : null}
      {state?.ok ? <div className="alert ok">{state.ok}</div> : null}
    </form>
  );
}
