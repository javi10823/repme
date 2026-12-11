# Plan: descubrimiento con más fuentes y ampliación geográfica automática

Fecha: 2026-12-11. Código de referencia: HEAD `2bbad46`. Es un plan; no incluye código.
Insumos: `docs/MOTOR-LOG.md`, `docs/audit/MOTOR-opus.md`, `docs/audit/MOTOR-openai.md`, `docs/audit/CALIDAD-recomendaciones.md`, `docs/PLAN-COSTOS.md`, `docs/PLAN-SCRAPING-CONTACTO.md` y `docs/DEUDA-TECNICA.md`. También se hicieron consultas de solo lectura a Supabase (conteos, sin datos de terceros) y se revisaron precios y términos en la web (cada uno con su URL y la fecha de consulta, 2026-12-11).
No se llamó a OpenAI.

**Metas:** 5 o más candidatos viables por corrida, también en ciudades chicas o ya exploradas. Costo medio de 0,15 USD o menos. Sin bajar la precisión: las puertas deterministas, la identidad corroborada y la regla de no inventar contactos quedan como están. El orden de canales sigue siendo email, WhatsApp y después el resto.
**Reglas duras que este plan respeta:**
- Nunca se lee LinkedIn ni ninguna red social.
- No se compran listas ni se usan data brokers.
- Se respetan `robots.txt` y los términos de cada sitio.
- Solo se guardan datos profesionales públicos.
- Toda llamada a OpenAI pasa por `callAI`.
- El modo en vivo nunca simula resultados: una fuente que falla se omite.

---

## A. Diagnóstico: el pool se agota, y se puede detectar sin adivinar

### A.1 Qué pasa hoy

**1. Lo que se ve en la tabla `repme_runs`**
El embudo por pasada ya se registra (`run-agent.ts:110`) y se guarda en `strategy_snapshot.timings[].funnel`. Las corridas de Rosario con el motor B devolvieron:
- `6cffbfbb`: 7 personas, de las cuales se descartaron 6 por nombre ya visto. Quedó 1.
- `d6ec39fb`: 7 personas, 5 descartadas por nombre. Quedaron 2.

Con una ciudad fresca no se descarta a nadie: `ddb433c1` y `d88010e0` tienen `dropped_name=0`.
**El modelo vuelve a las mismas páginas mejor posicionadas.** No es que se termine la gente, se termina lo que el buscador pone arriba (MOTOR-opus, causa 3).

**2. El radio casi no aporta**
El perfil del dueño tiene un radio de 50 km. Aun así, de 217 filas, 210 están en la ciudad principal y solo 7 en localidades cercanas (Funes 4, San Lorenzo 2, Granadero Baigorria 1).
La lista de cercanas sale de `geo.ts:48` (`cities1000`, 100 filas, tope de 30 en `geo.ts:60`). Son pueblos chicos con poca huella web.

**3. El objetivo fija la ciudad**
El objetivo del dueño nombra "Rosario" (verificado: `goal_mentions_city = true`). El input del research manda `Ciudad objetivo: ${profile.city}. Objetivo: ${profile.goal}` en la misma línea (`run-agent.ts:73`). Si se amplía la zona y el objetivo sigue diciendo "en Rosario", el modelo sigue buscando en Rosario (hallazgo del A/B en MOTOR-LOG).

**4. Todo el descubrimiento depende de web_search**
`signals.ts` solo enriquece a quienes ya se encontraron, y corre al final (`run-agent.ts:259-274`). No aporta nombres nuevos.

**5. La exclusión se aplica tarde**
Se hace cumplir en código **después** de pagar la evaluación (`run-agent.ts:111`). Cada repetido ocupa un lugar y además se paga.

### A.2 Métricas deterministas (sin modelo; salen del embudo que ya existe)

Por pasada `p`, con los campos de `funnel` (`returned`, `dropped_name`, `dropped_identity`, `kept`):
- **Saturación** `sat(p) = (dropped_name + dropped_identity) / max(returned, 1)`.
- **Nuevas viables de la corrida** `nv = |{decisión ≠ rejected} ∩ {identity_key nunca visto por el usuario}|`. Se calcula al final de `executeRun`, antes de insertar (`run-agent.ts:293`).
- **Rendimiento por fuente** `nv_fuente / pedidos_fuente`, solo para las fuentes nuevas de la sección E.

**Umbrales**, decididos para arrancar y recalibrables con 20 corridas reales:

| Señal | Umbral | Acción |
|---|---|---|
| `sat` de la ola 1 ≥ 0,5 **y** `nViable() < 5` después del lector y del descubrimiento gratuito | en la corrida | La ola 2 pasa al **siguiente escalón geográfico** en vez de ring3 (sección B.3) |
| `nv < 3` en 2 de las últimas 3 corridas del mismo `(área, escalón, hash del objetivo)` | entre corridas | Ese escalón queda **agotado**. La próxima corrida arranca en el siguiente |
| Agotado hace más de 21 días | entre corridas | Se vuelve a probar el escalón 0, porque aparece contenido nuevo |
| `sat` ≥ 0,8 en el escalón 3 | entre corridas | Se avisa al usuario: "agotamos tu zona para este objetivo; probá otro ángulo u objetivo". No se sigue gastando |

Por qué 0,5: con 0,86 (6 de 7) Rosario estaba claramente agotado, y con 0 una ciudad está fresca. 0,5 marca el punto en que la mitad de lo que se paga se descarta.

---

## B. Ampliación geográfica automática

### B.1 Escalones

| Escalón | Zona | Cómo se arma (todo lo calcula el código; el modelo nunca da distancias) | Automático |
|---|---|---|---|
| E0 | Ciudad más el radio del usuario (como hoy) | `resolveArea` (`geo.ts:39`) | sí |
| E1 | Radio de 100 km | GeoNames `findNearbyPlaceNameJSON` con `cities5000` (pueblos de 5.000 habitantes o más, no 1.000), orden por población, tope de 20 | **sí, con aviso** |
| E2 | Provincia (`admin1`) | GeoNames `searchJSON` con `adminCode1` y `featureClass=P`, ciudades de 20.000 habitantes o más, tope de 15. Distancias por haversine (`geo.ts:11`) | **sí, con aviso** |
| E3 | Región: provincias limítrofes (para Rosario: Córdoba, Entre Ríos y Buenos Aires norte) | Ciudades de 50.000 habitantes o más en las `admin1` vecinas, tope de 15 | **solo con un clic del usuario**, porque un café en persona deja de ser realista |
| Ángulo R (no es geografía) | "Vínculo con la ciudad, trabajo remoto" | Personas que viven o trabajan en remoto con vínculo **documentado** con la ciudad. La puerta `local` sigue exigiendo evidencia `location` que nombre la ciudad | sí, después de E2 |

**Decisiones:**
- E1 y E2 corren sin pedir permiso, porque el dueño pidió ampliación automática.
- E3 pide un clic, porque cambia la naturaleza de la propuesta (café presencial).
- El radio manual del usuario sigue mandando: si eligió 200 km, E0 ya cubre E1.
- `profile/route.ts:25` y `002_search_radius.sql` limitan el radio a 200 km. Los escalones no tocan ese campo: viven en `search_state` (sección E.3).

**No verificado:**
- El radio máximo que acepta GeoNames en `findNearbyPlaceNameJSON` con cuenta gratuita.
- La cuota diaria actual de GeoNames.

Por eso E2 y E3 usan `searchJSON` por provincia y no un radio grande. Las respuestas se cachean 30 días en `repme_geo_cache` (`geo.ts:29`), así que el gasto de cuota es de unas pocas consultas por ciudad y por mes.

### B.2 Mantener la puerta `local` honesta

1. **El `Area` de cada escalón es una lista nuestra.** Se construye `Area { name, label, radius_km, nearby, step }`, donde `nearby` son las localidades del escalón con `km` calculado por nosotros.
   - `placeOf` (`opportunity-score.ts:43-51`) y la puerta `local` (`:63-67`) **no cambian**: exigen `city_supported` y una evidencia `location` con fuente del catálogo que **nombre esa localidad** (`locCited`, `:55`).
   - Una persona de "Santa Fe" solo pasa si la evidencia citada dice Santa Fe.
2. **Nunca se acepta "la provincia" como lugar.** `place` tiene que ser una localidad de nuestra lista. "Provincia de Santa Fe" no coincide con ninguna y queda `unmatched`.
3. **Ranking.** `rank` (`opportunity-score.ts:143-147`) pasa a ordenar así: tier de canal (email, WhatsApp, resto), después círculo, **después escalón** (E0 antes que E1, E1 antes que E2…) y después puntaje. A igual canal y círculo, gana el más cercano. El orden de canales del dueño queda primero.
4. **Se guarda el escalón en la fila.** Va como `reason_params.geo_step` y en `place`/`place_km`, que ya existen. La interfaz muestra "Rafaela · 230 km · zona ampliada".

### B.3 Cuándo se amplía

- **Dentro de una corrida.** Si la ola 1 da `sat ≥ 0,5` y `nViable() < 5` después del lector y del descubrimiento gratuito, la ola 2 (`run-agent.ts:246-257`) **ya no lanza ring3**. Lanza **una** pasada de research con 3 llamadas sobre el siguiente escalón no agotado.
  - Cuesta lo mismo que ring3 (≈0,05–0,07 USD) y aporta gente recomendable (círculos 1 y 2), no conectores que nunca se recomiendan (`opportunity-score.ts:152`).
  - Ring3 sale de la ruta normal, como propone MOTOR-opus (cambio 6).
- **Entre corridas.** Si `search_state` marca agotado el escalón actual, la corrida arranca directamente en el siguiente. La pasada de la ola 1 usa el área ampliada, con una búsqueda dirigida a localidades nombradas (`areaResearchNote`, `prompts.ts:80-83`, que ya pide una búsqueda en localidades cercanas).

### B.4 Que el objetivo no fije la ciudad

1. **Detección determinista.** Una función nueva y pura, `goalPlaces(goal, area, knownPlaces)` en `src/lib/geo-steps.ts`, normaliza con `normPlace` (`geo.ts:9`) y busca menciones de `area.name`, `admin1`, las localidades de todos los escalones y una lista fija de capitales de provincia de AR y principales ciudades de LatAm. Devuelve los fragmentos encontrados.
2. **Neutralizar en el input del modelo.**
   - En `analyze` (`run-agent.ts:73`), el objetivo se manda con las menciones de lugar reemplazadas por "[zona de búsqueda]".
   - Se agrega un bloque `<search_zone step="E2">` con la lista de localidades del escalón, como **única** autoridad sobre el lugar.
   - La instrucción dice: "El lugar lo define <search_zone>; ignorá cualquier lugar que aparezca en el objetivo".
   - El objetivo original no se toca en el perfil. Solo cambia lo que ve el research, y únicamente si el lugar del objetivo coincide con `profile.city`. Si nombra **otro** lugar, se trata como un error del usuario y se avisa (punto 3).
3. **Interfaz (`Mission.tsx`).** Si el objetivo nombra un lugar distinto del campo ciudad, aparece el aviso "El lugar va en Ciudad; el objetivo describe a quién buscás". No bloquea.
4. **Test** (`scripts/test-geo-steps.ts`). Cubre: "en Rosario" → neutralizado; "rosarinos" (gentilicio) → no se toca y queda como señal de vínculo; un objetivo sin lugar → sin cambios; "Rosario" dentro de un nombre propio de empresa → se acepta el falso positivo, porque solo cambia el texto que ve el research.

### B.5 Cómo se avisa al usuario

- **Banner en el resultado de la corrida:** "Ampliamos la búsqueda a la provincia de Santa Fe porque en Rosario ya viste a casi todos los perfiles visibles para este objetivo (6 de 7 repetidos)". El texto se arma con `sat` y `geo_step` y se guarda en `strategy_snapshot.geo`.
- **Badge por fila:** localidad y km.
- **En E3:** el botón "Buscar también en la región (Córdoba, Paraná…)" reemplaza la ampliación automática.
- **En Misión:** el estado "Zona actual: provincia (automática) · volver a solo Rosario" permite reiniciar `search_state`.

---

## C. Fuentes gratuitas (sin costo de uso), priorizadas

**Principio:** cada fuente produce **pistas** (`Lead`: nombre, organización, URL de la fuente, hecho fechado y sitio propio si existe). Una pista **nunca** es una recomendación.
- Para ser candidata, la pista entra al catálogo de fuentes con su URL real.
- Su texto va a la evaluación como `<seeds untrusted="true">`.
- Pasa por **las mismas** puertas: `identity`, `local`, `professional_hook`, `source_ids`, umbrales.
- El canal se obtiene **solo** con el lector de páginas en el sitio propio (procedencia `page`, `contact-points.ts:13`) o desde web_search con la regla de literalidad. **No se toma ningún email de una API.**

| # | Fuente | Para qué sirve (descubre / evidencia fechada / canal) | Límites y términos verificados (URL, 2026-12-11) | Esfuerzo | Riesgo |
|---|---|---|---|---|---|
| C1 | **Registro propio del usuario** (`repme_leads` y reintentos de `pending_contact`) | Descubre: personas ya mencionadas o vistas que nunca se le mostraron. Re-lee con el lector de páginas a las `pending_contact` con goal ≥ 80, cada 14 días (MOTOR-opus §4.5: hoy son 10) | Datos propios: no hay términos de terceros. Retención de 90 días | S | Bajo |
| C2 | **GitHub REST, búsqueda de usuarios** | Descubre: `location:<ciudad>` más el tema; `language:` por stack. Evidencia fechada: repos con `pushed_at`. Sitio propio: campo `blog`, que lee el lector | Búsqueda: 10 por minuto sin autenticar y 30 por minuto con token, hasta 1.000 resultados por búsqueda (docs.github.com/en/rest/search/search). Core: 60 por hora sin token y 5.000 por hora con token (docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Calificadores `location:`, `language:`, `repos:`, `followers:`, `created:`, `type:user` (docs.github.com/en/search-github/searching-on-github/searching-users). **`in:bio` no figura** en esa página: MOTOR-opus obtuvo conteos con él, así que se verifica en el test. **Política de uso aceptable, §7:** prohíbe usar información del servicio, obtenida también por la API, "for spamming purposes, including for the purposes of sending unsolicited emails to users". **§8:** la información personal solo puede usarse para el fin que el usuario autorizó (docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies) | M | **Legal (sección H):** el email de GitHub **nunca** se usa como canal; GitHub solo descubre y da evidencia. Falsos "Rosario" de otros países: se exige país o provincia en `location`, o evidencia local aparte |
| C3 | **Directorios institucionales curados por ciudad** (polo tecnológico, cámaras, colegios profesionales, facultades e incubadoras) | Descubre organizaciones con sitio web. El lector lee `/equipo` y `/nosotros` y saca personas con JSON-LD `Person` o, si no hay, con una extracción chica por `callAI` sin web (≈4k tokens, ≈0,003 USD). Canal: email con nombre (`filterForPerson`, `page-reader.ts`) | Por sitio: `robots.txt` (ya lo respeta `safe-fetch.ts:137-158`) y términos revisados a mano antes de entrar a la lista. Ejemplo verificado: `polotecnologico.net/robots.txt` no tiene restricciones para `*`, fuera de `wp-admin` y carrito, y publica sitemap. Los términos de cada sitio no se revisaron todavía: es una tarea de la tanda 2 | M–L | Medio: páginas de equipo desactualizadas. Se mitiga exigiendo un hecho fechado de los últimos 24 meses para `professional_hook` |
| C4 | **OpenStreetMap Overpass** (`office=it`, `office=company`, `amenity=coworking`, universidades, con etiqueta `website`, dentro del área del escalón) | Descubre organizaciones locales con sitio → igual que C3. Sirve sobre todo para el modo leads (empresas) | Unas 10.000 consultas por día y menos de 1 GB por día; 429 y 504 si se excede (dev.overpass-api.de/overpass-doc/en/preface/commons.html). Licencia ODbL: atribución. **1 consulta por ciudad y escalón por semana**, cacheada en `repme_geo_cache` | M | Bajo legal; rendimiento sin medir (más círculo 2 que 1) |
| C5 | **GDELT DOC 2.0** (1 consulta por corrida: tema y ciudad, `sourcecountry:AR`) | Descubre: notas locales recientes. La nota la lee el lector con `safe-fetch` y `robots`, y los nombres salen de una extracción chica por `callAI` sin web. Evidencia fechada: `seendate` | Responde 429 con "limit requests to one every 5 seconds". El modo `artlist` mira solo **los últimos 3 meses** de la ventana (blog.gdeltproject.org/doc-2-0-updates-1-5-year-searching-and-updated-mobile-interface). La documentación oficial vigente no se pudo verificar. **Corrección de paso:** `signals.ts:81` pide `timespan=6months`, y `signals.ts:113` hace una consulta GDELT por persona en ráfaga, lo que probablemente choca con el límite: pasar a una sola consulta por corrida | S–M | Cobertura parcial de medios argentinos (sin medir) |
| C6 | **RSS y sitemaps de medios locales** (lista curada por ciudad: diarios, portales de tecnología y newsletters con RSS público) | Descubre como C5, con mejor cobertura local: notas de "emprendedores", "startups" o "IA" de los últimos 90 días | Por sitio: `robots.txt` y términos. Solo se lee el feed y la nota, sin guardar el HTML. Los términos de cada medio no se verificaron: se hace en la tanda 3 | M | Medio: atribución de cargos; se exige un segundo hecho para `identity` |
| C7 | **Wikidata SPARQL** (ocupación P106 más empleador P108 o residencia P551 en el área) | Descubre: académicos, figuras públicas y conectores. Evidencia: ítem con fuente | 60 s de cómputo por minuto por cliente, 30 errores por minuto, 5 consultas en paralelo por IP, 429 con `Retry-After`, User-Agent obligatorio (mediawiki.org/wiki/Wikidata_Query_Service/User_Manual). Datos CC0 | S | Bajo rendimiento para practicantes; útil en ring 2 y 3 |
| C8 | **Datos abiertos AR**: Registro Nacional de Sociedades (datos.gob.ar/dataset/justicia-registro-nacional-sociedades, CC-BY 4.0, mensual) | **Solo modo leads:** empresas por tipo y fecha. **No se usan los nombres de autoridades** (finalidad distinta, ley 25.326) | Licencia CC-BY 4.0 verificada en el listado. Ojo: el recurso de autoridades es de la IGJ (sobre todo CABA), así que para Rosario la cobertura es baja (sin medir) | M | Legal: se usa solo razón social y sitio → lector |
| C9 | **Nominatim** (ya está en `signals.ts`) | Solo verifica la ubicación de una organización: no descubre | 1 pedido por segundo; scripts periódicos: 4 por minuto; caché obligatoria; prohibido descargar todos los POI de un área (operations.osmfoundation.org/policies/nominatim). Para descubrir se usa C4, nunca Nominatim | – | Ya se usa así |

**Descartadas o postergadas (con motivo verificado):**
- **Luma (luma.com):** su `robots.txt` no bloquea a otros bots, pero los términos dicen "you must not access the Service by any means other than our publicly supported interfaces" (luma.com/terms). **Descartada.** Además, `luma.com` y `lu.ma` deben agregarse a `NEVER` en `page-reader.ts:20-28` (hoy no están; ya aparecen en catálogos según MOTOR-opus).
- **Meetup, Eventbrite y Sessionize como páginas:** ya están en `NEVER`. Como API, ver la sección D.
- **ORCID Public API:** licencia "non-commercial"; prohíbe usarla en un producto que genere ingresos (info.orcid.org/public-client-terms-of-service). **Descartada** mientras RepMe pueda cobrar.
- **OpenAlex:** desde febrero de 2026 pide clave (gratis, con 1 USD por día de presupuesto) (developers.openalex.org/guides/authentication). Útil solo para objetivos académicos. **Postergada:** entra como fuente "gratis con clave" si aparece un usuario con ese perfil.
- **Wikipedia:** baja densidad de practicantes locales; Wikidata cubre lo mismo de forma estructurada. Postergada.
- **Common Crawl:** su índice permite buscar por URL, no por texto completo. Esfuerzo L para un rendimiento incierto. Postergada.
- **Registros de personas** (padrones, matrículas con datos personales): fuera de alcance por finalidad.

**Orden gratuito:** C1, después C2 y la corrección de C5, después C4 con C3, después C6 y C7. C8 queda para cuando exista el modo leads.

---

## D. Fuentes pagas por API, una por una

**Regla:** nosotros no creamos cuentas ni claves. Cada una la crea el dueño, con tope de gasto en el proveedor, y la carga en Vercel. Cada proveedor entra solo a su propia prueba (sección F.3), con su decisión registrada en `MOTOR-LOG.md`.
**Referencia actual:** web_search de OpenAI cuesta **10 USD por cada 1.000 llamadas, más los tokens de contenido a tarifa del modelo**; gpt-5.4-mini cuesta 0,75 / 0,075 / 4,50 USD por millón de tokens (developers.openai.com/api/docs/pricing). Esto coincide con `repme_pricing`, que se puede marcar como confirmado. Una pasada de research cuesta hoy ≈0,07 USD.

**Cómo se usa una API paga:** reemplaza **la parte de descubrir** de una pasada (encontrar URLs de personas y de páginas de equipo), no la verificación.
- Los resultados (URL y snippet) entran como pistas y van a la evaluación sin web.
- El lector de páginas lee los sitios propios.
- Así se ahorran los tokens de contenido de web_search, que son ≈20k por pasada (PLAN-COSTOS §1).

| Orden | Proveedor | Precio verificado | Términos relevantes | Calidad esperada en AR | Qué crea el dueño | Criterio sí/no |
|---|---|---|---|---|---|---|
| P1 | **Brave Search API** (índice propio) | **5 USD por cada 1.000 pedidos**, 5 USD de crédito gratis por mes, 50 pedidos por segundo, prepago con tarjeta (api-dashboard.search.brave.com/app/plans) | Los términos generales **prohíben guardar resultados más allá del almacenamiento transitorio**; guardarlos requiere un plan con "storage rights" que no tiene precio publicado (api-dashboard.search.brave.com/terms-of-service y community.brave.app). **Mitigación:** no se persiste el resultado de Brave, solo la pista que **nuestro** lector confirmó en la página real. **Hay que confirmarlo con Brave o con el abogado** | Índice propio, sin medir en español local | Cuenta y tarjeta, con tope de gasto mensual | **Sí** si, con 10 corridas en ciudades agotadas: +1,5 viables nuevas por corrida o más sobre el control, costo por viable nueva incremental de 0,03 USD o menos, 0 identidades erróneas en la muestra revisada y 80 % o más de seleccionadas con canal de confianza alta |
| P2 | **Exa** (búsqueda semántica) | Búsqueda `auto`/`fast` a **7 USD por cada 1.000** (hasta 10 resultados) y `instant`/`lite` a 4 USD; contenidos a 1 USD por cada 1.000 páginas; 10 USD de crédito gratis por mes (exa.ai/pricing) | ToS §4.2(a): prohíbe copiar o distribuir información obtenida del servicio salvo caché temporal o permiso. §1.2(c): Exa obtiene licencia perpetua sobre **inputs y outputs**, así que **no se le manda ningún dato del usuario**, solo tema y lugar. §4.2(j) prohíbe raspar el servicio (exa.ai/terms, PDF leído). **Nunca la categoría de perfiles de personas** (indexa LinkedIn): se usa `excludeDomains` con la lista `NEVER` | Buena para "páginas de equipo o charlas de X en Y" (sin medir) | Cuenta (el crédito gratis no pide tarjeta) | Igual que P1. Entra solo si P1 no alcanza la meta, o si suma al menos +1 viable por corrida sobre P1 |
| P3 | **Tavily** | 1.000 créditos gratis por mes; **0,008 USD por crédito**; búsqueda básica 1 crédito y avanzada 2 (tavily.com/pricing, docs.tavily.com/documentation/api-credits) | Términos **no verificados** en esta revisión | Sin medir | Cuenta | Solo como alternativa si P1 o P2 fallan por términos. Es más cara que Brave (8 USD por cada 1.000) |
| P4 | **Serper** (resultados de Google) | 2.500 consultas gratis; 50 USD por 50.000 (**1 USD por cada 1.000**); créditos válidos 6 meses (serper.dev) | Revende resultados de Google: **riesgo de términos de Google** que heredamos de forma indirecta; los términos de Serper no se verificaron. **No se recomienda** sin revisión legal | Probablemente la mejor cobertura local | Cuenta | Postergada hasta que el abogado opine |
| P5 | **Google Places API (New)**, **solo modo leads** | Text Search Pro: **32 USD por cada 1.000**, 5.000 gratis por mes; Place Details Essentials: 5 USD por cada 1.000, 10.000 gratis; IDs Only sin costo (developers.google.com/maps/billing-and-pricing/pricing) | Se puede guardar solo `place_id` (indefinido) y lat/lng por 30 días; el resto no se guarda y hay atribución obligatoria (developers.google.com/maps/documentation/places/web-service/policies). Encaja: se guarda `place_id`, se vuelve a pedir el sitio web y lo lee el lector | Muy buena para negocios locales | Proyecto de Google Cloud con facturación | **Sí** (en leads) si 60 % o más de los negocios devueltos tienen sitio legible por el lector y el costo por lead viable es de 0,02 USD o menos. Para networking no aporta personas |
| P6 | **Verificación de email**, solo para VERIFICAR | Hunter: 0,5 crédito por verificación; plan gratis de 50 créditos por mes (≈100 verificaciones); Starter a 49 USD por mes (hunter.io/pricing). ZeroBounce: 100 gratis por mes; mínimo de 39 USD por 2.000 (zerobounce.net/email-validation-pricing) | **Hunter y ZeroBounce también son bases de emails.** Mandarles emails de terceros los transfiere a un proveedor que opera como broker. **Decisión:** primero una verificación **propia y gratis** (registro MX del dominio y dominio no desechable, con DNS y sin conexión SMTP). El verificador pago solo si el rebote medido supera el 5 %, y después de la revisión legal | – | Cuenta (después) | Sí solo si el rebote medido supera el 5 % y el abogado aprueba al encargado |
| – | **Meetup API** | Requiere suscripción **Meetup Pro** para crear clientes OAuth; aun así la aprobación no está garantizada; GraphQL desde febrero de 2025 (help.meetup.com, artículos 41453576628749 y 41467209211917). Precio de Pro no verificado | Acceso limitado y discrecional | – | – | **No**, por ahora: costo fijo e incierto para un "por qué ahora" que GDELT y RSS dan gratis |
| – | **Eventbrite API** | La búsqueda pública de eventos se cerró en diciembre de 2019; hoy solo da eventos propios (eventbrite changelog y groups.google.com/g/eventbrite-api) | – | – | – | **No**: no sirve para descubrir |
| – | **Sessionize API** | No tiene búsqueda global: el endpoint lo crea cada organizador y Sessionize lo trata como un secreto (sessionize.com/playbook/api) | Usar endpoints filtrados sería un abuso | – | – | **No** |
| – | **Bing Search API** y **Google Custom Search JSON API** | Bing se retiró el 11/08/2025 (learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement). Google CSE está cerrado a clientes nuevos y se discontinúa el 01/01/2027 (developers.google.com/custom-search/v1/overview) | – | – | – | **No disponibles** |

**Orden de prueba pago:** P1 Brave, después P2 Exa (solo si hace falta), después P5 Places (cuando exista el modo leads). P6 solo con un rebote medido. P3 y P4 quedan como plan B.
Por qué Brave primero:
- Es la más barata por consulta entre las que tienen índice propio (0,005 contra 0,01 + tokens de OpenAI).
- Sus términos de almacenamiento se pueden cumplir con nuestro diseño (no persistir resultados).
- Es el plan B natural si OpenAI sube el precio de web_search.

---

## E. Arquitectura

### E.1 Módulo `src/lib/discovery/`

```
src/lib/discovery/
  types.ts        // Lead, DiscoverySource, DiscoveryQuery, SourceStats (puro)
  run.ts          // runDiscovery(): paralelismo, presupuestos, degradación silenciosa (puro, fetchers inyectados)
  prefilter.ts    // filtros deterministas, dedupe contra historial y ranking de pistas (puro)
  seeds.ts        // pistas → catálogo de fuentes y bloque <seeds> para la evaluación (puro)
  sources/github.ts, overpass.ts, gdelt.ts, rss.ts, wikidata.ts, directories.ts, leads-registry.ts
  sources/brave.ts, exa.ts   // pagas: inertes si falta la clave o el interruptor
src/lib/geo-steps.ts       // escalones E0–E3, goalPlaces(), área por escalón (puro + caché)
```

**Interfaces (diseño):**
```ts
type GeoStep = 0 | 1 | 2 | 3;
type DiscoveryQuery = {
  topics: string[];                 // de specialties/skills/goal SIN lugares (goalPlaces)
  area: { name: string; admin1: string | null; country: string; lat: number; lon: number; step: GeoStep; places: { name: string; km: number }[] };
  lang: 'es' | 'en' | 'pt';
  exclude: { names: Set<string>; keys: Set<string>; domains: Set<string>; emails: Set<string> };
};
type LeadEvidence = { url: string; claim: string; date: string | null; kind: 'identity' | 'location' | 'professional_hook' | 'business_signal' };
type Lead = {
  source: SourceId; key: string;   // identity_key-compatible (host+path del perfil o nombre|org)
  name: string; org: string | null; role: string | null; place: string | null;
  homepage: string | null;          // sitio propio → lector de páginas; nunca una red social (NEVER)
  evidence: LeadEvidence[];         // cada URL será una Source del catálogo
  score: number;                    // del prefiltro determinista, no del modelo
};
type DiscoverySource = {
  id: SourceId; paid: boolean; envKey?: string;          // clave requerida (pagas, token GitHub)
  budget: { maxRequests: number; maxMs: number };
  discover(q: DiscoveryQuery, io: { json: JsonFetcher; page: Fetcher; signal: AbortSignal }): Promise<Lead[]>;
};
type SourceStats = { id: SourceId; requests: number; leads: number; after_prefilter: number; ms: number; error: string | null; truncated: boolean };
```
- `JsonFetcher` y `Fetcher` son los que ya existen (`signals.ts:16`, `page-reader.ts:14`). `httpJson` (`signals.ts:34`) se generaliza a `jsonFetcher(allowedHosts)`. La lista de hosts va por fuente: el fetcher no se puede apuntar a otro lado.
- Las fuentes pagas reciben un fetcher con cabecera de clave que lee `env.server.ts`. **La clave nunca se loguea.**
- `run.ts` corre `Promise.allSettled` con un presupuesto global de **10 s** y uno por fuente. Una fuente que falla o se pasa de tiempo devuelve `[]` y su `SourceStats.error` (código, nunca el contenido). **Nunca simula.**

### E.2 Registro de pistas: migración `013_discovery.sql`

```sql
create table public.repme_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_key text not null,                 -- compatible con identity_key
  source text not null,                   -- 'github' | 'overpass' | 'gdelt' | 'rss' | 'wikidata' | 'directory' | 'research' | 'brave' | 'exa'
  full_name text not null, organization text, role text, place text,
  homepage_url text,                      -- solo https y nunca hosts NEVER (check en código)
  evidence jsonb not null default '[]',   -- [{url, claim(≤200), date, kind}] sin emails ni teléfonos
  geo_step smallint not null default 0,
  status text not null default 'new' check (status in ('new','evaluated','discarded','promoted')),
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  run_id uuid,
  unique (user_id, lead_key)
);
alter table public.repme_leads enable row level security;
create policy read_lead on public.repme_leads for select to authenticated using ((select auth.uid()) = user_id);
-- escrituras: solo service role (como repme_geo_cache, 002_search_radius.sql)
create index on public.repme_leads (user_id, status, last_seen desc);
alter table public.repme_profiles add column if not exists search_state jsonb not null default '{}';
alter table public.repme_opportunities add column if not exists discovery_source text;  -- de qué fuente salió la fila
```
- **Sin PII innecesaria.** No se guardan emails, teléfonos, fotos ni HTML. Los canales viven solo en `repme_opportunities`, como hoy.
- **Retención.** Se agrega `delete from repme_leads where expires_at < now()` al cron (`maintenance.ts`, junto a `RETENTION_DAYS = 90`, `:8`). Se agrega al README y a la política de privacidad.
- **Resultados de Brave y Exa.** La pista se escribe **solo** después de que el lector confirmó la página (la URL es entonces nuestra observación). Así se respeta el "no almacenamiento" de esos proveedores.
- **Sin LinkedIn.** No se guardan pistas a partir de perfiles de LinkedIn del catálogo. MOTOR-opus lo proponía; se rechaza para mantener limpia la regla de no usar LinkedIn como fuente.
- `search_state = { [areaKey:goalHash]: { step, steps: { "0": { runs: [{at, nv, sat}], exhausted_at } , ... } } }`. Se guardan las últimas 5 corridas por escalón.

### E.3 Cómo entra al embudo (antes de gastar web_search)

```
t=0 ┌ runDiscovery (gratis, ≤10 s): leads-registry + github + overpass/directorios (caché semanal) + gdelt (1) ┐
    └ research ring1 (web_search, 4 llamadas) ─────────────────────────────────────────────────────────────┘
t≈10 s  prefilter: dedupe contra el historial COMPLETO (nombre, identity_key, email, dominio propio), tema (tokens de
        specialties/skills), recencia (hecho de ≤24 meses), lugar dentro del escalón → top 8 pistas
        ¿4 o más pistas? → "evaluación de semillas": la misma evaluación (BatchSchema, evalPromptFor) SIN web, con <seeds>
                            y su catálogo; reemplaza a ring2 (≈0,015–0,02 USD en lugar de ≈0,07)
        ¿menos de 4? → ring2 como hoy
t≈35 s  merge → lector de páginas (sitio propio de las pistas: `homepage`) → re-decide (ya existe, run-agent.ts:187-217)
        ¿sat ≥ 0,5 y nViable < 5? → ola 2 = research en el siguiente escalón (B.3), no ring3
        señales (signals.ts) y borradores solo para las elegidas (como hoy)
```

**Cambios concretos de código (para la implementación):**
- **Exclusión antes de evaluar** (MOTOR-opus, cambio 2): se filtra la lista estructurada antes de `callAI` de evaluación, en `analyze`, `run-agent.ts:90-111`. Para las pistas, el filtro está en `prefilter.ts`. El historial se lee completo, sin el tope de 120/30 (`run-agent.ts:137-144`), con selección de `identity_key, full_name, email` y el dominio del sitio propio.
- **Pista a candidato.** Cada `LeadEvidence.url` se vuelve `Source { id: 'd1'… }` en un catálogo propio de la pasada de semillas.
  - `identity` (`opportunity-score.ts:62`) necesita `profile_source_id` en el catálogo: para GitHub es `html_url`; para directorios, la página de equipo.
  - `local` necesita evidencia `location`: para GitHub es el campo `location` citado con su URL, y "Rosario" a secas no alcanza si company o bio apuntan a otro país (prefiltro).
  - El canal **solo** sale del lector (`observed`, procedencia `page`) o de web_search. El email del JSON de GitHub se descarta en el adaptador y nunca llega a la evaluación.
- **Presupuestos:**
  - Global de descubrimiento: 10 s y, como máximo, 25 pedidos HTTP por corrida.
  - GitHub: 2 búsquedas y 8 `users/{login}` (sin token entran en 60 por hora solo con pocas corridas por hora; **con token gratis del dueño, 5.000 por hora**).
  - Overpass: 1 por ciudad, escalón y semana (caché).
  - GDELT: 1 por corrida, con 5 s de separación global.
  - Brave y Exa: 2 consultas por corrida, con un tope mensual en `repme_settings`.
  - Las extracciones de nombres por `callAI` (C3, C5 y C6): como máximo 2 por corrida, `kind: 'extract'`, sin web.
- **Interruptores.**
  - En `repme_settings` (`005_signup_access.sql:27`, ya editable desde Admin) queda solo el corte general `discovery_mode` (`off` | `shadow` | `on`) y `geo_auto`.
  - El estado, el modo y el tope **por fuente** viven en `repme_source_settings`, y las preferencias del usuario en `repme_profiles.source_prefs` (sección J).
  - Todo se cambia sin redeploy.

### E.4 Medición por fuente

- **`timings`.** Se agrega una entrada `{ label: 'disc:<fuente>', requests, leads, after_prefilter, ms, error }` por fuente. Las filas llevan `discovery_source`.
- **Admin, Uso y costos, sección "Fuentes".** Por fuente y en 30 días muestra:
  - pistas;
  - evaluadas;
  - aprobaron identidad;
  - aprobaron local;
  - viables;
  - seleccionadas;
  - % con canal directo de confianza alta;
  - USD atribuibles (las pasadas de semillas y extracción llevan `label` con la fuente en `repme_usage_log`);
  - **USD por viable nueva**.
- **Precisión** del set dorado (F.2) por fuente.

---

## F. Pruebas, despliegue y vuelta atrás

### F.1 Unitarias (sin red ni OpenAI; entran en `npm run check`)

- `scripts/test-discovery.ts`, con fetchers falsos y fixtures en `scripts/fixtures/discovery/*.json` (respuestas reales anonimizadas). Casos:
  - GitHub: usuario con `location: "Rosario, Santa Fe"` → pista. `"Rosario"` con company en otro país → descartado. Email de la API → nunca llega a la pista. 403 o 429 → `[]` con error, sin lanzar.
  - Overpass: 429 o 504 → `[]`.
  - GDELT: texto "limit requests" en lugar de JSON → `[]`.
  - Presupuesto vencido → `truncated`.
  - Host fuera de la lista → `null`.
- `scripts/test-prefilter.ts`: dedupe por nombre con tildes, por `identity_key`, por email y por dominio; tema; recencia; orden estable.
- `scripts/test-geo-steps.ts`: escalones, `goalPlaces`, el `Area` de E2 con km propios, agotamiento con sus umbrales y el decaimiento de 21 días.
- `scripts/test-seeds.ts`: pista → catálogo → `decide` con una evaluación grabada (fixture). La pista **sin** evidencia `location` se rechaza en `local`, y la que trae un canal desde la API sigue sin canal.
- Modo `REPME_DEV_FIXTURES=1`: el descubrimiento no hace red y devuelve pistas ficticias `*.example`, marcadas como ya marca `dev-fixtures`.

### F.2 Set dorado

- 30 personas que el dueño etiqueta una vez:
  - si es real;
  - si es local, y de qué localidad;
  - el círculo 1, 2 o 3;
  - si el canal es correcto.
  
  Salen de corridas reales de 3 ciudades (Rosario, Córdoba y Mendoza).
- Se guarda en un archivo **local ignorado por git** (`scripts/golden/` en `.gitignore`), porque tiene nombres de terceros. Los informes usan solo iniciales.
- **Métrica:** precisión de identidad y de lugar por fuente. **Piso: 0 identidades equivocadas** en las seleccionadas revisadas, y 80 % o más de seleccionadas con canal de confianza alta (CLAUDE.md, revisión de costos, punto 4).

### F.3 A/B con tope de gasto (cada uno necesita la aprobación del dueño)

- **AB-1, gratuitas.** Tope de 2 USD.
  - Control: el motor A actual.
  - Variante: A más descubrimiento (C1, C2 y C5), evaluación de semillas, exclusión previa y ola 2 por escalón.
  - Corridas: 4 en Rosario (agotada) y 2 en una ciudad chica fresca (por ejemplo, Rafaela o Venado Tuerto) por brazo. Son 12 corridas a ≈0,15 USD.
  - **Criterio de adopción:** 5 o más viables en 5 de 6 corridas de la variante; costo medio de 0,15 USD o menos; precisión del set dorado igual o mejor; 80 % o más con canal de confianza alta.
- **AB-2, directorios y Overpass (C3 y C4).** Tope de 1 USD, con el mismo criterio.
- **AB-P1, Brave.** Tope de 1 USD de OpenAI más 1 USD de Brave. Variante: AB-1 más Brave en vez de ring1 cuando la ciudad está agotada. Criterio de la sección D.
- **AB-P2, Exa.** Igual que AB-P1, solo si AB-P1 no llegó a la meta.
- Antes de las corridas, el **modo sombra** (`discovery_mode = shadow`) mide durante 1 o 2 días, gratis, cuántas pistas nuevas trae cada fuente sin afectar el resultado. Con eso se decide si vale la pena el A/B.

### F.4 Despliegue en etapas

1. Migración 013 y código con `discovery_mode = off` (sin cambio visible).
2. `shadow`: descubre y registra el embudo, sin alimentar candidatos.
3. `on` solo para el dueño (con el interruptor existente, como el motor B, `run-agent.ts:118`).
4. `on` para la beta, una fuente a la vez (`discovery_sources`).
5. Pagas: cada proveedor solo después de su A/B, con tope mensual.

Antes de cada etapa: `npm run check` y `npm run build`, después push a `main` y `vercel deploy --prod --yes`.

### F.5 Vuelta atrás

- **Inmediata y sin redeploy:** `discovery_mode = off` o quitar una fuente de `discovery_sources` en `repme_settings`. La ampliación geográfica tiene su propio `geo_auto = false`.
- **Código:** `git revert` del commit de la tanda.
- **Migración 013:** es aditiva (tabla y columnas nullable o con default), así que no hace falta revertirla. Si hiciera falta, se borra `repme_leads` y se dejan las columnas sin uso.
- **Pagas:** quitar la clave en Vercel deja el adaptador inerte.

---

## G. Cronograma por tandas (gratuitas primero; pagas una por una)

| Tanda | Contenido | Esfuerzo | Requiere al dueño |
|---|---|---|---|
| **T0** | Exclusión **antes** de evaluar contra el historial completo, métricas `sat`/`nv` en `timings` y fix de GDELT (1 consulta por corrida, 3 meses). `luma.com`/`lu.ma` a `NEVER` | 1 d | Nada |
| **T1** | `geo-steps.ts` (E0–E2 automáticos, E3 con clic), `goalPlaces` y neutralización del objetivo, `search_state`, ola 2 por escalón en vez de ring3, banners y badges | 2–3 d | Aprobar AB-1 (parte geo) |
| **T2** | Migración 013 (sección J.5 incluida), **catálogo `sources/catalog.ts` y pantalla Ajustes → Fuentes (J.2–J.4) con Admin → Fuentes sin carga de claves**, `discovery/` (run, prefilter y seeds), C1 (registro y reintento de `pending_contact`), C2 GitHub, evaluación de semillas y modo sombra | 4–5 d | **Crear un token gratis de GitHub** (fine-grained, sin permisos, solo lectura pública) y aprobar AB-1 (≈2 USD) |
| **T3** | C4 Overpass y C3 directorios curados (Rosario, Córdoba y Mendoza: revisión de `robots` y términos sitio por sitio) con extracción de nombres por `callAI` | 3 d | Aprobar AB-2 (≈1 USD); opcional: sumar instituciones que conozca |
| **T4** | **Módulo de noticias locales por ciudad (K.2, reemplaza a C6)**: lista curada versionada, detección automática de medios y feeds, feeds institucionales (polos, clústeres, universidades), medio sumado por el usuario y extracción de nombres; más C7 Wikidata (ring 2 y 3) | 4 d | Aprobar AB-N (≈1 USD, pregunta I.6) |
| **T4b** | **OpenAlex** (K.4): autores por ciudad de su institución, solo para objetivos académicos o de I+D | 1 d | Crear la clave gratis de OpenAlex (pregunta I.7) |
| **T5** | **Carga y rotación de claves en Admin (J.3)**, topes por fuente aplicados en el motor, y **P1 Brave**: adaptador, AB-P1 y decisión | 2 d + prueba | Crear la cuenta de Brave con tarjeta y tope; aprobar AB-P1 (≈2 USD) |
| **T6** | **P2 Exa**, solo si T5 no llega a la meta | 1 d + prueba | Crear la cuenta de Exa; aprobar AB-P2 |
| **T7** | Modo leads: C8 datos abiertos y **P5 Google Places** | 3 d | Proyecto de Google Cloud con facturación |
| **T8** | Verificación MX propia (gratis). P6 pago solo si el rebote supera el 5 % | 0,5 d | Opinión del abogado |
| **T9** | Sombra de **Currents API** (K.3) contra GDELT y el módulo de noticias; IGJ y Crossref solo para verificar (K.4) | 1 d | Crear la cuenta gratis de Currents (pregunta I.8) |

Cada tanda termina con su registro en `docs/MOTOR-LOG.md` (antes → después, costo, decisión), la actualización del README y, si cambia el costo, `docs/PLAN-COSTOS.md`.

**Costo esperado** (estimado, sin medir; se valida en AB-1):
- ring1 ≈0,07;
- evaluación ≈0,015;
- evaluación de semillas ≈0,02;
- extracción ≈0,005;
- ola 2 por escalón ≈0,06 × 35 % ≈ 0,02.

**Total: ≈0,13 USD.** Con Brave reemplazando a ring1 en ciudades agotadas, ≈0,08–0,10.

---

## H. Riesgos legales y éticos (lo que tiene que revisar un abogado)

1. **GitHub, política de uso aceptable §7 y §8.** Prohíbe usar información del servicio "for spamming purposes, including … sending unsolicited emails to users", y limita el uso de datos personales al fin autorizado. Mitigaciones:
   - el email de GitHub nunca se usa;
   - el canal sale solo del sitio propio de la persona;
   - el mensaje es 1 a 1, lo revisa y lo manda el usuario, y lleva una salida fácil.
   
   **Para el abogado:** si descubrir a alguien por GitHub y escribirle a su email publicado en **su** sitio sigue cayendo en §7.
2. **Ley 25.326 (AR), RGPD y LGPD: base legal para tratar datos profesionales públicos.**
   - AR: excepción de consentimiento por fuentes de acceso público irrestricto.
   - RGPD: interés legítimo, con su test de ponderación documentado.
   - LGPD: interés legítimo y datos de acceso público (art. 7).

   **Para el abogado:** confirmar cada base y si hace falta registrar la base de datos ante la AAIP. Estas referencias a artículos no se verificaron en esta revisión.
3. **Deber de informar en el primer contacto** (RGPD art. 14 para personas en la UE; criterio análogo en LGPD). **Para el abogado:** si el primer mensaje debe decir de dónde salió el dato y cómo pedir no ser contactado. Propuesta técnica: una línea opcional al pie y el "no contactar" ya existente.
4. **Modo leads y prospección comercial.** El tratamiento con fines de publicidad tiene reglas propias en la ley 25.326 (derecho a pedir el retiro). WhatsApp como segundo canal comercial podría caer en el Registro Nacional No Llame (ley 26.951), que no se verificó. **Para el abogado, antes de activar el modo leads.**
5. **Términos de proveedores:**
   - Brave: no guardar resultados sin un plan con storage rights.
   - Exa: §4.2(a) sobre copia y almacenamiento, y §1.2(c), licencia sobre inputs y outputs.
   - Google Places: solo `place_id`.
   - Serper: depende de los términos de Google.

   **Para el abogado:** si nuestro diseño (no persistir resultados; persistir solo lo que nuestro lector observó) cumple con Brave y Exa.
6. **Verificadores de email (Hunter y ZeroBounce):** son también bases de emails. Usarlos implica transferir datos de terceros a un encargado. Por ahora no se usan; hay alternativa propia por MX.
7. **Scraping de directorios y medios:** solo con `robots.txt` y términos revisados por sitio, User-Agent honesto (`safe-fetch.ts:31`, página `/bot`), sin evadir bloqueos (ya es la regla de `safe-fetch`) y sin guardar HTML.
8. **Ética de la ampliación:** no presentar a alguien de otra ciudad como local. Se mitiga con la puerta `local` sin cambios y el badge de km.
9. **Retención y borrado:** pistas a 90 días, "no contactar" respetado también en `repme_leads` (se excluye en el prefiltro) y borrado en cascada con la cuenta.

---

## I. Preguntas abiertas que bloquean (el resto ya está decidido arriba)

1. **Gasto de pruebas:** ¿aprobás AB-1 (tope de 2 USD) y AB-2 (tope de 1 USD) de OpenAI? CLAUDE.md exige permiso para cada búsqueda real.
2. **Token de GitHub:** ¿creás un token fine-grained gratis, sin permisos (solo lectura pública), y lo cargás en Vercel como `GITHUB_TOKEN`? Sin él, GitHub entra en 60 pedidos core por hora por IP y solo sirve en modo sombra.
3. **Riesgo de GitHub antes del abogado:** ¿aceptás activar GitHub como fuente de **descubrimiento** (sin usar nunca su email, con el canal tomado solo del sitio propio) mientras se espera la opinión legal del punto H.1? ¿O queda en sombra hasta tenerla?
4. **Set dorado:** ¿podés etiquetar 30 personas, unos 30 minutos, antes de AB-1? Sin eso no se puede medir la precisión por fuente y el criterio de sí o no queda cojo.
5. **Pagas, desde T5:** cuando llegue el momento, ¿creás la cuenta de Brave con tarjeta y un tope mensual (sugerido: 10 USD) y aprobás AB-P1 (≈2 USD en total)?

Nuevas, del anexo K (el resto de K ya está decidido):

6. **AB-N, noticias locales (T4):** ¿aprobás un tope de 1 USD de OpenAI para medir el módulo de noticias? La extracción de nombres usa `callAI` sin web (≈0,003–0,005 USD por corrida) y la prueba son 6 corridas por brazo en Rosario, Córdoba y una ciudad chica.
7. **Clave de OpenAlex (T4b):** ¿creás la clave gratis de OpenAlex (presupuesto gratis de 1 USD por día que da el propio OpenAlex; si pide tarjeta no está verificado) y la cargás en Vercel como `OPENALEX_API_KEY`? Sin ella la fuente queda en "Necesita clave".
8. **Currents API en sombra (T9):** ¿creás la cuenta gratis de Currents (su plan gratis permite uso comercial con atribución) y cargás `CURRENTS_API_KEY`? Solo mide en sombra; no se paga ningún plan sin otra aprobación.

---

## J. Todas las fuentes en Ajustes (interfaz y datos)

**Requisito del dueño:** todas las fuentes, gratuitas y pagas, figuran en Ajustes. Un solo catálogo en código es la fuente de verdad para el motor, la telemetría y la pantalla.

### J.1 Catálogo único: `src/lib/sources/catalog.ts` (puro, sin I/O, importable desde cliente y servidor)

```ts
type SourceId = 'openai_web' | 'page_reader' | 'signals_github' | 'signals_wikidata' | 'signals_gdelt' | 'signals_osm'
  | 'leads_registry' | 'github' | 'overpass' | 'directories' | 'gdelt' | 'rss' | 'wikidata' | 'opendata_ar'
  | 'brave' | 'exa' | 'tavily' | 'serper' | 'google_places' | 'email_mx' | 'hunter'
  // anexo K: activas o en sombra
  | 'news_local' | 'inst_feeds' | 'openalex' | 'currents' | 'crossref' | 'igj'
  // anexo K: visibles en "No usadas" con su motivo (rejected)
  | 'google_news' | 'newsapi' | 'gnews' | 'mediastack' | 'newsdata' | 'x' | 'bluesky' | 'mastodon' | 'reddit'
  | 'youtube' | 'stackexchange' | 'devto' | 'huggingface' | 'producthunt' | 'podcastindex' | 'substack' | 'medium'
  | 'linkedin' | 'meta' | 'tiktok' | 'orcid' | 'semantic_scholar' | 'google_scholar' | 'common_crawl'
  | 'luma' | 'meetup' | 'eventbrite' | 'sessionize' | 'inpi_ar' | 'opencorporates';
type SourceDef = {
  id: SourceId;
  nameKey: string; purposeKey: string; privacyKey: string;          // claves i18n (sources.*)
  tier: 'free' | 'free_key' | 'paid';                                // free_key = gratis pero con clave (token de GitHub, OpenAlex)
  role: ('discover' | 'dated_evidence' | 'location' | 'channel' | 'verify')[];
  modes: ('networking' | 'leads')[];
  countries: 'all' | string[];                                       // p. ej. ['AR'] para opendata_ar
  required: boolean;                                                 // true: el motor no funciona sin ella (openai_web, page_reader)
  userToggle: boolean;                                               // el usuario puede apagarla para sus búsquedas
  defaultState: 'active' | 'off' | 'testing';                        // estado de fábrica; el dueño lo pisa en repme_source_settings
  keyEnv?: string;                                                   // nombre de la variable de entorno (nunca el valor)
  unitPrice?: { pricingKey: string };                                // fila de repme_pricing (p. ej. 'brave:search'), con confirmed
  estCostPerRunUsd: number;                                          // estimación mostrada; la cifra real sale de la telemetría
  terms: { url: string; checkedAt: string; robots: boolean; notes: string };   // URL y fecha de la sección C/D
  rules: string[];                                                   // p. ej. ['never_email_from_api', 'no_result_storage']
  rejected?: { reasonKey: string };                                  // fuentes descartadas (Luma, ORCID, Eventbrite…): visibles como "no usada" con motivo
};
export const SOURCES: readonly SourceDef[];
```
- **El motor lee el catálogo.** `runDiscovery` toma las fuentes de `SOURCES` filtradas por estado efectivo (J.4); no hay listas paralelas. `DiscoverySource.id` (E.1) es un `SourceId`. Las fuentes que hoy ya existen (web_search, lector de páginas y señales de `signals.ts`) entran al catálogo sin cambiar su comportamiento: así también figuran en Ajustes.
- **La telemetría usa el mismo `id`.** Lo usan `timings` (`disc:<id>`), `repme_opportunities.discovery_source`, `repme_usage_log.context.source` y `repme_source_stats_daily` (J.5).
- **Test** (`scripts/test-sources-catalog.ts`):
  - ids únicos;
  - toda fuente `paid` o `free_key` tiene `keyEnv`;
  - toda `paid` tiene `unitPrice`;
  - toda fuente tiene sus claves i18n en es y en;
  - ninguna fuente activa tiene host en `NEVER` (`page-reader.ts:20`);
  - las fuentes `rejected` nunca pueden estar `active`.

### J.2 Pantalla Ajustes → "Fuentes" (`src/components/repme/Settings.tsx` y un componente nuevo, `SourcesCard.tsx`)

Es una sección nueva en `Settings.tsx`, después de Gmail. Sigue el mismo patrón de `Card`, `Chip` y `role="status"` que ya usa el archivo (`Settings.tsx:43-88`).

**Estructura:**
1. **Encabezado** "Fuentes de búsqueda" y una línea explicativa: "RepMe solo usa fuentes públicas y profesionales. Nunca LinkedIn ni redes sociales, nunca bases compradas."
2. **Grupo "Gratuitas"** (`<h3>`) con una tarjeta por fuente:
   - nombre;
   - chip de estado (J.4), con icono y texto, nunca solo color;
   - "Para qué sirve", en una frase (`purposeKey`), con los roles como etiquetas: Descubre personas, Fecha de actividad, Ubicación, Canal de contacto, Verifica;
   - **"Aportó en 30 días"**: candidatos nuevos viables y seleccionados que salieron de esa fuente **en sus búsquedas** ("—" si no hay datos);
   - un interruptor "Usar en mis búsquedas", solo si `userToggle` y la fuente está activa para el sistema;
   - el enlace "Términos y privacidad" (`terms.url`, con la fecha de revisión) y el aviso `privacyKey`. Ejemplo para GitHub: "Solo usamos perfiles públicos para descubrir; nunca tomamos emails de GitHub."
3. **Grupo "Pagas"**, con la misma tarjeta y además:
   - "Costo estimado por búsqueda: ≈0,005 USD" para todos;
   - el estado "Necesita clave (la configura el administrador)" si falta la clave.
4. **Grupo "No usadas"**, plegado (`<details>`): Luma, ORCID, Eventbrite, Sessionize, Meetup, Bing, Google CSE, Google News, LinkedIn, X, Instagram/Facebook, TikTok, Reddit y el resto de K.5, cada una con su motivo en una frase (por ejemplo, Google News: "Su RSS es solo para lectores personales").
   - **Subsección "Medios de tu ciudad"** dentro de la tarjeta de `news_local` (diseño en K.2.5): lista los medios que se usan para su ciudad, con su estado, y permite sumar uno. Muestra transparencia y diferencia el producto de "usar ChatGPT".
5. **Aviso al pie:** "Apagar fuentes puede dar menos candidatos. Las puertas de verificación son las mismas para todas."

**Decisiones:**
- Las fuentes `required` (web_search y lector de páginas) se muestran sin interruptor, con la nota "necesaria para verificar".
- El usuario puede apagar cualquier fuente opcional, gratis o paga. **No puede encender** una que el dueño tiene apagada o sin clave.

### J.3 Pagas: claves y topes (solo dueño, en Admin → nueva pestaña "Fuentes", `AdminSources.tsx`)

**Dónde vive la clave, en orden de preferencia:**
1. **Variable de entorno de Vercel** (`keyEnv`, por ejemplo `BRAVE_API_KEY`), marcada como *Sensitive*. Es lo recomendado: el dueño la carga en el panel de Vercel o con `vercel env add` y la rotación toma efecto en el siguiente deploy.
2. **Carga desde Admin, para rotar sin redeploy.** Es un formulario de solo escritura: `PUT /api/admin/sources/:id/key`, con `guardOwner` como las rutas `api/admin/*`.
   - La clave se cifra con `encrypt()` de `src/lib/crypto.server.ts:12` (la misma que protege los tokens de Gmail) y se guarda en `repme_source_secrets`. Si existen las dos, **gana la de Vercel**.
   - El endpoint **nunca devuelve** la clave. La interfaz muestra solo "Configurada desde Vercel" o "Configurada desde Admin el 12/12", y una huella de 8 caracteres de `sha256` (`crypto.server.ts:24`) para distinguir rotaciones.
   - El campo es `type="password"` con `autocomplete="off"` y se vacía al guardar.
   - El log registra `SOURCE_KEY_SET`/`SOURCE_KEY_CLEARED` con el `source_id`, nunca el valor ni la huella.
   - `env.server.ts` y `import 'server-only'` impiden que llegue al navegador.
   - Botón "Quitar clave".

**Estado "sin clave":** la fuente sigue en el catálogo con el chip "Necesita clave".
- Para el dueño, el texto es "Cargá la clave en Vercel (`BRAVE_API_KEY`) o acá".
- Para el usuario, es "No disponible todavía".
- El motor la saltea sin error: degradación silenciosa, con `SourceStats.error = 'no_key'`.

**Probar conexión:** `POST /api/admin/sources/:id/test` hace **un** pedido real mínimo (por ejemplo, una consulta "test" a Brave) y lo registra con su costo. Guarda `last_check_at/ok` y un código de error si falla, nunca el cuerpo.

**Por fuente, en Admin:**
- modo `off` | `shadow` | `testing` (solo dueño) | `on`;
- **tope de gasto mensual en USD** (paga; por defecto 5 USD);
- gasto del mes contra el tope, con barra y número;
- precio unitario desde `repme_pricing`, con aviso "precio sin confirmar" si `confirmed=false`;
- USD por viable nueva;
- tasa de error en 7 días.

**Cómo se aplica el tope.** Antes de cada llamada paga, el motor suma `cost_usd` del mes en `repme_source_stats_daily` para esa fuente, con caché de 60 s como el presupuesto global (DEUDA-TECNICA §1).
- Si se alcanzó el tope, la fuente se saltea (`error = 'cap'`) y se registra un `warn` `SOURCE_CAP_REACHED` (también hay avisos al 80 %, como `BUDGET_ALERT`).
- El tope global de 50 USD sigue mandando por encima de todo.
- El costo de una fuente paga se calcula como `requests × precio` de `repme_pricing` (se agregan filas `brave:search`, `exa:search`, `exa:contents`, `google_places:text_search_pro`…). Se contrasta con el panel del proveedor en la revisión quincenal de costos.

### J.4 Qué ve cada quien y cómo se calcula el estado

**Estado efectivo por usuario**, en `effectiveState(def, sys, hasKey, prefs, mode, country)`, una función pura con test:
- `unavailable`: `rejected`, modo o país no aplicable, o el corte general `discovery_mode = off`;
- `needs_key`: `paid` o `free_key` sin clave;
- `off`: el dueño la apagó;
- `testing`: modo `shadow` o `testing`. Corre solo para el dueño o en sombra y no alimenta resultados de la beta;
- `user_off`: el usuario la apagó;
- `active`: en cualquier otro caso.

| | Usuario beta | Dueño |
|---|---|---|
| Lista de fuentes, para qué sirve, estado, términos y aviso de privacidad | sí | sí |
| Interruptor "usar en mis búsquedas" | sí (opcionales activas) | sí |
| Aporte en 30 días (viables nuevas y seleccionadas) | sí, **solo de sus búsquedas** | sí, propio y global (Admin) |
| Costo estimado por búsqueda | sí | sí |
| Gasto real, tope, USD por viable, errores | no | sí (Admin → Fuentes) |
| Claves (cargar, rotar, quitar, probar) | no; ni siquiera sabe el nombre de la variable | sí (Admin), nunca ve el valor guardado |
| Modo `off`/`shadow`/`testing`/`on` | no | sí |

**API:**
- `GET /api/sources` devuelve el catálogo, el estado efectivo y el aporte del usuario. **No incluye** `keyEnv`, huellas, topes ni gasto: hay un test que valida la forma de la respuesta.
- `PATCH /api/sources/prefs` (`{ [id]: boolean }`, validado con zod contra `SOURCES` y `userToggle`) usa `ratelimit.ts`.
- `GET/PATCH /api/admin/sources`, más las rutas de clave de J.3, son solo para el dueño.
- El motor lee `source_prefs` del perfil, que ya carga en `executeRun`.

### J.5 Datos: se agrega a la migración `013_discovery.sql`

```sql
create table public.repme_source_settings (            -- decisión global del dueño, por fuente
  source_id text primary key,
  mode text not null default 'off' check (mode in ('off','shadow','testing','on')),
  monthly_cap_usd numeric(8,2),                          -- null = sin tope propio (sigue el global)
  updated_at timestamptz not null default now(), updated_by uuid
);
create table public.repme_source_secrets (             -- claves cargadas desde Admin, cifradas
  source_id text primary key,
  ciphertext text not null,                              -- encrypt() de crypto.server.ts
  fingerprint text not null,                             -- sha256 truncado a 8, solo para distinguir rotaciones
  set_at timestamptz not null default now(), set_by uuid,
  last_check_at timestamptz, last_check_ok boolean, last_check_code text
);
create table public.repme_source_stats_daily (         -- métricas agregadas, sin PII
  day date not null, source_id text not null, user_id uuid not null references auth.users(id) on delete cascade,
  requests int not null default 0, errors int not null default 0, leads int not null default 0,
  evaluated int not null default 0, viable_new int not null default 0, selected int not null default 0,
  direct_high int not null default 0, cost_usd numeric(10,5) not null default 0,
  primary key (day, source_id, user_id)
);
alter table public.repme_source_settings enable row level security;     -- sin políticas: solo service role
alter table public.repme_source_secrets enable row level security;      -- sin políticas: solo service role
alter table public.repme_source_stats_daily enable row level security;
create policy read_own_source_stats on public.repme_source_stats_daily for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.repme_source_settings, public.repme_source_secrets from anon, authenticated;
alter table public.repme_profiles add column if not exists source_prefs jsonb not null default '{}';  -- {"github": false}
create function public.bump_source_stats(...) returns void language sql security definer ...;  -- upsert con suma; execute solo a service_role
```
- **Escritura.** Al terminar cada corrida, `executeRun` llama a `bump_source_stats` una vez por fuente con los contadores de `SourceStats` y del embudo, y `viable_new`/`selected` por `discovery_source`. Si falla, solo se registra un `warn`: nunca rompe la búsqueda.
- **Retención.** `repme_source_stats_daily` se guarda 13 meses (el cron la purga) y no tiene datos de terceros. `repme_source_secrets` se borra al quitar la clave.
- `repme_settings.discovery_sources` (que el plan anterior mencionaba) **no se crea**: lo reemplaza `repme_source_settings`.
- **Anexo K:** la misma migración suma `repme_news_outlets` y `repme_feed_cache` (esquema en K.2.6).
- **Arranque.** La migración inserta `mode` según `defaultState`:
  - `openai_web`, `page_reader` y `signals_*` en `on`;
  - las fuentes nuevas gratuitas en `shadow`;
  - las pagas en `off`.

### J.6 Accesibilidad y textos

**Accesibilidad (WCAG 2.2 AA, igual que el resto de la app):**
- Jerarquía `h2` (Fuentes), `h3` (Gratuitas, Pagas, No usadas), `h4` por fuente, con lista `<ul>`.
- El interruptor es un `<button role="switch" aria-checked>` con nombre accesible "Usar GitHub en mis búsquedas" y `aria-describedby` que apunta al "para qué sirve" y al aviso.
- Si no se puede cambiar, lleva `aria-disabled="true"` y el motivo como texto visible, no solo `title`.
- Al guardar, el resultado se anuncia en la región `role="status" aria-live="polite"` que ya existe (`Settings.tsx:44`). Los errores van en `role="alert"`.
- El estado se muestra con icono y texto (`Chip` + `aria-hidden` en el icono, como en `Settings.tsx:52`), nunca solo con color. El contraste es AA en los temas claro y oscuro.
- Objetivos táctiles de 44 × 44 px o más, foco visible, y todo operable con teclado (Tab, Espacio y Enter).
- Las cifras usan `Intl.NumberFormat` según el idioma (0,005 USD en es y 0.005 USD en en).
- El enlace a los términos dice "(se abre en otra pestaña)" si usa `target="_blank"`.
- El campo de clave en Admin tiene un `<label>` visible e instrucciones fuera del placeholder.
- Respeta `prefers-reduced-motion` en el plegado de "No usadas".

**Textos:** namespace nuevo `sources` en `src/i18n/es/sources.ts` y `src/i18n/en/sources.ts`, con el patrón `Record<keyof typeof es, string>` de `src/i18n/en/settings.ts:2`. El español es rioplatense (voseo), el inglés es natural y no se usan rayas largas. Ejemplos:

| Clave | es-AR | en |
|---|---|---|
| `sources.title` | Fuentes de búsqueda | Search sources |
| `sources.intro` | RepMe usa solo fuentes públicas y profesionales. Nunca LinkedIn ni redes sociales, y nunca bases de contactos compradas. | RepMe only uses public, professional sources. Never LinkedIn or social networks, and never purchased contact lists. |
| `sources.group.free` / `.paid` / `.rejected` | Gratuitas / Pagas / No usadas | Free / Paid / Not used |
| `sources.state.active` / `.off` / `.needs_key` / `.testing` / `.user_off` / `.unavailable` | Activa / Apagada / Necesita clave / En prueba / Apagada por vos / No disponible | Active / Off / Needs a key / Testing / Turned off by you / Unavailable |
| `sources.toggle` | Usar {name} en mis búsquedas | Use {name} in my searches |
| `sources.required` | Necesaria para verificar a cada persona | Required to verify every person |
| `sources.contrib` | En 30 días: {viable} candidatos nuevos, {selected} recomendados | Last 30 days: {viable} new candidates, {selected} recommended |
| `sources.cost` | Costo estimado por búsqueda: {usd} | Estimated cost per search: {usd} |
| `sources.github.purpose` | Encuentra a quienes publican proyectos del tema en tu zona y muestra cuándo estuvieron activos. | Finds people in your area who publish projects on your topic and shows when they were last active. |
| `sources.github.privacy` | Solo perfiles públicos para descubrir. Nunca tomamos emails de GitHub: el contacto sale del sitio propio de la persona. | Public profiles only, to discover people. We never take emails from GitHub: contact comes from the person's own site. |
| `sources.needsKey.user` | No disponible todavía. | Not available yet. |
| `sources.needsKey.owner` | Cargá la clave en Vercel ({env}) o acá. | Add the key in Vercel ({env}) or here. |
| `sources.offWarning` | Apagar fuentes puede darte menos candidatos. Las verificaciones son las mismas para todas. | Turning sources off may give you fewer candidates. Every source goes through the same checks. |

**Tests:**
- `scripts/test-sources-catalog.ts` cubre J.1 y `effectiveState`.
- Un test de forma verifica que la respuesta de `/api/sources` no contiene `keyEnv`, `fingerprint`, `monthly_cap_usd` ni `cost_usd` globales.
- La paridad de claves entre es y en la garantiza el tipo `Record<keyof typeof es, string>` en el typecheck de `npm run check`. No hay un test i18n aparte.

---

### Fuentes consultadas (2026-12-11)
- GitHub: docs.github.com/en/rest/search/search · docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api · docs.github.com/en/search-github/searching-on-github/searching-users · docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies
- Wikidata: mediawiki.org/wiki/Wikidata_Query_Service/User_Manual
- OpenStreetMap: dev.overpass-api.de/overpass-doc/en/preface/commons.html · operations.osmfoundation.org/policies/nominatim/
- GDELT: blog.gdeltproject.org/doc-2-0-updates-1-5-year-searching-and-updated-mobile-interface/ (el límite de 5 s viene de la respuesta de la API, citada en MOTOR-opus y en terceros)
- Datos abiertos: datos.gob.ar/dataset/justicia-registro-nacional-sociedades
- Luma: luma.com/robots.txt · luma.com/terms
- ORCID: info.orcid.org/public-client-terms-of-service/
- OpenAlex: developers.openalex.org/guides/authentication
- OpenAI: developers.openai.com/api/docs/pricing
- Brave: api-dashboard.search.brave.com/app/plans · api-dashboard.search.brave.com/terms-of-service
- Exa: exa.ai/pricing · exa.ai/terms
- Tavily: tavily.com/pricing · docs.tavily.com/documentation/api-credits
- Serper: serper.dev
- Google: developers.google.com/maps/billing-and-pricing/pricing · developers.google.com/maps/documentation/places/web-service/policies · developers.google.com/custom-search/v1/overview
- Verificadores de email: hunter.io/pricing · zerobounce.net/email-validation-pricing
- Meetup: help.meetup.com/hc/en-us/articles/41453576628749 · help.meetup.com/hc/en-us/articles/41467209211917
- Eventbrite: groups.google.com/g/eventbrite-api/c/FT2MsDswdrA
- Sessionize: sessionize.com/playbook/api
- Bing: learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement
- Polo Tecnológico Rosario: polotecnologico.net/robots.txt

**No verificado:**
- límites de radio y cuota de GeoNames;
- documentación oficial vigente de GDELT;
- términos de Tavily y de Serper;
- precio de Meetup Pro;
- términos de cada directorio y medio local;
- artículos legales citados en H.

---

## K. Anexo: noticias, Google News, redes y más fuentes

Fecha de consulta de todo este anexo: **2026-12-11**. Cada feed y cada `robots.txt` de K.2 se bajó y se leyó ese día (feeds: que devuelvan XML con ítems y fecha; robots: el parser estándar para `*`, GPTBot, ClaudeBot, CCBot y Google-Extended). Lo que dice "no verificado" no se pudo confirmar en la fuente oficial y no se usa como dato. No se llamó a OpenAI, no se crearon cuentas ni claves.

**Qué cambia respecto de las secciones anteriores:**
- K.2 **reemplaza a C6** (RSS de medios locales) con un diseño concreto y general para cualquier ciudad.
- K.4 **cambia el veredicto de C sobre OpenAlex** (de postergada a T4b) y precisa el de ORCID (la API sigue descartada; el archivo anual CC0 queda como "no por ahora").
- Las reglas duras del encabezado no cambian. En particular: **ninguna red social se usa para descubrir ni para enriquecer en V1** (K.5), y ningún email ni teléfono sale de una API o de un medio: el canal sale solo del lector de páginas en el sitio propio de la persona o de lo que ella publicó (procedencia `page`), o de web_search con la regla de literalidad.

### K.1 Tabla priorizada de fuentes nuevas

"Términos OK" = los términos o la licencia permiten este uso comercial según lo leído; "?" = no verificado. Costo = por corrida, estimado; la cifra real sale de la telemetría (E.4).

| Prioridad | Id de catálogo | Fuente | Gratis/paga | Descubre/Enriquece | Términos OK | Costo | Esfuerzo | Tanda | Decisión |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `news_local` | Medios locales por ciudad: RSS/Atom y news-sitemaps (K.2) | Gratis (+ `callAI` de extracción) | Descubre + hecho fechado | Por medio: solo los que pasan K.2.3 | ≈0,003–0,005 USD (1 extracción) | M–L | T4 | **Sí** |
| 2 | `inst_feeds` | Feeds de instituciones: polos y clústeres tecnológicos, cámaras, universidades, aceleradoras, páginas de oradores de conferencias locales | Gratis (+ extracción compartida con `news_local`) | Descubre + hecho fechado | Por sitio, como C3 | Incluido en la extracción de arriba | M | T4 | **Sí** |
| 3 | `openalex` | OpenAlex, autores por ciudad de su institución (K.4) | Gratis con clave (1 USD por día de presupuesto propio de OpenAlex) | Descubre (académicos, I+D) | Sí: datos CC0, uso comercial permitido | ≈0,0001–0,001 USD por llamada, dentro del cupo gratis | S | T4b | **Sí**, solo si el objetivo es académico o de I+D |
| 4 | `gdelt` (ya existe) | GDELT DOC 2.0, además como **detector de medios locales** (K.2.2) | Gratis | Descubre + detecta medios | Sí: uso comercial permitido por escrito, con atribución | 0 | S | T0/T4 | **Sí** (ya en el plan) |
| 5 | `currents` | Currents API | Gratis 250 pedidos por día; pago desde 69 USD por mes | Descubre (noticias) | Sí en el plan gratis, con atribución y enlace | 0 en el plan gratis | S | T9 | **En sombra**: cobertura AR sin medir |
| 6 | `crossref` | Crossref REST (pool "polite") | Gratis | Enriquece (publicaciones con fecha) | ? (licencia de metadatos no leída) | 0 | S | T9 | **En sombra** |
| 7 | `igj` | IGJ, entidades constituidas (datos.jus.gob.ar) | Gratis, CC BY 4.0, mensual | Enriquece (verifica organización; **no** cargos de personas) | Sí (licencia) | 0 | M | T7/T9 | **Sí, solo verificar organizaciones**; nombres de autoridades no se usan (finalidad, ley 25.326, como C8) |
| – | `gnews` | GNews | Pago desde 49,99 EUR por mes | Descubre | El plan gratis no permite uso comercial | 49,99 EUR por mes fijo | S | – | **No por ahora**; plan B si `news_local` + GDELT no alcanzan |
| – | `mediastack`, `newsapi`, `newsdata` | APIs de noticias | Pagas (24,99 / 449 / 199,99 USD por mes) | Descubre | Gratis no comercial; NewsAPI sin `country=ar` | Fijo mensual | S | – | **No** |
| – | `google_news` | Google News RSS | – | – | **No** (K.3) | – | – | – | **No** |
| – | Redes (K.5) | X, Bluesky, Mastodon, Reddit, YouTube, Stack Exchange, dev.to, Hugging Face, Product Hunt, Podcast Index, Substack, Medium, LinkedIn, Meta, TikTok | – | – | Ver K.5 | – | – | – | **No en V1** |
| – | Otras (K.4) | ORCID, Semantic Scholar, Google Scholar, CONICET, Boletín Oficial, INPI, EPO OPS, Common Crawl, OpenCorporates, Luma, Meetup, Eventbrite, Sessionize, GDG | – | – | Ver K.4 | – | – | – | No o en sombra, con motivo |

**Las 3 de mayor impacto:** `news_local`, `inst_feeds` y `openalex`. Las dos primeras atacan el problema real del diagnóstico (A.1): el pool que devuelve el buscador se agota, y la prensa local y las instituciones publican **gente nueva cada semana, con fecha**, que web_search no pone arriba.

### K.2 Módulo de noticias locales por ciudad (`news_local` e `inst_feeds`)

#### K.2.1 Qué se verificó (ejemplos reales, 2026-12-11)

| Ciudad | Medio | Feed o sitemap verificado | Robots | Uso en RepMe |
|---|---|---|---|---|
| Rosario | La Capital | `lacapital.com.ar/rss/home.xml` (115 ítems; `/rss/economia.xml` responde vacío) | Permite; tiene `/sitemap-news.xml` | Sí |
| Rosario | El Ciudadano | `elciudadanoweb.com/feed/` (WordPress) | Permite; a ClaudeBot le pide 10 s entre pedidos | Sí, respetando el `Crawl-delay` |
| Rosario | Rosarioplus | `rosarioplus.com/rss` | **Bloquea bots de IA** (GPTBot, ClaudeBot, CCBot) | **No** (regla K.2.3) |
| Rosario | Rosario3 | No se encontró feed (`/rss/` es HTML; `/arc/outboundfeeds/rss/` y el sitemap de Google News dan 404) | Permite | Solo si aparece un sitemap válido |
| Rosario | Polo Tecnológico Rosario (`inst_feeds`) | `polotecnologico.net/feed/` (último ítem del 24/08/2026: publica poco) | Permite | Sí |
| Rosario | UNR (`inst_feeds`) | `unr.edu.ar/feed/` | **Bloquea bots de IA** | **No** |
| Córdoba | Perfil Córdoba | `perfil.com/feed/cordoba` | Permite; tiene `/sitemap/news.xml` | Sí |
| Córdoba | Cba24n | `cba24n.com.ar/rss` | **Bloquea bots de IA** | **No** |
| Córdoba | La Voz | `/arc/outboundfeeds/rss/` da 403 a todo, incluso con user-agent de navegador | – | **No** (no se evaden bloqueos) |
| Córdoba | Córdoba Technology Cluster (`inst_feeds`) | `cordobacluster.com/feed/` (18/11/2026) | Permite | Sí |
| Córdoba | UNC | `unc.edu.ar/rss.xml` con último ítem de 2017 | – | No (feed muerto) |
| Mendoza | Los Andes | Sin RSS; **news-sitemap** `losandes.com.ar/sitemap-news.xml` (256 URLs) | Permite | Sí, vía sitemap |
| Mendoza | MDZ | `/rss` da 403; sitemap disponible | **Bloquea bots de IA** | **No** |
| Mendoza | Unidiversidad (UNCuyo) | `unidiversidad.com.ar/rss`, último ítem del 29/06/2026 | Permite | No (feed viejo) |
| Buenos Aires | Infobae | `infobae.com/arc/outboundfeeds/rss/` | Permite | Sí, **solo nivel 1** (sus términos, cláusula 3.4, prohíben reproducir contenidos: no se guarda texto) |
| Buenos Aires | La Nación | `lanacion.com.ar/arc/outboundfeeds/rss/` | Permite | Sí |
| Buenos Aires | Clarín | `clarin.com/rss/economia/` | Permite | Sí |
| Buenos Aires | iProfesional | `iprofesional.com/rss/home` (descubierto en el `<link rel="alternate">` de la portada) | Permite; tiene `sitemap-news.tecnologia.xml` | Sí |
| Buenos Aires | El Cronista | `cronista.com/files/rss/news.xml` | Permite | Sí |
| Montevideo | la diaria | `ladiaria.com.uy/feeds/articulos/` | Permite a GPTBot, ClaudeBot y CCBot | Sí |
| Montevideo | El Observador | `elobservador.com.uy/rss/pages/home.xml` (horas en 00:00) | Permite | Sí |
| Montevideo | El País (UY) | `elpais.com.uy/rss` | Permite | Sí |
| Bogotá | El Tiempo / Portafolio | `eltiempo.com/rss/bogota.xml`, `portafolio.co/rss/economia.xml` | **Bloquean bots de IA**; los términos de El Tiempo prohíben sin permiso escrito scrapers, crawlers y minería de datos (eltiempo.com/terminos-condiciones) | **No** |
| Bogotá | La República | `larepublica.co/rss/` (60 ítems) | Permite; tiene `/sitemapnews` | Sí |
| Madrid | El País / Cinco Días | `feeds.elpais.com/mrss-s/pages/ep/site/...` | **Bloquean ClaudeBot y CCBot**; su aviso legal se reserva la reproducción de artículos (elpais.com/info/aviso-legal) | **No** |
| Madrid | Expansión | `expansion.com/rss/googlenews/portada.xml` | **Bloquea todos los bots de IA** | **No** |
| Madrid | Telemadrid | `telemadrid.es/rss/` con `<pubDate>` vacías | Bloquea GPTBot y CCBot | **No** (sin fechas y con bloqueo) |

**Lecciones generales (salen de la tabla):**
- No hay una ruta fija: `/arc/outboundfeeds/rss/` funciona en Infobae y La Nación pero da 404 en Los Andes y Rosario3. WordPress `/feed/` es la vía más confiable para medios chicos e instituciones. Por eso la detección empieza por el `<link rel="alternate">` de la portada.
- Casi todos los medios publican **news-sitemaps** con fecha y los anuncian en `robots.txt`: cubren a los que no tienen RSS (Los Andes).
- Los bloqueos a bots de IA son comunes en Colombia y España y en algunos medios argentinos. Madrid queda casi sin medios utilizables: es un dato, no un error del diseño.
- Hay feeds muertos o sin fechas (UNC, Unidiversidad, Telemadrid): se descartan solos por la regla de frescura.
- Los términos de uso se leyeron solo en Infobae, El Tiempo y El País (ES); en el resto quedan "no verificados" y por eso entran en nivel 1 (K.2.3).

#### K.2.2 De dónde sale la lista de medios de una ciudad (para cualquier ciudad)

Tres capas, en este orden, todas guardadas en `repme_news_outlets` (K.2.6) con su origen:

1. **Lista curada versionada** (`src/data/news-outlets.json`, en el repo, con `version` y `checked_at` por medio). Arranca con los medios marcados "Sí" en K.2.1 más los institucionales verificados. Cada entrada: `id`, `name`, `homepage`, `feeds[]`, `sitemaps[]`, `scope` (`city` | `admin1` | `country`), `geonameid` o `admin1`, `country`, `lang`, `level` (1 o 2, K.2.3), `terms_url` y `terms_status` (`ok` | `prohibits` | `unverified`), `checked_at`. Un cambio en la lista es un commit, con su fecha. Es la única capa que puede tener nivel 2.
2. **Detección automática** (corre la primera vez que alguien busca en una ciudad sin medios curados, y después una vez por mes):
   - **GDELT como detector** (gratis): 1 consulta `"<ciudad>" sourcecountry:<FIPS>` en modo `artlist` de 3 meses, y se agrupan los `domain` devueltos. Los dominios que mencionan la ciudad en muchas notas y **no** son medios nacionales de una lista fija (Infobae, Clarín, La Nación…) son candidatos a medio local. **A verificar en el test:** GDELT usa códigos FIPS, que coinciden con ISO para AR, UY y CO, pero **no** para España (FIPS `SP`). No verificado en la documentación vigente.
   - **Wikidata** (gratis, CC0): diarios (`P31` diario, diario en línea o periódico) con lugar de publicación (`P291`) en la ciudad o la provincia, y sitio oficial (`P856`). Cobertura de medios chicos: no verificada.
   - Para cada dominio candidato, el detector de feeds (K.2.4). Si encuentra un feed o sitemap fresco y `robots` lo permite, el medio entra con `origin = 'auto'` y **nivel 1**.
3. **Medio sumado por el usuario** (Ajustes → Fuentes → "Medios de tu ciudad"): pega la URL de la portada; se corre el mismo detector y se muestra el resultado ("Encontramos el feed, último artículo de ayer" o "No podemos usarlo: su robots.txt no permite lectores automáticos de IA"). Entra con `origin = 'user'`, `user_id` del usuario, **nivel 1** y solo para sus búsquedas. El dueño ve en Admin los sumados por usuarios y puede promoverlos a la lista curada (con revisión de términos).

#### K.2.3 Reglas por medio (deterministas, en código)

- **Respeto de `robots.txt` con nuestro token `RepMeBot`** (`safe-fetch.ts:24`), como hoy. **Decisión adicional:** si el `robots.txt` bloquea a cualquiera de GPTBot, ClaudeBot, CCBot, Google-Extended o anthropic-ai, el medio **no se usa**, aunque `RepMeBot` no esté nombrado. Motivo: el texto pasa por un modelo de IA y ese bloqueo expresa la voluntad del medio; en la UE además es la reserva de minería de textos y datos (directiva 2019/790, art. 4; aplicación concreta no verificada, para el abogado).
- Si los términos leídos prohíben extracción automatizada o minería (El Tiempo), el medio queda `terms_status = 'prohibits'` y no se usa.
- **Nivel 1 (por defecto, todo medio auto o de usuario):** solo se lee el feed o el news-sitemap (que el medio publica para sindicación): título, resumen, enlace y fecha. No se abre la nota.
- **Nivel 2 (solo curados con términos `ok` o sin prohibición expresa leída):** además se abre la nota con el lector (`safe-fetch`, robots, sin reintentos ni evasión), se toma el texto **en memoria** para la extracción y se descarta. Nunca se guarda HTML ni texto de la nota.
- **Frescura:** un feed cuyo último ítem tiene más de 30 días, o sin fechas, pasa a `stale` y no se consulta en corridas (sí en la revisión mensual).
- **Cortesía:** un pedido por medio por corrida como máximo (el feed se comparte entre usuarios por caché de 6 h), `Crawl-delay` respetado y cualquier 401/403/429 marca el medio `blocked` por 7 días.

#### K.2.4 Detector de feeds (`src/lib/discovery/news/detect.ts`, puro con fetcher inyectado)

1. `robots.txt` del host (ya cacheado por `safe-fetch`) → si bloquea a `RepMeBot` o a bots de IA (K.2.3), fin.
2. Portada → `<link rel="alternate" type="application/rss+xml|application/atom+xml">`.
3. Si no hay: probar en orden `/feed/`, `/rss`, `/rss.xml`, `/arc/outboundfeeds/rss/`, `/feed/rss/` (máximo 4 pedidos).
4. Si no hay: líneas `Sitemap:` del `robots.txt`, priorizando las que contengan `news`.
5. Validación: XML parseable, 5 o más ítems, fechas presentes y último ítem de 30 días o menos. Se guardan las secciones si el feed las separa (economía, negocios, tecnología, sociedad, ciudad).
Test con fixtures de los casos reales de K.2.1 (feed WordPress, Arc, sitemap de Los Andes, feed muerto de UNC, robots de Rosarioplus, 403 de La Voz).

#### K.2.5 Cómo una nota se convierte en candidato verificable

1. **Selección (determinista, sin modelo):** de los medios del escalón geográfico actual (E0 primero; medios `admin1` desde E2), hasta 6 medios por corrida, ítems de los últimos 90 días, filtrados por tokens de tema (specialties, skills y objetivo sin lugares, `goalPlaces`) y por secciones preferidas. Se quedan los 12 mejores ítems.
2. **Extracción:** **una** llamada `callAI` (`kind: 'extract'`, sin web, ≈4k tokens) con títulos, resúmenes y, en nivel 2, el texto de hasta 3 notas, como `<news untrusted="true">`. Devuelve solo `{ full_name, organization, role, claim, item_url, date }`.
3. **Puertas de la pista (en código):**
   - **Nombre completo literal** (nombre y apellido) presente en el texto del ítem; si no, se descarta.
   - **Organización** presente en el texto; si no, la pista queda sin `org` y necesita otra evidencia para `identity`.
   - **Fecha** del ítem, obligatoria (`professional_hook` exige 24 meses o menos; acá serán 90 días).
   - **URL** de la nota, que pasa al catálogo de fuentes como `Source` (`d1…`).
   - Dedupe contra el historial completo (prefiltro de E.3) y contra "no contactar".
4. **Ubicación:** que el **medio** sea local **no es** evidencia de lugar de la persona. La puerta `local` sigue igual: necesita una evidencia `location` que nombre la localidad, ya sea la propia nota ("la empresa rosarina X") o el sitio de la persona u organización leído después.
5. **Sitio propio y canal:** la nota casi nunca trae el sitio de la persona. En nivel 2 se toman los enlaces salientes de la nota hacia el dominio de la organización o de la persona; si no hay, la pista va al research como **"persona nombrada a verificar"** (búsqueda dirigida, más barata que descubrir; máximo 4 por corrida). El canal sale **solo** del lector en el sitio propio (procedencia `page`) o de web_search con literalidad. **Nunca** del medio, aunque la nota publique un email o teléfono.
6. **Tipo de evidencia:** la nota aporta `professional_hook` (por qué ahora) y, si nombra ciudad, `location`. Es un excelente "por qué ahora" para el borrador ("vi la nota de La Capital sobre…").

#### K.2.6 Datos (se suman a `013_discovery.sql`)

```sql
create table public.repme_news_outlets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,     -- null = global (curado o auto); con valor = sumado por ese usuario
  origin text not null check (origin in ('curated','auto','user')),
  host text not null, name text not null, homepage text not null,
  feeds text[] not null default '{}', sitemaps text[] not null default '{}',
  scope text not null check (scope in ('city','admin1','country')),
  geonameid bigint, admin1 text, country text not null, lang text,
  level smallint not null default 1 check (level in (1,2)),
  terms_url text, terms_status text not null default 'unverified' check (terms_status in ('ok','prohibits','unverified')),
  status text not null default 'active' check (status in ('active','stale','blocked','ai_block','rejected')),
  last_item_at timestamptz, checked_at timestamptz not null default now(), blocked_until timestamptz,
  runs int not null default 0, leads int not null default 0, viable_new int not null default 0   -- para K.6
);
create unique index on public.repme_news_outlets (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), host);
create table public.repme_feed_cache (                         -- ítems de feed compartidos 6 h; sin texto de notas
  outlet_id uuid not null references public.repme_news_outlets(id) on delete cascade,
  fetched_at timestamptz not null default now(),
  items jsonb not null,                                         -- [{url, title(≤200), summary(≤300), date, section}]
  primary key (outlet_id)
);
-- RLS: repme_news_outlets se lee si user_id es null o es el propio; escrituras solo service role (las rutas validan). repme_feed_cache: solo service role.
```
- `scripts/test-news.ts`: detector, reglas de K.2.3 (bloqueo de IA, frescura, 403), selección por tema, puertas de la pista (nombre no literal → fuera; medio local sin `location` → falla `local`; email en la nota → nunca llega como canal).
- El cron semanal (`maintenance.ts`) revalida feeds y fechas; el mensual vuelve a leer `robots.txt` y corre la detección automática en las ciudades con usuarios activos.
- Interfaz: la tarjeta de `news_local` en Ajustes muestra "Medios de tu ciudad" con nombre, estado ("Activo", "Sin novedades hace 30 días", "No permite lectores de IA"), el origen ("curado", "detectado", "sumado por vos") y el formulario "Sumar un medio" (URL, botón, resultado en `role="status"`). Textos nuevos en `sources.news.*`.

### K.3 Google News y APIs de noticias

**Veredicto Google News: no.**
- No hay API oficial de Google News (no se encontró ninguna; que no exista en absoluto no está verificado).
- El propio feed (`news.google.com/rss/search?...&hl=es-419&gl=AR&ceid=AR:es-419`) trae su condición: se publica para mostrar resultados "within a personal feed reader", y cualquier otro uso está prohibido. Un producto comercial queda fuera.
- Los enlaces del RSS vienen codificados (`news.google.com/rss/articles/CBMi…`), no apuntan al medio: habría que resolverlos contra Google, otra forma de acceso automatizado.
- Los términos generales de Google (policies.google.com/terms, vigentes desde el 30/07/2026) prohíben el acceso automatizado que viole sus instrucciones legibles por máquina. Los términos de Google News de 2006 (uso "personal, no comercial") solo se vieron citados, no se abrieron.
- Google Custom Search JSON API: cerrada a clientes nuevos, fin el 01/01/2027. Bing Search APIs (incluida News): retiradas el 11/08/2025 (ya en D).
- `google_news` entra al catálogo como `rejected`, con el motivo visible.

**APIs de noticias (precios leídos el 2026-12-11):**

| Proveedor | Gratis | Plan pago más barato | Uso comercial en el gratis | AR / español | Decisión |
|---|---|---|---|---|---|
| **GDELT DOC 2.0** (ya en `signals.ts`) | Sí | – | **Sí**: "unlimited and unrestricted use for any academic, commercial, or governmental use", con cita (gdeltproject.org/about.html) | `sourcecountry` y `sourcelang:spanish`; cobertura de medios chicos sin medir | **Sí** (T0 corrige el uso; T4 lo usa también como detector) |
| **Currents API** | 250 pedidos por día, 30 días de historia | Builder 69 USD por mes | **Sí, con atribución y enlace** (currentsapi.services/en/product/price) | 34 idiomas; regiones no especificadas | **En sombra** (T9) |
| GNews | 100 por día, 12 h de retraso, texto cortado | Essential 49,99 EUR por mes | No | Documenta `country=ar` y `lang=es` (docs.gnews.io) | No por ahora; plan B pago |
| Mediastack | 100 llamadas por mes | Standard 24,99 USD por mes | No | AR sin verificar | No |
| NewsAPI.org | 100 por día, solo desarrollo | Business 449 USD por mes | No (ni staging ni producción) | Sin `country=ar` | No |
| NewsData.io | 200 créditos por día | Basic 199,99 USD por mes | No verificado; términos contradictorios | AR sin verificar | No |
| TheNewsAPI, World News API, NewsAPI.ai | Gratis chico | 19 / 39 / 90 USD por mes | No verificado | No verificado | No |

**Por qué este orden:** el módulo propio de medios (K.2) da mejor cobertura local que cualquier agregador, con fecha y URL directa, sin costo fijo. GDELT suma medios que no conocemos y además sirve para descubrir medios. Un agregador pago solo se justifica si, con 20 corridas medidas, `news_local` + GDELT dan menos de 1 viable nueva por corrida en ciudades agotadas.

### K.4 Otras fuentes: académicas, registros, eventos y archivos

| Fuente | Qué aporta | Acceso y costo | Términos (URL, 2026-12-11) | Veredicto | Esfuerzo |
|---|---|---|---|---|---|
| **OpenAlex** (`openalex`) | Autores filtrables por la ciudad de su institución (`last_known_institutions.geo.city`) y por tema; trabajos con fecha | Clave gratis con 1 USD de uso por día (se renueva a medianoche UTC). Por cada 1.000 llamadas: buscar 1 USD, listar o filtrar 0,10 USD, entidad suelta gratis (help.openalex.org/access/pricing, /access/example-costs) | Datos CC0, uso comercial sin pedir permiso | **Sí, T4b**, solo para objetivos académicos o de I+D (lo decide el clasificador del objetivo, sin modelo: palabras clave de investigación). Canal: solo sitio propio o institucional leído por el lector. Falso positivo típico: homónimos; `identity` exige el perfil OpenAlex más una segunda fuente | S |
| ORCID API pública (`orcid`) | Perfiles de investigadores | Gratis | Prohibida "in connection with any revenue-generating product or service" (info.orcid.org/public-client-terms-of-service) | **No** | – |
| ORCID archivo anual | Lo mismo, descargado | Gratis, CC0, pero recuerda los derechos de privacidad (info.orcid.org/public-data-file-use-policy) | Permitido | **No por ahora**: archivo enorme (esfuerzo L) para lo que OpenAlex ya da | L |
| CONICET | No hay buscador público de investigadores con datos abiertos; solo cifras agregadas (conicet.gov.ar/transparencia-activa/catalogos-de-datos-abiertos) | – | Sitio en CC BY 2.5 AR; robots solo bloquea administración | **No** como fuente; un investigador de CONICET aparece vía OpenAlex | – |
| Crossref (`crossref`) | Publicaciones con fecha (sin ciudad) | Gratis; pool "polite" con `mailto` | Licencia de metadatos no leída | **En sombra** para enriquecer | S |
| Semantic Scholar | Autores y publicaciones | Clave, desde 1 pedido por segundo | Prohíbe reempaquetar la API; algunos datasets CC BY-NC | **No** (OpenAlex cubre lo mismo sin restricción) | – |
| Google Scholar | – | Sin API | `robots.txt` bloquea `/scholar` | **No** | – |
| IGJ entidades (`igj`) | Empresas constituidas, mensual | ZIP gratis (datos.jus.gob.ar/dataset/entidades-constituidas-en-la-inspeccion-general-de-justicia-igj), CC BY 4.0 | Permitido | **Sí, solo para verificar una organización** (existe, domicilio); no se usan nombres de autoridades (como C8) | M |
| Boletín Oficial | Avisos de sociedades (segunda sección) | Web libre y gratuita, sin API | Términos no verificados | **No** (finalidad: publicación legal, no prospección) | – |
| Portales de Santa Fe y Córdoba, registro MiPyME, registro de incubadoras | – | No se encontraron datasets con licencia clara | No verificado | **No por ahora**; las incubadoras y aceleradoras entran como sitios curados de C3 o `inst_feeds` | – |
| INPI Argentina | Consulta pública; búsquedas a pedido pagas | Sin datos abiertos encontrados (los que aparecen son del INPI de Brasil) | – | **No** | – |
| EPO OPS (patentes) | Inventores, a veces con localidad | 4 GB por semana gratis; arriba, 2.800 EUR por año (epo.org) | Uso comercial no verificado | **No por ahora** (bajo rendimiento esperado para networking) | M |
| Páginas de oradores de conferencias locales | Personas con charla fechada | Gratis | Por sitio, como C3 | **Sí, dentro de `inst_feeds`/C3** (lista curada de eventos de la ciudad) | M |
| Sessionize (perfiles) | Oradores | – | `robots.txt` permite perfiles, pero los términos no se pudieron leer (404) | **No**: sigue en `NEVER` hasta leer términos | – |
| Luma, Meetup, Eventbrite | – | Luma: clave solo para el propio calendario (docs.luma.com); Meetup: API solo con Pro y aprobación discrecional; Eventbrite: búsqueda cerrada desde 2019 | – | **No** (confirma D) | – |
| GDG (gdg.community.dev) | Capítulos y eventos | – | `robots.txt` bloquea perfiles de usuario | **No** para personas | – |
| Common Crawl e índice CDX, CC-NEWS | Páginas archivadas | Gratis | Términos prohíben "collecting or harvesting any personally identifiable information" (commoncrawl.org/terms-of-use) | **No** | – |
| OpenCorporates | Empresas y directivos | Gratis con ODbL (obliga a compartir lo derivado); sin esa obligación, precio alto citado en búsqueda, no leído | – | **No** | – |
| Colegios profesionales (matrículas) | – | – | Finalidad distinta (habilitación profesional) | **No** (igual que "registros de personas" en C) | – |

### K.5 Redes y APIs sociales

**Regla del dueño, aplicada:** el contacto solo sale del sitio propio de la persona o de lo que ella publicó; no se usan datos de redes para armar emails ni listas; no se scrapea ninguna red. **Decisión: en V1 ninguna red social se usa ni para descubrir ni para enriquecer.** Las que tienen API abierta y términos compatibles (Bluesky, Mastodon con opt-in) quedan anotadas para V1.x, con condición, si el dueño algún día lo pide: hoy no suman lo suficiente para justificar romper una regla simple y fácil de explicar ("Nunca LinkedIn ni redes sociales"). Esa frase ya está en Ajustes (J.2) y es una ventaja del producto.

| Plataforma | ¿API abierta hoy? | Costo real (2026-12-11) | Qué aporta | ¿Los términos permiten este uso? | Riesgo (25.326 / RGPD / LGPD) | Esfuerzo | Decisión |
|---|---|---|---|---|---|---|---|
| **X / Twitter** | Sí, **solo pago por uso** con créditos prepagos; no hay plan gratis ni planes Basic/Pro publicados (docs.x.com/x-api/getting-started/pricing) | **0,010 USD por usuario leído, 0,005 USD por post leído**; tope de 3 M posts por mes; arriba, Enterprise. Promoción: 20 USD de crédito al cargar tarjeta | Bio, enlace al sitio, posts fechados | **No para esto.** "Restricted use cases" (docs.x.com/developer-terms/restricted-use-cases): asociar un usuario de X con un identificador fuera de X requiere consentimiento expreso ("express, opt-in consent"); sin él, solo con lo que el usuario esperaría razonablemente. Unir un @ con su email de su sitio es justo eso. Developer Agreement actualizado el 27/04/2026 (no se pudo leer entero: error 402) | Alto: perfilado de terceros sin consentimiento | M | **No** |
| **Bluesky (AT Protocol)** | Sí, AppView público sin autenticación (`public.api.bsky.app`) | Gratis; cifra de límites no verificada (la página de límites redirige y no se pudo leer) | Perfil, bio, posts fechados | Las guías para desarrolladores tratan la mensajería masiva como spam y piden propagar borrados; no hablan de perfilado (github.com/bluesky-social/bsky-docs, developer-guidelines) | Medio: lo público no exime de base legal ni del deber de informar | M | **No en V1**; V1.x solo para enriquecer a alguien ya encontrado, si su sitio propio enlaza su cuenta |
| **Mastodon / fediverso** | Sí, `/api/v2/search` sin token (v4.0+) | Gratis; límites por servidor | Bio, enlaces con `verified_at`, posts | Banderas `discoverable` e `indexable` (docs.joinmastodon.org/entities/Account): la comunidad espera que sin ellas no se indexe; reglas propias de cada servidor | Medio | M | **No en V1**; V1.x solo cuentas con `discoverable` e `indexable` en `true` y enlazadas desde el sitio propio |
| **Reddit** | Aprobación previa para todo cliente nuevo (desde el 11/11/2025 según fuentes secundarias); uso comercial con contrato | Sin tarifa pública; los 0,24 USD por 1.000 llamadas son de 2023 (no verificado en fuente oficial; reddithelp.com bloqueó la lectura) | Usuarios casi anónimos | No verificado | Alto (seudónimos) | – | **No** |
| **YouTube Data API v3** | Sí, con clave de Google Cloud | Gratis: 10.000 unidades por día; la página actual muestra un cupo aparte de 100 búsquedas por día (developers.google.com/youtube/v3/getting-started) | Canal, descripción, enlaces, charlas fechadas | Developer Policies: no combinar datos de distintos dueños de contenido y borrar o refrescar lo guardado a los 30 días (developers.google.com/youtube/terms/developer-policies) | Medio | M | **No en V1** (`youtube.com` sigue en `NEVER`); una charla en YouTube ya llega como evidencia si la cita el sitio propio o la conferencia |
| **Stack Exchange** | Sí | Gratis; 300 pedidos por día sin clave, 10.000 con clave (fuente secundaria) | Ubicación, sitio, respuestas fechadas | Términos no verificados (el sitio bloqueó la lectura) | Medio | M | **No por ahora** (términos sin leer) |
| **dev.to (Forem)** | Sí, clave para muchos endpoints (developers.forem.com/api) | Gratis (no verificado) | Artículos por autor | No verificado | Bajo–medio | S | **No por ahora** |
| **Hugging Face** | Sí (huggingface.co/docs/hub/api) | Gratis con límites (no verificados) | Perfiles de usuarios y organizaciones | Los términos leídos no tratan scraping ni contacto | Bajo | S | **No por ahora**: sin filtro por ubicación, no descubre localmente; revisar si aparece un usuario con objetivo de IA aplicada |
| **Product Hunt API v2** | Sí | Gratis | Makers y productos | "must not be used for commercial purposes" salvo permiso por email (api.producthunt.com/v2/docs) | – | – | **No** |
| **Podcast Index** | Clave gratis (fuentes secundarias) | Gratis (no verificado) | Podcasts y conductores | Términos no verificados (podcastindex.org/terms dio 403) | – | – | **No por ahora** |
| **Substack** | "Developer API" con clave (substack.com/api-tos) | No verificado | Datos públicos del creador | Prohíbe vigilancia, perfilado y uso para comunicaciones no solicitadas | Alto para este fin | – | **No** (la API). El sitio propio de la persona puede enlazar su newsletter: eso es "lo que ella publicó" y lo lee el lector como cualquier página, sin API |
| **Medium** | Solo RSS | – | Posts fechados | Términos no leídos (403) | – | – | **No** (`medium.com` sigue en `NEVER`) |
| **LinkedIn** | No: solo datos del propio usuario logueado; el resto requiere ser partner aprobado (learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access) | – | – | User Agreement 8.2 prohíbe "scrape or copy… profiles" y el uso de bots (linkedin.com/legal/user-agreement). hiQ v. LinkedIn terminó en 2022 con sentencia de consentimiento: 500.000 USD, prohibición permanente y borrado de datos | Alto | – | **No** (confirmado) |
| **Instagram / Facebook (Meta)** | No hay búsqueda de personas; Business Discovery solo devuelve una cuenta profesional ya conocida | – | – | Platform Terms 3.a: prohíbe crear perfiles de usuarios sin consentimiento y el uso para vigilancia (developers.facebook.com/terms) | Alto | – | **No** |
| **TikTok** | Research API solo académica y sin fines de lucro ("non-commercial basis"); Commercial Content API cubre anuncios en la UE | – | – | Ninguna busca creadores (developers.tiktok.com/products/research-api) | Alto | – | **No** |

### K.6 Cómo se mide cada fuente (candidatos nuevos viables por USD)

- **Atribución:** una persona cuenta para la **primera** fuente que la trajo (`discovery_source`, E.2). Las demás fuentes que aportaron evidencia quedan en `evidence`, sin crédito. Para `news_local` se guarda además el `outlet_id`, así se mide **por medio**.
- **Costo atribuible por fuente y corrida:** precio de la API (pagas) + `callAI` de extracción con su `label` (`disc:news_local`…) + la parte proporcional de la evaluación de semillas (tokens de sus pistas / tokens totales) + las búsquedas dirigidas que disparó ("persona nombrada a verificar"). El lector de páginas no tiene costo directo.
- **Métrica principal:** `viables nuevas por USD = viable_new / max(cost_usd, 0,001)` en 30 días, junto con su inversa (USD por viable nueva) en Admin → Fuentes. Se compara contra la **línea base** de web_search del mismo período (pasada de research ≈0,07 USD).
- **Calidad, siempre al lado:** % de seleccionadas con canal de confianza alta (piso 80 %) e identidades erróneas en el set dorado (piso 0). Una fuente barata que baja la calidad se apaga.
- **Reglas de decisión** (con 20 corridas o 30 días, lo que llegue primero):
  - **Sigue activa** si su USD por viable nueva es la mitad o menos que la línea base, **o** si aporta viables nuevas en ciudades marcadas agotadas (escalón con `nv < 3`), donde la línea base da casi cero.
  - **Vuelve a sombra** si da 0 viables nuevas en 20 corridas.
  - **Por medio:** un medio con 0 pistas que pasen el prefiltro en 15 lecturas seguidas pasa a "pocas novedades" y se consulta una vez por semana en lugar de en cada corrida. Si da viables, sube en la selección de K.2.5.
- Todo queda en `repme_source_stats_daily` (J.5) y `repme_news_outlets.runs/leads/viable_new`, sin datos de terceros.

### K.7 Riesgos legales nuevos (se suman a H, para el abogado)

10. **Personas nombradas en la prensa:** una nota es fuente de acceso público, pero la finalidad del periodismo no es la prospección. Mitigación: se usa solo nombre, organización, una frase de 200 caracteres o menos y la URL; el contacto sale solo del sitio propio; mensaje 1 a 1 enviado por el usuario y "no contactar". **Para el abogado:** si el primer mensaje puede citar la nota ("vi tu nota en…") y si alcanza con el aviso de origen propuesto en H.3.
11. **Derecho de autor y minería de textos:** no se guarda texto de notas; nivel 2 solo en medios curados sin prohibición expresa; se excluyen los que bloquean bots de IA. **Para el abogado:** alcance de la reserva de minería (directiva UE 2019/790, art. 4) y de cláusulas como la 3.4 de Infobae frente a una lectura transitoria.
12. **Atribución:** GDELT y Currents piden cita y enlace; la URL de la nota ya se muestra en la evidencia de cada fila, lo que cumple en la práctica (verificar el formato exacto que pide cada uno).

### K.8 Fuentes consultadas para este anexo (2026-12-11)

- Medios (feeds y robots bajados ese día): lacapital.com.ar · elciudadanoweb.com · rosarioplus.com · rosario3.com · perfil.com · cba24n.com.ar · lavoz.com.ar · losandes.com.ar · mdzol.com · unidiversidad.com.ar · infobae.com (+ /terminos-y-condiciones/) · lanacion.com.ar · clarin.com · iprofesional.com · cronista.com · ladiaria.com.uy · elobservador.com.uy · elpais.com.uy · eltiempo.com (+ /terminos-condiciones) · portafolio.co · larepublica.co · elpais.com (+ /info/aviso-legal/) · cincodias.elpais.com · expansion.com · telemadrid.es · polotecnologico.net · cordobacluster.com · unr.edu.ar · unc.edu.ar
- Google: news.google.com/rss/search (condición en el propio feed) · policies.google.com/terms · developers.google.com/custom-search/v1/overview
- Noticias: gdeltproject.org/about.html · blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/ · currentsapi.services/en/product/price · gnews.io/pricing · docs.gnews.io · mediastack.com/product · newsapi.org/pricing · newsdata.io/pricing · thenewsapi.com/pricing · worldnewsapi.com/pricing · newsapi.ai/plans
- Redes: docs.x.com/x-api/getting-started/pricing · docs.x.com/developer-terms/restricted-use-cases · docs.x.com/developer-terms/policy · github.com/bluesky-social/bsky-docs (developer-guidelines) · docs.joinmastodon.org/entities/Account · docs.joinmastodon.org/methods/search · developers.google.com/youtube/v3/getting-started · developers.google.com/youtube/terms/developer-policies · developers.forem.com/api · huggingface.co/docs/hub/api · huggingface.co/terms-of-service · api.producthunt.com/v2/docs · substack.com/api-tos · learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access · linkedin.com/legal/user-agreement · developers.facebook.com/terms · developers.facebook.com/docs/instagram-platform (business-discovery) · developers.tiktok.com/products/research-api · developers.tiktok.com/products/commercial-content-api · newmedialaw.proskauer.com (hiQ, 2022)
- Académicas y registros: help.openalex.org/access/pricing · help.openalex.org/access/example-costs · help.openalex.org/api-entities/authors/filter-authors · info.orcid.org/public-client-terms-of-service · info.orcid.org/public-data-file-use-policy · conicet.gov.ar/transparencia-activa/catalogos-de-datos-abiertos · conicet.gov.ar/robots.txt · crossref.org (REST API, access-and-authentication) · semanticscholar.org/product/api/license · scholar.google.com/robots.txt · datos.jus.gob.ar (IGJ entidades) · boletinoficial.gob.ar/estatica/prodyserv · epo.org (OPS)
- Eventos y archivos: sessionize.com/robots.txt · docs.luma.com/reference/getting-started-with-your-api · eventbrite.com/platform/api · gdg.community.dev/robots.txt · index.commoncrawl.org · commoncrawl.org/terms-of-use · opencorporates.com/pricing

**No verificado en este anexo:**
- términos de uso de la mayoría de los medios (todos salvo Infobae, El Tiempo y El País de España): por eso entran en nivel 1;
- códigos de país de GDELT para España (FIPS `SP`) y la documentación vigente de sus límites;
- cobertura de medios chicos en Wikidata y en GDELT; cobertura de Argentina en Currents, Mediastack y NewsData;
- límites numéricos de Bluesky; términos de Reddit, Stack Exchange, dev.to, Podcast Index y Medium; texto completo del Developer Agreement de X;
- licencia de metadatos de Crossref; términos de uso comercial de EPO OPS; licencias de los portales de Santa Fe y Córdoba; términos de Sessionize;
- artículos legales citados en K.7.
