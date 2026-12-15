import type {
  GoogleStatus, MeView, InviteView, PipelineStatus, ActionResult, ObjectiveMode, Scenario,
  ProfileView, OpportunityView, DashboardView, ReplyAnalysisView, ProfessionalIdentity, CvSuggestion, ContactChannel, FollowupsView, FollowupAction
} from '@/types/ui';
import type {
  AdminSettings, AdminSourcesView, SourceUpdate, DailyView, ExportFormat, ExportType, LogLevel, LogSource, LogsPage, LogsSummaryView, PricingInput,
  RangeKey, SettingsUpdate, SummaryView, UserDetailView, UsersView
} from '@/types/admin';

export type ProfileEditable = {
  display_name: string;
  bio: string;
  city: string;
  goal: string;
  website: string | null;
  contact_url: string | null;
  scheduling_url?: string | null; in_person_scheduling_url?: string | null; scheduling_online_only?: boolean; device_lat?: number | null; device_lon?: number | null;
  professional_identity: ProfessionalIdentity; avatar_id: number | null;
  whatsapp_number: string | null; whatsapp_confirmed: boolean; whatsapp_share_enabled: boolean;
  mode: ObjectiveMode;
  batch_size: number;
  daily_contact_limit: number;
  frequency: 'manual' | 'daily' | 'weekdays';
  search_radius_km?: number;
  search_city?: string | null;
  affinity_prefs?: { mode: 'same' | 'both' | 'complementary'; topics: string[]; extra?: string };
};

export type UserEventKind =
  | 'exported' | 'contacted' | 'meeting_confirmed' | 'closed'
  | 'do_not_contact' | 'no_reply_eligible' | 'followup_confirmed';

/** GET /api/admin/logs filters. Dates: 'YYYY-MM-DD' (a date-only `to` is inclusive) or full ISO. */
export type AdminLogsQuery = {
  level?: LogLevel[]; source?: LogSource[]; code?: string; user?: string;
  from?: string; to?: string; q?: string; cursor?: string; limit?: number;
};
/** GET /api/admin/export: from/to required, window <= 90 days. */
export type AdminExportQuery = { type: ExportType; format: ExportFormat; from: string; to: string };
export type AdminExportFile = { blob: Blob; filename: string; truncated: boolean };

export interface RepmeApi {
  getProfile(): Promise<ActionResult<ProfileView>>;
  importCv(file: File): Promise<ActionResult<CvSuggestion>>;
  saveProfile(input: ProfileEditable): Promise<ActionResult<ProfileView>>;
  getDashboard(mode: ObjectiveMode): Promise<ActionResult<DashboardView>>;
  startRun(input: {
    request_id: string;
    provided_profiles?: string[];
    lang?: 'es' | 'en';
  }): Promise<ActionResult<{ runId: string }>>;
  updateOpportunity(input: {
    id: string;
    action: 'edit' | 'approve' | 'skip' | 'undo_skip' | 'add_contact' | 'prepare_copy' | 'promote' | 'refresh_contacts' | 'feedback' | 'regenerate_draft';
    reason?: 'not_my_field' | 'wrong_city' | 'not_relevant' | 'bad_data' | 'other';
    expected_version: number;
    /** regenerate_draft: channel kind to write the message for. */
    channel?: string;
    subject?: string | null;
    body?: string;
    contact?: { kind: 'email' | 'whatsapp'; value: string; confirmed: true };
  }): Promise<ActionResult<OpportunityView>>;
  recordEvent(input: {
    id: string;
    request_id: string;
    kind: UserEventKind;
    scenario: Scenario;
    payload?: Record<string, unknown>;
  }): Promise<ActionResult<DashboardView>>;
  /** Supabase Storage: private bucket `avatars`, JPG/PNG/WebP ≤2 MB. */
  uploadAvatar(file: File): Promise<ActionResult<ProfileView>>;
  deleteAvatar(): Promise<ActionResult<ProfileView>>;
  getGoogle(): Promise<ActionResult<GoogleStatus>>;
  connectGoogle(opts?: { returnTo?: 'followups' }): Promise<ActionResult<{ authUrl: string }>>;
  getSchedulingPolicy(): Promise<ActionResult<{ online_only: boolean }>>;
  setSchedulingPolicy(onlineOnly: boolean): Promise<ActionResult<{ online_only: boolean; cleaned: number; back_to_review: number; skipped: number }>>;
  getFollowupCounts(): Promise<ActionResult<{ needs_reply: number; meeting: number; answer_median_h: number | null; answer_n: number }>>;
  disconnectGoogle(): Promise<ActionResult<{ ok: true }>>;
  getFollowups(): Promise<ActionResult<FollowupsView>>;
  /** review = read the replies/bounces of the threads RepMe sent; draft = write a reply with AI; edit = save the edited draft; send = send it in the same thread (owner click only); dismiss. */
  followupAction(input: FollowupAction): Promise<ActionResult<Record<string, unknown>>>;
  sendOpportunity(input: { id: string; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  /** Plan (beta/waitlist/owner), onboarding state and remaining quota. */
  getMe(): Promise<ActionResult<MeView>>;
  suggestCities(q: string): Promise<ActionResult<{ suggestions: { name: string; label: string }[] }>>;
  /** Beta is invite-only: redeem a code to leave the waitlist. */
  redeemInvite(code: string): Promise<ActionResult<{ plan: 'owner' | 'beta' | 'waitlist' }>>;
  completeOnboarding(input: { accept_terms: true; locale?: 'es' | 'en' }): Promise<ActionResult<{ ok: true }>>;
  /** Downloads everything stored about the user (JSON). */
  exportAccount(): Promise<ActionResult<Blob>>;
  deleteAccount(confirmEmail: string): Promise<ActionResult<{ ok: true }>>;
  /** Owner only. */
  listInvites(): Promise<ActionResult<{ invites: InviteView[] }>>;
  createInvite(input: { note?: string; max_uses?: number; expires_days?: number }): Promise<ActionResult<{ code: string }>>;
  /** Owner-only admin API (src/types/admin.ts). Others get FORBIDDEN. */
  getAdminSummary(range: RangeKey): Promise<ActionResult<SummaryView>>;
  /** from/to 'YYYY-MM-DD' (to inclusive); both optional (default last 30 days). */
  getAdminDaily(from?: string, to?: string): Promise<ActionResult<DailyView>>;
  getAdminUsers(range: RangeKey): Promise<ActionResult<UsersView>>;
  getAdminUserDetail(id: string, range: RangeKey): Promise<ActionResult<UserDetailView>>;
  saveSendCap(id: string, cap: number | null): Promise<ActionResult<{ cap_admin: number | null; limit: number; ceiling: number; reason: string }>>;
  getAdminLogs(params: AdminLogsQuery): Promise<ActionResult<LogsPage>>;
  getAdminLogsSummary(): Promise<ActionResult<LogsSummaryView>>;
  getAdminSettings(): Promise<ActionResult<AdminSettings>>;
  getAdminSources(): Promise<ActionResult<AdminSourcesView>>;
  saveAdminSource(input: SourceUpdate): Promise<ActionResult<AdminSourcesView>>;
  saveAdminSettings(input: SettingsUpdate): Promise<ActionResult<AdminSettings>>;
  /** Inserts a new confirmed price row effective now. */
  savePricing(input: PricingInput): Promise<ActionResult<AdminSettings>>;
  /** File download (CSV or JSON) of logs or usage. */
  exportAdmin(q: AdminExportQuery): Promise<ActionResult<AdminExportFile>>;
  /** All people the user moved forward in any search (approved, sent, replied, meeting, closed, do-not-contact) or annotated. */
  getContacts(): Promise<ActionResult<{ contacts: OpportunityView[]; due_count: number }>>;
  /** Pipeline: 'contacted' needs an approved current draft (sets a follow-up date in 7 days); the rest need 'contacted' first. */
  setStatus(input: { id: string; status: PipelineStatus; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  markBounced(input: { id: string; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  setOutcome(input: { id: string; outcome: 'collab' | 'keep_in_touch' | 'no_match'; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  setNote(input: { id: string; note: string; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  /** Permanent: never proposed again, copy/send/approve blocked. */
  doNotContact(input: { id: string; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  /** Removes the person from the list (not allowed for do-not-contact rows: code KEEP_BLOCK). */
  deleteOpportunity(id: string): Promise<ActionResult<{ ok: true }>>;
  analyzeReply(input: {
    id: string;
    request_id: string;
    scenario: Scenario;
    text: string;
  }): Promise<ActionResult<ReplyAnalysisView>>;
}
