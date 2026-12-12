# Plan: afinidad "complementaria" en modo Networking (Opus, 2026-12-12)
Solo Networking; el modo leads no se toca. Decisión del dueño: implementar ya los pasos sin costo, medir después con corridas pagas (con permiso).

## Hallazgo clave
Ring2 ya pide trabajo "complementario o vecino" (`prompts.ts` ~56-60), pero la rúbrica del evaluador castiga a los complementarios: `goal`=100 solo si el trabajo central ES el tema, "otro rubro" vale 50 → caen a ring 2/3 y pierden en `rank`. La palanca es la evaluación, no una búsqueda más.

## Configuración
Selector "¿A quién querés conocer?": mismo campo (default) / complementarios / ambos. Disciplinas complementarias sugeridas por tabla determinista (`src/lib/complement.ts`, patrón `related-topics.ts`, con `terms` y `exclude`), el usuario confirma 1–3 (chips + texto libre 60 car.). Migración 015: `repme_profiles.affinity_prefs jsonb default '{"mode":"same","topics":[]}'`. UI en Misión junto al radio.

## Motor (0 llamadas nuevas)
- `both`: ring1 igual, ring2 se reemplaza por variante complementaria. `complementary`: ambas pasadas complementarias. Topes de `run-plan.ts` sin cambio.
- `goalHash` incluye modo y disciplinas (si no, el pool hereda la escalada geográfica).
- Evaluación: `affinity_kind` en el schema; rúbrica de `goal` ramificada (100 = disciplina elegida + superficie de contacto documentada; 75 = sin superficie; ≤50 = solo una palabra).
- Gates sin bajar ninguno; se agrega `complementOk` (rol/organización/claim contiene término de la disciplina y ninguno de `exclude`). `threshold_mutual` 60→70 solo para complementarios.
- `rank` en `both`: 1 de 2 lugares por tipo si hay viable de cada uno.
- Snapshot `strategy_snapshot.affinity`.

## Mensaje
Input con `afinidad`, `complemento_usuario/persona`; ejemplo complementario ("vos en X, yo en Y, ¿café de 30 min para ver dónde nos sumamos?"); prohibido ofrecer servicios/precios; `salesPitch` como chequeo determinista en `checkDraft`.

## Riesgos y medición
Costo igual a la base (±10 %). Ring2 aportó candidatos en 8/14 corridas: si baja el total de viables, ring1+complementaria+ring2 solo en ola 2. Métricas: viables a ≤30 km, saturación, % canal (38/19 %), precisión 1/2/3, costo, % salesPitch. 3 corridas pagas en `both` (~0,75 USD, con permiso). Revertir si ≥2 de 6 complementarios con juicio 1, costo +20 % sin ganar viables, o canal bajo la base.

## Pasos
1. (0 USD) diagnóstico de filas complementarias existentes. 2. (0) `complement.ts` + test. 3. (0) migración 015 + zod + UI + i18n. 4. (0) motor detrás del modo + tests de regresión (`same` idéntico a hoy). 5. (0) mensaje + `salesPitch`. 6. (pago, con permiso) 3 corridas y decisión. 7. después: disciplinas a `topicsOf`/Brave.

## Fuera de alcance
Modo leads/ofrecer servicios, fuentes de volumen, LinkedIn, ampliar zona, bajar gates, LLM para derivar complementos, activar por defecto antes de medir.
