# Calidad de las recomendaciones del motor (revisión independiente, 11/12/2026)

Alcance: solo lectura de `repme_opportunities` (199 filas), `repme_runs` (55), `repme_profiles` (1) y del código del motor en HEAD `57f8f8c`. No hubo llamadas a OpenAI ni a la web. A los terceros se los nombra solo con iniciales.

## 0. Advertencias sobre los datos (leer antes de las cifras)

- **Hay un solo usuario, el dueño, con una sola misión**: "conocer profesionales de agentes de IA y automatización en Rosario y proponer un café" (49 corridas con la versión en inglés y 6 con la versión en español). No hay fixtures (`source_mode`: web 161, provided 38). Las cuentas de la validación de costos ya se borraron.
- **Todo pasó en unas 22 horas (10/12 21:40 a 11/12 19:33 UTC), y en ese lapso el motor cambió más de 30 veces.** Hay tres épocas:
  - **A**: antes del 11/12 12:45. Sin rúbrica de afinidad, mensajes en inglés y sin exclusión efectiva. Son 33 seleccionadas.
  - **B**: de 12:45 a 16:22. Afinidad por círculos y umbral de 65. Son 26.
  - **C**: desde 16:22, con exclusión de personas ya vistas, identidad por fuente real, guía de estilo, puntos de contacto validados (17:41), lector de páginas (18:27) y palancas de costo (19:26). Son **solo 10 seleccionadas en 5 corridas**.
- **Por lo tanto:** las cifras agregadas describen sobre todo motores viejos. Lo que el código actual ya corrigió se marca como "histórico". Sobre la época C hay muy poca muestra (10 personas) y no se puede sacar una conclusión fuerte. El commit `57f8f8c` (señales públicas fechadas) llegó durante esta revisión y no tiene datos.
- `reason_code` es nulo en 141 filas, porque la columna es posterior. `contact_channels[].confidence` es nulo en las filas viejas, y el código lo trata como "high".

## 1. Estadísticas agregadas (todas las búsquedas reales)

| Métrica | Valor |
|---|---|
| Corridas | 55: 54 `completed` y 1 `failed` (PERSIST_FAILED) |
| Corridas completas con 0 recomendadas | **13 de 54 (24 %)** |
| Recomendadas por corrida | 2 → 26 corridas; 1 → 14; 0 → 13; 3 → 1 (bug de dedupe de la época A). Media de 1,26 |
| Decisiones (199 filas) | selected 69, rejected 61, pending_contact 56, reserve 13 |
| reason_code (cuando existe) | failed_gate 20, pending 17, selected 10, below_threshold 6, selected_manual 2, user_selected 2, cap 1. **best_effort: 0 casos** (nunca se disparó) |
| final_score de las seleccionadas | mín. 69, mediana 79, máx. 91. Por tramo: 65–69: 2; 70–74: 21; 75–79: 15; 80–84: 11; 85–89: 11; 90+: 9 |
| `goal` de las seleccionadas | 100 → 36 (52 %); 75 → 27 (39 %); el resto entre 80 y 95 |
| `goal` en todas las filas | **85 % es exactamente 75 o 100** (100 → 40 %) |
| `timing` de las seleccionadas | **50 en 65 de 69 (94 %)** |
| Seleccionadas con las cinco dimensiones exactas `[75,75,75,50,75]` (base 71) | 13 (19 %) |
| Canal recomendado | email 55, WhatsApp 6, LinkedIn 5, profile 2, website 1 |
| Canal directo (email o WhatsApp) | **61/69 (88 %)**. De los 55 emails, unos 30 son casillas genéricas (hola@, info@, hello@, contact@, comercial@, administracion@, soporte.tecnico@), y 9 de ellas son de empresa, no de la persona |
| Confianza del canal | 63 sin dato (legacy, se cuenta como alta), 6 alta y 1 media |
| Estado | candidate 59, contacted 7 (6 con `contacted_at`), approved 3. **Enviados por Gmail: 1. Respuestas: 0. Reuniones: 0** |
| skipped | 2 (I.S. y M.V.L.) |
| Quitadas / no contactar | 0 / 0 |
| feedback_reason | 1 `not_relevant` (I.S.) |
| Personas distintas entre las 69 seleccionadas | **43**. **26 filas (38 %) repiten a alguien ya recomendado**: A.C. 17 veces, D.W. 4, A.D.C. 3, G.S. 3, J.I.M. 3 (con dos grafías de nombre) y M.O. 2 |
| Personas con más de una `identity_key` | 9 de 90 |
| Evidencias fechadas en las seleccionadas | 7 de 248 (3 %). 64 de 69 personas no tienen ninguna fecha |
| Seleccionadas con toda la evidencia en un solo dominio | 48 de 69 (70 %). 10 tienen toda la evidencia en LinkedIn |
| Borradores en inglés a personas de Rosario | 51 de 68 (histórico: épocas A y B) |
| Rechazos por puerta | local 27, umbral de base 6 (con umbral de 70: 11), identidad 5, eligible 3, duplicado 3 |
| pending_contact con goal ≥ 80 | **41 de 56**. 17 tienen identidad en LinkedIn y nunca se ofrecieron |

Lectura: el embudo es "muchas recomendadas, casi nada trabajado". No hay ninguna respuesta registrada, así que **no existe una métrica de resultado**: todo lo que sigue es un juicio sobre la evidencia guardada, no sobre lo que pasó después.

## 2. Juicio persona por persona (43 personas distintas, las 69 filas seleccionadas)

Criterio: "dada la misión del dueño (pares de agentes e IA o automatización en Rosario, café entre colegas), ¿tiene sentido contactarla ahora?". 3 = buena, 2 = dudosa, 1 = mala. El juicio usa solo `role`, `organization`, `strategy`, `evidence` y `body`.

### Buenas (3): 14 personas
| Persona | Época | Motivo breve |
|---|---|---|
| A.C. | A-B | Constructor de agentes y WhatsApp API con sitio propio en Rosario. Encaje exacto, **pero se recomendó 17 veces** |
| D.W. | A-B | IA aplicada, CRM y agentes, con una charla citada por su título. Se repitió 4 veces |
| M.O. | A | Servicio de agentes y automatización en Rosario con lista concreta de lo que hace |
| A.D.C. | A-C | Agente telefónico y asistente WhatsApp con IA. Email propio en GitHub. Se repitió 3 veces, una de ellas en la época C con el nombre fusionado |
| P.B. | A | Fundador de una consultora de IA, con email propio en su dominio |
| F.S. (ingeniero de IA) | B | **Único caso con un "por qué ahora" real**: paper de RAG de 2025 citado y fechado |
| E.S. | B | Arquitecto de IA empresarial con proyectos agénticos (MCP, SDK de agentes) en su sitio |
| R.M. | B | Ingeniero de IA con un proyecto de agentes, RAG y MCP en sitio propio |
| S.C. | B | Desarrollador de IA y CTO de una startup local, con sitio propio. El gancho es algo genérico |
| D.B. | B | Construye productos con IA y da charlas. Email propio |
| M.J.P.B. | B | Integración de IA y agentes con n8n. Fue contactado |
| P.D. | C | Fundador de una empresa de agentes, con un caso de agente orquestador. Aprobado |
| C.F. (GenAI) | C | Ingeniero GenAI con LangGraph y RAG. El vínculo con Rosario es por la universidad y un empleador, y podría ser viejo |
| C.T. | C | Bot conversacional presentado en un evento local de IA, más n8n. Fue contactada |

### Dudosas (2): 19 personas
| Persona | Motivo breve |
|---|---|
| G.S. | Divulgador y referente comunitario, no constructor. Es útil como conector, pero `goal` 90 está inflado. Se repitió 3 veces |
| J.I.M. | Visión industrial y OT, no agentes. **El email publicado tiene un nombre de pila distinto al suyo** (puede ser de otra persona). Aparece con dos grafías del nombre |
| C.S. | Editor de un portal financiero con un pipeline editorial con IA. El gancho es bueno, pero el email es `administracion@` del medio |
| H.M. | Consultor SAP e Industria 4.0. Es adyacente y el canal es `info@` |
| R.P. | Startup de chatbot de **2022** (evidencia vieja). El email sale de un registro oficial de gobierno, no de una publicación profesional |
| B.R. | CEO de una empresa de multiagentes, pero toda la evidencia es de la empresa (prensa, oficina) y el canal es `hello@` |
| G.L. | Fundadora de una empresa de automatización. Evidencia de empresa y casilla `hola@` de la empresa |
| F.S. (presidente de empresa) | Empresa de IA e Industria 4.0. El gancho es de la empresa, no suyo |
| H.V. | La identidad se prueba con una membresía en una red de negocios. El gancho es un artículo de la empresa. Canal `hello@` |
| J.I.G. | Cofundador de una comunidad de IA: conector, no par. Canal `hola@` de la comunidad |
| E.C. | Diseñador de producto con IA que organiza un meetup de producto. Es adyacente |
| L.C. | Publicaciones sobre RPA más IA, pero el email salía de un comentario de LinkedIn (hoy se descartaría) |
| J.I.V. | Socio de una software factory. Gancho de empresa y canal `info@` |
| F.V. | Titular de una empresa que ofrece agentes y RAG, pero la fuente es una página universitaria. Sin borrador |
| E.F. | **La evidencia de identidad no lo nombra** ("son tres personas en Rosario"). Producto de la empresa |
| D.O.T. | Estudiante o técnico haciendo n8n: perfil junior. Borrador de LinkedIn **sin pregunta final** |
| E.L. | Fundador de una software factory. WhatsApp de la empresa. Fue contactado |
| M.V.L. | El gancho es "está haciendo un curso". El usuario la salteó. Borrador sin pregunta final |
| C.F. (consultor) | Solo LinkedIn, con un gancho genérico ("publica sobre agentes") y `goal` 100. Fue contactado |

### Malas (1): 10 personas
| Persona | Motivo breve |
|---|---|
| A.G. | Evidencia de LinkedIn más un **registro tipo WHOIS**. El email `soporte.tecnico@` sale de ese registro y el gancho es vago |
| M.J.C. | Director creativo de un estudio de diseño. Contenido "sobre IA" genérico y canal `info@` |
| I.J.C. | PLC, SCADA y DCS: **automatización industrial sin IA**. Coincide solo por la palabra "automatización" |
| D.D.G. | Lo mismo: automatización de plantas, sin IA |
| L.M. | Solo LinkedIn, gancho vago y canal `comercial@` de la empresa |
| J.P. | Profesional de comunicación en un chatbot municipal. **El WhatsApp es el del bot de la ciudad, no el suyo** |
| S.M.Z. | Sin cargo ("None @ Gobierno"). **Comparte el mismo email con J.D.**: al menos una de las dos identidades está mal |
| J.M.B. | El gancho son **avisos de búsqueda laboral** (el estilo lo prohíbe como gancho) y el canal es `contact@` de una política de privacidad |
| J.D. | El cargo es igual a la organización ("Gobierno de la Provincia"). Email tomado de LinkedIn y compartido con S.M.Z. `goal` 100 |
| I.S. | Presidente de una cámara tecnológica con una charla sobre "miedos a la IA". Email de Crunchbase. **El usuario la marcó `not_relevant` y la salteó** |

**Distribución por persona: 3 → 14 (33 %), 2 → 19 (44 %), 1 → 10 (23 %).**
Contando filas (69): 36 buenas, de las cuales 22 son repeticiones de A.C., D.W., A.D.C. y M.O.; 23 dudosas y 10 malas. **Solo 43 de las 69 filas aportan a alguien nuevo.**
Época C (10 filas): 3 buenas, 5 dudosas, 1 mala y 1 repetida (A.D.C.). Es una muestra demasiado chica para afirmar una mejora.

Sobre los mensajes: en las épocas A y B, 40 empiezan con "I saw" y 37 dicen "compare/swap notes"; las dos fórmulas están hoy prohibidas. En la época C están en español y bien anclados en un hecho citado, pero **4 de los 5 borradores de LinkedIn terminan sin la pregunta final** (D.O.T., C.T., M.V.L. y A.D.C.). La causa es un bug de recorte: ver el cambio 6. Casi todos los cuerpos citan un hecho de la evidencia. El problema no es la invención, sino que **el hecho citado suele ser la descripción de la empresa, no algo que hizo la persona**.

## 3. Patrones de falla (con conteo sobre las 43 personas o las 69 filas)

| # | Patrón | Conteo | ¿Sigue en el código actual? |
|---|---|---|---|
| P1 | **La misma persona recomendada otra vez** (por nombre, grafía o URL distinta) | 26 de 69 filas. 9 personas con más de una `identity_key`. Grafías distintas: J.I.M. y J.I.M.K., "A. / A.D.C." | Parcial: la exclusión es **solo por nombre normalizado** (`run-agent.ts:104-106`, `131-135`). A.D.C. se repitió en la época C |
| P2 | **Gancho o identidad de la empresa, no de la persona** (sitio corporativo, prensa, casilla genérica) | 13 personas (B.R., G.L., F.S. presidente, H.V., J.I.V., J.M.B., E.F., L.M., M.J.C., I.S., C.S., H.M., F.V.) | Sí: ninguna puerta exige que la evidencia nombre a la persona |
| P3 | **Afinidad inflada por palabra clave** ("automatización" industrial o "IA" de marketing o gobierno con goal 75–100) | 7 (I.J.C., D.D.G., J.I.M., M.J.C., H.M., J.D., S.M.Z.) | Sí: el goal es bimodal 75/100 y 75 ya es recomendable |
| P4 | **Canal que no es de la persona o de procedencia dudosa** (bot municipal, WHOIS, registro oficial, email compartido entre dos personas, email con otro nombre) | 6 (J.P., A.G., R.P., S.M.Z., J.D., J.I.M.) | Parcial: hoy se descarta el email de LinkedIn, pero **no hay chequeo de unicidad del canal entre personas ni de pertenencia del WhatsApp** |
| P5 | **Sin "por qué ahora"**: sin fechas y timing fijo en 50 | 64 de 69 sin fecha; 65 de 69 con timing 50 | Sí: el 15 % del puntaje es constante. Las señales fechadas nuevas (`57f8f8c`) se agregan **después** de decidir y no cambian nada |
| P6 | **Evidencia vieja o débil** (2022, "está haciendo un curso", perfil junior) | 3 (R.P., M.V.L., D.O.T.) | Sí: no hay puerta de recencia |
| P7 | **Conectores o divulgadores en lugar de pares** (ring 3 disfrazado de ring 1 o 2) | 4 (G.S., J.I.G., I.S., E.C.) | Sí: el modelo les pone 75–90 y nunca caen en el círculo 3 |
| P8 | **Buenos candidatos perdidos en pending_contact** por falta de borrador | 41 pendientes con goal ≥ 80; 17 con LinkedIn de identidad (una en la época C, G.F.P., con goal 100, quedó atrás de gente con goal 75) | Sí: ver el cambio 7 |
| P9 | **El canal gana a la afinidad en el ranking** | Estructural | Sí: `rank()` ordena primero por canal y después por círculo |
| P10 | Ciudad errada o casi-aciertos best_effort | 0 seleccionadas con ciudad errada (la puerta `local` funciona: 27 rechazos). best_effort: 0 | No es un problema hoy |

## 4. Puntaje y puertas: qué pesa demasiado, qué pesa poco y qué falta

**Pesos** (`opportunity-score.ts:7`): goal 30, mutual 25, evidence 20, timing 15 y feasibility 10.
- **timing (15 %) es un peso muerto**: vale 50 en el 94 % de los casos. Le suma 7,5 puntos fijos a todos y comprime la escala.
- **mutual (25 %) no discrimina**: el 60 % de las seleccionadas tiene 75. El modelo no tiene datos para estimar el valor para la otra parte. Pesa demasiado para lo poco que informa.
- **feasibility** mezcla el canal con la proporcionalidad del acercamiento. El canal ya se mide de forma determinista, así que cuenta dos veces.
- **Inflación**: goal 100 en el 40 % de todas las filas y el 52 % de las seleccionadas. La escala se usa como binaria (75 o 100). Con `reasoning: { effort: 'none' }` en la evaluación (`run-agent.ts:94`), el modelo devuelve el valor por defecto "75" en todo: **`[75,75,75,50,75]` da 71 y supera `MIN_BASE = 65`** (`opportunity-score.ts:15`). El umbral no filtra al candidato "promedio".
- **Ranking** (`opportunity-score.ts:143-146`): primero el tipo de canal (email o WhatsApp > LinkedIn > manual) y después el círculo. Un círculo 2 con `info@` le gana a un círculo 1 con LinkedIn. Eso contradice el propio prompt ("la afinidad temática va primero y el canal es solo desempate", `prompts.ts:10`).
- **El círculo 2 (goal 60–79) se recomienda de entrada** (`opportunity-score.ts:150`, `ring <= 2`). Como el modelo pone 75 a casi todo lo adyacente, el círculo 2 es la puerta de entrada de P2, P3 y P7.

**Puertas que faltan:**
1. **La persona tiene que estar nombrada en la evidencia de identidad y en el gancho**: hoy `identity` solo exige un source_id en el catálogo (`opportunity-score.ts:62`) y `professional_hook` solo exige que exista (`:68`).
2. **Pertenencia y unicidad del canal**: el mismo email o número en dos personas, un número de bot o institucional, un email cuyo nombre no coincide con la persona.
3. **Casilla genérica de empresa ≠ canal directo**: `hasDirect` (`contact-points.ts:86`) cuenta `info@empresa` como directo y eso lo manda al primer tipo de canal en el ranking.
4. **Recencia**: no hay ninguna puerta ni bonus por fecha.
5. **Exclusión por identidad** (`identity_key`, email, dominio propio), no solo por nombre.
6. **Fuentes no aptas para contacto** (WHOIS o estadísticas de dominios, boletines oficiales, Crunchbase): hoy solo bajan la confianza a "medium" (`contact-points.ts:98`).

## 5. Diez cambios concretos al motor (ordenados por impacto esperado en la calidad)

Tipos: **[D]** código determinista, **[P]** prompt, **[U]** puntaje o umbral.

1. **[D] Exclusión y dedupe por identidad, no por nombre.**
   - Dónde: `run-agent.ts:131-135` (traer también `identity_key`, `email`, `profile_url` y `contact_channels[].value`) y `run-agent.ts:104-106` (filtrar candidatos cuyo `identityKey`, dominio propio, email o número ya se haya visto). Además, en `merge()` (`run-agent.ts:143-151`), fusionar por `identity_key` además de por `normName`.
   - Riesgo: bajo. Puede fusionar dos personas distintas que comparten una casilla genérica: excluir las genéricas del dedupe.
   - Medir: % de filas seleccionadas que ya habían sido seleccionadas (hoy 38 %; meta 0 %).
2. **[D] Puerta "persona nombrada".**
   - Dónde: en `professionalGates` (`opportunity-score.ts:62` y `:68`), `identity` pasa solo si alguna evidencia `identity` o la fuente de perfil contiene el apellido normalizado (`normName`) del candidato. `professional_hook` pasa solo si su `claim` nombra a la persona o su fuente es el perfil o sitio propio. Si el gancho es solo de la organización, se rechaza o baja a reserva con el código `org_only_hook`.
   - Riesgo: medio. Puede rechazar a fundadores cuya web no los nombra; combinar con el cambio 7.
   - Medir: personas con gancho de empresa en una muestra juzgada (hoy 13 de 43).
3. **[D] Canal: pertenencia y unicidad.**
   - Dónde: en `decide` (`opportunity-score.ts:106`) y en `validatePoints` (`contact-points.ts`, rama de email y de WhatsApp). (a) Si el mismo email o número aparece en otro candidato de la corrida o del historial con otro nombre, se descarta en los dos y se registra en `why`. (b) Un email con parte local de persona (no genérica) que no comparte ningún token con el nombre ni con la organización baja a `low`. (c) `hasDirect` (`contact-points.ts:86`) deja de contar `GENERIC_MAILBOX` de un dominio que no es el propio de la persona. (d) Agregar a `THIRD_PARTY` los hosts de WHOIS o estadísticas de dominios y Crunchbase como "no apto para contacto".
   - Riesgo: baja la tasa de "canal directo" (referencia 91 %, piso 80 % según CLAUDE.md). Hay que medirlo junto con la calidad.
   - Medir: personas con canal ajeno (hoy 6 de 43) y % con canal directo de confianza alta.
4. **[U] Ranking: afinidad primero y el canal como desempate.**
   - Dónde: en `rank` (`opportunity-score.ts:143-146`), invertir el orden: primero `ringOf` y después `tierOf`. En `:150`, el círculo 2 solo pasa a `selected` si en la corrida no hay ningún círculo 1 válido; si no, queda en `reserve` con el código `adjacent`.
   - Riesgo: más recomendadas con LinkedIn en vez de email, y algunas corridas con 1 recomendada en lugar de 2.
   - Medir: % de seleccionadas con goal ≥ 80 (hoy 61 %) y el juicio 1/2/3 en el set dorado (cambio 10).
5. **[P+U] Evaluación con razonamiento y rúbrica de goal anclada.**
   - Dónde: `run-agent.ts:94`: `effort: 'none'` → `'low'`. La evaluación es el 3 % del costo, así que esto suma unos 0,005 USD por búsqueda. `prompts.ts:22-25`: exigir que `goal.reason` cite el id de la evidencia que lo justifica, más contraejemplos explícitos con nota 25–50: "automatización industrial (PLC/SCADA) sin IA", "agencia de marketing o diseño que habla de IA", "cargo genérico en gobierno", "estudiante o curso en progreso", "divulgador o organizador de comunidad (círculo 3)". Además, prohibir 100 si el gancho es de la organización.
   - Código: si `goal.value === 100` y el gancho no nombra a la persona (cambio 2), se recorta a 75.
   - Riesgo: un poco más de latencia (unos 2–4 s).
   - Medir: % de goal en {75, 100} (hoy 85 %) y casos P3 en el set dorado.
6. **[D] Bug: los borradores de LinkedIn pierden la pregunta final.**
   - Dónde: `style.ts:89-93`. Al exceder `CHAR_LIMIT` se quitan oraciones **del final**, y la última es justo la pregunta. Hay que quitar oraciones del medio y conservar siempre la última, o pedirle al modelo un párrafo final de CTA separado y no recortarlo nunca.
   - Riesgo: nulo.
   - Medir: % de borradores no-email que terminan en "?" (hoy en la época C, 1 de 5 en LinkedIn).
7. **[D+P] No perder candidatos de círculo 1 por falta de borrador.**
   - Dónde: en `opportunity-score.ts:112-117`, `passesAll` exige `body`, y el prompt (`prompts.ts:36`) le dice al modelo que no redacte sin canal. Una persona con perfil de LinkedIn como identidad termina en `pending_contact`. Hay que calcular `fromProfile` antes y, si es un perfil social, tratarlo como canal aunque no haya borrador: queda `selected` con "redactar con los datos guardados", algo que la UI ya ofrece desde `2859130`. En el prompt, "si la fuente de perfil es LinkedIn, ese es un canal válido: redactá para LinkedIn".
   - Riesgo: más recomendaciones solo por LinkedIn, que tienen menos respuesta que el email.
   - Medir: pendientes con goal ≥ 80 por corrida (hoy 41 de 56 en total) y juicio 1/2/3 de las nuevas seleccionadas.
8. **[U+D] Reemplazar el timing constante por recencia determinista.**
   - Dónde: `opportunity-score.ts:7`. Pasar timing a 5 y redistribuir hacia goal 35 y evidence 25 (mutual 25 → 20, feasibility 10).
   - Recencia en código: si alguna evidencia `professional_hook` o `business_signal`, incluidas las señales de `57f8f8c` que hoy se agregan después de decidir (`run-agent.ts:240-255`, `272`), tiene fecha dentro de los últimos 12 meses, +5 al base. Si la fecha más nueva es de hace más de 24 meses, el gancho no cuenta. Para eso, mover la recolección de señales antes de `bestEffort()` y `decide`/`rank`.
   - Prompt (`prompts.ts:11`, `:28`): "copiá la fecha de cada hecho si figura en la fuente".
   - Riesgo: casi todo sigue sin fecha y el bonus favorece a quien publica más.
   - Medir: % de seleccionadas con al menos una evidencia fechada (hoy 7 %) y casos P6.
9. **[U] Subir el umbral efectivo para cortar el "todo 75".**
   - Dónde: `opportunity-score.ts:15` y `:102`. `MIN_BASE` de 65 a 72, y `threshold_evidence` de 60 a 75 con el nuevo peso. O, más simple: rechazar con el código `flat_scores` si las cinco dimensiones son exactamente iguales al patrón por defecto (75 o 50) y goal < 80.
   - Riesgo: más corridas con 0 recomendadas (hoy 24 %). Compensar con los cambios 4 y 7, que recuperan candidatos de círculo 1.
   - Medir: % de corridas con 0 y el juicio 1/2/3.
10. **[D] Cerrar el ciclo de feedback y medir precisión.**
    - Dónde: `feedback_adjustment` es siempre 0 (`run-agent.ts:283`) y `feedback_reason` y `skipped` no se leen nunca. (a) Agregar a la exclusión permanente a quien tenga `feedback_reason` o `skipped`, en `run-agent.ts:131`. (b) Pasar al prompt de research un bloque `<not_relevant_examples>` con rol y organización (sin nombre) de las marcadas `not_relevant`, para que el modelo evite ese tipo de perfil. (c) Guardar este juicio de 43 personas como **set dorado** (`scripts/fixtures`) y agregar una métrica en Admin: % de "No era buena" y % de seleccionadas contactadas, por semana.
    - Riesgo: bajo.
    - Medir: tasa de `not_relevant` y `skipped`, y la precisión en el set dorado en cada cambio de prompt.

Orden sugerido de ejecución: 1, 6 y 3 (deterministas y baratos, sin costo de OpenAI); después 2, 4 y 7 (cambian qué se recomienda); y por último 5, 8 y 9 (puntaje), validados con el set dorado y con una corrida A/B aprobada por el dueño.

## 6. Veredicto

- Contactaría a **unas 14 de las 43 personas distintas (33 %)** sin dudar y a otras 8–9 con reparos. **La precisión útil estimada está entre 35 y 50 % por persona**, y baja a cerca del 25 % por fila, porque el 38 % de las filas repite a alguien ya recomendado.
- El motor casi no inventa: las 10 malas son de **persona equivocada o de canal ajeno** (bot municipal, email compartido entre dos personas, WHOIS) o de **coincidencia por palabra clave**. No son alucinaciones.
- Los tres patrones principales son: **repetición (26 filas)**, **gancho de empresa en lugar de la persona (13 personas)** y **afinidad inflada, con goal bimodal 75/100 y el "todo 75" que pasa el umbral**. A eso se suma que el "por qué ahora" no existe: el 94 % tiene timing 50 y el 93 % no tiene ninguna fecha.
- La época C (el código actual) parece mejor en el idioma, el anclaje del mensaje y la exclusión, pero con 10 seleccionadas en 5 corridas **no se puede concluir que la precisión haya subido**.
- Tampoco hay ninguna respuesta registrada (1 envío por Gmail y 6 contactos manuales), así que **falta la métrica de verdad: la tasa de respuesta**. Hasta tenerla, el set dorado de este informe es la mejor vara disponible.
