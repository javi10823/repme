# Auditoría adversarial del motor (Opus, 12/12/2026)

Alcance: solo lectura. Código en HEAD `66defe5`. Datos de `repme_runs`, `repme_opportunities` y `repme_usage_log` desde el 11/12 19:00 UTC: 23 corridas, 86 filas y 169 registros de uso. El análisis principal cubre **las mismas 14 corridas completadas** que usa el MOTOR-LOG (de `6dc649af` a `e2380cf5`: 63 filas y 21 seleccionadas). No hubo llamadas a OpenAI, Brave ni la web, y no se lanzó ninguna corrida. A los terceros se los nombra solo con iniciales.

Advertencia de muestra: hay 1 usuario, 1 misión y 1 ciudad. Son 21 seleccionadas y no hay ninguna respuesta registrada. Todo juicio de "precisión" que sigue es mío, sobre la evidencia guardada; no es un resultado observado.

---

## 1. Nota global: **4 / 10**

| # | Dimensión | Nota | En una línea |
|---|---|---|---|
| 1 | Precisión útil | **4** | Juzgadas por persona: 4 de 21 buenas (19 %), 11 dudosas y 6 malas. Solo 2 de 21 están en Rosario, y 7 de 21 a 145–205 km, para un café |
| 2 | Cobertura / recall | **3** | El 52 % de lo que devuelve la búsqueda paga ya estaba visto. Hay un techo de diseño de 6 candidatos y 2 seleccionadas por corrida |
| 3 | Canal de contacto | **3** | 8 de 21 tienen email o WhatsApp (38 %) y 4 de 21 lo tienen con confianza alta (19 %). El lector de páginas no leyó a nadie en 11 de 14 corridas |
| 4 | Evidencia y riesgo de invención | **4** | Las URLs son reales (del catálogo), pero las puertas no verifican lo que dicen. Hay un vínculo local con una universidad de **Colombia**, una organización pasada como persona y fechas puestas el mismo día de la corrida |
| 5 | Costo y eficiencia | **4** | 0,246 USD por búsqueda, **0,86 USD por recomendada con email o WhatsApp de confianza alta** y la mitad del research gastado en repetidos |
| 6 | Fiabilidad y robustez | **6** | Hay idempotencia, SSRF sólido y degradación controlada. Pero las pasadas fallan en silencio, no se controla la salida `incomplete` del research y un comentario de plazo está desactualizado |
| 7 | Medición y capacidad de mejora | **3** | Decisiones con n=1, definiciones de métrica que cambian, sin set dorado y 87 commits en 2 días. La referencia del 91 % se reinterpretó mal |
| 8 | Seguridad, privacidad y cumplimiento | **6** | SSRF, robots y secretos están bien. LinkedIn es de hecho la fuente principal de evidencia, en tensión con CLAUDE.md. Los términos de Brave no están verificados |
| 9 | Diseño y deuda técnica | **5** | Las funciones puras están bien probadas, pero el orquestador es una función de 330 líneas con 12 parámetros posicionales, dos motores, tres modos y reglas cruzadas |

---

## 2. LO BUENO (verificado)

1. **Las URLs de la evidencia son reales.** El catálogo sale de las fuentes que devuelve la herramienta `web_search`, no del texto libre (`run-agent.ts:52-65`), y la puerta `source_ids` exige que cada id exista (`opportunity-score.ts:68-69,80`). No encontré ninguna URL inventada.
2. **La validación de contacto es estricta y determinista** (`contact-points.ts:220-284`). Exige un email literal en el research y rechaza emails tomados de LinkedIn, ofuscados, no-reply, desechables o de ejemplo. Los números tienen que estar en formato internacional y publicados, y los perfiles se validan por ruta exacta. El lector de páginas no usa LLM (`page-reader.ts`), así que el contacto que observa no lo puede alucinar un modelo.
3. **El SSRF está bien resuelto.** `safe-fetch.ts` resuelve el DNS por su cuenta, rechaza todos los rangos privados (incluidos metadatos, CGNAT y 6to4), fija la IP (sin rebinding), revalida cada redirección y respeta robots. Los fetchers de descubrimiento solo aceptan una lista fija de hosts (`discovery/fetch.ts:12`), y el token de GitHub solo va a `api.github.com`.
4. **Idempotencia de la corrida.** Usa `request_key` y una restricción única con `RUN_ACTIVE` (`api/run/route.ts:28-46`), y devuelve el crédito si la corrida falla.
5. **La repetición histórica se corrigió.** En la ventana auditada no hay ninguna persona repetida entre corridas (comparé nombres normalizados en las 86 filas), cuando el informe de calidad medía un 38 % de filas repetidas. Las corridas con 0 recomendadas bajaron a 1 de 14 (7 %), contra el 24 % anterior (ver la salvedad de §4.5).
6. **El costo se instrumenta por pasada y por etiqueta** (`repme_usage_log`). Gracias a eso esta auditoría pudo desglosar el costo con precisión.
7. **Hay disciplina de no inventar en los prompts**, con exclusiones aplicadas en código (`run-agent.ts:121-124`). Las fuentes de descubrimiento no gastan cuando fallan (Overpass cayó 5 veces sin romper ninguna corrida).

---

## 3. LO MALO (ordenado por impacto)

### M1. Las puertas verifican la forma, no el contenido: el filtro "determinista" acepta lo que el evaluador afirma. Severidad: CRÍTICA
- `local` con la ciudad principal: pasa si `city_supported` (lo pone el modelo) y existe *alguna* evidencia `location` con una fuente del catálogo (`opportunity-score.ts:75`). **No se revisa que el claim ni la página nombren la ciudad.** Además, `placeOf` devuelve `city` cuando el modelo deja `place` en null (`:45`), que es el camino más permisivo.
  - Caso real: **A. D.** (corrida `26eedc36`, seleccionado con email) pasó `local` con una evidencia de `urosario.edu.co`, que es la Universidad del Rosario de **Bogotá**. El claim dice "La página lo nombra junto a Rosario". Las 13 puertas en verde.
- `identity`: alcanza con que exista una evidencia `identity` con fuente (`:73`). No exige que nombre a la persona ni que sea una persona.
  - Caso real: **A.F.T.H.** (`eb7d40d1`, seleccionado) es un *hub educativo*: nombre de persona igual al de la organización y evidencia de "Su sitio presenta al hub…". **E. R.** y **V. P.** (seleccionados) tienen como identidad "aparece en una publicación de LinkedIn", sin rol.
- `professional_hook`: alcanza con que exista (`:71,79`). En 6 de 21 seleccionadas el gancho describe a la **organización**, no a la persona (A.F.T.H., O.M.G., L.M., M.Z., A.D., G.G.). Solo 2 de 21 ganchos mencionan el apellido.
- **Fechas inventadas:** 15 de 54 evidencias fechadas (28 %) llevan **la misma fecha del día de la corrida**. El modelo completa "hoy". Eso infla la métrica "% con evidencia fechada" y vuelve inútil cualquier puerta de recencia basada en el campo `date`.
- El evaluador corre con `reasoning: 'none'` (`run-agent.ts:111`) y responde con valores por defecto: **14 de 21 seleccionadas tienen exactamente `[75,75,75,50,75]` (71 puntos) o `[75,75,75,50,50]` (69)**, y las dos superan `MIN_BASE = 65` (`opportunity-score.ts:15`). `timing` vale 50 en 60 de 63 filas (15 % del puntaje constante). `goal` toma solo 4 valores: 25, 50, 75 y 100.

### M2. Agotamiento del pool más escalamiento geográfico: el motor recomienda tomar un café a 205 km. Severidad: CRÍTICA
- Lugar de las 21 seleccionadas: Funes 4 (15 km), **Rafaela 4 (205 km)**, San Lorenzo 3 (25 km), **Santa Fe 3 (145 km)**, San Nicolás 3 (60 km), Villa Constitución 1 (45 km), Las Parejas 1 (85 km) y **Rosario 2**. **7 de 21 (33 %) están a ≥145 km.**
- `startStep` dejó la misión fija en E2 (provincia) desde `f25bf9cf` (`geo` = step 2 en 9 de las últimas 12 corridas). Para el MOTOR-LOG esas personas son "viables", pero para la misión "conocer y proponer un café en Rosario" no lo son. La métrica de viables subió a costa de la pertinencia.

### M3. La mitad del research pago es para gente ya vista. Severidad: ALTA (costo y cobertura)
- En 46 pasadas web de las 14 corridas, el modelo devolvió 117 personas: **61 (52 %) se descartaron por ya vistas** (`funnel.dropped_name`/`dropped_identity` en `strategy_snapshot.timings`). En 4 de 14 corridas, `ring2` devolvió 3 de 3 repetidos.
- El filtro corre **después** de pagar el research y también la evaluación (`run-agent.ts:124`, después de `callAI` de evaluación en `:110`). La lista de exclusión va dentro del prompt (`:85`, hasta 140 nombres) y el modelo la ignora.
- Techo de diseño: 3 candidatos por pasada (`ai.ts:11`, `run-agent.ts:106`), 2 pasadas en la ola 1, como máximo 2 seleccionadas (`run-agent.ts:168`) y 6 filas guardadas (`:397`). La meta de "≥ 5 viables" exige una conversión de casi el 100 % del techo.

### M4. El lector de páginas, única fuente determinista de email, no lee a casi nadie. Severidad: ALTA (canal)
- `timings.page_reader.people = 0` en **11 de 14 corridas**. Solo leyó a 1 persona en 3 corridas.
- Causa verificada en el código: `pickUrls` (`page-reader.ts:79-80`) descarta (`s = -1`) toda URL que no sea el sitio propio (dominio con el nombre de la persona), una ruta de "contacto/equipo/nosotros" o el perfil de identidad. Con identidad en LinkedIn (13 de 21 seleccionadas) y el sitio de la organización como página de inicio `/`, **no queda nada que leer**. LinkedIn nunca se lee (`NEVER`, `:23`).
- **Contradicción entre prompt y código:** el research pide "listá la URL exacta de su sitio personal **o de su organización**… esa página se lee aparte" (`prompts.ts:10`), pero el lector descarta justamente la página de inicio de la organización.
- Consecuencia: 10 de 21 seleccionadas se recomiendan por LinkedIn y 2 por "perfil". Además, como `pagesOk` queda en falso, se dispara la ola 2 de enriquecimiento (`run-plan.ts:68`), que cuesta unos 0,05 USD.

### M5. El ranking contradice el orden de canales decidido. Severidad: MEDIA
- `tierOf` (`opportunity-score.ts:154`) pone en el nivel 0 a cualquier email, **sea cual sea su confianza**, mientras que `channelRank` (`contact-points.ts:44`) baja el email "medium" (info@, hola@) por debajo de LinkedIn. Un `info@` de empresa le gana así a un par de LinkedIn de anillo 1.
- `rank` sigue ordenando **primero por canal y después por afinidad** (`:159-160`). Es el P9 del informe de calidad, todavía abierto, y contradice `prompts.ts:10` ("la afinidad temática va primero").

### M6. Degradación silenciosa y salidas truncadas. Severidad: MEDIA
- Las pasadas que fallan en las olas 2, semillas y escalamiento se descartan sin registro (`run-agent.ts:317,335,347,358`: `if fulfilled`). La corrida queda `completed`, sin aviso de que perdió una pasada que ya se pagó.
- No se revisa `research.status === 'incomplete'` (`:88-100`; P5 de PLAN-COSTOS sigue pendiente) y una investigación truncada se evalúa igual.
- `api/run/route.ts:31` dice "engine's own deadline (170s)", pero `AI.runDeadlineMs` es de 90 s (`ai.ts:9`).
- `source_mode = 'provided'` aparece en filas de corridas donde el usuario no aportó perfiles. Viene de la pasada `ring1+enrich` (`run-agent.ts:357-358`, `viaProvided = true`) y contamina cualquier métrica por origen.
- Las filas recortadas a 6 (`:397`) no se guardan, así que esas personas tampoco entran en la exclusión de 7 días y se vuelven a pagar.

### M7. Medición insuficiente para la regla "un cambio, número antes y después". Severidad: ALTA (meta-causa)
- No existe el set dorado: no hay nada en `scripts/fixtures` y no se hizo el cambio 10 de CALIDAD.
- Casi todas las decisiones del MOTOR-LOG se tomaron con n=1 corrida (ver §5).
- Hubo 87 commits desde el 10/12, así que casi ninguna corrida se hizo con el mismo código que la anterior.
- Los precios de `repme_pricing` siguen con `confirmed=false`, así que todo el costo es estimado.

### M8. LinkedIn es la columna vertebral de la evidencia. Severidad: MEDIA-ALTA (cumplimiento y techo de calidad)
- 13 de 21 seleccionadas tienen LinkedIn como fuente de identidad, 11 de 21 tienen **toda** su evidencia en LinkedIn y 18 de 21 tienen toda la evidencia en un solo dominio. El prompt pide perfiles de LinkedIn de forma explícita (`prompts.ts:9`).
- CLAUDE.md dice "no usar LinkedIn ni redes". Si la regla se refiere a no scrapear ni comprar datos, se cumple de forma técnica, porque el acceso es indirecto, por el índice de OpenAI. Pero la calidad depende de fragmentos de LinkedIn: no traen email (está prohibido tomarlo), no traen fecha y el lector no los puede leer. Hay que decidirlo de forma explícita.

---

## 4. ROOT CAUSE (jerarquizada)

**RC1 (estructural, impacto estimado de −2,5 puntos). El descubrimiento es una búsqueda web genérica con LLM sobre un pool visible chico y finito, sin memoria de lo ya pagado.**
OpenAI `web_search` devuelve siempre el "top" indexado para "agentes de IA + Rosario", y ese top es de unas pocas decenas de personas, casi todas con LinkedIn. Como la exclusión es permanente, cada corrida paga para volver a encontrar a los mismos (52 % repetidos), y el sistema "resuelve" el agotamiento ampliando la zona hasta 205 km. Las fuentes nuevas (GitHub, OpenAlex, noticias, Overpass y Brave) suman volumen de nombres, pero no evidencia de la persona ni canal: en ~9 corridas en `on` dieron **1** seleccionada (G. M.), y es dudosa (ingeniero de plataforma, sin relación directa con agentes). **No es un problema de volumen: es que el producto pide N personas nuevas por semana de un universo que, para esta misión y ciudad, ya se agotó.**

**RC2 (estructural, −2). La verificación es "determinista" solo en la forma: las puertas leen campos que escribe el evaluador (`city_supported`, `kind`, `date`, `eligible` y las dimensiones), y no el contenido de las páginas.**
La precisión queda limitada por un evaluador sin razonamiento que devuelve valores por defecto. Lo prueban el caso de Colombia, la organización tomada por persona, el 28 % de fechas inventadas y que 14 de 21 seleccionadas tengan puntajes por defecto.

**RC3 (estructural, −1). La obtención de contacto depende de un lector que no puede leer el tipo de evidencia dominante.**
Con LinkedIn como identidad y las páginas de inicio de organización descartadas, el lector no lee nada y el % de email/WhatsApp cae. Esto es en parte **contingente** (es un umbral de `pickUrls` y se arregla gratis) y en parte estructural (LinkedIn no publica emails).

**RC4 (de proceso, −0,5, y es lo que impide converger). No hay forma barata y repetible de medir un cambio.**
Sin set dorado y sin reproducir `decide` y `rank` sobre filas guardadas, cada idea se prueba con una corrida paga de n=1, sobre un pool que se agota justamente porque se corre. El ruido entre corridas (1 a 6 candidatos y 0,16 a 0,31 USD) es mayor que el efecto de casi todos los cambios registrados.

Causas contingentes (menos de 0,5 cada una): Overpass caído, `timing` como peso muerto, `research incomplete` sin controlar, `tierOf` sin tener en cuenta la confianza y el rótulo `provided` equivocado.

---

## 5. Afirmaciones (del MOTOR-LOG o del encargo) que NO resisten la verificación

1. **"La referencia de 91 % se midió en 3 ciudades con otra misión"** (MOTOR-LOG, 12/12, investigación de canales). **Falso.** PLAN-COSTOS §1 (línea 23) la midió sobre "67 personas seleccionadas en 52 corridas", y CALIDAD §0 aclara que eran **todas del dueño, con esta misma misión en Rosario**. Las 3 ciudades son la validación de costos (0,155 USD), que es otra cosa. La caída de 88–91 % a 38 % es en la misma misión, y se explica por tres cosas: (a) cambió la definición de "seleccionada": antes hacía falta un canal directo y hoy entran personas con solo LinkedIn; (b) en el 91 %, unos 30 de 55 emails eran casillas genéricas y la confianza nula se contaba como alta; (c) el escalamiento llevó la búsqueda a pueblos con poca presencia web.
2. **"El cuello de botella no es el tope de 3 por pasada sino el agotamiento del pool"** (A/B del 11/12). **A medias.** Con pool fresco, Córdoba dio 6/6 y Mendoza 6/5, y **6 es exactamente el techo** (3 × 2 pasadas). En pool fresco el tope sí limita; en pool agotado limita el pool. Además hubo n=1 por brazo y en ciudades distintas.
3. **"Primera persona de GitHub recomendada con canal… 1 persona de GitHub útil"** (quinta corrida). G. M. tiene un email de confianza **media** (el canal recomendado es LinkedIn) y un perfil de plataforma e infraestructura, con repositorios de visión y SaaS para electricistas. "Útil" para una misión de agentes de IA no queda demostrado.
4. **"Ahorro confirmado ≈0,014 USD por pasada"** con los topes de ring2 y ring3 en 2. El dato de llamadas web lo apoya: ring2 registró 3 en lugar de 4 en las 3 corridas posteriores. Pero el ahorro en USD sale de **una** corrida, y su "calidad sin evidencia de pérdida" también. Es razonable, pero no está confirmado.
5. **"Desempate por sitio propio: más probabilidad de email"** (último cambio). Por construcción, el efecto esperado es casi nulo. El lector corre *antes* del `rank` final: si leyó el sitio y no encontró email, preferir a esa persona "porque podría tener email" no suma nada. Y si no lo leyó, es por el defecto M4, no por el orden. Medir esto en "~5 corridas" no va a separar la señal del ruido.
6. **"La mayoría son perfiles solo de LinkedIn, sin sitio propio en la evidencia, así que el lector no tiene dónde buscar"** (investigación de canales). Es incompleto. Varias personas tenían `website` o `contact_form` validados (p. ej. S. A. y O. M. G. en `f25bf9cf`) y el lector leyó a 0 igual: `pickUrls` descarta las páginas de inicio de organización. No es solo falta de sitio, es una regla del lector.
7. **"Costo medio 0,235 USD"**: sobre las mismas 14 corridas recalculo **0,246** (mín. 0,161 y máx. 0,313). La diferencia es chica (incluye `e2380cf5`), pero la cifra que hay que usar es 0,25. La métrica que importa, **costo por recomendada con email o WhatsApp de confianza alta, es de 0,86 USD**, y no figura en ningún registro.
8. **"% con evidencia fechada" como métrica de mejora** (CLAUDE.md, CALIDAD). Está mal definida mientras el campo `date` lo complete el modelo: el 28 % de las fechas es el día de la corrida.
9. **"Viables por corrida" (meta ≥ 5)**: cuenta `reserve` y `pending_contact`, y personas a 205 km. Una corrida con 4 "viables" en Rafaela no vale más que una con 1 en Rosario. La métrica premia el escalamiento que daña la precisión.
10. **"Razonamiento `none` revertido: mecanismo claro"**: esta sí **resiste**. ring1 hizo 5 llamadas web en 25 de 26 pasadas y solo hizo 2 en la corrida con `none`. Es n=1, pero sobre una variable muy estable. Bien decidido.
11. Encargo: **"hoy ~1-3 seleccionadas"**. Hoy 3 es imposible: el máximo es 2 por diseño (`run-agent.ts:168`, `opportunity-score.ts:164`).

---

## 6. Top 5 acciones de mayor impacto

| # | Acción | Costo | Cómo medir antes y después |
|---|---|---|---|
| 1 | **Arnés de reproducción offline más set dorado.** Congelar las 21 seleccionadas y las 42 no seleccionadas de estas 14 corridas, más las 43 personas de CALIDAD, con el juicio 1/2/3. Un script vuelve a correr `decide`/`rank` (y el lector con fetch real, gratis) sobre `evidence` y `contact_channels` guardados. Todo cambio de puertas, ranking o lector se mide ahí antes de cualquier corrida paga | 0 USD, ~½ día | Precisión 3/2/1 sobre el set, % de email/WhatsApp alto y cantidad de seleccionadas que cambian de decisión. Es la condición para todo lo demás |
| 2 | **Puertas semánticas en código.** (a) `local`/ciudad: el claim o el host tienen que nombrar la ciudad y no pueden ser de otro país (TLD `.co`, `.mx`, etc., salvo que la página nombre "Argentina"); `place = null` no puede ser el atajo a `city`. (b) `identity`: el claim, el slug del perfil o la página tienen que contener el apellido, y `full_name ≠ organization`. (c) El gancho tiene que nombrar a la persona o salir de su perfil o sitio propio. (d) Descartar `date` igual al día de la corrida salvo que venga de metadatos de la página | 0 USD | Con el arnés: hoy pasan A. D., A.F.T.H., E. R. y V. P.; tienen que caer. Meta: 0 malas (1) en el set, sin perder buenas (3) |
| 3 | **El lector tiene que leer las páginas de inicio de organización** (en modo "no propio": persona nombrada y confianza tope media) y seguir sus enlaces de contacto/equipo. Se corrige así la contradicción con `prompts.ts:10` | 0 USD; ~1–2 s más de lector | Arnés con fetch real sobre las filas guardadas: `page_reader.people` (hoy 0 en 11/14) y % de email/WhatsApp (38 % / 19 % alto). Después, 3 corridas reales con permiso |
| 4 | **Honestidad geográfica y del pool.** Para misiones de "café o encuentro", tope de 60 km (E1); nunca E2. Cuando `sat ≥ 0,8` dos veces, la corrida no gasta en ring2/ring3: muestra "agotaste Rosario para esta misión" y propone ampliar el tema o la modalidad (virtual), a decisión de la persona usuaria. Ahorra dinero en vez de gastarlo | Negativo (ahorra ~0,05–0,10 por corrida agotada) | % de seleccionadas a ≤ 60 km (hoy 14/21), % de repetidos devueltos (hoy 52 %) y costo por recomendada con canal alto (hoy 0,86) |
| 5 | **Calibrar evaluador y ranking.** Evaluación con `reasoning: 'low'` (+~0,005 USD); rechazar `flat_scores` (dimensiones exactamente por defecto con goal < 100); `timing` de 15 a 5; `rank` por anillo y después canal; `tierOf` con confianza (email medium < LinkedIn), igual que `channelRank` | ~+0,005 USD por corrida | Arnés: % de seleccionadas con dimensiones por defecto (hoy 14/21) y precisión en el set. Comparar en vivo solo con n ≥ 5 por brazo |

### Qué NO hacer
- **No sumar fuentes de volumen** (Exa/T6, más consultas de Brave) mientras el límite sea la evidencia de la persona y la verificación. Brave ya trae 8 pistas por corrida, y 0 viables en 4 corridas.
- **No bajar puertas ni umbrales para subir "viables"**, y no contar como viable a nadie fuera del radio razonable de la misión.
- **No recortar más búsquedas web** para llegar a 0,15: el costo real es el repetido (52 %), no la búsqueda útil.
- **No decidir con una corrida paga** (n=1) un cambio de ranking o de puertas: se mide en el arnés.
- **No scrapear LinkedIn ni comprar bases** para tapar el bajo % de canal. Hay que decidir y documentar de forma explícita cuánto puede depender el motor de evidencia de LinkedIn vía índice.

---

## 7. Lo que no pude verificar
- La facturación real de OpenAI: si las llamadas "+1" sobre el tope se cobran, y los precios con `confirmed=false`. Requiere el panel de uso del dueño.
- Si el plan "Search" de Brave permite este uso: resultados que alimentan un flujo con IA, aunque no se guarden. Requiere leer los términos vigentes y la revisión del abogado.
- La tasa de respuesta real: no hay respuestas registradas. Mi juicio 1/2/3 sobre 21 personas es un proxy con incertidumbre propia: otro evaluador podría mover ±3 personas entre "buena" y "dudosa".
- Si la página de `urosario.edu.co` nombra de verdad a A. D.: no abrí páginas de terceros. El defecto es que la puerta no lo verificó.
