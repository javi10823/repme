/** Complementary disciplines (docs/PLAN-COMPLEMENTARIOS.md). Deterministic and free: a table keyed by the words of the user's mission/specialties suggests disciplines whose people
 *  could TEAM UP with the user without doing the same thing. `exclude` removes look-alikes (e.g. industrial automation is not business-process automation). The user confirms 1-3. */
export type Discipline = { id: string; label: { es: string; en: string }; terms: string[]; exclude: string[] };
export type AffinityMode = 'same' | 'both' | 'complementary';
export type AffinityPrefs = { mode: AffinityMode; topics: string[]; extra?: string };
export const DEFAULT_AFFINITY: AffinityPrefs = { mode: 'same', topics: [] };

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const DISCIPLINES: Discipline[] = [
  { id: 'process_automation', label: { es: 'Automatización de procesos de negocio', en: 'Business-process automation' }, terms: ['rpa', 'bpm', 'n8n', 'zapier', 'make.com', 'automatizacion de procesos', 'process automation', 'workflow', 'low-code', 'no-code'], exclude: ['plc', 'scada', 'industrial', 'robotica', 'domotica'] },
  { id: 'custom_software', label: { es: 'Software a medida y procesos de empresas', en: 'Custom software for companies' }, terms: ['software a medida', 'custom software', 'desarrollo a medida', 'sistemas de gestion', 'software factory', 'fabrica de software', 'transformacion digital', 'digital transformation'], exclude: [] },
  { id: 'integration', label: { es: 'Integraciones ERP / CRM', en: 'ERP / CRM integration' }, terms: ['erp', 'crm', 'odoo', 'sap', 'salesforce', 'hubspot', 'integraciones', 'integration'], exclude: [] },
  { id: 'data', label: { es: 'Datos y analítica (BI)', en: 'Data & analytics (BI)' }, terms: ['business intelligence', 'power bi', 'data engineering', 'ingenieria de datos', 'analitica de datos', 'data analytics', 'data warehouse'], exclude: [] },
  { id: 'product', label: { es: 'Producto y UX', en: 'Product & UX' }, terms: ['product manager', 'product management', 'ux', 'diseno de producto', 'product design', 'ui/ux'], exclude: [] },
  { id: 'consulting', label: { es: 'Consultoría de negocio y operaciones', en: 'Business & operations consulting' }, terms: ['consultoria', 'consulting', 'operaciones', 'operations', 'mejora de procesos', 'process improvement', 'lean'], exclude: [] },
];

/** Disciplines that complement a field the user already works in (never the user's own). Only suggestions: the user confirms. */
const FIELD_KEYS: { keys: RegExp; ids: string[] }[] = [
  { keys: /\b(ai|ia|artificial intelligence|inteligencia artificial|llm|agent|agents|agentic|agente|agentes|genai|machine learning)\b/, ids: ['process_automation', 'custom_software', 'integration', 'data', 'product'] },
  { keys: /\b(automation|automatizacion|automatizar|workflow|rpa)\b/, ids: ['custom_software', 'data', 'integration'] },
  { keys: /\b(software|desarrollo|developer|desarrollador|programacion)\b/, ids: ['process_automation', 'product', 'consulting'] },
  { keys: /\b(data|datos|analytics|analitica)\b/, ids: ['process_automation', 'custom_software', 'product'] },
];

export function suggestDisciplines(text: string, max = 5): Discipline[] {
  const t = norm(text); const ids: string[] = [];
  for (const f of FIELD_KEYS) if (f.keys.test(t)) for (const id of f.ids) if (!ids.includes(id)) ids.push(id);
  // Not the user's own field: drop a discipline whose terms the user already names.
  return ids.map(id => DISCIPLINES.find(d => d.id === id)!).filter(d => !d.terms.some(x => x.length > 3 && t.includes(x))).slice(0, max);
}

export const disciplineOf = (id: string) => DISCIPLINES.find(d => d.id === id) ?? null;

export function parsePrefs(raw: unknown): AffinityPrefs {
  const r = (raw ?? {}) as Partial<AffinityPrefs>;
  const mode: AffinityMode = r.mode === 'both' || r.mode === 'complementary' ? r.mode : 'same';
  const topics = Array.isArray(r.topics) ? r.topics.filter((x): x is string => typeof x === 'string' && !!disciplineOf(x)).slice(0, 3) : [];
  const extra = typeof r.extra === 'string' ? r.extra.trim().slice(0, 60) : undefined;
  return mode === 'same' || (!topics.length && !extra) ? { ...DEFAULT_AFFINITY } : { mode, topics, ...(extra ? { extra } : {}) };
}

/** Text the research model needs for the complementary pass (empty when the mode is 'same'). */
export function complementBrief(p: AffinityPrefs, lang: 'es' | 'en' = 'es'): string {
  if (p.mode === 'same') return '';
  const ds = p.topics.map(disciplineOf).filter((d): d is Discipline => !!d);
  const names = [...ds.map(d => d.label[lang]), ...(p.extra ? [p.extra] : [])];
  const terms = [...new Set(ds.flatMap(d => d.terms))].slice(0, 12);
  return `Disciplinas COMPLEMENTARIAS elegidas por el usuario: ${names.join('; ')}. Vocabulario: ${terms.join(', ')}.`;
}

/** Does the person's own role/organization/claims name a chosen discipline, and none of its look-alike exclusions? Used as a gate only for complementary candidates. */
export function complementOk(p: AffinityPrefs, texts: (string | null | undefined)[]): boolean {
  const ds = p.topics.map(disciplineOf).filter((d): d is Discipline => !!d);
  const t = norm(texts.filter(Boolean).join(' | '));
  if (!ds.length) return !!p.extra && norm(p.extra).split(/\s+/).filter(w => w.length > 3).some(w => t.includes(w));
  return ds.some(d => d.terms.some(x => t.includes(x)) && !d.exclude.some(x => t.includes(x)));
}
