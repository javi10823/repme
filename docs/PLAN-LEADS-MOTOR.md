# Plan del motor de búsqueda de leads (modo `business`)

Estado: borrador v1 (2026-12-12), **sin construir**. Reúne el diseño de Opus (leyó el código real, solo lectura) y la opinión de OpenAI (`docs/audit/OPENAI-MOTOR-LEADS.md`, texto cortado en la sección 6). Complementa `docs/PLAN-LEADS.md` (producto, decisiones del dueño, etapas generales) y `docs/PLAN-MULTI-BUZON.md`. **Pendiente de integrar: los 3 MD de búsquedas que el dueño hizo en ChatGPT** (sección 11). Nada de lo que depende de términos de uso, precios o leyes de terceros está verificado: va marcado **[a confirmar]**. Datos de terceros, solo iniciales en informes.

## Reglas que no cambian
Lead = persona con nombre que decide en una empresa que encaja con el cliente ideal (ICP) + señal pública, citada y fechada (≤ 180 días). Canales email, WhatsApp y LinkedIn (los dos últimos manuales y solo con dato público citado). Solo destinatarios en Argentina y EE. UU. Sin LinkedIn ni redes como fuente de descubrimiento ni raspado, sin comprar bases, sin adivinar emails, sin inventar datos, sin bajar la calidad de verificación para ahorrar. E4/E5 solo redactan borradores: no envían.

## 1. Entradas del usuario y consulta de búsqueda
`repme_profiles.mode_prefs.business` guarda: oferta (1 frase), problema que resuelve, ICP (industrias, rango de empleados, cargos que deciden), país AR/US con ciudad y radio, señales que le importan, exclusiones (dominios y empresas) y casos de éxito.
- `buildLeadQuery(prefs)`: función pura en `src/lib/leads/query.ts`. Produce etiquetas OSM por una tabla fija `icp-osm.ts` (p. ej. "estudios contables" → `office=accountant`), palabras clave es/en para Brave, GDELT y web_search, expresiones de cargo (seniority × función), tipos de señal activos, dominios registrables excluidos (`registrable()` de `contact-points.ts`) y el área (`geo.ts`).
- La interfaz muestra la consulta armada antes de buscar. Ayuda de IA para sugerir palabras clave solo una vez, en el onboarding (≈ 0,001 USD), nunca en cada búsqueda.
- Principio de OpenAI adoptado: **señal primero**, no un "listado maestro". Primero se detectan empresas que ya muestran necesidad pública; después se validan empresa y persona.

## 2. De dónde salen las empresas candidatas
Dos vías: **A, señal primero** (fuentes que ya traen una señal) y **B, ICP primero** (empresas del rubro a las que después se les buscan señales en su propio sitio).

| Fuente | Qué trae | Costo | Determinista | Se reutiliza | Hay que escribir |
|---|---|---|---|---|---|
| web_search de OpenAI (1 pasada ancha, ≤ 4 llamadas) | empresa, dominio, URL de la señal, a veces la persona | ≈ 0,07 | No; todo se reverifica con nuestro lector | `analyze`, `buildCatalog`, `wideCandidates` | prompt business |
| Brave (2–4 consultas) | sitios de empresas por rubro y ciudad (resultados no almacenados) | 0,01–0,02 | Sí | `braveSource`, `readOrgSite`, `sitesFromResults` | consultas por ICP |
| OSM/Overpass por categoría | organizaciones con `website` en el radio (caché semanal) | 0 | Sí | `orgTeamSource`, `weeklyCache` | `overpassQuery` por etiquetas. **Hoy falla 5 de 5 en shadow (MOTOR-LOG): se arregla primero** |
| Avisos de empleo propios (Greenhouse/Lever/Ashby, páginas de empleo) | puestos con fecha (`JobPosting.datePosted`) | 0 | Sí | `contactLinks`, `safe-fetch` | detectar el enlace al ATS en la página de empleos y leer su JSON público. Términos **[a confirmar]** |
| GDELT y news_local | notas fechadas con la empresa en el título: **financiación y expansión** | 0 (+ 0,004 extracción) | Casi todo | `newsSource`, `extractNewsPeople`, `parseNews` | 1 consulta GDELT por búsqueda y regex de financiación/expansión. GDELT limita a **1 consulta cada 5 s** (la prueba del 2026-12-12 fue rechazada por ir rápido): se espacian. news_local solo cubre Rosario hoy |
| SEC EDGAR Form D (EE. UU.) | rondas de financiación fechadas | 0 | Sí | — | adaptador nuevo; acceso **[a confirmar]** |
| Wikidata | empleados (P1128), país (P17), sitio (P856) | 0 | Sí | patrón de `signals.ts` | SPARQL; sirve para medir encaje y descartar gigantes, no para descubrir pymes |
| GitHub orgs / OpenAlex | solo si el ICP es software o investigación | 0 | Sí | `githubSource`, `openAlexSource` | búsqueda `type:org` |
| Directorios abiertos (cámaras, parques industriales, polos) | socios con sitio | 0 | Sí | `readOrgSite` | lista curada por ciudad, términos revisados sitio por sitio |
| Registros oficiales / compras públicas | razón social, directivos, licitaciones | 0 | Sí | — | **fuera de V1** (cobertura y términos a confirmar) |

**Embudo esperado por búsqueda (estimación sin medir):** ~40 empresas consideradas → ~25 encajan con el ICP → ~10 con señal fechada válida → ~5 con persona que decide con nombre. Opus propone meta ≥ 3 viables (E5) y aspiración 5; **OpenAI es más prudente (1–3 viables lo normal, 4–7 solo con ICP muy acotado y señales abundantes)**. Hasta medir, se toma 1–3 como expectativa y ≥ 3 como meta de E5 a confirmar.

**Empresas fondeadas y en expansión (pedido del dueño):** entran como dos señales de primera clase: financiación (EDGAR en EE. UU. y notas de prensa con la empresa en el título, GDELT/news_local) y expansión (sucursal, planta o mercado nuevo). Es la vía A con mayor frescura y costo ~0.

## 3. De la empresa a la persona que decide
- Solo con lo que publica la propia empresa (equipo, nosotros, prensa) y prensa sobre ella. Se extiende `extractTeam`: clasificar el cargo en seniority y función; capturar la URL de `linkedin.com/in/` que publique la propia página (nunca se abre ni se raspa); capturar email o WhatsApp junto al nombre (`filterForPerson`).
- Elección del decisor por tamaño (OpenAI): pyme → fundador/CEO/dueño; mediana → director/VP del área dueña del dolor; grande → director/VP del área, más compras/IT si aplica. Sin persona clara, se descarta.
- **Identidad:** `identityOk` con evidencia cuya URL sea del dominio de la empresa o prensa sobre ella, y `source_ids` contra el catálogo. Cuenta = dominio registrable; persona = `identityKey` con `#rm=`.
- **Solo hay info@:** no es lead. Se guarda como cuenta "sin decisor" 30 días y se vuelve a leer más adelante, sin mostrarla.

## 4. Señales de necesidad (catálogo)
| Señal | Peso (necesidad) | Frescura máx. | Sin OpenAI |
|---|---|---|---|
| Ronda de financiación (EDGAR o nota con la empresa en el título) | 80 | 180 d | Sí |
| Nuevo responsable de la función objetivo (prensa propia o nota) | 75 | 120 d | Parcial |
| Aviso de empleo propio de un rol que el usuario mapeó como necesidad | 70 | 60 d | Sí |
| Expansión: sucursal, planta o mercado nuevo | 70 | 180 d | Parcial |
| Varios avisos abiertos (5 o más = crecimiento) | 50 | 60 d | Sí |
| Lanzamiento o nota en la sala de prensa propia | 50 | 120 d | Sí |
| Licitación / RFP / aviso de cumplimiento (OpenAI las pondera alto) | — | — | **Fuera de V1** (fuentes a confirmar) |
**Falsos positivos:** la fecha sale solo de metadatos o JSON (`isRunDate` anula la fecha del día); el título debe nombrar la empresa o su dominio; los avisos deben estar en el ATS o en la página propia (nunca en agregadores); se descartan búsquedas "permanentes", pasantías y consultoras de selección; el usuario declara en el onboarding si "contratan un X" significa que lo necesitan o que lo resuelven internamente (por defecto no cuenta); **la tecnología detectada (huellas HTML, MX/TXT) cuenta para el encaje con el ICP, no como señal de necesidad** (no tiene fecha pública). Regla de OpenAI adoptada: una señal sola no alcanza sin fecha + fuente + vínculo con el problema.

## 5. Evaluación y puertas (sin tocar Networking)
- **Rúbrica:** ICP 30, necesidad 25, evidencia 20, oportunidad en el tiempo 15, acceso 10. Se reutiliza `BatchSchema` mapeando goal→icp, mutual→need, feasibility→access. El código pisa *timing* según la edad de la mejor señal (≤ 30 d = 100, ≤ 90 = 75, ≤ 180 = 50) y *access* según cargo y canal.
- **Umbral:** base ≥ 72 (el "todo 75" da 71 y no pasa) y rechazo de patrones de puntaje planos. OpenAI sugiere además una franja 60–74 "revisar a mano" y < 60 descartar: se evalúa en E4.6.
- **Puertas deterministas:** `company_identity` (nuestro lector leyó el sitio); `geo_country` (AR o US por ccTLD, `addressCountry`, OSM, prefijo +54/+1 con código de área que no sea de Canadá [lista a confirmar] o P17 de Wikidata, y ninguna prueba de UE/RU); `icp_fit` (términos del ICP en la evidencia citada y tamaño en rango); `need_signal` (URL, fecha, frescura por tipo); `decision_maker`; `not_excluded` (exclusiones del usuario, supresión global, lista de no contactar); `company_cooldown` (90 días por dominio, por usuario); `source_ids`; `channel` (solo canales permitidos).
- **Estructura:** `src/lib/modes/business.ts` con `decideBusiness` y `rankBusiness` de la misma firma que `decide`/`rank`; `allowsChannel` limitado a email, WhatsApp y LinkedIn; en `executeRun`, derivar a `executeLeadsRun` cuando el modo es `business`; quitar el `mode: 'networking'` fijo de `run-agent.ts` (~línea 453) y moverlo a la ruta de leads. `scripts/test-mode-networking-golden.ts` debe seguir idéntica; se agrega `test-mode-business-golden.ts`.

## 6. Contactos y canales
Orden: email, WhatsApp, LinkedIn. **Email:** publicado junto al nombre, parte local coherente con el nombre, único entre personas, MX con `checkEmailDomain`, y ZeroBounce `valid` con `email_verify` en `on` para este modo (tope propio 3 USD/mes); catch-all no cuenta. **WhatsApp:** solo el número de la persona, publicado junto a su nombre, con +54 o +1. **LinkedIn:** solo la URL publicada en una fuente citada; nunca se abre. No se puede verificar: que la persona siga en la empresa (se muestra la fecha de la página), de quién es el número, ni que el perfil exista.

## 7. Costo por búsqueda (estimado, sin medir)
| Etapa | USD |
|---|---|
| Descubrimiento gratuito y lector | 0 |
| Brave | 0,01–0,02 |
| web_search (1 pasada) | ≈ 0,07 |
| Extracción de noticias/cargos (1 llamada sin web) | ≈ 0,004 |
| Evaluación (1 llamada, hasta 10 cuentas) | ≈ 0,025 |
| Borradores (≤ 5) | ≈ 0,02 |
| ZeroBounce (≤ 5 × 0,009, precio provisorio) | ≤ 0,045 |
| **Total** | **≈ 0,17–0,19** (OpenAI estima 0,09–0,20) |
3–4 llamadas a OpenAI por búsqueda. Palancas: saltear web_search si el descubrimiento gratuito ya trae 8 cuentas con señal y persona (≈ 0,08 por búsqueda); caché de 30 días de datos de **empresa** entre usuarios (no son datos personales); caché de ZeroBounce de 30 días. Referencia: Networking cuesta hoy ≈ 0,155–0,243 USD.

## 8. Calidad y pruebas
- **Métricas:** viables por corrida; % con señal citada y fechada (meta 100 %); % con canal verificado (≥ 80 %); juicio del dueño 2–3 (≥ 60 %); costo ≤ 0,20 USD. De OpenAI: precision@1/@5, exactitud de persona (nombre + cargo + empresa), falsos positivos por fuente, costo por lead viable, tasa de abstención sana (rechazar cuando no hay prueba).
- **Casos de prueba (fixtures ficticios en `scripts/fixtures/leads/`, dominios `*.example`)**, cada uno con su `reason_code`: solo info@; señal de 200 días vs aviso de 70; fecha del día de la corrida; empresa excluida (también con `www` o subdominio); empresa en España; número canadiense; instrucciones incrustadas en la página; dos personas de la misma empresa (queda una, pausa 90 días); empresa de 10.000 empleados con solo el CEO publicado; consultora de selección; WhatsApp de la empresa; catch-all; dato en la supresión global; empresas homónimas; "hay cargo pero no nombre"; "empresa correcta, persona incorrecta". OpenAI sugiere un conjunto de 50–100 casos con verdaderos y falsos conocidos: se arma de a poco con lo que el dueño juzgue en E5.
- **Sin gastar:** `REPME_DEV_FIXTURES=1` con respuestas `business`, tokens estimados por caracteres/4 y todo dentro de `npm run check`.
- **Mantener o revertir:** se mantiene si cumple las metas de E5; se revierte o queda en sombra si hay < 2 viables en 2 corridas, precisión < 40 % o costo > 0,25 USD.

## 9. Riesgos y qué NO se hace
No se usan LinkedIn ni redes para descubrir ni se raspan; no se compran bases; no se adivinan emails; no se leen nombres de autoridades de registros societarios; no se usan agregadores de empleo ni Google Places en E4/E5; no hay envíos en E4/E5; no se manda a OpenAI texto de sitios que bloquean bots de IA (misma regla que news_local). **A confirmar:** términos de Greenhouse, Lever y Ashby; acceso a EDGAR; almacenamiento de Brave; precio de ZeroBounce y su rol como encargado de datos; políticas de WhatsApp y LinkedIn para mensajes comerciales; CAN-SPAM y Ley 25.326 (revisión legal diferida por el dueño hasta antes de E6); cobertura real de avisos propios en pymes argentinas (probablemente baja). Riesgos técnicos: Overpass falla hoy; cobertura de noticias fuera de Rosario; falsos positivos de "necesidad".

## 10. Etapas de construcción (cada una desplegable; solo con aprobación del dueño)
- **E4.0** Registrar `business` solo para el dueño. Salida: prueba de referencia de Networking idéntica.
- **E4.1** `buildLeadQuery` e `icp-osm.ts`. Salida: 10 ICP de prueba dan exactamente las etiquetas y palabras clave esperadas.
- **E4.2** Puertas de país, exclusión, supresión y pausa por empresa. Salida: 100 % de los casos UE, Canadá y excluidos, rechazados.
- **E4.3** Detectores de señales: ATS, `JobPosting`, `pageDate`, EDGAR, GDELT y regex. Salida: fecha vieja, búsqueda permanente y consultora, todos correctos.
- **E4.4** Buscador de la persona que decide. Salida: casos info@ y dos personas, correctos.
- **E4.5** Fuentes de empresas en sombra (Overpass arreglado). Salida: errores < 20 % en `source_stats`.
- **E4.6** Prompts, `decideBusiness`/`rankBusiness` y referencia propia. Salida: todos los fixtures con el `reason_code` esperado.
- **E4.7** `executeLeadsRun` de punta a punta con fixtures. Salida: filas `mode='business'` iguales a lo esperado, costo estimado ≤ 0,20 USD.
- **E5.1** Corrida en producción solo con fuentes gratuitas (0 USD). Salida: ≥ 10 empresas con señal; si no, se corrige antes de gastar.
- **E5.2–E5.4** Dos corridas pagas **con permiso del dueño** (~0,20 USD cada una), mismo ICP y misma ciudad, un solo cambio entre ambas. Salida: criterios de E5 y registro en `docs/MOTOR-LOG.md`.

## 11. Pendiente de integrar: búsquedas del dueño en ChatGPT
El dueño va a pasar 3 MD de búsquedas hechas en sesiones de ChatGPT. Se incorporan acá (fuentes, señales, consultas y ejemplos que funcionaron), contrastándolos con este plan y marcando lo que difiera. (Sin datos personales de terceros: solo iniciales.)

## Decisiones que le tocan al dueño (recomendación de Opus)
1. Cuentas con solo info@: ocultarlas y guardarlas 30 días.
2. WhatsApp de la empresa: no; solo el de la persona.
3. Cuando una empresa busca contratar el rol que el usuario vende: preguntarlo en el onboarding; por defecto no cuenta como necesidad.
4. Pausa por empresa: por usuario; solo la supresión es global.
5. Fuentes: Brave con tope de 5 USD/mes; EDGAR y GitHub orgs sí (gratis); Google Places solo si OSM no llega a 3 viables.
6. Caché de datos de empresa entre usuarios: sí.
7. Licitaciones: fuera de V1.

## Lo que Opus no pudo verificar
Por qué Overpass falla siempre; la cifra real del "+1" en las llamadas web; las tasas del embudo (son estimaciones).
