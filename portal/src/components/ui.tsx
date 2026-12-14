import Link from 'next/link';
import { PIPELINE_LABEL, initials, stageLabel } from '@/lib/format';

export function Temp({ t }: { t?: string | null }) {
  return <span className={`temp ${String(t || 'cold').toLowerCase()}`}>{t || 'Cold'}</span>;
}

export function Stage({ s }: { s?: string | null }) {
  return <span className={`stage st-${s}`}>{stageLabel(s)}</span>;
}

export function Pipe({ p }: { p?: string | null }) {
  return <span className={`pipe pipe-${p || 'none'}`}>{p ? PIPELINE_LABEL[p] : 'Unrouted'}</span>;
}

export function Score({ n }: { n: number }) {
  const deg = Math.round((Math.min(n, 100) / 100) * 360);
  const hot = n >= 50;
  return (
    <span className="score" style={{ background: `conic-gradient(${hot ? 'var(--gold)' : 'var(--violet)'} ${deg}deg, rgba(255,255,255,0.1) 0)` }}>
      <span>{n}</span>
    </span>
  );
}

export function Avatar({ name, email }: { name?: string | null; email?: string | null }) {
  return <span className="avatar">{initials(name, email)}</span>;
}

export function LeadCell({ id, name, email, sub }: { id: string; name?: string | null; email?: string | null; sub?: string | null }) {
  return (
    <Link href={`/leads/${id}`} className="leadcell">
      <Avatar name={name} email={email} />
      <span>
        <span className="leadcell-name">{name || email}</span>
        <span className="muted small block">{sub || email}</span>
      </span>
    </Link>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: 'gold' | 'red' | 'green' }) {
  return (
    <div className={`kpi ${tone || ''}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {hint ? <div className="kpi-hint">{hint}</div> : null}
    </div>
  );
}

export function Bars({ rows, max, money }: { rows: { label: string; value: number; sub?: string }[]; max?: number; money?: boolean }) {
  const m = max || Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(r.value / m) * 100}%` }} /></span>
          <span className="bar-val">{money ? r.sub : r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="pagehead">
      <div>
        <h1>{title}</h1>
        {sub ? <p className="muted">{sub}</p> : null}
      </div>
      {right}
    </div>
  );
}
