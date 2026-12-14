import { redirect } from 'next/navigation';
import { currentUser, userCount } from '@/lib/auth';
import { LoginForm } from './forms';

export const dynamic = 'force-dynamic';

export default async function Login() {
  if (await currentUser()) redirect('/');
  const firstRun = (await userCount()) === 0;
  return (
    <div className="login">
      <LoginForm firstRun={firstRun} />
    </div>
  );
}
