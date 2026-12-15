/** Seguimientos de demostración (modo local sin sesión, solo en desarrollo). Personas y números INVENTADOS; nada toca Gmail, Supabase ni OpenAI. */
import { assembleReply, type ConversationItem } from '@/lib/followups';
import { defaultCountryOf, waCandidatesFrom, waContextOf, waTemplate } from '@/lib/wa-reply';
import type { FollowupAction, FollowupRowView, FollowupsView, WaViewUi } from '@/types/ui';

const OWNER = 'Javier Demo';
const SIG = 'Javier Demo';
const H = 3600_000;
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const GMAIL = (id: string) => `https://mail.google.com/mail/#all/${id}`;

type DemoPerson = { row: FollowupRowView; thread: ConversationItem[] };

const waOf = (row: FollowupRowView, conv: ConversationItem[]): WaViewUi | null => {
  const cc = defaultCountryOf({ places: [row.place], ownerWhatsapp: '+54 9 341 555 0100' });
  const r = waCandidatesFrom({ texts: conv.filter(m => !m.fromMe).map(m => m.text), ownerTexts: conv.filter(m => m.fromMe).map(m => m.text), cc, exclude: ['+54 9 341 555 0100'] });
  if (!r.candidates.length && !r.needsArea) return null;
  const text = waTemplate({ cls: row.classification ?? row.suggested, name: row.full_name, ownerName: OWNER, lang: 'es', remote: false, link: null, place: row.place, voseo: true, ctx: waContextOf(conv) });
  return { candidates: r.candidates, confident: r.confident, needs_area: r.needsArea, text, cc };
};

const base = (o: Partial<FollowupRowView> & Pick<FollowupRowView, 'opportunity_id' | 'full_name'>): FollowupRowView => ({
  state: 'needs_reply',
  role: null, organization: null, status: 'replied', sent_at: iso(60 * H), days_since: 2, sent_to: null, subject: 'Un café en Rosario',
  followup_id: null, received_at: iso(3 * H), from_name: null, snippet: null, auto_reply: false, classification: null, wants_meeting: null, draft: null,
  meeting_link: null, alt_link: null, link_off: true, place: 'Rosario, Santa Fe, Argentina', why: null, link_kind: 'in_person', can_draft: true,
  photo_url: null, gmail_url: null, answered_at: null, suggested: null, wa: null, ...o,
});

function people(): DemoPerson[] {
  // 1) Dejó el número en un mensaje ANTERIOR: la fila no lo trae (como sin migración 030) y la tarjeta lo busca en la conversación.
  const t1: ConversationItem[] = [
    { id: 'd1a', fromMe: true, at: Date.now() - 60 * H, name: OWNER, text: 'Hola Lucía, vi tu charla sobre logística en el puerto. ¿Te gustaría tomar un café en Rosario?' },
    { id: 'd1b', fromMe: false, at: Date.now() - 5 * H, name: 'Lucía F.', text: 'Por supuesto estimado, 341 555-0142 Slds' },
    { id: 'd1c', fromMe: false, at: Date.now() - 3 * H, name: 'Lucía F.', text: 'Coordinamos el lunes por WhatsApp entonces.' },
  ];
  const r1 = base({ opportunity_id: '00000000-0000-4000-8000-0000000000f1', full_name: 'Lucía Fernández', role: 'Jefa de operaciones', organization: 'Puerto Demo', snippet: t1[2].text, from_name: 'Lucía F.', classification: 'proposes_times', wants_meeting: true, gmail_url: GMAIL('a1b2c3d4e5f60718') });
  r1.draft = { subject: 'Re: Un café en Rosario', body: assembleReply({ name: r1.full_name, paragraphs: ['¡Genial, gracias por la respuesta!'], classification: 'proposes_times', wantsMeeting: true, link: null, whatsapp: '+54 9 341 555 0100', theirWa: true, lang: 'es', signature: SIG })!, version: 1 };

  // 2) El número está en la respuesta misma: la fila ya lo trae.
  const t2: ConversationItem[] = [
    { id: 'd2a', fromMe: true, at: Date.now() - 50 * H, name: OWNER, text: 'Hola Martín, me gustó tu proyecto de energía solar. ¿Un café un día de estos?' },
    { id: 'd2b', fromMe: false, at: Date.now() - 20 * H, name: 'Martín L.', text: 'Me interesa, gracias. Mi WhatsApp es 341 555-0199, escribime y vemos.' },
  ];
  const r2 = base({ opportunity_id: '00000000-0000-4000-8000-0000000000f2', full_name: 'Martín López', role: 'Fundador', organization: 'Sol Demo', snippet: t2[1].text, from_name: 'Martín L.', suggested: 'interested', received_at: iso(20 * H), gmail_url: GMAIL('b1c2d3e4f5a60718') });
  r2.wa = waOf(r2, t2.slice(1));

  // 3) Sin WhatsApp: solo email, sin pestañas.
  const t3: ConversationItem[] = [
    { id: 'd3a', fromMe: true, at: Date.now() - 40 * H, name: OWNER, text: 'Hola Ana, ¿te gustaría charlar sobre tu trabajo en educación?' },
    { id: 'd3b', fromMe: false, at: Date.now() - 1 * H, name: 'Ana P.', text: '¿De qué se trataría la charla? Contame un poco más.' },
  ];
  const r3 = base({ opportunity_id: '00000000-0000-4000-8000-0000000000f3', full_name: 'Ana Pérez', role: 'Directora', organization: 'Escuela Demo', snippet: t3[1].text, from_name: 'Ana P.', suggested: 'asks_info', received_at: iso(1 * H), gmail_url: GMAIL('c1d2e3f4a5b60718') });

  const r4 = base({ opportunity_id: '00000000-0000-4000-8000-0000000000f4', full_name: 'Diego Ruiz', state: 'waiting', status: 'contacted', received_at: null, days_since: 3, sent_at: iso(72 * H), can_draft: false });
  return [{ row: r1, thread: t1 }, { row: r2, thread: t2 }, { row: r3, thread: t3 }, { row: r4, thread: [] }];
}

let demo: DemoPerson[] | null = null;
const all = () => (demo ??= people());
const wait = (ms: number) => new Promise(res => setTimeout(res, ms));

export function demoFollowups(): FollowupsView {
  return { rows: structuredClone(all().map(p => p.row)), migration_pending: false, wa_migration_pending: true, last_checked_at: iso(2 * 60_000), gmail: { connected: true, can_read: true, can_calendar: true, needs_reconnect: false } };
}
export function demoFollowupCounts() {
  return { needs_reply: all().filter(p => p.row.state === 'needs_reply').length, meeting: 0, answer_median_h: null, answer_n: 0 };
}
/** In-memory actions: nothing is sent anywhere. */
export async function demoFollowupAction(a: FollowupAction): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; code: string; message: string }> {
  if (a.action === 'review') { await wait(400); return { ok: true, data: { checked: all().length, replies: 0, bounces: 0, errors: 0, drafted: 0 } }; }
  const p = all().find(x => x.row.opportunity_id === a.opportunity_id);
  if (!p) return { ok: false, code: 'NOT_FOUND', message: 'Not found' };
  if (a.action === 'thread') { await wait(700); return { ok: true, data: { messages: structuredClone(p.thread), wa: waOf(p.row, p.thread) } }; }
  if (a.action === 'whatsapp_opened') return { ok: true, data: { saved: true } };
  if (a.action === 'draft') {
    await wait(500);
    p.row.draft = { subject: `Re: ${p.row.subject}`, body: assembleReply({ name: p.row.full_name, paragraphs: ['Gracias por la respuesta.', 'Con gusto te cuento más en una charla corta.'], classification: p.row.suggested ?? 'other', wantsMeeting: false, link: null, theirWa: !!p.row.wa, whatsapp: '+54 9 341 555 0100', lang: 'es', signature: SIG })!, version: (p.row.draft?.version ?? 0) + 1 };
    p.row.classification = p.row.suggested; return { ok: true, data: { ok: true } };
  }
  if (a.action === 'edit') { p.row.draft = { subject: a.subject, body: a.body, version: (p.row.draft?.version ?? 0) + 1 }; return { ok: true, data: { ok: true } }; }
  if (a.action === 'send' || a.action === 'dismiss') { demo = all().filter(x => x !== p); return { ok: true, data: { ok: true, status: 'replied' } }; }
  return { ok: true, data: { ok: true } };
}
