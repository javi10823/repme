export type DataMode = 'live' | 'demo';
export type ObjectiveMode = 'networking' | 'business';
export type Scenario = 'live' | 'demo';
export type Capabilities = {
  research: boolean;
  cvImport: boolean;
  publicProfiles: boolean;
  replyAnalysis: boolean;
  business: boolean;
  learning: boolean;
  apollo: boolean;
  emailTest: boolean;
  scheduler: boolean;
};
export type Decision = 'selected' | 'reserve' | 'rejected' | 'pending_contact';
export type ContactKind = 'email' | 'whatsapp' | 'phone' | 'website' | 'contact_form' | 'linkedin' | 'github' | 'x' | 'instagram' | 'calendar' | 'other';
export type ContactConfidence = 'high' | 'medium' | 'low';
/** One published contact point (src/lib/contact-points.ts). 'profile' = legacy manual channel; url/label/confidence/sendable are missing on old rows. */
export type ContactChannel = {
  kind: ContactKind | 'profile'; value: string; url?: string | null; label?: string;
  source_url: string | null; source_id: string | null; attribution: string;
  confidence?: ContactConfidence; sendable?: boolean; mailbox?: 'valid' | 'unconfirmed' | 'bad'; provenance: 'web' | 'user' | 'apollo' | 'fixture' | 'page';
};
export type ProfessionalIdentity = {
  signature?: string | null; headline: string | null; years_experience: number | null; specialties: string[];
  skills: string[]; industries: string[]; experience: string[]; value_offer: string | null;
  linkedin_url: string | null; github_url: string | null; portfolio_url: string | null;
  other_links: { label: string; url: string }[];
};
export type CvSuggestion = { display_name: string | null; bio: string | null; city: string | null; website: string | null; whatsapp_number: string | null; professional_identity: ProfessionalIdentity };
export type PublicProfileLink = { kind: 'linkedin'|'x'|'website'|'github'|'instagram'|'other'; url: string; source_id: string | null; source_url: string | null };
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };
export type ProfileView = {
  user_id: string; display_name: string; bio: string; city: string; goal: string;
  website: string | null; contact_url: string | null; scheduling_url?: string | null; in_person_scheduling_url?: string | null; scheduling_online_only?: boolean; device_lat?: number | null; device_lon?: number | null; mode: ObjectiveMode;
  professional_identity: ProfessionalIdentity; avatar_id: number | null;
  whatsapp_number: string | null; whatsapp_confirmed: boolean; whatsapp_share_enabled: boolean;
  batch_size: number; daily_contact_limit: number;
  frequency: 'manual' | 'daily' | 'weekdays'; created_at: string;
  /** Supabase Storage path (private bucket `avatars`) and a short-lived signed URL. */
  avatar_path: string | null; avatar_url: string | null;
  /** Search radius around `city` in km (0 = city only) and the area resolved from it. */
  search_radius_km?: number;
  /** Where to search when it is not the home city (null/empty = around `city`). */
  search_city?: string | null;
  /** Who to meet: same field / complementary / both (docs/PLAN-COMPLEMENTARIOS.md). */
  affinity_prefs?: { mode: 'same' | 'both' | 'complementary'; topics: string[]; extra?: string };
  geo?: { label: string; radius_km: number; name: string; home_km?: number; from_device?: boolean; nearby: { name: string; admin1: string | null; km: number }[] } | null;
};
export type SourceView = {
  id: string; title: string; url: string | null;
};
export type EvidenceView = {
  source_id: string; claim: string;
  kind: 'identity' | 'location' | 'professional_hook' | 'business_signal';
  source: SourceView | null;
  id: string; date: string | null; relevance: string | null;
};
export type DimensionKey = 'goal' | 'mutual' | 'evidence' | 'timing' | 'feasibility';
export type DimensionView = { value: number; reason: string };
export type StrategyView = {
  key: 'shared_topic' | 'complementary_expertise' | 'project_collaboration'
    | 'public_event' | 'business_signal';
  why_this_person: string; value_we_offer: string; value_for_user: string;
  opening_angle: string; uncertainty: string; desired_outcome: string;
  next_action: string; source_ids: string[];
  opening_evidence_id: string | null; profile_basis: string | null; channel_reason: string | null;
};
export type OpportunityView = {
  id: string; run_id: string; identity_key: string; mode: ObjectiveMode;
  full_name: string; organization: string | null; role: string | null;
  profile_url: string | null; email: string | null; email_status: string;
  /** Link (https) to the photo the person publishes on their OWN site; never downloaded by RepMe. Absent before migration 012. */
  photo_url?: string | null;
  contact_channels: ContactChannel[]; contact_status: 'available' | 'pending';
  recommended_channel: ContactKind | 'profile' | null;
  skipped: boolean; public_profile_links: PublicProfileLink[];
  /** Nearby town (from the search-radius list) and its distance in km, computed by RepMe. */
  place?: string | null; place_km?: number | null; city?: string | null;
  draft_trace_valid: boolean; own_whatsapp_snapshot: string | null;
  gates: { key: string; passed: boolean; reason: string; code?: string; params?: Record<string, string | number> }[];
  source_mode: 'web' | 'provided' | 'fixture'; evidence: EvidenceView[];
  dimensions: Partial<Record<DimensionKey, DimensionView>>;
  base_score: number; feedback_adjustment: number; final_score: number;
  strategy: StrategyView | null; strategy_key: StrategyView['key'];
  decision: Decision; decision_reason: string; reason_code?: string | null; reason_params?: Record<string, string | number> | null; refilled?: boolean;
  subject: string | null; body: string | null;
  review_status: 'needs_review' | 'ready' | 'rejected';
  draft_version: number; approved_version: number | null;
  status: 'candidate' | 'approved' | 'contacted' | 'replied'
    | 'meeting_proposed' | 'meeting_confirmed' | 'closed' | 'do_not_contact';
  next_action: string | null; next_action_at: string | null;
  contacted_at: string | null; meeting_confirmed_at: string | null;
  sent_at?: string | null; sent_to?: string | null;
  outcome?: 'collab' | 'keep_in_touch' | 'no_match' | null;
  note?: string | null; replied_at?: string | null; feedback_reason?: string | null;
  created_at: string;
};
export type GoogleStatus = { configured: boolean; connected: boolean; email: string | null; needs_reconnect: boolean; allowed: boolean; /** gmail.readonly granted (Seguimientos can read replies) */ can_read?: boolean };
export type RunView = {
  id: string; mode: ObjectiveMode; goal_snapshot: string;
  status: 'running' | 'completed' | 'partial' | 'failed'; stage: string;
  sources: SourceView[]; strategy_snapshot: LearningView[];
  error_code: string | null; input_tokens: number; output_tokens: number;
  started_at: string; finished_at: string | null;
  /** Set when the search zone was widened because the close zone was exhausted (reached: 1 = 100 km, 2 = province). */
  geo?: { reached?: number; zone?: number; sat?: number } | null;
};
export type ReplyAnalysisView = {
  intent: 'positive' | 'question' | 'objection' | 'neutral' | 'negative'
    | 'opt_out' | 'meeting_proposed' | 'unclear';
  reason: string;
  next_action: 'reply' | 'propose_meeting' | 'answer_question' | 'wait'
    | 'close' | 'suppress' | 'human_review';
  draft_subject: string | null; draft_body: string | null;
  missing_information: string[];
};
export type ConversationView = {
  opportunity_id: string; scenario: Scenario;
  status: OpportunityView['status']; next_action: string | null;
  next_action_at: string | null;
  events: Array<{
    id: string;
    kind: 'exported' | 'contacted' | 'reply' | 'meeting_confirmed' | 'closed'
      | 'do_not_contact' | 'no_reply_eligible' | 'followup_confirmed';
    created_at: string; text: string | null; summary: string | null;
    analysis: ReplyAnalysisView | null;
  }>;
};
export type LearningView = {
  mode: ObjectiveMode; strategy_key: StrategyView['key']; scenario: Scenario;
  n: number; sum: number; feedback_adjustment: number;
};
export type DashboardView = {
  data_mode: DataMode; mode: ObjectiveMode; capabilities: Capabilities;
  run: RunView | null; opportunities: OpportunityView[];
  conversations: ConversationView[]; learning: LearningView[];
  metrics: {
    evaluated: number; selected: number; approved: number;
    contacted: number | null; replied: number | null;
    meetings_confirmed: number | null; reply_rate: number | null;
  };
};

export type QuotaKind = { day_used: number; day_limit: number; month_used: number; month_limit: number };
export type MeView = {
  email: string | null; plan: 'owner' | 'beta' | 'waitlist'; is_owner: boolean;
  onboarded: boolean; terms_accepted: boolean; terms_version: string;
  /** Gmail sends left in the rolling 24 h window. */
  send: { used: number; limit: number; left: number; next_free_at: string | null } | null;
  /** null for the owner (no limits). */
  quota: { run: QuotaKind; cv: QuotaKind } | null;
  limits: { run: { day: number; month: number }; cv: { day: number; month: number } };
};
export type InviteView = { code: string; note: string | null; uses: number; max_uses: number; expires_at: string | null; created_at: string };

export type PipelineStatus = 'contacted' | 'replied' | 'meeting_confirmed' | 'closed';

/** Seguimientos: people RepMe emailed where something is missing (src/lib/followups.server.ts). */
export type FollowState = 'needs_reply' | 'meeting' | 'bounced' | 'follow_up' | 'close' | 'waiting';
export type FollowupRowView = {
  opportunity_id: string; full_name: string; role: string | null; organization: string | null; status: string; state: FollowState;
  sent_at: string | null; days_since: number | null; sent_to: string | null; subject: string | null;
  followup_id: string | null; received_at: string | null; from_name: string | null; snippet: string | null; auto_reply: boolean;
  classification: 'interested' | 'asks_info' | 'proposes_times' | 'declines' | 'out_of_office' | 'other' | null; wants_meeting: boolean | null;
  draft: { subject: string; body: string; version: number } | null; meeting_link: string | null; alt_link: string | null; link_off: boolean; place: string | null; why: string | null; link_kind: 'in_person' | 'remote'; can_draft: boolean;
  photo_url: string | null; gmail_url: string | null; answered_at: string | null; suggested: 'interested' | 'asks_info' | 'proposes_times' | 'declines' | 'out_of_office' | 'other' | null;
  wa: WaViewUi | null;
};
export type WaViewUi = { candidates: { number: string; display: string; excerpt: string; score: number; landline: boolean }[]; confident: boolean; needs_area: string | null; text: string | null; cc: string | null };
export type FollowupsView = { rows: FollowupRowView[]; migration_pending: boolean; /** migration 030 (WhatsApp numbers saved by the Gmail review) not applied yet */ wa_migration_pending?: boolean; last_checked_at: string | null; gmail: { connected: boolean; can_read: boolean; can_calendar: boolean; needs_reconnect: boolean } };
export type FollowupAction =
  | { action: 'review' } | { action: 'draft'; opportunity_id: string } | { action: 'edit'; opportunity_id: string; subject: string; body: string }
  | { action: 'send'; opportunity_id: string; expected_version: number } | { action: 'dismiss'; opportunity_id: string; close?: boolean; answered_elsewhere?: boolean } | { action: 'confirm_meeting'; opportunity_id: string } | { action: 'thread'; opportunity_id: string } | { action: 'whatsapp_opened'; opportunity_id: string; number: string }
  | { action: 'followup_prepare'; opportunity_id: string; kind: 'follow_up' | 'close' } | { action: 'followup_send'; opportunity_id: string; kind: 'follow_up' | 'close'; subject: string; body: string } | { action: 'postpone'; opportunity_id: string };
