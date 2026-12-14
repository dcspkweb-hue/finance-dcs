import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { aed, actorLabel, ago, dayTime, dt, PIPELINE_LABEL, STAGES, stageLabel } from '@/lib/format';
import { Avatar, Empty, Pipe, Score, Stage, Temp } from '@/components/ui';
import { AiToggle, BookMeeting, ClearCompliance, Composer, MeetingStatus, ResolveButton, Tabs } from '@/components/client';
import { addNote, updateLeadForm } from '@/app/actions';

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const lead = await one('select * from fin.leads where id = $1', [id]);
  if (!lead) notFound();

  const [emails, acts, handoffs, meetings] = await Promise.all([
    q('select * from fin.emails where lead_id = $1 order by created_at', [id]),
    q('select * from fin.activities where lead_id = $1 order by created_at desc limit 60', [id]),
    q('select * from fin.handoffs where lead_id = $1 order by status, created_at desc', [id]),
    q('select * from fin.meetings where lead_id = $1 order by starts_at desc', [id]),
  ]);

  const lastIn = [...emails].reverse().find((e: any) => e.direction === 'in');
  const draft = lastIn && lastIn.status === 'needs_human' ? lastIn : null;
  const subject = lastIn ? `Re: ${String(lastIn.subject || '').replace(/^re:\s*/i, '')}` : 'Your enquiry';
  const isDemo = lead.extra?.demo === true || lead.extra?.demo === 'true';
  const stages = STAGES[lead.pipeline] || ['new'];

  const facts: [string, any][] = [
    ['Email', lead.email], ['Investor type', lead.client_type], ['Company', lead.company], ['Location', lead.city_country],
    ['Fund interest', lead.product_interest], ['How', lead.investment_type], ['Goal', lead.goal], ['Horizon', lead.horizon],
    ['Amount', lead.investable_amount], ['Band', lead.amount_band ? `${lead.amount_band} AED` : null],
    ['Est. value', lead.est_value ? aed(lead.est_value) : null], ['Start', lead.timeline], ['Risk comfort', lead.risk_profile],
    ['Ready to invest', lead.ready_to_invest ? 'Yes - send application link' : 'Not yet'],
    ['UAE resident', lead.uae_resident == null ? null : lead.uae_resident ? 'Yes' : 'No'],
    ['Language', lead.language], ['AI follow-ups sent', lead.followups_sent],
  ];

  const openHandoffs = handoffs.filter((h: any) => h.status === 'open').length;
  const upcoming = meetings.filter((m: any) => m.status === 'scheduled' && new Date(m.starts_at) > new Date()).length;

  const meetingTab = (
    <>
      {meetings.map((m: any) => (
        <div key={m.id} className="meet">
          <span className="meet-time">{dayTime(m.starts_at)}</span>
          <span className="grow">
            <b>{m.topic || 'Meeting'}</b>
            <span className="muted small block">{actorLabel(m.booked_by)}{m.meet_link ? <> · <a href={m.meet_link} target="_blank" rel="noreferrer" className="link">Join Google Meet</a></> : null}</span>
          </span>
          <MeetingStatus id={m.id} status={m.status} />
        </div>
      ))}
      <h4>Book a Google Meet</h4>
      <BookMeeting leadId={lead.id} defaultTopic={lead.product_interest ? `${lead.product_interest} fund discussion` : 'Fund discussion'} />
    </>
  );

  const profile = (
    <>
      <dl className="facts">
        {facts.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v ?? <span className="muted">-</span>}</dd></div>))}
      </dl>
      {lead.ai_notes ? (<><h4>AI notes</h4><pre className="notes">{lead.ai_notes}</pre></>) : null}
    </>
  );

  const manage = (
    <form action={updateLeadForm} className="form">
      <input type="hidden" name="id" value={lead.id} />
      <label>Pipeline
        <select name="pipeline" defaultValue={lead.pipeline || ''} className="select">
          {!lead.pipeline ? <option value="">Unrouted</option> : null}
          {Object.entries(PIPELINE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Stage
        <select name="stage" defaultValue={lead.stage} className="select">
          {stages.map((s) => <option key={s} value={s}>{stageLabel(s)}</option>)}
        </select>
      </label>
      <label>Owner<input name="owner" className="input" defaultValue={lead.owner || ''} placeholder="Investor relations officer" /></label>
      <label>Next follow-up (Dubai)
        <input type="datetime-local" name="next_follow_up" className="input"
          defaultValue={lead.next_follow_up ? new Date(new Date(lead.next_follow_up).getTime() + 4 * 3600e3).toISOString().slice(0, 16) : ''} />
      </label>
      <button className="btn primary">Save changes</button>
    </form>
  );

  const timeline = (
    <>
      <form action={addNote} className="row gap mb">
        <input type="hidden" name="id" value={lead.id} />
        <input name="note" className="input grow" placeholder="Add a note for the team..." />
        <button className="btn">Add</button>
      </form>
      <ul className="feed">
        {acts.map((a: any) => (
          <li key={a.id}>
            <span className={`feed-dot t-${a.type}`} />
            <span><span className="muted">{actorLabel(a.actor)} · {stageLabel(a.type)}</span><br />{String(a.content || '').slice(0, 300)}</span>
            <span className="muted small nowrap">{ago(a.created_at)}</span>
          </li>
        ))}
      </ul>
    </>
  );

  const handoffList = handoffs.length ? (
    <>
      {handoffs.map((h: any) => (
        <div key={h.id} className={`handoff ${h.status}`}>
          <div className="row between">
            <span className={h.priority === 'Urgent' ? 'prio urgent' : 'prio'}>{h.priority}</span>
            {h.status === 'open' ? <ResolveButton id={h.id} /> : <span className="muted small">Resolved {ago(h.resolved_at)}</span>}
          </div>
          <div><b>{h.reason}</b></div>
          {h.last_message ? <div className="muted small">“{h.last_message}”</div> : null}
          <div className="muted small">{actorLabel(h.raised_by)} · {ago(h.created_at)}</div>
        </div>
      ))}
    </>
  ) : <Empty>No handoffs.</Empty>;

  return (
    <div className="page">
      <div className="leadhead">
        <Avatar name={lead.name} email={lead.email} />
        <div className="grow">
          <div className="crumbs"><Link href="/leads">Investors</Link> / profile</div>
          <h1>{lead.name || lead.email}</h1>
          <div className="row gap wrap" style={{ marginTop: 4 }}>
            <Pipe p={lead.pipeline} /><Stage s={lead.stage} /><Temp t={lead.temperature} />
            {lead.compliance_flag ? <span className="flag inline">Compliance review</span> : null}
            {lead.ready_to_invest && lead.pipeline === 'funds' && !['invested', 'lost'].includes(lead.stage) ? <span className="flag inline gold">Ready to invest</span> : null}
            {isDemo ? <span className="flag soft inline">Demo data</span> : null}
            <span className="muted small">First contact {dt(lead.created_at, false)} · last email {ago(lead.last_inbound_at)}</span>
          </div>
        </div>
        <Score n={lead.score} />
        <AiToggle leadId={lead.id} paused={lead.ai_paused} />
      </div>

      {lead.compliance_flag ? (
        <div className="banner">
          ⚠ The AI flagged this contact for compliance review. Auto-replies are on hold; replies wait as drafts.
          <ClearCompliance leadId={lead.id} />
        </div>
      ) : null}

      <div className="leadgrid">
        <section className="card">
          <div className="card-head"><h3>Email conversation · Gmail</h3><span className="muted small">{emails.length} emails</span></div>
          {lead.requirement_summary ? <div className="need"><b>Need:</b> {lead.requirement_summary}</div> : null}
          <div className="thread">
            {emails.length ? emails.map((e: any) => (
              <div key={e.id} className={`msg ${e.direction}`}>
                <div className="msg-meta">
                  <b>{e.direction === 'in' ? (lead.name || e.from_addr) : actorLabel(e.sent_by) || 'Team'}</b>
                  {e.direction === 'out' && String(e.sent_by || '').startsWith('ai:') ? <span className="ai-tag">AI</span> : null}
                  <span className="muted">{dt(e.created_at)}</span>
                  {e.direction === 'in' ? <span className={`status s-${e.status}`}>{stageLabel(e.status)}</span> : null}
                </div>
                <div className="msg-subj">{e.subject}</div>
                <div className="msg-body">{e.body_text}</div>
                {e.has_attachments ? <div className="muted small">📎 Attachments - review in Gmail</div> : null}
              </div>
            )) : <Empty>No emails yet.</Empty>}
          </div>
          <Composer key={draft?.id || 'new'} leadId={lead.id} to={lead.email} subject={subject} replyTo={lastIn?.gmail_message_id}
            initial={draft?.ai_suggested_reply || ''} draftId={draft?.ai_suggested_reply ? draft.id : undefined} isDemo={isDemo} />
        </section>

        <section className="card">
          <Tabs tabs={[
            { key: 'profile', label: 'Profile', content: profile },
            { key: 'manage', label: 'Manage', content: manage },
            { key: 'timeline', label: 'Timeline', count: acts.length, content: timeline },
            { key: 'meetings', label: 'Meet', count: upcoming, content: meetingTab },
            { key: 'handoffs', label: 'Handoffs', count: openHandoffs, content: handoffList },
          ]} />
        </section>
      </div>
    </div>
  );
}
