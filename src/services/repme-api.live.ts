import { sb } from '@/lib/supabase-browser';
import type { CvSuggestion, FollowupsView } from '@/types/ui';
import type { ActionResult, GoogleStatus, MeView, InviteView, DashboardView, ObjectiveMode, OpportunityView, ProfileView } from '@/types/ui';
import type { AdminSettings, AdminSourcesView, DailyView, LogsPage, LogsSummaryView, SummaryView, UserDetailView, UsersView } from '@/types/admin';
import type { AdminExportFile, ProfileEditable, RepmeApi } from './repme-api';

async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<ActionResult<T>> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, code: 'UNAUTHORIZED', message: 'Please sign in again.' };
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let body = init.body;
  if (init.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(init.json); }
  try {
    const res = await fetch(path, { ...init, headers, body });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, code: j.code ?? `HTTP_${res.status}`, message: j.message ?? 'Something went wrong.' };
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, code: 'NETWORK', message: 'Could not reach the server. Your data is unchanged.' };
  }
}

/** Authenticated file download: the body becomes a Blob; errors keep the { code, message } shape. */
async function download(path: string): Promise<ActionResult<AdminExportFile>> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, code: 'UNAUTHORIZED', message: 'Please sign in again.' };
  try {
    const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { const j = await res.json().catch(() => ({})); return { ok: false, code: j.code ?? `HTTP_${res.status}`, message: j.message ?? 'Something went wrong.' }; }
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'repme-export';
    return { ok: true, data: { blob: await res.blob(), filename: name, truncated: res.headers.get('x-export-truncated') === 'true' } };
  } catch {
    return { ok: false, code: 'NETWORK', message: 'Could not reach the server.' };
  }
}
const qs = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString(); return s ? `?${s}` : '';
};

const unwrap = <T,>(r: ActionResult<{ profile: T }>): ActionResult<T> => (r.ok ? { ok: true, data: r.data.profile } : r);
const NOT_ENABLED = { ok: false as const, code: 'FEATURE_NOT_ENABLED', message: 'This feature is not available yet.' };

export const liveApi: RepmeApi = {
  getProfile: async () => unwrap<ProfileView>(await call('/api/profile')),
  importCv: async (file: File) => {
    const fd = new FormData(); fd.append('file', file);
    const r = await call<{ suggestion: CvSuggestion }>('/api/profile/import-cv', { method: 'POST', body: fd });
    return r.ok ? { ok: true as const, data: r.data.suggestion } : r;
  },
  saveProfile: async (input: ProfileEditable) => unwrap<ProfileView>(await call('/api/profile', { method: 'POST', json: input })),
  getDashboard: (mode: ObjectiveMode) => call<DashboardView>(`/api/dashboard?mode=${mode}`),
  startRun: async (input) => {
    const r = await call<{ runId: string }>('/api/run', { method: 'POST', json: input });
    return r;
  },
  updateOpportunity: (input) => call<OpportunityView>('/api/opportunity', { method: 'PATCH', json: input }),
  recordEvent: async (input) => {
    const r = await call('/api/event', { method: 'POST', json: input });
    if (!r.ok) return r;
    return call<DashboardView>('/api/dashboard?mode=networking');
  },
  uploadAvatar: async (file: File) => {
    const fd = new FormData(); fd.append('file', file);
    return unwrap<ProfileView>(await call('/api/profile/avatar', { method: 'POST', body: fd }));
  },
  deleteAvatar: async () => unwrap<ProfileView>(await call('/api/profile/avatar', { method: 'DELETE' })),
  getGoogle: () => call<GoogleStatus>('/api/google'),
  getFollowups: () => call<FollowupsView>('/api/followups'),
  followupAction: (input) => call<Record<string, unknown>>('/api/followups', { method: 'POST', json: input }),
  connectGoogle: (opts) => call<{ authUrl: string }>('/api/google/connect', { method: 'POST', json: opts?.returnTo ? { return: opts.returnTo } : {} }),
  getSchedulingPolicy: () => call<{ online_only: boolean }>('/api/profile/scheduling-policy'),
  setSchedulingPolicy: (onlineOnly) => call<{ online_only: boolean; cleaned: number; back_to_review: number; skipped: number }>('/api/profile/scheduling-policy', { method: 'POST', json: { online_only: onlineOnly } }),
  getFollowupCounts: () => call<{ needs_reply: number; meeting: number; answer_median_h: number | null; answer_n: number }>('/api/followups?counts=1'),
  disconnectGoogle: () => call<{ ok: true }>('/api/google', { method: 'DELETE' }),
  sendOpportunity: (input) => call<OpportunityView>('/api/opportunity/send', { method: 'POST', json: input }),
  getMe: () => call<MeView>('/api/me'),
  suggestCities: (q) => call<{ suggestions: { name: string; label: string }[] }>(`/api/geo/suggest?q=${encodeURIComponent(q)}`),
  redeemInvite: (code) => call<{ plan: 'owner' | 'beta' | 'waitlist' }>('/api/invite/redeem', { method: 'POST', json: { code } }),
  completeOnboarding: (input) => call<{ ok: true }>('/api/onboarding/complete', { method: 'POST', json: input }),
  exportAccount: async () => {
    const { data } = await sb().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false as const, code: 'UNAUTHORIZED', message: 'Please sign in again.' };
    try {
      const res = await fetch('/api/account/export', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { const j = await res.json().catch(() => ({})); return { ok: false as const, code: j.code ?? `HTTP_${res.status}`, message: j.message ?? 'Something went wrong.' }; }
      return { ok: true as const, data: await res.blob() };
    } catch { return { ok: false as const, code: 'NETWORK', message: 'Could not reach the server.' }; }
  },
  deleteAccount: (confirm_email) => call<{ ok: true }>('/api/account', { method: 'DELETE', json: { confirm_email } }),
  listInvites: () => call<{ invites: InviteView[] }>('/api/admin/invites'),
  createInvite: (input) => call<{ code: string }>('/api/admin/invites', { method: 'POST', json: input }),
  getAdminSummary: (range) => call<SummaryView>(`/api/admin/usage/summary${qs({ range })}`),
  getAdminDaily: (from, to) => call<DailyView>(`/api/admin/usage/daily${qs({ from, to })}`),
  getAdminUsers: (range) => call<UsersView>(`/api/admin/usage/users${qs({ range })}`),
  getAdminUserDetail: (id, range) => call<UserDetailView>(`/api/admin/usage/users/${encodeURIComponent(id)}${qs({ range })}`),
  getAdminLogs: (p) => call<LogsPage>(`/api/admin/logs${qs({
    level: p.level?.join(','), source: p.source?.join(','), code: p.code, user: p.user, from: p.from, to: p.to, q: p.q, cursor: p.cursor, limit: p.limit,
  })}`),
  getAdminLogsSummary: () => call<LogsSummaryView>('/api/admin/logs/summary'),
  saveSendCap: (id, cap) => call<{ cap_admin: number | null; limit: number; ceiling: number; reason: string }>(`/api/admin/users/${encodeURIComponent(id)}/send-cap`, { method: 'POST', json: { cap } }),
  getAdminSettings: () => call<AdminSettings>('/api/admin/settings'),
  getAdminSources: () => call<AdminSourcesView>('/api/admin/sources'),
  saveAdminSource: (input) => call<AdminSourcesView>('/api/admin/sources', { method: 'POST', json: input }),
  saveAdminSettings: (input) => call<AdminSettings>('/api/admin/settings', { method: 'POST', json: input }),
  savePricing: (input) => call<AdminSettings>('/api/admin/pricing', { method: 'POST', json: input }),
  exportAdmin: (q) => download(`/api/admin/export${qs(q)}`),
  getContacts: () => call<{ contacts: OpportunityView[]; due_count: number }>('/api/contacts'),
  setStatus: (i) => call<OpportunityView>('/api/opportunity', { method: 'PATCH', json: { id: i.id, action: 'set_status', status: i.status, expected_version: i.expected_version } }),
  markBounced: (i) => call<OpportunityView>('/api/opportunity', { method: 'PATCH', json: { id: i.id, action: 'bounced', expected_version: i.expected_version } }),
  setOutcome: (i) => call<OpportunityView>('/api/opportunity', { method: 'PATCH', json: { id: i.id, action: 'set_outcome', outcome: i.outcome, expected_version: i.expected_version } }),
  setNote: (i) => call<OpportunityView>('/api/opportunity', { method: 'PATCH', json: { id: i.id, action: 'set_note', note: i.note, expected_version: i.expected_version } }),
  doNotContact: (i) => call<OpportunityView>('/api/opportunity', { method: 'PATCH', json: { id: i.id, action: 'do_not_contact', expected_version: i.expected_version } }),
  deleteOpportunity: (id) => call<{ ok: true }>(`/api/opportunity?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  analyzeReply: async () => NOT_ENABLED,
};
