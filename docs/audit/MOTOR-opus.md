# Motor de búsqueda: por qué salen pocos candidatos y cómo llegar a 5 o más por menos de 0,15 USD (revisión independiente, 11/12/2026)

Alcance: lectura del código en HEAD `b6759c5` y consultas de solo lectura a Supabase (`repme_runs`, `repme_usage_log`, `repme_opportunities`, `repme_profiles`, `repme_pricing`). No hubo llamadas a OpenAI. Se hicieron 5 consultas de conteo a la API pública de GitHub y 2 a GDELT (sin datos del usuario, solo "Rosario" y palabras clave). A los terceros se los nombra solo con iniciales.

**Corrida analizada:** `172da2c8` (11/12, 19:57 UTC). Arrancó 2 minutos antes del commit `b6759c5`, así que corrió con la regla de `57f8f8c` (ola 2 si hay menos de 5 viables). Resultado: 3 filas (R.M. seleccionada con email, T.G. seleccionada con email y L.G.G. rechazada con base 61 y goal 50). Costo: **0,2370 USD**.

---

## 1. Diagnóstico: por qué quedaron solo 3 (causas ordenadas por peso)

### Causa 1 (la principal): el embudo tiene un techo de 3 personas por pasada, aunque cada pasada trae más de 100 fuentes

- **El techo está escrito en 4 lugares:**
  - `prompts.ts:4`: "Buscá hasta TRES personas".
  - `run-agent.ts:90`: "Máximo 3 candidatos" en la evaluación.
  - `ai.ts:11`: `maxResearchCandidates: 3`.
  - `run-agent.ts:106`: `.slice(0, AI.maxResearchCandidates)`.
- **Con 3 pasadas, el máximo teórico es 9 personas y la ola 1 tiene un máximo de 6.** Todo lo que se pierde después (repetidos, exclusiones, duplicados entre círculos) sale de esos 9 lugares.
- **La web no está agotada; el embudo es angosto.**
  - En la corrida `172da2c8` el catálogo tuvo **134 fuentes**, y 48 eran perfiles de LinkedIn.
  - Si se suman las 56 corridas, las búsquedas web que ya se pagaron trajeron **2.770 URLs distintas** y **362 perfiles `linkedin.com/in/` distintos**. Solo **53** de esos perfiles se evaluaron alguna vez (comparando el slug con `identity_key`).
  - El modelo lee unos 20.000 tokens de resultados por pasada y escribe 3 personas en unos 2.300 caracteres (`research_excerpt` de ring1: 2.358 caracteres).
  - No puedo medir cuántos de esos ~309 perfiles sin evaluar son relevantes y de Rosario: los títulos de las fuentes son casi siempre el nombre del host (352 de 377), así que no tengo el titular.
- **GitHub muestra lo mismo con datos gratis**, aunque incluye otros "Rosario" del mundo:
  - `location:rosario` en el campo `bio`: 70 personas con "AI", 29 con "automation" y 9 con "LLM".
  - Para comparar: el dueño vio 92 nombres distintos en 56 búsquedas.

### Causa 2: la exclusión se aplica después de pagar la evaluación, y el modelo la ignora

- La lista de exclusión viaja como texto en el input del research (`run-agent.ts:70`) y se hace cumplir en código **recién después** de la evaluación (`run-agent.ts:104-106`).
- Cada persona repetida que devuelve el modelo ocupa uno de los 3 lugares y además se paga su evaluación (alrededor de 800 tokens de salida).
- **Ejemplo en `172da2c8`:** la investigación de ring1 nombra **primero a A.C.**. Estaba en la lista de exclusión (22 filas previas y en `prior`), así que se descartó después de evaluarlo. Ring1 perdió 1 de sus 3 lugares de entrada.
- **Caso extremo: `5d30587d`** (19:04). Hizo 3 pasadas de research y 3 evaluaciones, costó **0,3007 USD** y guardó **0 filas**: todo lo que devolvió el modelo quedó filtrado.

### Causa 3: el buscador repite lo mejor posicionado (la "fuente fácil" se agota)

- Los nombres nuevos por corrida vienen cayendo. En las últimas 6 corridas fueron **0, 2, 0, 0, 1 y 2**, frente a 2 a 5 en la mañana del 11/12.
- El buscador devuelve las mismas páginas mejor posicionadas para "agentes de IA y automatización en Rosario": el sitio de A.C. aparece en el catálogo de esta corrida con 2 URLs.
- **No es que se acabe la población, se acaba lo bien posicionado.** Cada corrida repite consultas muy parecidas, porque no se guardan las consultas ya hechas y nada hace rotar el ángulo de búsqueda.

### Causa 4: ring1 y ring2 corren en paralelo sin saber del otro, y ring3 casi nunca suma

- Las dos pasadas de la ola 1 (`run-agent.ts:218-221`) reciben la misma exclusión y nada más. Si las dos encuentran a la misma persona, `merge()` la colapsa por nombre (`run-agent.ts:145-153`) y se pierde un lugar.
- Ring3 busca conectores de comunidad (`prompts.ts:61-65`). Por diseño, esas personas **nunca se recomiendan** (`opportunity-score.ts:150-152`, porque solo los círculos 1 y 2 pasan a `selected`). Sumar viables con ring3 llena la cola de reserva, no de gente recomendable.
- **Lo que no puedo medir:** cuántos candidatos devolvió cada pasada antes de los filtros. Solo se guarda la investigación de la primera pasada que terminó bien (`run-agent.ts:224`, `excerpt = ok[0]`) y las filas no registran qué pasada las produjo. Con 3 pasadas, 9 lugares, 3 filas y A.C. descartado, se perdieron al menos 5 lugares entre exclusiones, duplicados entre pasadas y pasadas que devolvieron menos de 3. No puedo separar cuánto pesa cada cosa.

### Causa 5: la exclusión por nombre deja pasar repetidos, y cada arreglo achica todavía más el resultado

- `prior` toma los últimos 40 `selected`/`reserve`, los recorta a 30 y suma 20 recientes, con un tope de 45 (`run-agent.ts:133-137`). En el momento de esta corrida, eso cubría **28 de las 47 personas** ya mostradas.
- R.M. ya había sido seleccionado 7 horas antes y no estaba en la lista, así que se volvió a seleccionar. **De las 2 "nuevas" de esta corrida, una es una repetición.**
- `b6759c5` agregó un filtro por `identity_key` de URL (hasta 300 filas). Mejora la calidad, pero también se aplica después de evaluar, así que **con el techo de 3 deja todavía menos filas**. Endurecer la deduplicación sin ensanchar el embudo achica el resultado.

### Causa 6 (menor en esta corrida): umbrales y puertas

- En `172da2c8` hubo un solo rechazo: L.G.G., con base 61 y goal 50, que es círculo 3.
- En todo el historial de rechazos con código: local 16, umbral de base 7 e identidad 4.
- Las puertas no son la causa del volumen. **No hay que bajarlas** (ver la sección 6).

### Otros puntos menores

- **Prompt:** "Si hay menos, devolvé menos" junto con "no te alejes del tema" (`prompts.ts:7`, `:12`) está bien para la precisión, pero con el techo de 3 deja el embudo sin margen.
- **`MIN_CANDIDATES = 5` (`run-agent.ts:27`) es código muerto** desde `b6759c5`.
- **`slice(0, 6)` (`run-agent.ts:267`)** no influyó aquí, pero con un embudo más ancho cortaría: hoy deja 5 viables y 1 rechazada como máximo.
- **Señales:** en esta corrida se usaron 8.014 ms de un presupuesto de 6.000, con 0 resultados. Al probar, GDELT respondió **"limit requests to one every 5 seconds"** con texto, no JSON. `signals.ts:113` lanza una consulta a GDELT por persona, una detrás de otra en pocos segundos, así que lo más probable es que casi todas vuelvan `null`. Es una hipótesis: no lo medí en producción.

---

## 2. Por qué costó 0,237 USD y dónde se puede ahorrar

| Pasada | web_search | Entrada (cacheada) | Salida (razonamiento) | USD |
|---|---|---|---|---|
| research ring1 | 5 | 22.785 (2.432) | 1.696 (1.140) | 0,0731 |
| research ring2 | 4 | 19.230 (0) | 1.490 (1.192) | 0,0611 |
| research ring3 (ola 2) | 4 | 19.172 (4.992) | 1.714 (1.111) | 0,0587 |
| evaluación ×3 | 0 | 15.559 | 7.204 | 0,0441 |
| **Total** | **13** | | | **0,2370** |

**Por concepto:**

| Concepto | USD | Parte del total |
|---|---|---|
| web_search (13 × 0,01) | 0,130 | **55 %** |
| Entrada del research | 0,040 | 17 % |
| Salida de las evaluaciones | 0,032 | 14 % |
| Salida del research | 0,022 | 9 % |
| Entrada de las evaluaciones | 0,012 | 5 % |

- **La ola 2 (ring3) costó 0,074 USD (31 %).** Sin ella, la corrida habría costado 0,163.
- **El "0,155 de media" se midió con una cuenta nueva** en 3 ciudades, donde no había exclusiones y la ola 2 no se disparaba. En el Rosario del dueño, las últimas corridas instrumentadas costaron 0,200; 0,301; 0,199; 0,300 y 0,237. **El costo sube a medida que se agota el pool**, porque la regla de "menos de 5 viables" disparaba la ola 2 casi siempre.
- **Costo por persona nueva en esta corrida: 0,118 USD.** En `5d30587d` fue infinito (0 filas).
- **web_search siempre registra una llamada más que `max_tool_calls`:** 5 con tope 4 y 4 con tope 3, también en corridas anteriores (6 con tope 5). Hay que confirmar con OpenAI si esa llamada extra se factura (es la etapa 0 de `PLAN-COSTOS.md`).

**Dónde ahorrar sin perder calidad:**
1. **Reutilizar la investigación entre pasadas y entre corridas.** Es la palanca más grande.
   - Hoy se pagan unos 20.000 tokens de resultados por pasada y se descarta todo salvo 3 nombres.
   - Que el research devuelva **todas** las personas que vio (con nombre, organización y URL de perfil) y guardarlas en un registro de pistas por usuario, la tabla `repme_leads` (cambio 5). La corrida siguiente evalúa primero esas pistas, sin web_search.
   - No es una caché entre usuarios, así que el reparo de privacidad de `PLAN-COSTOS.md:77` no aplica.
2. **Una sola pasada ancha en lugar de ring1 y ring2 en paralelo**: 5 o 6 llamadas web y hasta 8 personas, en lugar de 9 llamadas en dos pasadas con dos razonamientos y dos lecturas de resultados que se superponen.
   - Estimado: 0,085 en lugar de 0,134 de research.
   - No está medido: depende de cuánto contenido traigan 6 llamadas en una sola pasada.
3. **Sacar a ring3 de la ruta normal.** Ring3 aporta conectores que no se pueden recomendar. Ahorra 0,074 cada vez que se dispararía.
4. **Evaluación en dos tiempos:**
   - Primero una *triage* (dimensiones, evidencia y canales, sin `strategy` largo ni borrador) para todos.
   - Después, el borrador solo para las 2 seleccionadas.
   - Hoy se escriben estrategia y borrador para hasta 9 personas y se usan 2. Unos 800 tokens de salida por candidato, contra unos 350 en la triage (estimado).
5. **No pagar la evaluación de repetidos:** filtrar antes de evaluar (cambio 2).
6. **No tocar el razonamiento del research.** El effort `low` cuesta unos 0,005 por pasada, y `minimal` no es confiable con `web_search`.
   - La caché de prompts tampoco mueve la aguja: el prefijo estable es de 1.000 a 2.000 tokens (`PLAN-COSTOS.md:25`).
   - `search_context_size: 'low'` ya está aplicado en la ola 1 (`run-plan.ts:22-24`).

---

## 3. Diseño: descubrimiento con fuentes gratuitas antes de gastar en web_search

**Idea:** separar **descubrir** (encontrar nombres con una URL) de **verificar** (las mismas puertas de siempre). El descubrimiento gratuito llena una cola de pistas. web_search pasa a ser el último recurso para completar, no el primero.

### 3.1 Flujo nuevo de una búsqueda

```
t=0  ┌─ A. Pistas propias (repme_leads del usuario, sin evaluar, < 30 días) ─────────┐
     ├─ B. Descubrimiento gratuito en paralelo (src/lib/discovery.ts, nuevo) ───────┤
     │     GitHub · OSM/Overpass + lector de páginas · GDELT · directorios curados  │
     └─ C. Una pasada de research ancha (web_search, hasta 8 personas, JSON) ───────┘
        ↓ (todo en paralelo; C se puede omitir si A+B ya dan 8 pistas nuevas con canal)
     Dedupe y exclusión DETERMINISTA contra el historial completo (nombre, identity_key, email, dominio propio)
        ↓
     Lector de páginas (gratis) sobre las pistas que no tienen canal
        ↓
     Evaluación triage (sin web, effort low) de hasta 10 pistas → decide() con las MISMAS puertas
        ↓
     ¿Menos de 5 viables? → una pasada de completado (3 llamadas web, con otro ángulo y otras consultas)
        ↓
     Borrador solo para las 2 seleccionadas (llamada chica, sin web)
```

### 3.2 Fuentes gratuitas: qué dan y con qué riesgo

| Fuente | Consulta | Qué da | Rendimiento esperado (Rosario, IA) | Límites |
|---|---|---|---|---|
| **Pistas propias** | Personas que el research mencionó y no se evaluaron, y URLs de perfil del catálogo | Nombre, organización, URL y fragmento | **Alto**: hay unos 309 perfiles vistos y nunca evaluados (relevancia sin medir) | Solo por usuario. Retención de 30 días. Se guarda solo lo que ya vino de la búsqueda; no se raspa LinkedIn |
| **GitHub** | `search/users?q=location:<ciudad> <tema> in:bio`, luego `/users/{login}` y `/users/{login}/repos?sort=pushed` | Nombre, bio, empresa, blog, **email público** (si lo publicó), ubicación declarada y repos con fecha | **Medio-alto**: 70 con "AI", 29 con "automation" y 9 con "LLM" en la bio (incluye otros "Rosario" del mundo) | 10 búsquedas por minuto sin token, con IP compartida en Vercel. Un token gratis sube el límite a 30 por minuto, pero lo tiene que crear el dueño |
| **OSM (Overpass)** | `office=it`, `office=company`, `amenity=coworking` y universidades dentro del área de la ciudad, con etiqueta `website` | Organizaciones con sitio web → el lector de páginas lee `/equipo` y `/nosotros` → personas con email que lleva su nombre (`filterForPerson`, `page-reader.ts:85`) | **Medio, sin medir**. Da gente de software factories y agencias: más círculo 2 que círculo 1 | Uso justo de Overpass: 1 consulta por ciudad por semana, en caché. Hay que sacar nombres del HTML: con JSON-LD `Person` cuando exista, si no con una extracción chica por LLM sin web (unos 4.000 tokens, ≈0,003) |
| **GDELT** | `"inteligencia artificial" <ciudad> sourcecountry:argentina`, últimos 3 meses | Notas de prensa locales con fecha → "por qué ahora" | **Bajo-medio**: la cobertura de medios argentinos es parcial | **1 consulta cada 5 s**: hacer 1 por búsqueda, no por persona. Esto también le pega a `signals.ts` |
| **Wikidata (SPARQL)** | Ocupación (investigador, profesor, empresario) más lugar de trabajo o residencia | Académicos y personas notables | **Bajo** para practicantes. Útil solo para conectores (círculo 3) | Sin clave |
| **Directorios curados por ciudad** | Lista aprobada por el dueño: polo tecnológico, facultades (UNR, UTN-FRRo), comunidades y meetups con página propia (`luma.com` ya aparece en catálogos) | Páginas de equipo o comunidad | Medio | Respetar `robots.txt` (ya lo hace `safe-fetch`) y nunca redes sociales (`page-reader.ts:21-29`) |

### 3.3 Cómo se puntúan y verifican las pistas gratuitas (las mismas puertas, sin atajos)

1. **Fuente al catálogo.** Cada pista trae su URL de origen (perfil de GitHub, página de equipo, nota). Entra al catálogo de fuentes con `provenance: 'api' | 'page'` y su texto o extracto va al input de la evaluación como `<seed untrusted="true">`.
   - Así `source_ids` (`opportunity-score.ts:69`), `identity` (`:62`) y `professional_hook` (`:68`) funcionan igual: la evidencia tiene que citar un id del catálogo.
2. **Contacto.**
   - El email público de GitHub entra como punto observado, igual que los que encuentra el lector (`validateObserved`), con confianza `high` solo si es la cuenta de la persona.
   - Los emails de una página de equipo pasan por `filterForPerson` (tienen que llevar el nombre; si son genéricos, quedan en `medium`).
   - Nada se deduce por patrón.
3. **Ubicación.** La `location` declarada en GitHub cuenta como evidencia de ubicación citada, pero la puerta `local` (`opportunity-score.ts:63-67`) no cambia: hace falta `city_supported` y una evidencia `location` con fuente. "Rosario" sin país no alcanza si la bio o la empresa apuntan a otro país.
4. **Prefiltro determinista (gratis), antes de evaluar:**
   - Coincidencia de palabras clave del tema (derivadas de `specialties` y `skills` del usuario) en bio, repos o rol.
   - Actividad reciente (`pushed_at` de menos de 12 meses).
   - Que no esté en el historial.
   - Las pistas se ordenan por (palabras del tema, tiene email, recencia). Solo las 10 primeras van a la evaluación.
5. **Puntaje.** Mismos `WEIGHTS`, `MIN_BASE` y `RING_MIN`. Una ventaja: las pistas de GitHub y GDELT traen **fechas reales**, y eso ataca el "timing siempre 50" del informe de calidad (patrón P5).

### 3.4 Presupuesto estimado por búsqueda (sin medir; para validar en el A/B)

| Paso | USD estimado |
|---|---|
| A + B (pistas y descubrimiento gratuito) | 0,000 (más ≈0,003 si se extraen nombres de páginas de equipo) |
| C: research ancha (5 llamadas, hasta 8 personas) | ≈0,085 |
| Evaluación triage (hasta 10 candidatos, effort low) | ≈0,025 |
| Borradores para 2 | ≈0,008 |
| Completado condicional (3 llamadas web), en ~30 % de las corridas | ≈0,050 × 0,3 = 0,015 |
| **Total medio** | **≈0,13–0,14** |

Cuando A + B ya dan 8 pistas nuevas con canal, C se omite y la búsqueda cuesta **≈0,04**. A medida que se llena el registro de pistas, la media debería bajar todavía más.

---

## 4. Ampliar el pool cuando la ciudad se agota (sin bajar la relevancia)

1. **Detectar el agotamiento con datos, no a ojo.** Por corrida, medir `nuevas_viables / pistas_vistas`. Si en 2 corridas seguidas da menos de 0,2, o si hay menos de 5 viables después del completado, la ciudad está "agotada para este ángulo".
2. **Rotar ángulos antes de rotar la geografía.**
   - Guardar en el perfil un `search_state` (jsonb): ángulos usados, consultas ya hechas (de `web_search_call.action.query` en la respuesta; hay que confirmar que viene) y rendimiento por ángulo.
   - Ángulos posibles, todos derivados del perfil del usuario:
     - (a) el tema central;
     - (b) subtemas y herramientas concretas (n8n, RAG, bots de WhatsApp, RPA con IA);
     - (c) quienes lo implementan para otros (software factories, agencias, CTOs de startups locales);
     - (d) instituciones (facultades, polo, aceleradoras);
     - (e) eventos y charlas de los últimos 6 meses.
   - Elegir el ángulo con mejor "nuevas viables por USD" y explorar uno nuevo cada tanto (un bandit simple).
   - El prompt recibe "ya buscaste: …; usá otras consultas". Hoy `prompts.ts:56-65` tiene solo dos ángulos fijos.
3. **Ampliar la geografía en escalones, siempre a la vista del usuario.**
   - El radio de 50 km ya existe y tiene 11 localidades, casi todas chicas. El paso siguiente es **proponerle al usuario** ampliar a 200 km (Santa Fe capital, Rafaela, Venado Tuerto) para misiones que admiten un café virtual.
   - El tercer escalón es "rosarinos que trabajan en remoto", con un vínculo documentado con la ciudad.
   - La puerta `local` no se relaja nunca en silencio. Se muestran `place` y `place_km` (ya existen).
   - En el ranking, el más cercano gana a igual puntaje (`opportunity-score.ts:147`).
4. **Temas adyacentes:** sí, pero entran como **círculo 2 en reserva**. Que pasen a recomendadas solo si no hay ningún círculo 1 (cambio 4 del informe de calidad). El objetivo de 5 viables se cumple con la cola; las 2 recomendadas siguen siendo las mejores.
5. **Volver a mirar a los `pending_contact` con goal ≥ 80** que nunca se recomendaron: hoy son 10 personas distintas.
   - Pasarlos otra vez por el lector de páginas (gratis) cada 14 días: si apareció un canal, son viables nuevos.
   - No son repeticiones, porque nunca se le recomendaron al usuario.

---

## 5. Plan de 8 cambios, en orden de prioridad

Cada cambio se mide con el A/B de la sección 5.1 (requiere aprobación del dueño).

| # | Cambio | Dónde | Candidatos | Costo | Calidad | Cómo medir |
|---|---|---|---|---|---|---|
| 1 | **Instrumentar el embudo por pasada**: personas mencionadas, devueltas por la evaluación, descartadas por nombre, por `identity_key` o por fusión, rechazadas por puerta, y viables. Guardar la investigación de **todas** las pasadas y la pasada de origen de cada fila | `run-agent.ts:106` (contar antes y después de cada filtro), `:142`, `:167-168` (timings), `:224` y `:264` (excerpt por pasada) | 0 (permite saber) | 0 | 0 | Hoy no se puede separar la causa 4 de la 2. **Hacerlo antes que todo lo demás** |
| 2 | **Dedupe y exclusión antes de evaluar, contra el historial completo**: el research devuelve una lista estructurada (nombre, organización, URL de perfil); el código filtra por nombre, `identity_key`, email y dominio propio contra **todas** las filas del usuario, y solo evalúa a los nuevos. Sacar el tope de 30/45 | `run-agent.ts:104-106`, `:130-137` (sin límite de 30 nombres; consultar `identity_key` y `email` de todas las filas), `:70` (la lista al modelo puede quedar como pista) | +1 a +2 por corrida (deja de perder lugares como el de A.C.) | −0,005 a −0,015 (no evalúa repetidos) | **Sube** (0 repeticiones como R.M.) | % de filas que repiten a alguien ya mostrado (meta 0) y descartes por repetido por pasada |
| 3 | **Research ancha**: una pasada con hasta 8 personas en formato compacto, en lugar de ring1 y ring2 en paralelo. La evaluación acepta hasta 8 | `prompts.ts:4` ("hasta OCHO"), `:17` (unas 60 palabras por persona), `run-agent.ts:90`, `ai.ts:11` (`maxResearchCandidates: 8`), `run-agent.ts:218-221` (una sola pasada), `run-plan.ts:9` (ring1 = 5 o 6), `:267` (`slice` a 8 viables) | **Techo de 3 → 8** por pasada | −0,04 a −0,05 | Riesgo de colar candidatos marginales: los paran las puertas sin cambios. Vigilar la precisión con el set dorado | Viables por corrida, goal medio de las seleccionadas y juicio 1/2/3 |
| 4 | **Evaluación en dos tiempos**: una triage (sin `strategy` largo ni borrador, effort `low`) y después el borrador solo para las 2 seleccionadas | `ai.ts:23-48` (`TriageSchema` + `DraftSchema`), `run-agent.ts:91-97` y `:287-292` | Permite evaluar 8 a 10 sin que el costo explote | −0,01 a −0,02 con 8 o más candidatos | Effort `low` en la triage mejora la rúbrica (cambio 5 del informe de calidad) | Costo de evaluación por candidato y % de goal en {75, 100} |
| 5 | **Registro de pistas por usuario** (`repme_leads`, migración 013): toda persona mencionada y no evaluada, con URL y fragmento, más los perfiles del catálogo. La corrida siguiente evalúa primero de ahí | Nueva tabla; escribir en `run-agent.ts:107` (texto del research) y leer al inicio de `executeRun` (`:124`) | +3 a +6 por corrida en una ciudad "agotada" (hoy hay unos 309 perfiles sin evaluar; relevancia sin medir) | **Negativo**: evita web_search | Mismas puertas; la pista es una pista, no evidencia | Viables que vienen del registro y su % con canal directo de confianza alta (piso 80 %) |
| 6 | **Reemplazar la ola 2**: sin ring3 ni enriquecimiento en la ruta normal. Una pasada de completado (3 llamadas, **otro ángulo y otras consultas**) solo si quedan menos de 5 viables después de los cambios 2, 3 y 5 | `run-agent.ts:229-241`, `prompts.ts:56-65` (ángulos), `run-agent.ts:27` (volver a usar `MIN_CANDIDATES`) | Mantiene las 5 viables con candidatos recomendables, no conectores | −0,05 a −0,07 en las corridas donde ring3 se disparaba | Sube: los conectores dejan de inflar las "viables" | % de corridas con completado y lo que suma cada una |
| 7 | **Descubrimiento gratuito** (`src/lib/discovery.ts`, con fetcher inyectable como `signals.ts`): GitHub por ubicación y tema, Overpass con el lector de páginas, 1 consulta GDELT por búsqueda y directorios curados. Mover las señales **antes** de `decide` y respetar el límite de GDELT | Nuevo módulo, `run-agent.ts:218` (en paralelo desde t=0), `:244-258` (señales antes de `bestEffort`), `signals.ts:113` (GDELT una sola vez y en serie), `contact-points.ts` (procedencia `api`) | +2 a +4 por corrida (estimado; GitHub ya muestra unas 100 personas con IA o automatización en la bio) | 0 USD de OpenAI (≈0,003 si se extraen nombres de páginas de equipo) | **Sube**: trae fechas reales (P5) y emails publicados por la persona | Viables por fuente, falsos positivos de ubicación (otros "Rosario") y precisión en el set dorado |
| 8 | **Rotación de ángulos y detector de agotamiento**, con ampliación geográfica a propuesta del usuario | `repme_profiles.search_state` (jsonb), `prompts.ts:56-65`, la interfaz de radio que ya existe | Sostiene 5 o más viables cuando se agotan los cambios 5 y 7 | ≈0 | Neutra: la puerta `local` no cambia | Nuevas viables por USD por ángulo y por escalón geográfico |

### 5.1 A/B propuesto (necesita aprobación del dueño; unos 1,2 a 1,8 USD)

1. **Primero los cambios 1 y 2** (deterministas, sin costo de OpenAI, con tests en `scripts/`).
2. **A** = código actual con 1 y 2. **B** = A más 3, 4 y 6. Cada uno con 3 corridas en Rosario (pool agotado) y 3 con una cuenta nueva en otra ciudad (pool fresco). Son 12 corridas a unos 0,13–0,20 cada una.
3. **Métricas** (todas en `repme_usage_log` y `repme_opportunities` más la instrumentación del cambio 1):
   - viables por corrida (meta 5 o más);
   - personas nuevas distintas por corrida;
   - costo por corrida (meta 0,15 o menos);
   - % de seleccionadas con email o WhatsApp de confianza alta (piso 80 %);
   - precisión en el set dorado y juicio 1/2/3 a mano de las nuevas seleccionadas.
4. **Criterio para quedarse con B:** 5 o más viables en al menos 5 de 6 corridas, costo medio de 0,15 o menos, y precisión y confianza del canal iguales o mejores que A.
5. **Después, los cambios 5 y 7 en otro A/B**, porque necesitan una migración y fuentes nuevas.

---

## 6. Qué NO tocaría

- **Las puertas y los umbrales** (`opportunity-score.ts:53-74`, `:99-104`, `MIN_BASE`, `RING_MIN`). Bajar umbrales para llegar a 5 inflaría la cuenta con gente peor. El informe de calidad pide subirlos, no bajarlos.
- **Las reglas de verificación de contacto**: email literal en el texto, nada deducido por patrón, nada tomado de LinkedIn y nada ofuscado (`prompts.ts:10`, `:44`; `contact-points.ts`).
- **Que el círculo 3 nunca se recomiende** (`opportunity-score.ts:152`).
- **El modelo de research y su effort `low`.** `minimal` no es confiable con web_search, y el ahorro posible es de unos 0,005 por pasada.
- **`search_context_size`**: no bajarlo más ni llevarlo a la ola de completado, que corre justo cuando falta un canal.
- **Scraping de LinkedIn o de redes, compra de bases y caché entre usuarios.** Ver las reglas de `DEUDA-TECNICA.md` y `PLAN-COSTOS.md:77`.
- **El modo en vivo nunca cae a fixtures**; las fuentes gratuitas que fallen se omiten, nunca se simulan.
- **El lector de páginas** (`page-reader.ts`): es la pieza que más canales aporta sin costo.

## 7. Lo que no pude medir (honestidad)

- **Cuántos candidatos devolvió cada pasada antes de los filtros.** No se registra (cambio 1). La atribución entre las causas 2, 4 y 5 es una inferencia.
- **La relevancia real de los ~309 perfiles de LinkedIn vistos y no evaluados.** Los títulos del catálogo son el nombre del host.
- **El rendimiento real de OSM, GDELT y directorios para "IA en Rosario".** Las cuentas de GitHub incluyen otros "Rosario"; GDELT me cortó por límite de tasa antes de devolver datos.
- **Si OpenAI factura la llamada web extra** por sobre `max_tool_calls`, y si los precios de `repme_pricing` son los reales: siguen con `confirmed=false`.
- **Todos los datos son de un solo usuario y una sola misión, en unas 24 horas, con el motor cambiando.** Las estimaciones de costo de la sección 3.4 son proyecciones, no mediciones.
