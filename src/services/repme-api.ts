import type {
  GoogleStatus, MeView, InviteView, PipelineStatus, ActionResult, ObjectiveMode, Scenario,
  ProfileView, OpportunityView, DashboardView, ReplyAnalysisView, ProfessionalIdentity, CvSuggestion, ContactChannel
} from '@/types/ui';

export type ProfileEditable = {
  display_name: string;
  bio: string;
  city: string;
  goal: string;
  website: string | null;
  contact_url: string | null;
  professional_identity: ProfessionalIdentity; avatar_id: number | null;
  whatsapp_number: string | null; whatsapp_confirmed: boolean; whatsapp_share_enabled: boolean;
  mode: ObjectiveMode;
  batch_size: number;
  daily_contact_limit: number;
  frequency: 'manual' | 'daily' | 'weekdays';
  search_radius_km?: number;
};

export type UserEventKind =
  | 'exported' | 'contacted' | 'meeting_confirmed' | 'closed'
  | 'do_not_contact' | 'no_reply_eligible' | 'followup_confirmed';

export interface RepmeApi {
  getProfile(): Promise<ActionResult<ProfileView>>;
  importCv(file: File): Promise<ActionResult<CvSuggestion>>;
  saveProfile(input: ProfileEditable): Promise<ActionResult<ProfileView>>;
  getDashboard(mode: ObjectiveMode): Promise<ActionResult<DashboardView>>;
  startRun(input: {
    request_id: string;
    provided_profiles?: string[];
  }): Promise<ActionResult<{ runId: string }>>;
  updateOpportunity(input: {
    id: string;
    action: 'edit' | 'approve' | 'skip' | 'undo_skip' | 'add_contact' | 'prepare_copy';
    expected_version: number;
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
  connectGoogle(): Promise<ActionResult<{ authUrl: string }>>;
  disconnectGoogle(): Promise<ActionResult<{ ok: true }>>;
  sendOpportunity(input: { id: string; expected_version: number }): Promise<ActionResult<OpportunityView>>;
  /** Plan (beta/waitlist/owner), onboarding state and remaining quota. */
  getMe(): Promise<ActionResult<MeView>>;
  /** Beta is invite-only: redeem a code to leave the waitlist. */
  redeemInvite(code: string): Promise<ActionResult<{ plan: 'owner' | 'beta' | 'waitlist' }>>;
  completeOnboarding(input: { accept_terms: true; locale?: 'es' | 'en' }): Promise<ActionResult<{ ok: true }>>;
  /** Downloads everything stored about the user (JSON). */
  exportAccount(): Promise<ActionResult<Blob>>;
  deleteAccount(confirmEmail: string): Promise<ActionResult<{ ok: true }>>;
  /** Owner only. */
  listInvites(): Promise<ActionResult<{ invites: InviteView[] }>>;
  createInvite(input: { note?: string; max_uses?: number; expires_days?: number }): Promise<ActionResult<{ code: string }>>;
  /** All people the user moved forward in any search (approved, sent, replied, meeting, closed, do-not-contact) or annotated. */
  getContacts(): Promise<ActionResult<{ contacts: OpportunityView[]; due_count: number }>>;
  /** Pipeline: 'contacted' needs an approved current draft (sets a follow-up date in 7 days); the rest need 'contacted' first. */
  setStatus(input: { id: string; status: PipelineStatus; expected_version: number }): Promise<ActionResult<OpportunityView>>;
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
