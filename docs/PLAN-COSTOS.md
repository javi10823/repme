# Plan de costos de OpenAI (medido el 11/12/2026)

Datos: `repme_usage_log` (78 filas), `repme_runs` (54) y `repme_opportunities` (196). Precios de `repme_pricing` **provisorios** (`confirmed=false`): gpt-5.4-mini a 0,75 / 0,075 (cacheado) / 4,50 por 1M de tokens y web_search a 10 por cada 1000 llamadas. Fórmula de `costUsd` (`src/lib/obs-pure.ts:106`): entrada no cacheada × 0,75 + cacheada × 0,075 + salida × 4,50 (en USD por millón) + llamadas web × 0,01.

## 1. Dónde se va el dinero

| Origen | Filas | USD | % |
|---|---|---|---|
| `other/backfill` (corridas anteriores a la migración 009, **estimadas**) | 51 | 4,26 | 77 % |
| `research` (ring1 6, ring2 6, ring3 1) | 13 | 1,06 | 19 % |
| `evaluation` | 13 | 0,19 | 3 % |
| `adapt` | 1 | 0,001 | 0 % |
| **Total** | 78 | **5,51** | |

- **El 100 % es uso de prueba**: 54 corridas del dueño en unas 24 h y 3 de usuarios de prueba que ya se borraron (0,55 USD). Todavía no hay uso normal.
- **El 5,51 subestima el gasto real.** El backfill (`supabase/migrations/009_observability.sql:79`) solo cuenta tokens y deja `web_search_calls=null`. Con unas 104 pasadas estimadas (3,1M de tokens / unos 30k por pasada) × 5,8 llamadas, quedan afuera unas 600 llamadas: **alrededor de 6 USD que no se cuentan**. Conviene contrastarlo con el panel Usage de OpenAI.
- **Costo por búsqueda instrumentada** (6 corridas): con 2 pasadas, entre 0,173 y 0,201 USD (media de **0,19**; es estable). Con 3 pasadas (ola 2), 0,30.
- **Desglose de una búsqueda de 2 pasadas (0,19 USD)**: web_search 0,112 (**59 %**, 11,2 llamadas), entrada no cacheada 0,038 (20 %), salida 0,039 (20 %) y cacheada 0,001.
- **Una pasada de research (0,0815 USD)**: 24,9k tokens de entrada, de los que 4,4k están cacheados (18 %, que es caché interna del bucle de herramientas). Unos 22k son contenido de las búsquedas: el prompt propio pesa unos 2,5k. Salida de 1,8k, con 1,3k de razonamiento (effort `low`). **5,77 llamadas web por pasada aunque `max_tool_calls=5`**: probablemente se cuentan `open_page`/`find_in_page` como `web_search_call` (hay que confirmar si OpenAI las factura).
- **Una evaluación (0,0146 USD)**: 5,0k de entrada, con **0 % cacheado**, y 2,4k de salida (74 % del costo de la evaluación). El effort es `none`.
- **Desperdicio**: una pasada `ring1` terminó `incomplete` por `max_output_tokens=2400` (costó 0,086 USD y se usó truncada, porque `run-agent.ts:75` no revisa el estado). Una corrida pagó todo y falló al guardar (`PERSIST_FAILED`).
- **Pasadas por búsqueda** (`run-agent.ts:197-226`): la ola 1 hace siempre 2 pasadas en paralelo (ring1 y ring2). Cada pasada es research con web y luego evaluación. Después corre el lector de páginas, sin tokens. La ola 2 (ring3 + `ring1+enrich`) solo corre si nadie tiene canal directo y el tiempo transcurrido es menor a 45 s. Pasó en 8 de 16 corridas con timings antes del lector de páginas y en 1 de 3 después. No hay reintentos (`maxRetries: 0`, `ai.ts:16`).
- **Línea base de efectividad**: 67 personas seleccionadas en 52 corridas. El 91 % (61/67) tiene email o WhatsApp como canal recomendado. Además hay 56 `pending_contact` y 60 `rejected`.

**Conclusión: el costo está en web_search y en el contenido que traen las búsquedas, no en los prompts.** La caché de prompts casi no mueve la aguja: el prefijo estable que se podría cachear es de 1–2k tokens por llamada.

## 2. Palancas priorizadas (base: 0,19 USD por búsqueda)

**Estado (11/12/2026): P0, P1, P2 (solo ola 1) y P3 hechas en código, con tests offline (`scripts/test-run-plan.ts`, `scripts/test-dev-fixtures.ts`, `scripts/test-page-reader.ts`). Falta la validación con búsquedas reales (sección 3) y la etapa 0. P4, P5 y P6 siguen pendientes.**

**P0. Modo de desarrollo sin OpenAI** (proceso; ahorra el 100 % del gasto de pruebas de interfaz) — **HECHO**
- Implementado: `REPME_DEV_FIXTURES=1 npm run dev`. `src/lib/dev-fixtures.ts` (guarda: solo el valor `1` y `NODE_ENV` distinto de `production`; con la variable puesta y `NODE_ENV` o `VERCEL_ENV` en `production` lanza error, y `next.config.mjs` no arranca ni compila). `callAI` responde desde `scripts/fixtures/ai-responses.ts` (research, evaluation, adapt, cv_import). Marcas: `profile_snapshot`/`strategy_snapshot.dev_fixture = true` en `repme_runs`, `source_mode = 'fixture'` y nombres «Ficticia/Ficticio (dev N)» con sitios `*.example` en `repme_opportunities`, y en `repme_usage_log` `context.dev_fixture = true`, 0 tokens, 0 llamadas web y costo 0. El lector de páginas no corre en este modo. Las respuestas grabadas pasan por las puertas y la validación de contacto reales.
- Cambio: un flag de entorno solo para desarrollo (rechazado en producción) para que `callAI` (`src/lib/usage.ts:81`) devuelva respuestas grabadas de `scripts/fixtures`. `makeCallAI` ya acepta `responses` inyectable.
- Ahorro: este mes hubo 57 búsquedas de prueba × 0,19 ≈ 10,8 USD (si se incluye la web que no se contó).
- Riesgo para la efectividad: ninguno. Las pruebas reales del agente se siguen haciendo con aprobación.

**P1. Menos llamadas web por pasada** (ahorro ≈0,045 USD, **24 %**) — **HECHO**
- Implementado: `maxWebCallsFor` en `src/lib/run-plan.ts` (ring1 = 4, ring2 = 3, ring3 = 3, enrich = 3; se quitó `AI.maxWebToolCalls`). En `prompts.ts` se reemplazó la «búsqueda más» por pedir la URL exacta del sitio propio o de la organización como sitio web (la lee el lector). El resto de las reglas de verificación del prompt no cambió. La pasada con perfiles aportados por el usuario usa el valor de ring1 (4).
- Cambios:
  - Pasar `maxWebToolCalls` por anillo en vez de 5 fijo (`ai.ts:10`, `run-agent.ts:69`): ring1 = 4, ring2 = 3, ring3 y enrich = 3.
  - En `prompts.ts:10`, quitar "usá una búsqueda más para su página de contacto" y pedir en su lugar la URL del sitio propio o de la organización. Esa página la lee gratis el lector (`page-reader.ts`).
- Cuenta: ring1 pasa de 5,8 a unas 4,3 llamadas y ring2 de 5,8 a unas 3,3, o sea 4 llamadas menos × 0,01 = 0,040. A eso se suman unos 7k tokens de contenido menos × 0,75/1M = 0,005.
- Riesgo: perder personas o canales que aparecían en la 4.ª o 5.ª búsqueda.
- Métricas: % de seleccionadas con email/WhatsApp (base 91 %), seleccionadas por corrida, `pending_contact` por corrida y canales que encontró el lector (`timings.page_reader.found`).

**P2. `search_context_size: 'low'`** (ahorro ≈0,015 USD, **8 %**) — **HECHO, solo ola 1**
- Implementado: `webSearchTool` en `src/lib/run-plan.ts`: `'low'` solo en ring1 y ring2 de la ola 1. La ola 2 (ring3 y `ring1+enrich`) y la investigación de perfiles aportados mantienen el contexto por defecto, porque corren justo cuando falta un canal directo. El SDK (`openai` 7.72) tipa el parámetro para `web_search`; sigue pendiente confirmar en la etapa 0 que gpt-5.4-mini lo respeta y si cambia la facturación.
- Cambio: `tools: [{ type: 'web_search', search_context_size: 'low' }]` en `run-agent.ts:68`.
- Cuenta: los 20,4k tokens no cacheados por pasada bajarían entre 40 y 50 % (estimado): unos 9k × 0,75/1M × 2 pasadas ≈ 0,014.
- Incertidumbre: hay que confirmar en la documentación de OpenAI que gpt-5.4-mini con `web_search` acepta el parámetro.
- Riesgo: menos texto de las páginas, y por eso menos evidencia citada.
- Métricas: tasa de rechazo por la puerta de evidencia o de identidad y evidencias por persona.

**P3. No hacer `ring1+enrich` cuando el lector ya leyó a esas personas** (≈0,095 USD cada vez que se evita; en promedio, unos 0,02–0,03 por búsqueda) — **HECHO**
- Implementado: `enrichUrls` en `src/lib/run-plan.ts`. Se excluyen las personas cuyas páginas el lector **leyó con éxito** (`okKeys`, nuevo en `readPages`: al menos una página con respuesta OK), no solo las que estaban en la lista: si el presupuesto se agotó antes de llegar a alguien, o todas sus páginas fallaron o estaban bloqueadas, la ola 2 sí lo enriquece. Si no queda nadie, `ring1+enrich` no se lanza (ring3 sigue igual).
- Cambio: en `run-agent.ts:218-221`, filtrar `urls` dejando solo las personas con `!x.pagesRead`. Si no queda ninguna, no se lanza la pasada. Esta pasada busca en la web lo mismo que el lector ya visitó.
- Riesgo: bajo, porque el lector usa validación determinista.
- Métrica: % de corridas con ola 2 que terminan con un canal directo.

**P4. Ring2 condicional** (experimental; ahorro de hasta 0,096, **50 %**, cuando ring1 alcanza)
- Cambio: lanzar ring2 solo si, después de ring1 y del lector, `nSel() < batch`.
- Riesgo de UX: suma unos 35 s cuando hace falta ring2 y choca con el corte de 45 s de la ola 2 (`run-agent.ts:215`).
- Hacerlo solo si el A/B de P1 y P2 no alcanza.

**P5. Evitar pagar por salidas truncadas** (calidad y desperdicio)
- Cambio: subir `researchMaxTokens` de 2400 a 3000 (`ai.ts:11`) y registrar o advertir cuando `research.status === 'incomplete'` (`run-agent.ts:75`).
- Ahorro indirecto: evita evaluaciones sobre investigaciones cortadas.

**P6. Recortes menores** (≤3 % cada uno)
- Caché en la evaluación: poner un `prompt_cache_key` estable por idioma y estilo, y dejar el perfil del usuario después de las instrucciones fijas (ya está así). Ahorra como máximo 0,002 por búsqueda.
- Bajar el razonamiento de research a `minimal`/`none`: 1,3k tokens × 4,5/1M × 2 = 0,012 (6 %). Riesgo: peor plan de búsqueda. Hay que verificar que sea compatible con web_search.
- Acortar los campos de `strategy` que la interfaz no muestra: menos de 0,005.

**Descartadas o postergadas**
- Batch/flex: no hay tareas de IA que no sean interactivas.
- Modelo más barato para `adapt` y `cv_import`: hoy cuestan 0,001.
- Caché de personas entre búsquedas y usuarios por `identity_key`: hoy hay un solo usuario y ya se excluyen las personas vistas (`run-agent.ts:120-126`), así que el ahorro es 0. Además tiene implicancias de privacidad entre usuarios. Revisar cuando haya más de 20 usuarios en la misma ciudad y rubro.
- Cortes por puertas antes de evaluar: las puertas necesitan la salida de la evaluación, que es solo el 15 % del costo.
- Mantener el modelo y la verificación en research y evaluation: la regla de no inventar personas ni contactos no se toca.

**Combinado (P1 + P2 + P3): de 0,19 a unos 0,13 USD por búsqueda (−30 a −35 %).** Con P4, entre 0,08 y 0,10. Con 50 USD alcanzan para unas 260 búsquedas al mes hoy, y unas 380 después.

## 3. Validación A/B barata (requiere aprobación del dueño: unos 0,55 a 1,1 USD)

1. Elegir 3 perfiles y objetivos reales y fijos (ciudad, objetivo y radio distintos).
2. **A**: los 3 con el código actual, que ya están medidos (6 corridas, 0,19 cada una); se puede usar esa base para ahorrar.
3. **B**: los mismos 3 con P1 + P2 + P3, unos 0,13 × 3 ≈ 0,40 USD. Repetir B una vez si la varianza es alta.
4. Comparar por corrida, en `repme_usage_log` y `repme_opportunities`: costo, `web_search_calls`, tokens de entrada, seleccionadas, % con email/WhatsApp, `pending_contact`, rechazos por puerta, `found` del lector y personas reales verificadas a mano (abrir 1 fuente por persona).
5. Criterio para quedarse con B: costo −25 % o más y efectividad igual o mejor que A dentro de ±1 persona seleccionada y sin caer por debajo de 80 % con canal directo.

## 4. Etapas

| Etapa | Contenido | Esfuerzo | En paralelo |
|---|---|---|---|
| 0 | Confirmar precios en Admin → Controles: entrada, cacheada, salida y web_search de gpt-5.4-mini; si se facturan `open_page`/`find_in_page`; soporte de `search_context_size`. Contrastar con el panel de OpenAI el gasto que el backfill no contó. | 30 min | sí |
| 1 | P0, modo sin OpenAI con fixtures — **hecho** | 2–3 h | sí |
| 2 | P1 + P3 + P5 (constantes, prompt y filtro) + test en `scripts/` — **P1 y P3 hechos; P5 pendiente** | 2 h | sí, con la etapa 1 |
| 3 | P2 (parámetro y verificación) — **parámetro hecho en la ola 1; verificación pendiente de la etapa 0** | 30 min | después de la etapa 0 |
| 4 | A/B (sección 3) | 1 h + aprobación | después de las etapas 2 y 3 |
| 5 | P4 o P6 si el A/B no llega a la meta | 3 h | — |

Los precios de `repme_pricing` son provisorios: todas las cifras escalan con ellos, sobre todo los 10 USD por 1000 llamadas web, que explican el 59 % del costo.

## Validación real (2026-12-11, cuenta beta desechable, mismas 3 ciudades que la medición anterior)
- Costo por búsqueda: 0,155 USD (antes 0,183): -15 %, no el -30 % proyectado. 27 llamadas web_search en 3 búsquedas. Precios aún provisorios.
- Efectividad: 2 seleccionadas por búsqueda en las 3 (igual que antes); 0 errores ni advertencias. Bogotá quedó con email de confianza media en las dos seleccionadas (antes una tenía WhatsApp alta): muestra de 3, dentro del ruido, a vigilar en la próxima revisión.
- Decisión: mantener las palancas. Siguiente palanca (segunda pasada solo si hace falta) suma ~35 s de espera: no aplicada.

## Revisión de costos (2026-12-12, decisión del dueño: aceptar el costo actual)
- Medición: 14 corridas completadas en Rosario (modo con todas las fuentes): **0,235 USD por búsqueda de media** (mín. 0,158, máx. 0,313; las corridas con ola 2 completa llegan a 0,26–0,31). Desglose: búsqueda web de ring1 0,110 (aparece 1,6 veces por corrida), ring2 0,059, evaluaciones 0,036, ring3 0,017, pasada de pistas 0,006; noticias, GitHub, OpenAlex, Overpass y el lector de páginas ≈0. Brave (solo en modo `on`): ≈0,03 USD por corrida.
- Gasto proyectado: con el tope de 50 USD al mes alcanzan ≈210 búsquedas. Las pruebas de este mes (≈25 corridas reales) ya gastaron una parte: separar gasto de pruebas del uso real antes de invitar usuarios.
- Palancas probadas hoy: topes de llamadas web de ring2 y ring3 de 3 a 2 (mantenida, −0,014 USD por pasada); ring2 condicional (analizada, no implementada: ahorro esperado ≈0,01 con +25–35 s de espera); razonamiento `none` en research (probada y revertida: −16 % de costo pero el modelo hizo menos búsquedas y bajó la cobertura, 1 viable).
- **Decisión: se acepta ≈0,23 USD por búsqueda; la meta de 0,15 USD queda pospuesta** hasta mejorar el rendimiento por búsqueda (más candidatos viables por llamada web) en lugar de recortar búsquedas. Nunca se baja la calidad de la verificación para ahorrar.
- Pendiente: confirmar contra el panel de uso de OpenAI si el "+1" de llamadas web registradas sobre el tope es real (podría hacer que el costo real sea menor que el estimado), confirmar los precios en Admin → Controles, y vigilar el % de seleccionadas con canal de confianza alta (piso 80 %) las próximas 5 corridas.
- Próxima revisión: antes de invitar la próxima tanda de usuarios, o en 2 semanas, lo que ocurra primero. Si el costo medio sube más de 20 % (por encima de ≈0,28 USD) o el gasto proyectado supera el 80 % del tope, parar y proponer ajustes.
