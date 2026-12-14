'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useActionState, useEffect, useState, useTransition } from 'react';
import { bookMeeting, clearCompliance, discardDraft, moveStage, resolveHandoff, sendEmail, setMeetingStatus, toggleAi } from '@/app/actions';

/* ---------------------------------------------------------------- nav */
const NAV = [
  { href: '/', label: 'Dashboard', icon: '◧' },
  { href: '/leads', label: 'Investors', icon: '◉' },
  { href: '/pipeline', label: 'Pipeline', icon: '▥' },
  { href: '/inbox', label: 'Inbox', icon: '✉' },
  { href: '/handoffs', label: 'Handoffs', icon: '⚑' },
  { href: '/meetings', label: 'Meetings', icon: '◷' },
  { href: '/settings', label: 'Settings', icon: '⚙' },
  { href: '/users', label: 'Users', icon: '☺', admin: true },
];

export function Nav({ counts, isAdmin }: { counts: Record<string, number>; isAdmin?: boolean }) {
  const path = usePathname();
  return (
    <nav className="nav">
      {NAV.filter((n: any) => !n.admin || isAdmin).map((n) => {
        const active = n.href === '/' ? path === '/' : path.startsWith(n.href);
        const c = counts[n.href];
        return (
          <Link key={n.href} href={n.href} className={active ? 'nav-item active' : 'nav-item'}>
            <span className="nav-icon">{n.icon}</span>
            <span>{n.label}</span>
            {c ? <span className="nav-count">{c}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/* ---------------------------------------------------------------- live refresh */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return (
    <span className="live">
      <span className="live-dot" /> Live
    </span>
  );
}

/* ---------------------------------------------------------------- composer */
export function Composer(props: {
  leadId: string; to: string; subject: string; replyTo?: string; initial?: string; draftId?: number; isDemo?: boolean;
}) {
  const [state, action, pending] = useActionState(sendEmail, null);
  const [body, setBody] = useState(props.initial || '');
  const [, start] = useTransition();
  useEffect(() => {
    if (state?.ok) setBody('');
  }, [state]);
  return (
    <form action={action} className={props.draftId ? 'composer draft' : 'composer'}>
      {props.draftId ? <div className="composer-label">AI draft waiting for approval - edit if needed, then send</div> : null}
      <input type="hidden" name="lead_id" value={props.leadId} />
      <input type="hidden" name="to" value={props.to} />
      <input type="hidden" name="subject" value={props.subject} />
      <input type="hidden" name="reply_to_message_id" value={props.replyTo || ''} />
      <textarea name="body" rows={props.draftId ? 6 : 3} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder={`Reply to ${props.to}...`} />
      <div className="composer-row">
        <span className="muted small">
          {props.isDemo ? 'Demo lead: saved to CRM only (no real email).' : `Sends from Gmail via n8n${props.replyTo ? ' in the same thread' : ''}.`}
        </span>
        <div className="row gap">
          {props.draftId ? (
            <button type="button" className="btn ghost" onClick={() => start(() => discardDraft(props.draftId!))}>Discard</button>
          ) : null}
          <button className="btn primary" disabled={pending || !body.trim()}>{pending ? 'Sending...' : props.draftId ? 'Approve & send' : 'Send'}</button>
        </div>
      </div>
      {state?.error ? <div className="alert error">{state.error}</div> : null}
      {state?.ok ? <div className="alert ok">{state.demo ? 'Saved (demo lead).' : 'Sent.'}</div> : null}
    </form>
  );
}

/* ---------------------------------------------------------------- small action buttons */
export function AiToggle({ leadId, paused }: { leadId: string; paused: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button className={paused ? 'btn warn' : 'btn ghost'} disabled={pending} onClick={() => start(() => toggleAi(leadId, !paused))}>
      {paused ? '▶ Resume AI' : '❚❚ Pause AI'}
    </button>
  );
}

export function ClearCompliance({ leadId }: { leadId: string }) {
  const [pending, start] = useTransition();
  return (
    <button className="btn ghost small" disabled={pending} onClick={() => start(() => clearCompliance(leadId))}>Mark reviewed</button>
  );
}

export function ResolveButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button className="btn ghost small" disabled={pending} onClick={() => start(() => resolveHandoff(id))}>
      {pending ? '...' : '✓ Resolve'}
    </button>
  );
}

export function MeetingStatus({ id, status }: { id: number; status: string }) {
  const [pending, start] = useTransition();
  return (
    <select className="select small" value={status} disabled={pending} onChange={(e) => start(() => setMeetingStatus(id, e.target.value))}>
      <option value="scheduled">Scheduled</option>
      <option value="done">Done</option>
      <option value="no_show">No show</option>
      <option value="cancelled">Cancelled</option>
    </select>
  );
}

export function BookMeeting({ leadId, defaultTopic }: { leadId: string; defaultTopic: string }) {
  const [state, action, pending] = useActionState(bookMeeting, null);
  return (
    <form action={action} className="form">
      <input type="hidden" name="lead_id" value={leadId} />
      <label>Topic<input name="topic" className="input" defaultValue={defaultTopic} /></label>
      <label>Start (Dubai time)<input type="datetime-local" name="start" className="input" required /></label>
      <button className="btn primary" disabled={pending}>{pending ? 'Creating Google Meet...' : 'Book Google Meet'}</button>
      <span className="muted small">Mon-Fri, 9:00 AM - 5:30 PM GST, 30 minutes. The investor gets a calendar invite with the Meet link.</span>
      {state?.error ? <div className="alert error">{state.error}</div> : null}
      {state?.ok ? <div className="alert ok">Booked. {state.link ? <a href={state.link} target="_blank" rel="noreferrer" className="link">{state.link}</a> : null}</div> : null}
    </form>
  );
}

/* ---------------------------------------------------------------- kanban */
type Card = { id: string; name: string | null; email: string; company: string | null; product_interest: string | null;
  est_value: string | null; score: number; temperature: string | null; stage: string; ai_paused: boolean; compliance_flag: boolean };

export function Kanban({ stages, cards, labels }: { stages: string[]; cards: Card[]; labels: Record<string, string> }) {
  const [items, setItems] = useState(cards);
  const [over, setOver] = useState<string | null>(null);
  const [, start] = useTransition();
  useEffect(() => setItems(cards), [cards]);

  function drop(stage: string, id: string) {
    setOver(null);
    const card = items.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    setItems((prev) => prev.map((c) => (c.id === id ? { ...c, stage } : c)));
    start(() => moveStage(id, stage));
  }

  return (
    <div className="kanban" style={{ ['--cols' as any]: stages.length }}>
      {stages.map((s) => {
        const col = items.filter((c) => c.stage === s);
        const total = col.reduce((a, c) => a + Number(c.est_value || 0), 0);
        return (
          <div key={s} className={over === s ? 'kcol over' : 'kcol'}
            onDragOver={(e) => { e.preventDefault(); setOver(s); }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => drop(s, e.dataTransfer.getData('text/plain'))}>
            <div className="kcol-head">
              <span>{labels[s]}</span>
              <span className="kcount">{col.length}</span>
            </div>
            {total ? <div className="kcol-sum">{fmtAed(total)}</div> : <div className="kcol-sum">&nbsp;</div>}
            <div className="kcol-body">
            {col.map((c) => (
              <div key={c.id} className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', c.id)}>
                <Link href={`/leads/${c.id}`} className="kcard-name">{c.name || c.email}</Link>
                <div className="muted small">{c.company || c.product_interest || '-'}</div>
                <div className="kcard-foot">
                  <span className={`temp ${String(c.temperature || 'cold').toLowerCase()}`}>{c.temperature || 'Cold'}</span>
                  <span className="score-chip">{c.score}</span>
                  {c.est_value ? <span className="muted small block" style={{ width: '100%' }}>{fmtAed(Number(c.est_value))}</span> : null}
                </div>
                {c.compliance_flag ? <div className="flag">Compliance review</div> : c.ai_paused ? <div className="flag soft">AI paused</div> : null}
              </div>
            ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function fmtAed(v: number) {
  if (v >= 1_000_000) return `AED ${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `AED ${Math.round(v / 1000)}K`;
  return `AED ${v}`;
}

/* ---------------------------------------------------------------- tabs */
export function Tabs({ tabs }: { tabs: { key: string; label: string; count?: number; content: React.ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.key);
  const cur = tabs.find((t) => t.key === active) || tabs[0];
  return (
    <>
      <div className="tabs">
        {tabs.map((t) => (
          <button key={t.key} type="button" className={t.key === cur.key ? 'tab active' : 'tab'} onClick={() => setActive(t.key)}>
            {t.label}{t.count ? <span className="nav-count">{t.count}</span> : null}
          </button>
        ))}
      </div>
      <div className="card-body">{cur.content}</div>
    </>
  );
}
