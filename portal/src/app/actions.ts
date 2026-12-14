'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { q, one } from '@/lib/db';
import { ensureUsersTable, hashPassword, requireAdmin, requireUser, SESSION_COOKIE, setSession, userCount, verifyPassword } from '@/lib/auth';
import { STAGES } from '@/lib/format';

/* ------------------------------------------------------------------ auth */
type FormState = { error?: string; ok?: string; user?: string } | null;

export async function login(_: FormState, form: FormData): Promise<FormState> {
  await ensureUsersTable();
  const username = String(form.get('user') || '').trim().toLowerCase();
  const pass = String(form.get('password') || '');
  const u = await one('select id, password_hash, active from fin.users where lower(username) = $1', [username]);
  if (!u || !u.active || !verifyPassword(pass, u.password_hash)) return { error: 'Wrong username or password', user: username };
  await q('update fin.users set last_login_at = now() where id = $1', [u.id]);
  await setSession(Number(u.id));
  redirect('/');
}

/** First run only: creates the first admin when the users table is empty. */
export async function setupAdmin(_: FormState, form: FormData): Promise<FormState> {
  if ((await userCount()) > 0) return { error: 'Setup is already done. Please sign in.' };
  const username = String(form.get('user') || '').trim().toLowerCase();
  const name = String(form.get('name') || '').trim();
  const pass = String(form.get('password') || '');
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return { error: 'Username: 3-32 letters, numbers, dot, dash or underscore' };
  if (pass.length < 8) return { error: 'Password must be at least 8 characters' };
  const u = await one(`insert into fin.users (username, full_name, password_hash, role, last_login_at) values ($1, $2, $3, 'admin', now()) returning id`,
    [username, name || username, hashPassword(pass)]);
  await setSession(Number(u!.id));
  redirect('/');
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}

function refresh(leadId?: string) {
  revalidatePath('/', 'layout');
  if (leadId) revalidatePath(`/leads/${leadId}`);
}

/* ------------------------------------------------------------------ leads */
export async function moveStage(leadId: string, stage: string) {
  const user = await requireUser();
  const lead = await one('select pipeline, stage from fin.leads where id = $1', [leadId]);
  if (!lead || !STAGES[lead.pipeline]?.includes(stage) || lead.stage === stage) return;
  await q('update fin.leads set stage = $2, updated_at = now() where id = $1', [leadId, stage]);
  await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'stage_change', 'portal', $2, $3)`,
    [leadId, `user:${user.name}`, `${lead.stage} -> ${stage}`]);
  await q('update fin.leads set score = fin.compute_score(fin.leads.*) where id = $1', [leadId]);
  refresh(leadId);
}

export async function updateLeadForm(form: FormData) {
  const user = await requireUser();
  const id = String(form.get('id'));
  const pipeline = String(form.get('pipeline') || '');
  const stage = String(form.get('stage') || '');
  const owner = String(form.get('owner') || '');
  const followUp = String(form.get('next_follow_up') || '');
  const old = await one('select pipeline, stage from fin.leads where id = $1', [id]);
  if (!old) return;
  const newPipeline = ['funds', 'investor'].includes(pipeline) ? pipeline : old.pipeline;
  let newStage = stage && STAGES[newPipeline]?.includes(stage) ? stage : old.stage;
  if (newPipeline !== old.pipeline && !STAGES[newPipeline]?.includes(newStage)) newStage = STAGES[newPipeline][0];
  await q(
    `update fin.leads set pipeline = $2, stage = $3, owner = nullif($4,''), next_follow_up = nullif($5,'')::timestamp at time zone 'Asia/Dubai', updated_at = now() where id = $1`,
    [id, newPipeline, newStage, owner, followUp],
  );
  if (old.stage !== newStage || old.pipeline !== newPipeline) {
    await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'stage_change', 'portal', $2, $3)`,
      [id, `user:${user.name}`, `${old.pipeline ?? '-'}/${old.stage} -> ${newPipeline}/${newStage}`]);
  }
  await q('update fin.leads set score = fin.compute_score(fin.leads.*) where id = $1', [id]);
  refresh(id);
}

export async function toggleAi(leadId: string, paused: boolean) {
  const user = await requireUser();
  await q('update fin.leads set ai_paused = $2, updated_at = now() where id = $1', [leadId, paused]);
  await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'note', 'portal', $2, $3)`,
    [leadId, `user:${user.name}`, paused ? 'AI paused - team handles this lead' : 'AI resumed']);
  refresh(leadId);
}

export async function clearCompliance(leadId: string) {
  const user = await requireUser();
  await q('update fin.leads set compliance_flag = false, updated_at = now() where id = $1', [leadId]);
  await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'note', 'portal', $2, 'Compliance review cleared')`,
    [leadId, `user:${user.name}`]);
  refresh(leadId);
}

export async function addNote(form: FormData) {
  const user = await requireUser();
  const id = String(form.get('id'));
  const note = String(form.get('note') || '').trim();
  if (!note) return;
  await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'note', 'portal', $2, $3)`, [id, `user:${user.name}`, note]);
  refresh(id);
}

/* ------------------------------------------------------------------ email */
async function callN8n(path: string, payload: Record<string, unknown>) {
  const base = (process.env.N8N_WEBHOOK_BASE || '').replace(/\/$/, '');
  if (!base) throw new Error('N8N_WEBHOOK_BASE is not set');
  const res = await fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-crm-key': process.env.N8N_CRM_KEY || '' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `n8n returned ${res.status}`);
  return data;
}

export async function sendEmail(_: unknown, form: FormData): Promise<{ ok?: boolean; error?: string; demo?: boolean }> {
  const user = await requireUser();
  const leadId = String(form.get('lead_id') || '');
  const body = String(form.get('body') || '').trim();
  const replyTo = String(form.get('reply_to_message_id') || '');
  const subject = String(form.get('subject') || '').trim();
  const to = String(form.get('to') || '').trim();
  if (!body) return { error: 'Write a message first' };

  const lead = await one('select email, extra from fin.leads where id = $1', [leadId]);
  if (!lead) return { error: 'Lead not found' };

  // Demo rows have fake Gmail ids: record locally so the demo still works end to end
  if (lead.extra?.demo === true || lead.extra?.demo === 'true') {
    await q(
      `insert into fin.emails (lead_id, direction, gmail_message_id, to_addr, subject, body_text, status, sent_by)
       values ($1, 'out', 'demo-out-' || gen_random_uuid(), $2, $3, $4, 'sent', $5)`,
      [leadId, to || lead.email, subject || 'Re: your enquiry', body, `user:${user.name}`],
    );
    if (replyTo) await q(`update fin.emails set status = 'replied' where gmail_message_id = $1`, [replyTo]);
    await q(`select fin.log_message($1, 'email', 'out', $2, $3, null)`, [leadId, `user:${user.name}`, body]);
    refresh(leadId);
    return { ok: true, demo: true };
  }

  try {
    await callN8n('fin/send-email', { lead_id: leadId, to: to || lead.email, subject: subject || 'Re: your enquiry', body, reply_to_message_id: replyTo, user: user.name });
  } catch (e: any) {
    return { error: e.message || 'Send failed' };
  }
  refresh(leadId);
  return { ok: true };
}

export async function discardDraft(emailId: number) {
  const user = await requireUser();
  const e = await one('select lead_id from fin.emails where id = $1', [emailId]);
  await q(`update fin.emails set status = 'archived' where id = $1`, [emailId]);
  if (e?.lead_id) {
    await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'note', 'portal', $2, 'AI draft discarded')`,
      [e.lead_id, `user:${user.name}`]);
  }
  refresh(e?.lead_id);
}

/* ------------------------------------------------------------------ handoffs */
export async function resolveHandoff(id: number) {
  const user = await requireUser();
  const h = await one(`update fin.handoffs set status = 'resolved', resolved_at = now(), resolved_by = $2 where id = $1 returning lead_id, reason`, [id, user.name]);
  if (h) {
    await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'note', 'portal', $2, $3)`,
      [h.lead_id, `user:${user.name}`, `Handoff resolved: ${h.reason}`]);
  }
  refresh(h?.lead_id);
}

/* ------------------------------------------------------------------ meetings (Google Meet via n8n) */
export async function bookMeeting(_: unknown, form: FormData): Promise<{ ok?: boolean; error?: string; link?: string }> {
  const user = await requireUser();
  const leadId = String(form.get('lead_id') || '');
  const local = String(form.get('start') || ''); // yyyy-mm-ddThh:mm, Dubai time
  const topic = String(form.get('topic') || 'Fund discussion').trim();
  if (!local) return { error: 'Pick a date and time' };
  const start = `${local}:00+04:00`;
  const t = new Date(start);
  const dubai = new Date(t.getTime() + 4 * 3600e3);
  const day = dubai.getUTCDay(), mins = dubai.getUTCHours() * 60 + dubai.getUTCMinutes();
  if (t.getTime() < Date.now()) return { error: 'That time is in the past' };
  if (day === 0 || day === 6) return { error: 'No meetings on Saturday or Sunday' };
  if (mins < 9 * 60 || mins > 17 * 60 + 30) return { error: 'Meetings start between 9:00 AM and 5:30 PM Dubai time' };
  const lead = await one('select name, email, extra from fin.leads where id = $1', [leadId]);
  if (!lead) return { error: 'Lead not found' };

  if (lead.extra?.demo === true || lead.extra?.demo === 'true') {
    const link = 'https://meet.google.com/demo-' + Math.random().toString(36).slice(2, 5) + '-' + Math.random().toString(36).slice(2, 6);
    await q(`select fin.log_meeting($1, $2, $3, $4, 'demo', 'Demo lead - no real invite', $5)`, [leadId, topic, start, link, `user:${user.name}`]);
    refresh(leadId);
    return { ok: true, link };
  }
  try {
    const r = await callN8n('fin/book-meeting', { lead_id: leadId, email: lead.email, name: lead.name, topic, start, minutes: 30, user: user.name });
    refresh(leadId);
    return { ok: true, link: r.meet_link };
  } catch (e: any) {
    return { error: e.message || 'Booking failed' };
  }
}

export async function setMeetingStatus(id: number, status: string) {
  const user = await requireUser();
  if (!['scheduled', 'done', 'cancelled', 'no_show'].includes(status)) return;
  const m = await one(`update fin.meetings set status = $2, updated_at = now() where id = $1 returning lead_id, topic`, [id, status]);
  if (m) {
    await q(`insert into fin.activities (lead_id, type, channel, actor, content) values ($1, 'meeting', 'portal', $2, $3)`,
      [m.lead_id, `user:${user.name}`, `Meeting "${m.topic}" marked ${status.replace('_', ' ')}`]);
    await q('update fin.leads set score = fin.compute_score(fin.leads.*) where id = $1', [m.lead_id]);
  }
  refresh(m?.lead_id);
}

/* ------------------------------------------------------------------ settings */
export async function saveSettings(form: FormData) {
  await requireAdmin();
  await q(
    `update fin.settings set company_name = $1, auto_send = $2, followups_on = $3, hot_score = $4, alert_email = nullif($5,''), updated_at = now() where id = 1`,
    [
      String(form.get('company_name') || 'Gulf Horizon Asset Management'),
      form.get('auto_send') === 'on',
      form.get('followups_on') === 'on',
      Math.max(10, Math.min(100, Number(form.get('hot_score') || 50))),
      String(form.get('alert_email') || ''),
    ],
  );
  refresh();
}

/* ------------------------------------------------------------------ users (stored in Postgres) */
export async function createUser(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const username = String(form.get('username') || '').trim().toLowerCase();
  const name = String(form.get('full_name') || '').trim();
  const pass = String(form.get('password') || '');
  const role = form.get('role') === 'admin' ? 'admin' : 'agent';
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return { error: 'Username: 3-32 letters, numbers, dot, dash or underscore' };
  if (pass.length < 8) return { error: 'Password must be at least 8 characters' };
  const exists = await one('select 1 from fin.users where lower(username) = $1', [username]);
  if (exists) return { error: 'That username is taken' };
  await q('insert into fin.users (username, full_name, password_hash, role) values ($1, $2, $3, $4)', [username, name || username, hashPassword(pass), role]);
  revalidatePath('/users');
  return { ok: `User ${username} created` };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = Number(form.get('id'));
  const pass = String(form.get('password') || '');
  if (pass.length < 8) return { error: 'At least 8 characters' };
  await q('update fin.users set password_hash = $2 where id = $1', [id, hashPassword(pass)]);
  return { ok: 'Password changed' };
}

export async function updateUser(id: number, patch: { role?: 'admin' | 'agent'; active?: boolean }) {
  const me = await requireAdmin();
  if (id === me.id) return; // admins cannot lock themselves out
  if (patch.role) await q('update fin.users set role = $2 where id = $1', [id, patch.role]);
  if (typeof patch.active === 'boolean') await q('update fin.users set active = $2 where id = $1', [id, patch.active]);
  revalidatePath('/users');
}

export async function changeMyPassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const current = String(form.get('current') || '');
  const next = String(form.get('next') || '');
  const u = await one('select password_hash from fin.users where id = $1', [me.id]);
  if (!u || !verifyPassword(current, u.password_hash)) return { error: 'Current password is wrong' };
  if (next.length < 8) return { error: 'New password must be at least 8 characters' };
  await q('update fin.users set password_hash = $2 where id = $1', [me.id, hashPassword(next)]);
  return { ok: 'Password updated' };
}
