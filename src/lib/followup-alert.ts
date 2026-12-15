/** Aviso al dueño cuando una respuesta lleva demasiado sin contestar, y tiempo de respuesta. Parte PURA (docs/PLAN-SEGUIMIENTOS.md, etapa 5). */

export const ALERT_AFTER_HOURS = 28;
const HOUR = 3600_000;

export type AlertRow = { opportunity_id: string; followup_id: string | null; full_name: string; state: string; received_at: string | null };
export type DueAlert = { opportunity_id: string; key: string; name: string; hours: number };

/** "Ana Pérez Gómez" → "Ana P.": en el mail solo nombre e inicial. */
export const shortName = (full: string): string => { const p = String(full ?? '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0] ?? ''; };

/** Respuestas de personas que esperan contestación desde hace más de `hours` horas, la que más espera primero. La clave identifica ESA respuesta (si la persona vuelve a escribir, es otra). */
export function dueAlerts(rows: AlertRow[], now = Date.now(), hours = ALERT_AFTER_HOURS): DueAlert[] {
  return rows
    .filter(r => r.state === 'needs_reply' && !!r.received_at && Number.isFinite(Date.parse(r.received_at)) && now - Date.parse(r.received_at) > hours * HOUR)
    .map(r => ({ opportunity_id: r.opportunity_id, key: `fu_alert:${r.followup_id ?? r.opportunity_id}:${r.received_at}`, name: shortName(r.full_name), hours: Math.floor((now - Date.parse(r.received_at!)) / HOUR) }))
    .sort((a, b) => b.hours - a.hours);
}
/** Un solo aviso por día aunque haya varias respuestas. */
export const alertDayKey = (now = Date.now()) => `fu_alert_day:${new Date(now).toISOString().slice(0, 10)}`;

export function alertEmail(items: DueAlert[], appUrl: string, hours = ALERT_AFTER_HOURS): { subject: string; body: string } {
  const n = items.length;
  const subject = n === 1 ? `RepMe: una respuesta lleva más de ${hours} h sin contestar` : `RepMe: ${n} respuestas llevan más de ${hours} h sin contestar`;
  const lines = items.slice(0, 10).map(i => `- ${i.name}: respondió hace ${i.hours} h`);
  if (n > 10) lines.push(`- y ${n - 10} más`);
  const body = [`Estas respuestas todavía no tienen contestación:`, '', ...lines, '', `Abrí Seguimientos para revisarlas y aprobar la respuesta: ${appUrl}`, '', 'Este aviso llega como máximo una vez por día. RepMe nunca envía nada sin tu clic.'].join('\n');
  return { subject, body };
}

/** Mediana (en horas) entre que la persona respondió y vos contestaste. Ignora pares inválidos o negativos. n chico = no concluyente. */
export function medianAnswerHours(pairs: { received_at: string | null; answered_at: string | null }[]): { hours: number | null; n: number } {
  const hs = pairs.map(p => (Date.parse(p.answered_at ?? '') - Date.parse(p.received_at ?? '')) / HOUR).filter(h => Number.isFinite(h) && h >= 0).sort((a, b) => a - b);
  if (!hs.length) return { hours: null, n: 0 };
  const mid = hs.length >> 1;
  return { hours: Math.round((hs.length % 2 ? hs[mid] : (hs[mid - 1] + hs[mid]) / 2) * 10) / 10, n: hs.length };
}
