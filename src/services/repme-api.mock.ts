import { DEMO_DASHBOARD, DEMO_PROFILE } from '@/fixtures/demo';
import type { DashboardView, OpportunityView } from '@/types/ui';
import type { RepmeApi } from './repme-api';
import { demoFollowupAction, demoFollowupCounts, demoFollowups } from '@/fixtures/followups-demo';

/** Local development only (next dev). */
export const DEV = process.env.NODE_ENV === 'development';

// In-memory only. Never touches Supabase or OpenAI.
let dash: DashboardView = structuredClone(DEMO_DASHBOARD);
const OFF = { ok: false as const, code: 'DEMO_MODE', message: 'Sign in to use this with your real data.' };

const NOT_ENABLED = { ok: false as const, code: 'FEATURE_NOT_ENABLED', message: 'This feature is not available yet.' };

export const mockApi: RepmeApi = {
  getProfile: async () => ({ ok: true, data: structuredClone(DEMO_PROFILE) }),
  importCv: async () => OFF, saveProfile: async () => OFF, uploadAvatar: async () => OFF, deleteAvatar: async () => OFF,
  getDashboard: async () => ({ ok: true, data: structuredClone(dash) }),
  getGoogle: async () => ({ ok: true, data: { configured: false, connected: false, email: null, needs_reconnect: false, allowed: false } }),
  suggestCities: async () => ({ ok: true, data: { suggestions: [] } }),
  getMe: async () => ({ ok: true, data: { email: null, plan: 'owner', is_owner: true, onboarded: true, terms_accepted: true, terms_version: 'demo', send: null, quota: null, limits: { run: { day: 3, month: 15 }, cv: { day: 3, month: 3 } } } }),
  redeemInvite: async () => NOT_ENABLED, completeOnboarding: async () => NOT_ENABLED, exportAccount: async () => NOT_ENABLED, deleteAccount: async () => NOT_ENABLED,
  listInvites: async () => NOT_ENABLED, createInvite: async () => NOT_ENABLED,
  getAdminSummary: async () => NOT_ENABLED, getAdminDaily: async () => NOT_ENABLED, getAdminUsers: async () => NOT_ENABLED, getAdminUserDetail: async () => NOT_ENABLED,
  getAdminLogs: async () => NOT_ENABLED, getAdminLogsSummary: async () => NOT_ENABLED, getAdminSettings: async () => NOT_ENABLED, getAdminSources: async () => NOT_ENABLED, saveAdminSource: async () => NOT_ENABLED,
  saveAdminSettings: async () => NOT_ENABLED, saveSendCap: async () => NOT_ENABLED, savePricing: async () => NOT_ENABLED, exportAdmin: async () => NOT_ENABLED,
  getContacts: async () => ({ ok: true, data: { contacts: [], due_count: 0 } }), setStatus: async () => NOT_ENABLED, setNote: async () => NOT_ENABLED, setOutcome: async () => NOT_ENABLED, markBounced: async () => NOT_ENABLED, doNotContact: async () => NOT_ENABLED, deleteOpportunity: async () => NOT_ENABLED,
  // Seguimientos: demo data only in local development (to see the cards without Gmail); in production the demo keeps it off.
  getFollowups: async () => (DEV ? { ok: true, data: demoFollowups() } : NOT_ENABLED), getFollowupCounts: async () => (DEV ? { ok: true, data: demoFollowupCounts() } : NOT_ENABLED), followupAction: async (a) => (DEV ? demoFollowupAction(a) : NOT_ENABLED),
  getSchedulingPolicy: async () => NOT_ENABLED, setSchedulingPolicy: async () => NOT_ENABLED,
  connectGoogle: async () => NOT_ENABLED, disconnectGoogle: async () => NOT_ENABLED, sendOpportunity: async () => NOT_ENABLED,
  startRun: async () => OFF, analyzeReply: async () => OFF,
  updateOpportunity: async (i) => {
    const o = dash.opportunities.find(x => x.id === i.id);
    if (!o) return { ok: false, code: 'NOT_FOUND', message: 'Not found' };
    if (o.draft_version !== i.expected_version) return { ok: false, code: 'VERSION_CONFLICT', message: 'This draft changed elsewhere.' };
    if (i.action === 'edit') Object.assign(o, { body: i.body ?? o.body, subject: i.subject ?? o.subject, draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate', draft_trace_valid: false });
    else if (i.action === 'approve') Object.assign(o, { approved_version: o.draft_version, review_status: 'ready', status: 'approved' });
    else if (i.action === 'skip' || i.action === 'undo_skip') Object.assign(o, { skipped: i.action === 'skip', draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate' });
    else if (i.action === 'regenerate_draft') Object.assign(o, { body: `${o.body ?? ''}\n\n(demo: new version)`, draft_version: o.draft_version + 1, approved_version: null, review_status: 'needs_review', status: 'candidate' });
    else if (i.action === 'feedback') Object.assign(o, { feedback_reason: i.reason ?? 'other', skipped: true });
    else if (i.action === 'prepare_copy' && o.approved_version !== o.draft_version) return { ok: false, code: 'NOT_APPROVED', message: 'Approve the current version before copying.' };
    dash.metrics.approved = dash.opportunities.filter(x => x.approved_version !== null).length;
    return { ok: true, data: structuredClone(o) as OpportunityView };
  },
  recordEvent: async () => ({ ok: true, data: structuredClone(dash) }),
};
