/* One-off (OpenAI via callAI, ≈0.03-0.06 USD; authorized by the owner on 2026-12-16): adversarial review of docs/audit/PROPUESTA-OPUS-2026-12-16.md.
 * The document has no names, emails or secrets (only counts). Saves docs/audit/OPENAI-REVISION-PROPUESTA-OPUS-2026-12-16.md.
 * Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/ask-openai-motor-ui.ts */
import { readFileSync, writeFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { callAI } = await import('../src/lib/usage'); const { AI } = await import('../src/lib/ai'); const { flushObs } = await import('../src/lib/log');
  const doc = readFileSync('docs/audit/PROPUESTA-OPUS-2026-12-16.md', 'utf8');
  const res = await callAI({ kind: 'adapt', userId: null, runId: null, label: 'motor-ui-review' }, {
    model: AI.model,
    instructions: 'Sos un revisor crítico y práctico de producto e ingeniería, con experiencia en sistemas de recomendación con LLM, calidad de datos de contacto y UX de herramientas de networking. Te llega una propuesta de otro ingeniero (Opus) con mejoras mínimas a un motor y a su UI. Tu trabajo: (1) para cada propuesta numerada, decí si la aprobás, la ajustás o la rechazás, con el motivo concreto y el riesgo que Opus no vio; (2) marcá errores de razonamiento o cifras mal usadas (por ejemplo n muy chico); (3) proponé hasta 3 mejoras NUEVAS y quirúrgicas que Opus no mencionó (de motor o de UI) que aumenten la cantidad o la calidad de personas recomendadas o bajen el costo, sin features nuevos y sin bajar la verificación; (4) cerrá con tu top 3 final y el orden que seguirías. Sé específico y breve (máx. 700 palabras), en español. No asumas nada que el documento no diga: marcá lo que no se puede saber.',
    input: `PROPUESTA A REVISAR:\n\n${doc}`,
    reasoning: { effort: 'medium' }, store: false, max_output_tokens: 6000,
  }, { signal: AbortSignal.timeout(170_000) });
  const text = (res as any).output_text ?? '';
  writeFileSync('docs/audit/OPENAI-REVISION-PROPUESTA-OPUS-2026-12-16.md', `# Revisión de OpenAI a la propuesta de Opus (2026-12-16)\n\n${text}\n`);
  await flushObs?.().catch(() => {});
  console.log(text.length ? `respuesta guardada (${text.split(/\s+/).length} palabras)` : 'sin respuesta');
})();
