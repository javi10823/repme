# Plan del motor de búsqueda de leads (modo `business`)

Estado: borrador v1 (2026-12-12), **sin construir**. Reúne el diseño de Opus (leyó el código real, solo lectura) y la opinión de OpenAI (`docs/audit/OPENAI-MOTOR-LEADS.md`, texto cortado en la sección 6). Complementa `docs/PLAN-LEADS.md` (producto, decisiones del dueño, etapas generales) y `docs/PLAN-MULTI-BUZON.md`. Integra los 3 MD de estrategias manuales del dueño (sección 11). Nada de lo que depende de términos de uso, precios o leyes de terceros está verificado: va marcado **[a confirmar]**. Datos de terceros, solo iniciales en informes.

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
- **E4.4b** (agregada 2026-12-12) Proveedor de email intercambiable y **Apollo como complemento opcional**. Interfaz `EmailProvider` con dos implementaciones: (1) por defecto, correo publicado en fuente pública + MX + ZeroBounce; (2) opcional, Apollo con la cuenta y la clave del propio usuario (conectada por él, nunca de RepMe), solo `email_status=verified`, con tope de créditos por corrida y marca de procedencia en cada contacto. Sin Apollo el modo sigue funcionando. Salida: con el proveedor desactivado el resultado es idéntico al de E4.4; con fixtures de Apollo, solo pasan direcciones `verified` y se respeta el tope. Motivo: la medición del 2026-12-12 mostró que sin verificación casi no hay emails propios publicados (7 %) y que las casillas genéricas o adivinadas rebotan.
- **E4.5** Fuentes de empresas en sombra (Overpass arreglado). Salida: errores < 20 % en `source_stats`.
- **E4.6** Prompts, `decideBusiness`/`rankBusiness` y referencia propia. Salida: todos los fixtures con el `reason_code` esperado.
- **E4.7** `executeLeadsRun` de punta a punta con fixtures. Salida: filas `mode='business'` iguales a lo esperado, costo estimado ≤ 0,20 USD.
- **E5.1** Corrida en producción solo con fuentes gratuitas (0 USD). Salida: ≥ 10 empresas con señal; si no, se corrige antes de gastar.
- **E5.2–E5.4** Dos corridas pagas **con permiso del dueño** (~0,20 USD cada una), mismo ICP y misma ciudad, un solo cambio entre ambas. Salida: criterios de E5 y registro en `docs/MOTOR-LOG.md`.

## 11. Lo aprendido de las 3 estrategias manuales del dueño (ChatGPT + Apollo + Gmail)
Fuentes: `Estrategia_prospeccion_IA_Argentina.md`, `estrategia_prospeccion_startups.md`, `estrategia-prospeccion-devlabs.md` (Norteamérica), versión del 2026-12-12. Son tres campañas con reglas propias **del dueño como usuario n.º 1**: su oferta, su ICP, sus ciudades y su estilo son suyos. **Regla de lectura: de estos MD sirve para el motor el PATRÓN; lo específico de quien los escribió es configuración de cada usuario y nunca va fijo en el código ni en los prompts.** Sin nombres de personas ni de empresas en este documento.

| Es del motor (general, para cualquier usuario) | Es del usuario (configuración en Misión; el dueño es solo un ejemplo) |
|---|---|
| Descubrir por señal fechada y citada, después validar empresa y persona; una persona por empresa; deduplicar y respetar bajas y rebotes; verificar el correo y no enviar catch-all; registrar fuente y fecha; distinguir anuncio futuro de hecho consumado; tamaño como confirmado/estimado/desconocido | Qué vende, qué intervenciones sabe hacer, años de experiencia, casos de éxito, sitio, firma |
| Los tipos de señal (financiación, expansión, lanzamiento, contratación, vacante, integración, partner, publicación) y cómo se pesan por frescura | Cuáles le importan, con qué ventana, y si una vacante cuenta como necesidad |
| Las dimensiones de puntaje y la regla de ordenar solo a quien cumple los requisitos de envío | Los pesos de cada dimensión (con valores por defecto) y el puntaje mínimo |
| El esquema del mensaje (detalle real, presentación, una idea concreta, invitación pequeña) y sus guardas (sin promesas de ahorro, sin credenciales inventadas, sin afirmar lo que no existe) | El texto, el tono, el idioma, la longitud, el cierre por ciudad y la oferta de entrada |
| El seguimiento con tope y la parada ante respuesta, negativa o baja | Cuántos seguimientos y a los cuántos días |
| El registro mínimo por empresa y contacto y sus estados | Tamaños, sectores, países, ciudades, cupos, tipos de empresa objetivo |

### 11.1 Hallazgos que cambian el plan
1. **El correo verificado es el cuello de botella real.** En la campaña de Norteamérica, de 30 empresas prioritarias se enriquecieron 26 correos: 26 `Verified`, pero **19 eran catch-all** y 1 académico, 4 sin dirección: quedaron **6 aptos (20 %)**. Un catch-all hace que la verificación no pueda asegurar que el buzón exista. Consecuencia: la meta del 80 % de "canal verificado" del punto 8 es **irreal para startups chicas**; hasta medir en RepMe se espera ~20–30 % de leads con email apto, y por eso WhatsApp y LinkedIn (manuales) pasan de "extra" a canales necesarios, y hace falta reserva de suplentes (40–60 empresas investigadas por tanda para 10 aptas, según la campaña de startups).
2. **Resultados comerciales hasta hoy:** 15 envíos en Norteamérica, 14 aceptaciones SMTP, 1 rebote definitivo, **0 respuestas, 0 reuniones**; en RepMe-Networking también 0 respuestas de 8 contactados. Todavía no hay evidencia de qué segmento responde: la métrica que manda es respuestas positivas y reuniones por empresa contactada, comparada por estrategia y ciudad, no viables por corrida. La campaña de Norteamérica tiene los nuevos envíos **pausados** hasta una prueba de ubicación en bandeja (no se sabe si llegan a la principal): es el mismo punto ciego de reputación del plan de buzones.
3. **Rúbrica del dueño** (Argentina): necesidad comercial 25, actualidad 20, encaje técnico 20, capacidad de inversión 15, acceso al decisor 10, personalización 10; niveles 85–100 crítica, 70–84 alta, 55–69 media, < 55 se descarta. **Lo general que se adopta para `business`:** las seis DIMENSIONES, redactadas sin nada del dueño (*necesidad*, *actualidad*, *encaje con la oferta del usuario*, *capacidad de inversión*, *acceso al decisor*, *personalización*) y la evidencia como puerta (no como puntos). Los PESOS y los niveles son un valor por defecto editable por campaña; los 25/20/20/15/10/10 del dueño son el punto de partida, no una verdad del producto (a calibrar con los juicios de cada usuario). Mapeo: `necesidad`=need, `actualidad`=timing (el código lo calcula por la edad de la señal), `encaje`=fit con la oferta DECLARADA por el usuario, `capacidad de inversión`=financiación documentada, clientes o expansión, `acceso`=cargo + canal verificado, `personalización`=un detalle concreto que permita una propuesta propia.
4. **Cinco "vías" para encontrar un motivo de contacto** (Argentina): novedades empresariales (30 días, hasta 90), búsquedas laborales (una vacante NO confirma que quieran tercerizar), análisis del producto (recorrido del cliente, documentación, formularios, integraciones, reseñas), **alianzas** (consultoras, estudios de software, implementadores de ERP/CRM: derivación o entrega conjunta) y publicaciones de decisores (7 días, hasta 30). Las vías 1, 2 y 4 ya están en este plan; **faltan "análisis del producto" y "alianzas"** (dos tipos de cuenta: cliente y socio) y las publicaciones de decisores (ver tensión 11.2).
5. **Embudo de la campaña de startups:** investigar 40–60 empresas por tanda para lograr 10 con correo apto, con suplentes; 68 investigadas → 54 con equipo, sede y señal → 7 rondas con monto documentado. Es el orden de magnitud realista del embudo (mi estimación de ~40 → ~5 era parecida pero optimista en el último paso).
6. **Cupo y deduplicación (operación actual):** hasta 30 empresas únicas por tanda **contando todos los flujos del dueño**; una persona por empresa; si ya hay un hilo activo, se continúa ahí; priorizar a quien pidió detalles; respetar rebotes, bajas y fechas de retoma; revisar Enviados, respuestas, spam y avisos de entrega (incluidos los tardíos) **antes** de cada tanda. El motor necesita **importar la planilla de contactados** (dominios, empresas, correos) para deduplicar contra lo que el dueño ya envió fuera de RepMe: sin eso, RepMe contactaría de nuevo a empresas ya escritas.
7. **Mensajes por campaña:** Argentina ≈ 100 palabras, cuatro elementos (detalle real, presentación, idea tentativa con demo gratuita de 1–2 días con ejemplos ficticios o autorizados, invitación de 30 min con cierre por ciudad: café en Rosario / Meet en otras / fechas de viaje a CABA mientras estén vigentes); Norteamérica 100–170 palabras, 20 min, identificación comercial, baja y **dirección postal**; envío con baja automática y sin seguimiento de aperturas ni clics. No prometer ahorros, credenciales inventadas ni afirmar que la demo ya existe. Esto coincide con las reglas ya decididas (café solo ≤ 15 km; sin enlaces de seguimiento).
8. **Seguimiento:** día 1 envío; días 3–5 conexión en LinkedIn (manual) si el perfil coincide; días 7–9 aporte nuevo en el mismo hilo (verificar de nuevo el correo); día 14 cierre cordial. En Norteamérica: primer seguimiento tras 5 días hábiles, máximo 2. Una negativa o baja cierra el contacto.
9. **Propuesta por vertical:** el documento de startups trae una tabla (agentes de IA, voz/WhatsApp, fintech, healthtech, legaltech, HRTech, industria/agro, SaaS temprano, consultoras pequeñas) que es **del dueño porque vende servicios de IA y software**; otro usuario vende otra cosa. Lo general: el motor cruza **lo que el usuario declara que sabe hacer** con **un rasgo concreto observado en la empresa** y propone **una sola intervención específica**, nunca algo genérico del tipo "podemos ayudarte con X". La tabla del dueño es un ejemplo para los fixtures, no un dato fijo.
10. **ICP del dueño (ejemplo):** startups 1–10 personas (2–6 ideal), etapa angel/pre-seed/seed (USD 100 mil–3 M, hasta 5 M), financiación 30–90 días (hasta 12 meses con señal reciente), sectores IA agéntica, SaaS B2B, developer tools, fintech, healthtech, HRTech, legaltech, logística, retail, agro, industria; **y** pymes tradicionales de 1–50 personas (logística, comercio exterior, inmobiliarias, construcción) con expansión o necesidad operativa y capacidad de contratar. Países/ciudades: Argentina (Rosario, CABA, Córdoba) en la campaña local; EE. UU., México y Canadá en la otra, con exclusión de San Francisco/Silicon Valley/Bahía. **El tamaño real casi nunca está publicado:** se registra como confirmado, estimado o desconocido con fuente y fecha, y una categoría "2–10" es estimación, no cifra exacta. Un Form D (EE. UU.) muestra monto vendido vs. objetivo de la oferta: no se registra como ronda cerrada sin corroboración.
11. **Fuentes que el dueño ya usa** (se suman al catálogo de la sección 2; son útiles por país y sector, y el motor debe elegirlas según la geografía y el rubro del ICP de cada usuario, no asumir Argentina): medios y directorios de Rosario (Rosario Startups, Punto Biz, ON24), Next from Argentina (Cancillería), InfoNegocios, Forbes Argentina, Google Noticias, Agencia Córdoba Innovar y Emprender / Triple F, GRIDX, SF500, Platanus Ventures, Y Combinator, Nazca, Wollef, Endeavor, Techstars, cohortes de aceleradoras y portfolios de fondos, FinSMEs y TechCrunch (EE. UU.). Cada fuente guarda URL original, fecha de publicación si existe y fecha de consulta, y se distingue el anuncio futuro del hecho consumado.
12. **Registro mínimo por empresa** (campos del dueño): empresa, dominio, ciudad, país, tamaño del equipo + fuente, tipo/monto/fecha/fuente de financiación, nombre y cargo del fundador, correo profesional, estado y fecha de verificación, observación del producto, proyecto propuesto, URLs de fuentes, estado del contacto, fecha de envío, id del mensaje, estado de rebote, baja y seguimiento. Estados: descubierto, investigado, pendiente de verificación, calificado, enviado, sin rebote registrado, rebote temporal, rebote definitivo, respuesta, baja. **"Enviado" exige confirmación de Gmail; "sin rebote conocido" no es "entregado"; las respuestas humanas se registran aparte.**

### 11.2 Tensiones con los principios de RepMe (decide el dueño)
- **Apollo (contactos pagos) y Sendcorex (servicio de envío):** el dueño los usa hoy. CLAUDE.md dice "no comprar bases de contactos", y los planes de Opus y OpenAI descartaron servicios de envío para cold email. Mi recomendación: **no en V1**. Se mantiene correo publicado + MX + ZeroBounce; si el rendimiento medido es muy bajo (≈ 20 %), reabrir la decisión con datos, tratando Apollo como verificación/enriquecimiento opcional con su propio tope de costo y autorización por uso (como ya pide el dueño en su proceso). El envío por un servicio con baja automática queda como alternativa de buzón del grupo `leads` en el plan de buzones.
- **Publicaciones de decisores en LinkedIn/Instagram** (7–30 días): el dueño las usa como vía manual. En RepMe el principio sigue siendo no usarlas como fuente ni raspar. Recomendación: permitir que el **usuario pegue el enlace o el texto** de una publicación que él mismo encontró y que el motor lo use como señal (citada, con fecha), sin que RepMe la busque.
- **Pausa de envíos por ubicación en bandeja:** el dueño ya decidió frenar nuevos envíos hasta una prueba. Coherente con que en RepMe E4/E5 solo redactan y E6 (envío) se decida aparte, con su prueba de ubicación.

### 11.3 Qué se agrega al plan por esto
- **Campañas como objeto de primera clase:** cualquier usuario puede tener varias (el dueño tiene tres) con reglas distintas (ICP, geografía, mensaje, cadencia, cupo). La configuración de Misión de Lead generation debe guardar **una lista de campañas** y no una sola configuración (ver sección 12).
- **Importación de contactados** (planilla/CSV de dominios, empresas y correos ya escritos, y bajas) para la deduplicación y la supresión: etapa E4.2 ampliada.
- **Tipo de cuenta: cliente o socio** (consultoras, estudios de software, implementadores de ERP/CRM) con puertas y mensaje propios; versión 1 solo cliente, socio queda como decisión.
- **Vía "análisis del producto"** y **tabla de propuestas por vertical** como entradas del evaluador (una intervención concreta por cuenta).
- **Metas ajustadas (el dato es de una sola persona y un solo segmento, n pequeño: es una alerta, no una constante):** canal de contacto apto ≈ 20–30 % hasta medir (no 80 %); investigar 40–60 empresas por búsqueda ideal si el costo lo permite (hoy el presupuesto de ≈ 0,17–0,19 USD alcanza para decenas, no para 60 con web search: **conflicto a resolver en E5.1**, midiendo cuántas salen de fuentes gratuitas).
- **Métrica principal:** respuestas positivas y reuniones por empresa contactada, por campaña y ciudad (viernes), y reuniones → propuestas → clientes. Viables por corrida queda como métrica técnica.

## 12. Configuración en Misión: sección «Lead generation»
Ver la propuesta de datos a pedir (respuesta del 2026-12-12) en `docs/PLAN-LEADS-MISION.md`.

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
