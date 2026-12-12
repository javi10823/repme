/** Related vocabulary for the research (docs/audit/FABLE-2026-12-12.md: the pool of one phrase runs out; the same field has more words).
 *  Deterministic and free: a small table keyed by the words of the mission. Only SAME-FIELD terms; the prompt still discards people who share a loose word but work elsewhere. */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const GROUPS: { keys: RegExp; terms: string[] }[] = [
  { keys: /\b(ai|ia|artificial intelligence|inteligencia artificial|llm|genai|machine learning|aprendizaje automatico)\b/, terms: ['LLM', 'modelos de lenguaje', 'RAG', 'IA generativa', 'machine learning', 'chatbots', 'agentes de IA', 'NLP', 'MLOps'] },
  { keys: /\b(agent|agents|agentic|agente|agentes)\b/, terms: ['agentes autónomos', 'multi-agente', 'LangChain', 'tool use', 'orquestación de LLM'] },
  { keys: /\b(automation|automatizacion|automatizar|automatiza|workflow|workflows|rpa)\b/, terms: ['automatización de procesos', 'workflow automation', 'RPA', 'n8n', 'Make/Zapier', 'integraciones', 'low-code / no-code'] },
  { keys: /\b(predictivos?|predictivas?|predictive|forecasting|prediccion)\b/, terms: ['modelos predictivos', 'forecasting', 'machine learning', 'ciencia de datos', 'analítica avanzada'] },
  { keys: /\b(data|datos|analytics|analitica|bi)\b/, terms: ['ciencia de datos', 'analítica de datos', 'data engineering', 'business intelligence'] },
];

/** Terms of the same field not already named in the mission text (max `max`, deduplicated, original order of the table). */
export function relatedTopics(text: string, max = 10): string[] {
  const t = norm(text); const out: string[] = []; const have = (s: string) => t.includes(norm(s));
  const hit = GROUPS.filter(g => g.keys.test(t));
  // Round-robin across the matched groups so every field the mission names contributes, not only the first.
  for (let i = 0; i < 12 && out.length < max; i++) for (const g of hit) { const x = g.terms[i]; if (x && !have(x) && !out.some(o => norm(o) === norm(x))) out.push(x); }
  return out.slice(0, max);
}
