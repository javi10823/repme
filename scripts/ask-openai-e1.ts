/* One-off (OpenAI via callAI, ≈0.01 USD; the owner asked for OpenAI's opinion on stage E1 of docs/PLAN-LEADS.md). Sends only the plan text (no personal data, no secrets) and saves the answer in docs/audit/OPENAI-E1-LEADS.md.
 * Usage: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/ask-openai-e1.ts */
import { readFileSync, writeFileSync } from 'node:fs';
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ''); }
(async () => {
  const { callAI } = await import('../src/lib/usage'); const { AI } = await import('../src/lib/ai');
  const plan = `Producto: RepMe, representante personal con IA (Next.js + TypeScript + Supabase). Hoy un único modo en producción: "networking" (buscar personas reales de una ciudad, evaluarlas con puertas deterministas y puntaje, redactar un primer mensaje que el usuario revisa y envía). Va a sumarse un segundo modo, "Lead generation" (business): encontrar empresas/decisores con una necesidad documentada y fechada, con envío desde un buzón propio, supresión y baja obligatoria.

Etapa E1 (sin ningún cambio de comportamiento; debe poder desplegarse sola):
1. Prueba de referencia ("golden") de Networking, escrita ANTES de tocar nada: guarda hashes de los prompts que hoy se arman por función (investigación por anillo 1/2/3 y "amplia", evaluación con variantes de ciudad/idioma/estilo, estilo de mensaje) y la salida de decide()/rank() sobre fixtures de respuestas de IA ya existentes. Falla si algo cambia sin querer.
2. Registro de modos: src/lib/modes/{index,networking}.ts. 'networking' solo envuelve las funciones actuales de prompts.ts y opportunity-score.ts (prompts, pesos, puertas, rank, canales permitidos) detrás de una interfaz ModeSpec. Los llamadores (run-agent.ts) pasan a pedir la especificación por modo, pero con 'networking' resuelven a exactamente lo mismo.
3. Migración 024: columna repme_profiles.mode_prefs jsonb (default '{}') y repme_usage.mode (default 'networking'), más índices mínimos.
No incluye UI, ni el motor de leads, ni envío.
Salida de E1: la prueba de referencia pasa idéntica antes y después, npm run check en verde, y una corrida con fixtures da filas idénticas.`;
  const res = await callAI({ kind: 'adapt', userId: null, runId: null, label: 'e1-opinion' }, {
    model: AI.model, instructions: 'Sos un ingeniero senior que revisa un plan de refactor. Respondé en español, máximo 450 palabras, con: (1) los 3 mayores riesgos de la etapa; (2) qué cambiarías o agregarías; (3) cómo diseñar la prueba de referencia para que sea útil y no frágil (¿hashes de prompts o snapshots legibles? ¿cómo manejar cambios intencionales?); (4) forma mínima recomendable de ModeSpec; (5) trampas de la migración. Sé concreto y crítico, sin relleno.',
    input: plan, reasoning: { effort: 'medium' }, store: false, max_output_tokens: 2500,
  }, { signal: AbortSignal.timeout(90_000) });
  const text = (res as any).output_text ?? '';
  writeFileSync('docs/audit/OPENAI-E1-LEADS.md', `# Opinión de OpenAI sobre la etapa E1 del plan de Lead generation (2026-12-12)\n\nSolicitada por el dueño. Se envió solo el texto del plan (sin datos de personas ni secretos). Es una opinión externa, no una verificación.\n\n${text}\n`);
  console.log(text.length ? 'respuesta guardada: docs/audit/OPENAI-E1-LEADS.md' : 'sin respuesta');
})();
