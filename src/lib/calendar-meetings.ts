/** Reuniones agendadas (Google Calendar, solo lectura). Parte PURA: sin red ni base de datos (docs/PLAN-SEGUIMIENTOS.md, etapa 4). */

export type CalendarListEntry = { id?: string; summary?: string; summaryOverride?: string; primary?: boolean; selected?: boolean; hidden?: boolean; deleted?: boolean; accessRole?: string };
export type CalendarEvent = { id?: string; iCalUID?: string; status?: string; start?: { dateTime?: string; date?: string }; attendees?: { email?: string; responseStatus?: string; self?: boolean }[] };
export const MAX_CALENDARS = 8;

const NOISE = /(#holiday|#contacts|#weather|#weeknum)@/i;
/** Calendarios que se leen: los que están tildados (visibles) en Google Calendar, el principal siempre; sin feriados, cumpleaños ni clima. Cubre varios calendarios de la misma cuenta, incluidos los que otra cuenta compartió. */
export function pickCalendars(list: CalendarListEntry[]): { id: string; name: string }[] {
  return list
    .filter(c => !!c.id && !c.deleted && !c.hidden && (c.primary || c.selected) && !NOISE.test(c.id!) && ['owner', 'writer', 'reader', 'freeBusyReader'].includes(c.accessRole ?? 'reader'))
    .filter(c => c.accessRole !== 'freeBusyReader') // sin detalle de invitados no se puede reconocer a la persona
    .slice(0, MAX_CALENDARS)
    .map(c => ({ id: c.id!, name: String(c.summaryOverride || c.summary || c.id).slice(0, 60) }));
}

export const eventStartIso = (e: CalendarEvent): string | null => {
  const s = e.start?.dateTime ?? (e.start?.date ? `${e.start.date}T00:00:00Z` : null);
  return s && Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : null;
};
export type Candidate = { id: string; emails: string[]; sentAt: string };
export type MeetingMatch = { kind: 'one'; startIso: string } | { kind: 'many'; count: number };

/** Une los eventos de TODOS los calendarios con las personas: un evento cuenta si la persona es invitada (no rechazó), no está cancelado y empieza después del envío.
 *  Un mismo evento en dos calendarios cuenta una sola vez (iCalUID). Exactamente una reunión distinta = confirmable; más de una = ambiguo, nunca se confirma sola. */
export function matchMeetings(events: CalendarEvent[], candidates: Candidate[]): Map<string, MeetingMatch> {
  const seen = new Set<string>();
  const uniq = events.filter(e => { const k = e.iCalUID || e.id || ''; if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; });
  const out = new Map<string, MeetingMatch>();
  for (const c of candidates) {
    const mine = new Set(c.emails.map(x => x.trim().toLowerCase()).filter(Boolean));
    if (!mine.size) continue;
    const sent = Date.parse(c.sentAt);
    const hits = uniq.filter(e => {
      if (e.status === 'cancelled') return false;
      const start = eventStartIso(e); if (!start || Date.parse(start) < sent) return false;
      return (e.attendees ?? []).some(a => !a.self && a.responseStatus !== 'declined' && mine.has(String(a.email ?? '').trim().toLowerCase()));
    });
    if (hits.length === 1) out.set(c.id, { kind: 'one', startIso: eventStartIso(hits[0])! });
    else if (hits.length > 1) out.set(c.id, { kind: 'many', count: hits.length });
  }
  return out;
}
