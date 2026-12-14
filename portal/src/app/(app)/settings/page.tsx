import { one } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { PageHead } from '@/components/ui';
import { saveSettings } from '@/app/actions';
import { ChangePassword } from './password';

export default async function Settings() {
  const me = await requireUser();
  const isAdmin = me.role === 'admin';
  const s = await one('select * from fin.settings where id = 1');
  const n8n = !!process.env.N8N_WEBHOOK_BASE && !!process.env.N8N_CRM_KEY;
  return (
    <div className="page">
      <PageHead title="Settings" sub="n8n reads the AI settings on every Gmail check, so changes apply within a minute." />
      <div className="grid2" style={{ gridTemplateColumns: '1.2fr 1fr' }}>
        <section className="card">
          <div className="card-head"><h3>AI desk</h3>{!isAdmin ? <span className="muted small">Only admins can change these</span> : null}</div>
          <div className="card-body">
            <form action={saveSettings} className="form">
              <fieldset disabled={!isAdmin} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 9 }}>
                <label>Fund manager name (used in AI emails)<input name="company_name" className="input" defaultValue={s?.company_name} /></label>
                <label className="check">
                  <input type="checkbox" name="auto_send" defaultChecked={s?.auto_send} />
                  <span><b>AI sends replies automatically</b><br /><span className="muted small">Off = the AI writes a draft and it waits in Inbox → Needs approval.</span></span>
                </label>
                <label className="check">
                  <input type="checkbox" name="followups_on" defaultChecked={s?.followups_on} />
                  <span><b>AI follow-ups</b><br /><span className="muted small">Up to 2 polite follow-ups when a lead goes quiet for 2+ days (office hours only).</span></span>
                </label>
                <label>Hot lead score (0-100)<input type="number" name="hot_score" min={10} max={100} className="input" defaultValue={s?.hot_score} /></label>
                <label>Alert email (hot leads, handoffs)<input type="email" name="alert_email" className="input" defaultValue={s?.alert_email || ''} placeholder="investors@company.com" /></label>
                {isAdmin ? <button className="btn primary">Save settings</button> : null}
              </fieldset>
            </form>
            <h4>How the score works</h4>
            <ul className="plain small">
              <li>Amount (AED, monthly x 12): 5M+ = 35, 1M-5M = 25, 100K-1M = 15, under 100K = 5</li>
              <li>Ready to invest +20 · Google Meet booked +10 · monthly plan +5</li>
              <li>Start date +5 · horizon +5 · risk comfort known +5 · UAE resident +5 · Hot +15, Warm +5</li>
            </ul>
          </div>
        </section>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <section className="card">
            <div className="card-head"><h3>My account</h3><span className="muted small">@{me.username} · {me.role}</span></div>
            <ChangePassword />
          </section>
          <section className="card" style={{ flex: 1 }}>
            <div className="card-head"><h3>Connections</h3></div>
            <div className="card-body">
              <dl className="facts single">
                <div><dt>Database</dt><dd><span className="ok-dot" /> Postgres connected</dd></div>
                <div><dt>n8n webhooks</dt><dd>{n8n ? <><span className="ok-dot" /> send-email · book-meeting</> : <span className="flag inline">Set N8N_WEBHOOK_BASE + N8N_CRM_KEY</span>}</dd></div>
                <div><dt>Meetings</dt><dd>Google Meet via Google Calendar</dd></div>
                <div><dt>Timezone</dt><dd>Asia/Dubai (GST)</dd></div>
              </dl>
              <h4>AI guardrails</h4>
              <ul className="plain small">
                <li>Mutual funds only; meetings only when the investor asks</li>
                <li>No personal advice, NAVs, returns or fees; risk line on every fund mention</li>
                <li>Never asks for passports, Emirates ID or bank details by email</li>
                <li>AML red flags: lead flagged, auto-reply held, urgent handoff</li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
