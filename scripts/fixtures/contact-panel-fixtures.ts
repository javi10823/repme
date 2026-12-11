// FICTIONAL DATA, only for tests of the contact panel. Names, orgs and ".example" addresses are invented.
import type { GoogleStatus, OpportunityView } from '../../src/types/ui';

function mk(o: Partial<OpportunityView> & { id: string; full_name: string }): OpportunityView {
  return {
    run_id: 'fx-run', identity_key: o.id, mode: 'networking', organization: null, role: null, profile_url: null, email: null,
    email_status: 'unavailable', contact_channels: [], contact_status: 'available', recommended_channel: null, skipped: false,
    public_profile_links: [], draft_trace_valid: true, own_whatsapp_snapshot: null, gates: [], source_mode: 'fixture', evidence: [],
    dimensions: {}, base_score: 80, feedback_adjustment: 0, final_score: 80, strategy: null, strategy_key: 'shared_topic', decision: 'selected',
    decision_reason: '', subject: null, body: null, review_status: 'needs_review', draft_version: 1, approved_version: null, status: 'candidate',
    next_action: null, next_action_at: null, contacted_at: null, meeting_confirmed_at: null, created_at: '2026-01-01T00:00:00Z', ...o,
  };
}

export const GMAIL_OK: GoogleStatus = { configured: true, connected: true, email: 'yo@correo.example', needs_reconnect: false, allowed: true };

/** Email recommended, with a second (profile) channel. Pair with GMAIL_OK. */
export const FX_EMAIL = mk({
  id: 'fx-ana', full_name: 'Ana Pérez', role: 'Directora de diseño', organization: 'Estudio Norte',
  recommended_channel: 'email', email: 'ana@estudionorte.example', email_status: 'found',
  contact_channels: [
    { kind: 'email', value: 'ana@estudionorte.example', source_url: 'https://estudionorte.example/equipo', source_id: 's1', attribution: 'Team page', provenance: 'fixture' },
    { kind: 'profile', value: 'https://www.linkedin.com/in/ana-perez-example', source_url: 'https://estudionorte.example/equipo', source_id: 's1', attribution: 'Linked from team page', provenance: 'fixture' },
  ],
  subject: 'diseño de servicios públicos en Rosario',
  body: 'Hola Ana,\n\nLeí tu charla sobre diseño de servicios públicos en Estudio Norte y me quedé pensando en cómo miden el impacto.\n\nTrabajo en agentes de IA para equipos chicos. ¿Te sirve un café de 20 minutos la semana que viene?\n\nSaludos,\nAlex Rivera\nIngeniero de agentes de IA\nalex.example',
});

/** Only a LinkedIn profile (raw kind 'profile'), with an http:// URL to check the upgrade. */
export const FX_LINKEDIN = mk({
  id: 'fx-bruno', full_name: 'Bruno Sosa', role: 'Product lead', organization: 'Puerto Data',
  recommended_channel: 'profile', profile_url: 'http://linkedin.com/in/bruno-sosa-example',
  contact_channels: [
    { kind: 'profile', value: 'http://linkedin.com/in/bruno-sosa-example', source_url: 'https://puertodata.example/nosotros', source_id: 's2', attribution: 'Public profile (contact by hand)', provenance: 'fixture' },
  ],
  body: 'Hola Bruno, vi tu post sobre métricas de producto en Puerto Data (https://puertodata.example/blog). Trabajo en agentes de IA que ayudan a equipos de producto a priorizar. Me interesa mucho cómo arman el tablero semanal y qué decisiones toman con él, porque estoy probando algo parecido con dos equipos. ¿Te parece si charlamos 15 minutos la semana que viene, cuando te quede cómodo? Puedo contarte lo que aprendimos.',
});

/** WhatsApp with symbols in the number. */
export const FX_WHATSAPP = mk({
  id: 'fx-carla', full_name: 'Carla Ríos', role: 'Fundadora', organization: 'Taller Sur',
  recommended_channel: 'whatsapp',
  contact_channels: [
    { kind: 'whatsapp', value: '+54 9 (341) 555-0199', source_url: 'https://tallersur.example/contacto', source_id: 's3', attribution: 'Contact page', provenance: 'fixture' },
  ],
  body: 'Hola Carla, vi que Taller Sur abrió un espacio de formación en Rosario. Trabajo en agentes de IA y me gustaría proponerte una charla corta para tus alumnos. ¿Te escribo los detalles por acá?',
});

/** No channel at all: pending contact. */
export const FX_NONE = mk({
  id: 'fx-diego', full_name: 'Diego Luna', role: 'Investigador', organization: 'Instituto Ficticio',
  recommended_channel: null, contact_status: 'pending', decision: 'pending_contact', contact_channels: [],
});

export const CONTACT_PANEL_FIXTURES = [FX_EMAIL, FX_LINKEDIN, FX_WHATSAPP, FX_NONE] as const;
