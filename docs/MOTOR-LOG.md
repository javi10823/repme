# Registro de mejoras del motor
Formato: fecha · cambio · antes → después · decisión. Línea de base: `docs/audit/CALIDAD-recomendaciones.md`.

## 2026-12-11
- Línea de base (informe de calidad, motor viejo): precisión útil estimada 35-50 % por persona (~25 % por fila), 38 % de filas repetidas, 24 % de búsquedas con 0 recomendadas, 7 % de recomendadas con evidencia fechada, costo medio 0,155 USD.
- Corrida real (Rosario, misión actual, dueño): 3 candidatos (2 recomendados), 0,237 USD, 0 señales públicas (2 personas consultadas). Causa probable: pool agotado + tope de 3 candidatos por pasada + 45 nombres excluidos.
- Cambios aplicados: orden email > WhatsApp > resto; dedupe por URL de perfil; LinkedIn conserva la pregunta final; segunda ola solo si no hay recomendable (la de <5 costó más y no sumó). Señales públicas (GitHub, Wikidata, GDELT, OSM) como enriquecimiento.
- Pendiente (de MOTOR-opus / MOTOR-openai): descubrimiento con fuentes gratuitas, subir el tope de candidatos por pasada, ampliar el pool cuando la ciudad se agota.

## 2026-12-11 (tarde) · A/B motor A (actual) vs B (investigación ancha de 8 + borradores solo para los elegidos)
Gasto de pruebas con aprobación del dueño (tope 2 USD): 0,57 USD en 4 corridas. Perfil del dueño modificado temporalmente (ciudad y objetivo) y restaurado igual que estaba.
| Corrida | Pool | Candidatos / viables / elegidos | Costo | Tiempo |
|---|---|---|---|---|
| A, Rosario (antes de los cambios) | agotado | 3 / 2 / 2 | 0,237 | 70 s |
| B, Rosario | agotado | 1 / 1 / 1 (7 devueltos, 6 ya vistos) | 0,113 | 62 s |
| B, Córdoba | fresco | 6 / 6 / 2 (ambos con email y mensaje) | 0,184 | 90 s (con pasada de completado) |
| A, Mendoza | fresco | 6 / 5 / 2 (ambos con email y mensaje) | 0,158 | 44 s |
Conclusión: **el cuello de botella no es el tope de 3 por pasada sino el agotamiento del pool** (en Rosario, 6 de 7 devueltos ya estaban vistos). Con un pool fresco, A ya da 5-6 viables a 0,158 USD y 44 s; B no gana (+16 % costo, el doble de tiempo). Decisión: **B queda detrás del interruptor (`engine: 'B'` solo dueño, o `REPME_ENGINE=B`), A sigue por defecto.** Se mantiene de B lo útil: el borrador se escribe después, solo para los elegidos, cuando falta (cierra el caso "recomendada sin mensaje").
Hallazgo extra: el objetivo del usuario decide la ciudad más que el campo ciudad (si el objetivo dice "Rosario", el modelo busca en Rosario). Los objetivos no deberían nombrar la ciudad, o debería validarse.
Siguiente palanca: **ampliar el pool cuando la ciudad se agota** (radio y provincia automáticos o a propuesta del usuario) y **descubrimiento gratuito** (GitHub por ubicación/tema, Wikidata, GDELT, OSM) antes de gastar en web_search.

## 2026-12-11 (noche) · T0 + T1: escalones geográficos, objetivo sin lugar, métrica de saturación
Cambio: `src/lib/geo-steps.ts` (puro, 17 pruebas) + `expandArea` en `geo.ts` + integración en `run-agent.ts`. La corrida mide saturación (`sat` = repetidos / devueltos) y la guarda en `strategy_snapshot.geo` con `nv` (viables nuevas). Si la ola 1 tiene `sat ≥ 0,5` y menos de 5 viables, la ola 2 va a la zona siguiente (E1: 100 km con pueblos de 5.000+; E2: provincia con ciudades de 20.000+) en vez del anillo 3. Entre corridas, `startStep` arranca más ancho si 2 de las últimas 3 corridas de la misma ciudad y objetivo fueron malas (o una con `sat ≥ 0,8`); reintenta lo cercano a los 21 días. El objetivo llega al modelo sin nombres de lugar cuando la zona está ampliada; la zona la define la lista de localidades (la puerta `local` no cambia). Sin migración: el estado sale de las últimas corridas.
Resultados (Rosario, ciudad agotada, 2 corridas reales, 0,49 USD en total):
- Corrida 1: `sat` 1,0, amplió a E1 (22 localidades), pero el modelo siguió devolviendo gente de Rosario (3 de 3 ya vistos). 0 candidatos, 0,247 USD.
- Ajuste: con zona ampliada, la instrucción pide buscar SOLO en las localidades y no en la ciudad principal.
- Corrida 2 (arrancó directo en E1): 5 candidatos nuevos de localidades cercanas (San Lorenzo, etc.) pero los 5 cayeron en la puerta `local` con `unmatched`: el modelo escribió la localidad con la provincia ("San Lorenzo, Santa Fe") y `placeOf` solo aceptaba el nombre exacto. 0 viables, 0,242 USD.
- Arreglo: `placeOf` acepta "localidad, provincia" si nombra exactamente una localidad de la lista (gana la más larga); la evidencia sigue teniendo que citar la localidad. Prueba `test-place-of.ts`.
Pendiente de medir: una corrida real con el arreglo de `placeOf` (cuesta ≈0,24 USD). No se cumple todavía la meta de ≥5 viables en Rosario; el hallazgo es que los pueblos cercanos tienen poca huella web (solo LinkedIn, que no usamos), así que el valor real vendrá de las fuentes nuevas (T2 en adelante), no solo de ampliar el radio.
Decisión: mantener (la ampliación solo se activa con saturación alta y cuesta lo mismo que el anillo 3 al que reemplaza). Revertir si en las próximas corridas reales sube el costo >20 % sin ganar viables.
Pendiente de T0: exclusión antes de evaluar (la investigación devuelve texto libre; no hay forma fiable de filtrar nombres antes de pagar la evaluación sin parsear texto: se mide con `sat` y se evalúa en T2 con semillas estructuradas) y GDELT con 1 consulta por corrida.

## 2026-12-11 (noche) · T2: GitHub como fuente de descubrimiento (modo sombra), catálogo de fuentes y pantalla Ajustes → Fuentes
Cambio: `src/lib/discovery/` (tipos, GitHub, `runDiscovery`, `prefilter`, `toSeeds`, fetcher con lista fija de hosts y token solo para `api.github.com`), `src/lib/sources/catalog.ts` (catálogo único de 14 fuentes, gratis y pagas), `/api/sources` y la tarjeta "Fuentes de datos" en Ajustes (es/en; el dueño ve además la clave que necesita cada fuente y si está cargada, nunca su valor). `analyze` acepta `seeds` (evaluación sin búsqueda web). Modo: `REPME_DISCOVERY=off|shadow|on` (por defecto `shadow`; el dueño puede forzar `discovery` en la corrida).
Reglas de la fuente: el perfil mismo debe declarar la ciudad (no "Rosarito", no "Rosario, Colombia"), nombre completo (no solo usuario), cuenta o repos con actividad de menos de 24 meses; nunca se lee el email de GitHub (su política de uso lo prohíbe); el sitio propio del campo `blog` (si no es red social) pasa al lector de páginas, que es el único que saca el contacto. Presupuesto: ≤25 pedidos y 10 s por corrida, en paralelo con la búsqueda web; degrada en silencio.
Medición (gratis, sin OpenAI): en Rosario hay ≈3.900 usuarios de GitHub con esa ubicación, ≈70 con "ai" en la bio y 9 con "llm". Simulacro con tu perfil real: 4 pistas nuevas (ninguna en el historial) en 5,7 s y 15 pedidos, 0 errores. Aparecen en `strategy_snapshot.timings` como `disc:github`.
Pruebas: `scripts/test-discovery.ts` (8), todas con fetch simulado. Total 17/17 archivos.
Pendiente: validar con una corrida real en modo `on` (≈0,02 USD extra por la evaluación de semillas) cuánta gente viable agrega; decidir con ese número si pasa de `shadow` a `on` (y la revisión del abogado sobre el uso de GitHub). Falta también: migración 013 (registro de pistas por usuario, preferencias por fuente) y las demás fuentes gratuitas (T3).

### T2 · corrida real con GitHub en modo `on` (Rosario) y ajuste de calidad
Corrida: 0,245 USD, 2 seleccionadas, 2 viables. GitHub aportó 4 pistas (15 pedidos, 5,1 s), la evaluación de semillas costó solo **0,014 USD** (3 evaluadas), pero **0 viables salieron de GitHub**: las dos que se evaluaron fallaron la puerta `local` y los umbrales de afinidad (puntaje 34). Causa: los temas de búsqueda eran genéricos ("engineering", "systems") y la ubicación aceptaba "Villa del Rosario, Córdoba" o "Rosario / Albuquerque" como Rosario. Las 2 elegidas vinieron de la búsqueda web (una solo con LinkedIn, otra con WhatsApp).
Ajuste (decidido, no medido todavía con corrida paga): los temas salen primero del objetivo (agent, automation, agentic) y se descartan palabras genéricas; una pista exige mencionar el tema en la bio o en repos recientes; la ubicación debe ser exactamente la ciudad (`cityIs`). Simulacro gratis posterior: 4 pistas con organización o sitio propio y tema, sin falsos Rosarios. 10 pruebas de descubrimiento.
Decisión: GitHub sigue en `shadow` para usuarios. Falta una segunda corrida real para ver cuántas pistas llegan a viables.

### T2 · segunda corrida real con GitHub en `on` (Rosario) y dos arreglos
Corrida: 0,313 USD (más cara: sat 0,5 con zona ya en E2 cayó en el anillo 3), 6 candidatos, 4 viables, 2 seleccionadas (email y formulario), **ninguna desde GitHub**. La evaluación de semillas costó 0,014 USD y evaluó 3 personas de GitHub; una (B. B., afinidad 100, puntaje 76, evidencia 75) pasó todos los umbrales y cayó solo por dos puertas:
1. `local`: el modelo marcó `city_supported=false` aunque citó "ubicación declarada: Rosario". Arreglo: la ubicación ya la verificó el código (`cityIs`), así que una evidencia `location` que cita ese perfil cuenta como vínculo con la ciudad.
2. `direct_channel`: el lector de páginas nunca llegó a su sitio propio (el modelo no lo citó como evidencia). Arreglo: el sitio del campo `blog` de la pista se pasa al lector de páginas, que sigue siendo la única fuente de contacto.
Sin medir con corrida paga. Decisión: GitHub sigue en `shadow` hasta medir el efecto de los dos arreglos.

### T2 · tercera corrida real con GitHub en `on` (Rosario): arreglo de la puerta `local` funcionó; el lector no llegaba al sitio propio
Corrida: 0,302 USD, 6 candidatos, 4 viables, 1 seleccionada. **4 de los 6 vienen de GitHub** (antes 0 viables): 1 seleccionada (solo LinkedIn) y 3 en `pending_contact` con puntajes 80, 76 y 69, que pasaron todas las puertas y umbrales y solo fallaron `direct_channel`. Evaluar las semillas costó 0,011 USD.
Causa del canal faltante: `page_reader` leyó 0 páginas. Para el lector, "sitio propio" exigía que el dominio llevara el nombre de la persona; el sitio del campo `blog` de GitHub (p. ej. el de su empresa) se descartaba como "página de otro".
Arreglo: `ReadTarget.declared` (sitios que la propia persona enlaza desde su perfil público) cuentan como sitio propio. Prueba gratis con 4 pistas reales de Rosario: 2 tenían sitio, y el lector encontró email y WhatsApp de confianza alta en las dos (sin OpenAI, 1,5 s). Prueba unitaria en `test-discovery.ts` (11).
Sin medir aún con corrida paga completa. Costo total sigue alto (≈0,30) porque Rosario ya está en la zona de provincia y cae en el anillo 3: pendiente decidir si con GitHub activo la ola 2 debe saltearse.

### T2 · cuarta corrida real con GitHub en `on` (Rosario) y causa de `local` en la zona de provincia
Corrida: 0,300 USD, 6 candidatos, 4 viables, 2 seleccionadas, **todas con LinkedIn como único canal**; las 2 de GitHub (H. C. y L. M., puntaje 76, ubicación "Rosario, Santa Fe, Argentina") cayeron otra vez en `local` con código `unmatched`, así que el lector de páginas ni las leyó.
Causa: con la zona ya en E2 (provincia), "Santa Fe" también es una ciudad de la lista; `placeOf` veía la ciudad principal y una localidad de la lista en "Rosario, Santa Fe, Argentina" y devolvía `unmatched`. Arreglo: se quitan del texto las partes que nuestra propia etiqueta del área marca como provincia y país de la ciudad principal; si queda solo la ciudad, es la ciudad. Prueba nueva (8 en `test-place-of.ts`).
Balance de GitHub en 4 corridas reales: 0 viables, 4 de 6 candidatos (pero sin canal), 0 viables por `local`, 0 viables por `local`. El pool existe y se evalúa barato (≈0,011 USD), pero cada vez apareció una puerta distinta. Sigue sin haber ninguna persona de GitHub con email o WhatsApp en una corrida real.
Costo de las corridas con escalones: 0,24–0,31 USD (meta 0,15). Pendiente decidir saltear el anillo 3 cuando GitHub aporta pistas.

## 2026-12-11 (noche) · T3: organizaciones de OpenStreetMap → página de equipo → personas (modo sombra)
Cambio: `src/lib/discovery/team.ts` (consulta Overpass de oficinas IT, coworkings, centros de investigación y empresas con nombre tecnológico, todas con sitio web; extracción conservadora de personas: JSON-LD `Person` o "Nombre" seguido de un rol, nombres de 2 a 4 palabras capitalizadas), `src/lib/discovery/orgs.ts` (fuente `overpass`: 1 consulta por ciudad y semana cacheada en `repme_geo_cache`, 6 organizaciones por corrida rotadas por día, sitio + 1 página de equipo, respeta robots y nunca lee redes sociales; las personas son pistas, el contacto lo sigue sacando el lector), `cityCenter` y `weeklyCache` en `geo.ts`, catálogo: `overpass` pasa a activa en modo de descubrimiento. Presupuesto de descubrimiento 14 s y 40 pedidos, en paralelo con la búsqueda web.
Pruebas: 15 de descubrimiento con fetch simulado (organizaciones, nombres de persona, equipo, caché, degradación). Total 17/17.
Verificación real (gratis, sin OpenAI): el extractor de equipo sobre 2 sitios reales de pistas de GitHub encontró a 1 persona con su rol y 0 falsos positivos en el otro. **Overpass no se pudo verificar en vivo:** el servidor público respondió 502 "at capacity" en 3 intentos y los dos espejos probados (kumi, private.coffee) estaban rotos (sin base de datos). La fuente degrada en silencio con el código `overpass_unavailable`. Pendiente medir cuántas personas rinde cuando el servicio responda; si sigue inestable, evaluar un Overpass propio o una alternativa (Nominatim por categoría o datos abiertos).
Decisión: queda en `shadow` con el resto de descubrimiento. No hay evaluación paga de estas pistas todavía.

## 2026-12-11 (noche) · T4: noticias locales por ciudad (modo sombra; extracción solo en `on`)
Cambio: `src/data/news-outlets.json` (11 medios curados con feed o news-sitemap verificado y robots que no bloquea bots de IA: Rosario 3, Córdoba 2, Mendoza 1, Buenos Aires 2, Montevideo 2, Bogotá 1), `src/lib/discovery/news.ts` (lector RSS/Atom/news-sitemap, selección por tema y 90 días, regla de robots: si bloquea GPTBot/ClaudeBot/CCBot/Google-Extended/anthropic-ai el medio no se usa; nivel 1: solo título, resumen, enlace y fecha, nunca se abre la nota ni se guarda texto), `news-extract.ts` (una llamada `callAI` `other` sin web, máx. 1200 tokens de salida, solo en modo `on`), `safeFetchXml`/`safeFetchText` en `safe-fetch.ts` (mismo guardia SSRF y robots), catálogo `news_local` activa.
Regla de código: un nombre del modelo solo vale si aparece literal en el título/resumen del ítem; la evidencia es `professional_hook` (el medio local NO prueba el lugar de la persona: la puerta `local` sigue igual) y ningún canal sale de la nota.
Pruebas: 19 de descubrimiento (4 nuevas con fetch simulado). Verificación real gratis (sin OpenAI): feeds reales leídos sin fallos; Rosario 3 medios, 130 ítems, 4 relevantes; Córdoba 2 medios, 56 ítems, 9; Mendoza 1 medio, 247 ítems, 5. Ningún medio bloqueado por robots.
Costo esperado de la extracción: ≈0,003–0,005 USD por corrida (una llamada chica); no medido todavía. Pendiente: detector automático de feeds para otras ciudades, medios sumados por la persona usuaria en Ajustes, Wikidata y la tabla `repme_news_outlets` (migración 013).
Decisión: queda en `shadow` (mide cuántos ítems relevantes hay, no gasta). Se valida con la próxima corrida paga en `on`.

## 2026-12-11 (noche) · quinta corrida real: GitHub + noticias + Overpass en `on` (Rosario)
Corrida (d07bcbda…): **0,161 USD** (antes 0,24–0,31), 3 candidatos, 3 viables, 2 seleccionadas, sin escalón geográfico ni anillo 3.
- **Primera persona de GitHub recomendada con canal:** G. M. quedó seleccionada con email y sitio (el lector leyó su sitio propio; la corrección de `local` y `declared` funcionó). Las otras dos salen de la búsqueda web (N. R. con email y sitio; A. S. solo LinkedIn, en reserva).
- GitHub: 1 pista, 12 pedidos, 5,0 s; pasada de pistas 0,006 USD.
- Noticias locales: 3 medios leídos, 130 ítems, **0 relevantes** con los temas de la misión (la prueba gratis con temas más amplios dio 4); no hubo llamada de extracción, costo 0. Los temas del filtro son demasiado estrechos para noticias; revisar (palabras de negocio como "startup", "empresa", "tecnología" ponderadas).
- Overpass: `overpass_unavailable` otra vez (9 s perdidos en paralelo, sin costo). Sigue sin verificarse en vivo.
Balance: costo dentro de la meta, 1 persona de GitHub útil, canal por email en 2 de 3. Decisión: mantener. Pendiente: ampliar el filtro de temas de noticias y resolver Overpass (espejo o alternativa).

## 2026-12-11 (noche) · noticias: filtro de dos niveles
Cambio: `selectItems` ahora puntúa en 2 niveles: (2) la nota menciona un tema de la misión; (1) la nota combina una palabra de acción de negocio (emprendedor, startup, lanzó, innovación, premio, investigador…) con una palabra tecnológica (software, digital, plataforma, IA, datos…). Primero tema, después negocio+tecnología, luego fecha; máx. 12. Lo que no entra en ninguno sigue afuera.
Antes/después, mismos feeds reales, temas de la misión (ai, agent), gratis: Rosario 0 → 3 notas, Córdoba 5, Mendoza 1. Costo de la extracción sigue sin medirse (una llamada chica solo en `on`); si el ruido sube, el extractor devuelve lista vacía por diseño.
Decisión: mantener. Se mide en la próxima corrida paga (notas elegidas, personas nombradas, viables nuevas).
