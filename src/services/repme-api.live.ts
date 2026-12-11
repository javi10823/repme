import { sb } from '@/lib/supabase-browser';
import type { CvSuggestion } from '@/types/ui';
import type { ActionResult, GoogleStatus, DashboardView, ObjectiveMode, OpportunityView, ProfileView } from '@/types/ui';
import type { ProfileEditable, RepmeApi } from './repme-api';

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
  connectGoogle: () => call<{ authUrl: string }>('/api/google/connect', { method: 'POST' }),
  disconnectGoogle: () => call<{ ok: true }>('/api/google', { method: 'DELETE' }),
  sendOpportunity: (input) => call<OpportunityView>('/api/opportunity/send', { method: 'POST', json: input }),
  analyzeReply: async () => NOT_ENABLED,
};
