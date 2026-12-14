export const TZ = 'Asia/Dubai';

export const STAGES: Record<string, string[]> = {
  funds: ['new', 'contacted', 'qualified', 'fund_info_sent', 'kyc_pending', 'application_received', 'invested', 'lost'],
  investor: ['active'],
};

export const CLOSED = ['invested', 'lost'];

export const PIPELINE_LABEL: Record<string, string> = {
  funds: 'New Investor',
  investor: 'Existing Investor',
};

export function stageLabel(s?: string | null) {
  if (!s) return '-';
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace('Kyc', 'KYC').replace(/\bAi\b/g, 'AI');
}

export function aed(n?: number | string | null) {
  const v = Number(n || 0);
  if (!v) return 'AED 0';
  if (v >= 1_000_000) return `AED ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`;
  if (v >= 1_000) return `AED ${Math.round(v / 1_000)}K`;
  return `AED ${v}`;
}

export function dt(d?: string | Date | null, withTime = true) {
  if (!d) return '-';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: true } : {}),
  }).format(new Date(d));
}

export function dayTime(d: string | Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(new Date(d));
}

export function ago(d?: string | Date | null) {
  if (!d) return '-';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return dt(d, false);
}

export function initials(name?: string | null, email?: string | null) {
  const src = (name || email || '?').trim();
  const parts = src.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

export function actorLabel(a?: string | null) {
  if (!a) return '';
  if (a === 'customer') return 'Customer';
  if (a.startsWith('ai:')) return 'AI ' + stageLabel(a.slice(3));
  if (a.startsWith('user:')) return a.slice(5);
  return stageLabel(a);
}
