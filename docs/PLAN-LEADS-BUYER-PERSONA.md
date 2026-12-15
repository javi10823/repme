# Plan: buyer personas a partir de clientes modelo («leads que ya son clientes»)

Estado: **v1 aprobada por el dueño (2026-12-15)**. **El dueño ordenó construir ya (2026-12-15, después de la tanda 7)**: P1, P2 y P3 construidas (ver §17); falta aplicar la migración 031 y una extracción real con permiso del dueño. Revisada adversarialmente por Fable (solo lectura, contra el código) y por OpenAI (con permiso del dueño) el mismo día; las correcciones están aplicadas, y **§12 manda sobre las secciones anteriores donde difieran** (alcance reducido a P0 con un cliente piloto). Mockups: canvas de Claude Design privado (enlace al final). Todo lo legal y los términos de fuentes externas van **[a confirmar]**.
**Privacidad de este documento**: los clientes modelo se nombran solo como Cliente A/B/C y su rubro, sin empresa ni iniciales (inicial + empresa + rol identifica a la persona).

**Alcance (aclarado por el dueño, 2026-12-15)**: este plan es el **minado** de información (clientes modelo → buyer personas guardados) que después va a usar la búsqueda del modo Lead generation. **No se ejecuta ninguna búsqueda de leads** ni se construye el encadenado (P4). La «ficha de búsqueda» es un resultado para leer y copiar, no un botón que busca.

## Contexto
El dueño quiere tomar clientes que ya funcionaron y convertirlos en **buyer personas reutilizables** que se guardan y sirven para buscar leads parecidos. Casos de partida: Cliente A (marketing digital), Cliente B (fundador de una startup de tutoría con IA, con inversión y un exit previo), Cliente C (clínica de salud reproductiva). Aclaración del dueño: son empresas, pero la unidad de venta es una **persona con rol de decisión dentro de una empresa o startup, recién iniciada o ya en marcha**. Por eso el persona tiene dos capas: **empresa** y **decisor**.

## 1. Qué hay hoy (verificado en el código)
- `ObjectiveMode = 'networking' | 'business'` (`src/types/ui.ts:2`); el registro de modos solo tiene Networking y pedir `business` falla a propósito (`src/lib/modes/index.ts:16-21`).
- Todo está fijado en networking: `src/app/api/run/route.ts:40`, `src/app/api/profile/route.ts:30` (`z.literal('networking')`), `src/lib/run-agent.ts:456`; `CAPS.business` y `CAPS.apollo` en `false` (`profile/route.ts:11`, `dashboard/route.ts:11`); el modo Negocios aparece como «próximamente» (`src/components/repme/Mission.tsx:177`).
- `repme_profiles.mode_prefs` existe vacío (`supabase/migrations/024_mode_prefs.sql`). Última migración: 030; la 023 está reservada para buzones: la próxima libre es la **031**.
- OpenAI solo por `callAI` (`src/lib/usage.ts:39-41`, exportada en `:88`), modelo `gpt-5.4-mini` (`src/lib/ai.ts:8`). `UsageKind` admite `'other'` (`009_observability.sql:9`, `src/types/admin.ts:13`), pero el modo sin OpenAI enruta por `kind` y falla con `other` (`scripts/fixtures/ai-responses.ts:119-131`, afirmado en `scripts/test-dev-fixtures.ts:90`).
- Lectura de sitios: `createFetcher` (`src/lib/safe-fetch.ts:300`) no aplica la lista de redes bloqueadas; `NEVER`/`never()` son privados de `src/lib/page-reader.ts:22,48`. `stripTags` (`src/lib/page-extract.ts:43`) es privado y deja el texto de `script`/`style`.
- Exportación de cuenta enumera tablas a mano (`src/app/api/account/export/route.ts:10-14`).
- Validación manual en curso (`docs/VALIDACION-LEADS.md`, `docs/VALIDACION-TANDAS.md`): E2 en adelante pausado; no construir aprendizaje por usuario hasta ≥ 2 respuestas positivas (lo que se aprende de respuestas se agrega entre usuarios); solo Argentina; tope de 10 USD; decisión ~2027-01-02. Van 10 envíos de una meta de 50–60.

## 2. La entidad y dónde vive
**Tabla nueva** (no jsonb del perfil), porque el persona necesita **versiones inmutables** y varias campañas pueden apuntar a uno. Migración 031, RLS activada sin políticas (solo servidor, como `026_followups.sql:38`):
- `repme_buyer_personas` (`id`, `user_id` → `on delete cascade`, `name`, `status draft|active|archived`, `current_version`, `created_at`).
- `repme_buyer_persona_versions` (`persona_id` → cascade, `version`, `profile jsonb`, `inputs jsonb` con fragmentos citados, nunca páginas enteras, `change_reason`, `created_at`).
- Ejemplares **sin nombre ni empresa**: rubro, tamaño, etapa, rol, `origen` (`frío|referido|red`).
- Más adelante (P5): `persona_id`/`persona_version` en `repme_runs` y `repme_opportunities` con `on delete set null`.
- Se suman a la exportación de cuenta y tienen borrado propio.
**Pantalla**: sección propia «Clientes modelo», solo dueño, fuera de la pestaña Misión de Networking (`Mission.tsx:24`) para no tocar lo que está en uso.

## 3. Cómo se construye el perfil
**Entrada: una sola caja tipo chat (pedido del dueño, 2026-12-15)**
En lugar de un asistente de varios pasos, una caja de texto de varias líneas, como la de un chat:
- Se escribe o se pega lo que se sepa: el nombre de la empresa, su web, notas de la venta, un email del cliente, una propuesta.
- Se pueden **arrastrar documentos**: PDF, DOCX, TXT o MD, hasta 3 archivos de 5 MB cada uno. El PDF reutiliza las validaciones de `src/app/api/profile/import-cv/route.ts` (tipo, cabecera `%PDF`, tamaño, `pdfLinks` con descompresión acotada).
- Botón «Analizar». RepMe responde en el mismo hilo con el perfil armado y **repregunta solo lo que falta y solo vos sabés**: cómo llegó el cliente (frío, referido o red), por qué compró, objeciones. Las respuestas siguen el hilo.
- Al guardar, casilla «tengo derecho a usar esta información». Antes de cada análisis se muestra el costo estimado.

**Investigación en la web («de los portales de donde sea», dentro de las reglas)**
Con lo que se escribió en la caja, RepMe hace **una pasada de investigación con búsqueda web** sobre la **empresa**, por `callAI` con la herramienta `web_search`, igual que la investigación de Networking (`src/lib/run-agent.ts:105-108`), con un tope de llamadas web.
- **Fuentes permitidas** (web pública): el sitio de la empresa y su página de empleos, prensa y notas, directorios y cámaras, programas, premios y aceleradoras, registros públicos y portales de datos abiertos, GDELT y Wikidata.
- **Fuentes no permitidas**: no se entra, ni se lee, ni se toma como fuente LinkedIn ni ninguna red social (X, Instagram, Facebook, TikTok), ni agregadores de datos de personas (Apollo, ZoomInfo, RocketReach, Lusha, Hunter y similares). La herramienta de búsqueda no permite excluir dominios **[a confirmar]**, así que se aplica **en código**: toda fuente cuyo host esté en la lista `NEVER` (`src/lib/page-reader.ts:22`, que pasa a exportarse) se descarta del catálogo, y ninguna afirmación puede citarla. Esa lista se amplía con las redes que falten. El texto del prompt lo pide también, pero no se confía en él.
- **Sobre la persona que decide, solo su rol**: la investigación es de la empresa. No se buscan ni se guardan datos personales del decisor (su historia, sus redes ni su contacto).
- Las páginas que interesan las relee nuestro lector (`createFetcher`, que respeta `robots.txt`), chequeando la URL pedida y la final tras las redirecciones. Una afirmación es `dato` solo si la cita se verifica en una página leída por RepMe.

**Qué aspectos analiza** (todo lo que un lead puede tener, con su fuente y su nivel):
- Rubro, modelo de negocio y clientes que atiende.
- Etapa, financiación (monto y fecha) y crecimiento: búsquedas laborales, sedes, mercados nuevos.
- Tamaño.
- Tecnología visible: huellas en el HTML del sitio.
- Madurez digital y presencia geográfica.
- Competidores y alternativas.
- Eventos recientes con fecha: premios, programas, lanzamientos.
- Rol del decisor y quién influye en la compra.
- Dolores probables, disparadores de compra, objeciones, vocabulario, anti-patrones y ángulo del mensaje.

**Salida (zod, `src/lib/persona/schema.ts`)**
- `empresa`: rubro, etapa (enumeración `idea|recién iniciada|early revenue|crecimiento|consolidada`), tamaño (rango + `confirmado|estimado|desconocido`), país, modelo de negocio.
- `decisor`: rol y seniority, quién decide y quién influye.
- `dolores`, `disparadores`, `señales_públicas` (tipo y ventana de frescura), `objeciones`, `por_qué_compró`, `vocabulario`, `anti_patrones`, `ángulo_mensaje`.
- Cada afirmación es un `Claim { valor, tipo: dato|dueño|inferencia, fuente_ids, cita?, confianza }`.
- **Reglas en código** (no las decide el modelo):
  - `dato` solo con fuentes **leídas por RepMe**, con una cita de al menos 25 caracteres de una sola fuente que contenga cada número y nombre propio del valor.
  - Etapa y tamaño son enumeraciones cerradas.
  - Lo que no cumple baja a `inferencia`, que el dueño confirma o borra.
  - Lo que no tiene base queda vacío («sin dato»).
- **Nivel**: `hipótesis` con un ejemplar; `patrón` con ≥ 3 ejemplares que coinciden en código (intersección de rubro, etapa, rango de tamaño y rol). Con los tres clientes de partida (rubros distintos) se arman **tres personas separados**.
- **Sesgo de supervivencia**: solo los ejemplares con `origen = frío` alimentan filtros y disparadores. Los referidos o de red solo aportan vocabulario y objeciones. Las respuestas positivas en frío de las tandas son candidatas a ejemplar.

**Pipeline** (`src/lib/persona/build.ts`)
1. Leer y limpiar: quitar `script`/`style`/`nav` y truncar cada fuente.
2. **Redacción en código** antes de mandar nada al modelo: emails, teléfonos, URLs de perfiles, nombre del cliente y nombre de la empresa.
3. Una sola llamada `callAI` sin búsqueda web, con `max_output_tokens` fijo.
4. Validador de claims.
5. Confirmación del dueño.

Sin OpenAI ni fixtures, falla de forma explícita: nunca simula éxito.

## 4. Cómo se usa para encadenar búsquedas
`personaToSearchSpec(persona)`: función pura, gratis y **neutral respecto de la fuente** (no fija parámetros de Apollo: Apollo no tiene decisión de producto, `PLAN-LEADS.md:75`).
1. **Filtros**: ubicación, rango de empleados, etapa o financiación, cargos del decisor, palabras clave es/en, exclusiones (clientes actuales, anti-patrones).
2. **Consultas de señales públicas** a partir de los disparadores, con ventana de frescura. Más adelante alimentan `buildLeadQuery` (`PLAN-LEADS-MOTOR.md` §1).
3. **Criterios de puntaje**: qué cuenta como ajuste en la rúbrica de `PLAN-LEADS-MOTOR.md` §5; los anti-patrones funcionan como puertas.
4. **Ángulo del mensaje y vocabulario**: las guardas fijas del mensaje no cambian.
5. **Lookalikes**:
   - A, por perfil de empresa.
   - B, por disparador (empresas que hoy muestran el evento que precedió a la compra).
   - C, aprendida de respuestas: **no se construye** hasta ≥ 2 positivas y, cuando se construya, se agrega entre usuarios.

   Hasta entonces, C es un registro manual: el dueño promueve una respuesta en frío a ejemplar.
6. **Uso inmediato**: una «ficha de búsqueda» copiable para la investigación a mano.

## 5. Medición y versionado
- **Al principio** las versiones se juzgan con métricas tempranas y baratas, no con positivas (con tasas base del 3–10 %, 1 de 20 contra 2 de 20 no dice nada):
  - universo hallado con los filtros;
  - tasa de señal fechada (línea de base 4–11 % en las tandas 2–3);
  - % con decisor nombrado;
  - % de emails no catch-all;
  - juicio del dueño sobre una muestra (1/2/3).
- Las positivas por 30 envíos y las reuniones se miran recién con ≥ 20 envíos por versión.
- **Cambios de versión**: un cambio por vez, a mano, con `change_reason` y cifra antes y después en `docs/MOTOR-LOG.md`. Una versión nueva solo nace de un ejemplar nuevo, de una corrección del dueño o de una respuesta confirmada.

## 6. Costos, límites y privacidad
| Concepto | Costo |
|---|---|
| Lectura, redacción, validador, ficha de búsqueda | 0 |
| Investigación web de la empresa (1 pasada con `web_search` y tope de llamadas; una pasada de Networking mide ≈ 0,08 USD según `docs/PLAN-COSTOS.md`) | ≈ 0,08–0,12 USD |
| Extracción y estructuración (1 `callAI`, entrada truncada, salida con tope) | ≈ 0,05–0,10 USD |
| **Total por persona** | **≈ 0,15–0,25 USD, sin medir**; cada repregunta del hilo reusa lo ya investigado (≈ 0,01 USD, sin búsqueda web nueva) |
| Re-extracción | 1 por versión, sin reintento automático |
- El gasto se anota en «Gasto acumulado» de `VALIDACION-TANDAS.md` mientras dure la validación (tope de 10 USD).
- Registro de uso: `kind: 'other'`, `label: 'persona:extract'`. Hay que enrutar `fixtureResponses` por ese `label` y actualizar `test-dev-fixtures.ts`, o crear una `UsageKind` propia con migración para separar el gasto.
- **Se guarda**: datos públicos de la empresa, rol y lo que el dueño aporta de su propio negocio.
- **No se guarda**: nombres de clientes, empresas de ejemplares, emails, teléfonos, perfiles sociales ni páginas completas.
- Lo que va a OpenAI se redacta antes (§3). Uno de los rubros es salud: la revisión legal (Ley 25.326) sigue diferida por el dueño, **[a confirmar]** antes de guardar datos reales de clientes.
- Reglas que no cambian: nada de LinkedIn ni redes como fuente; no comprar bases; no inventar datos; el contacto va por email, luego WhatsApp, luego el resto.

## 7. Etapas
| Etapa | Qué | Hecho cuando | Cuándo |
|---|---|---|---|
| **P0** | En papel, sin código: las 3 fichas con la plantilla de §3, con el dueño y la web pública. **No toca las tandas.** | Por cada ficha: los filtros recuperan a la propia empresa modelo, excluyen sus anti-patrones y dan un universo dentro de un rango fijado antes. Cada afirmación lleva su marca. | Ahora (0 USD) |
| **P1** | Lógica pura: esquema, validador, redacción, `personaToSearchSpec`, `htmlToText`, `never()` exportado | `scripts/test-persona.ts` en `npm run check`, con fixtures 100 % ficticios (`*.example`): una respuesta maliciosa grabada no produce `dato`; una cita que no sostiene el valor baja a inferencia; una redirección a una red se rechaza; nombres, emails y teléfonos quedan redactados; el resultado es determinista. Networking idéntico. | Después del ~2027-01-02, con el esquema que valide P0 |
| **P2** | Migración 031, store, `/api/persona` solo dueño (`requireOwner`, `src/lib/supabase-server.ts:60`), extractor con `callAI` y fixtures | Con `REPME_DEV_FIXTURES=1`: crear, versionar, exportar y borrar, a 0 USD. Con permiso del dueño, 1 extracción real: ningún `dato` sin cita válida y al menos 70 % de los campos iguales a la ficha de P0. | Con aprobación |
| **P3** | Pantalla «Clientes modelo» (mockups) | Revisión en el navegador según la lista de los mockups; Networking sin cambios | Con aprobación |
| **P4** | **Encadenado: requiere E2+ y E4 del modo Leads** (`mode_prefs.business.campaigns[].persona_id`, `businessEnabled`, `buildLeadQuery`, `decideBusiness`) | Fixtures del motor con y sin persona | **No se construye sin aprobación explícita del dueño** |
| **P5** | Medición por persona@versión en la base; aprendizaje de respuestas agregado entre usuarios | ≥ 2 positivas y ≥ 20 envíos por versión | **Igual: con aprobación** |

## 8. Encaje con la validación en curso
P0 corre en paralelo **sin tocar las tandas**: tres personas por tres grupos son 9 celdas que no llegan a 20 envíos antes del 02/01, y dos de los rubros salen del segmento actual (startups de software de Argentina). Si el dueño quiere probar uno en envíos reales, que sea **un solo persona**, el más parecido al segmento actual, anotado como experimento aparte que no cuenta para el corte.

## 9. Riesgos
- **Sobreajuste con 3 casos heterogéneos**: tres personas como hipótesis y una coincidencia definida en código.
- **Sesgo de supervivencia**: el campo `origen` y que solo los ejemplares en frío alimenten la búsqueda.
- **Validador eludible**: citas largas, números y nombres incluidos en la cita, enumeraciones, y lo pegado nunca como dato.
- **Datos del cliente**: redacción, sin nombres guardados, revisión legal pendiente.
- **Redirecciones a redes**: chequear la URL final.
- **Costos**: tope de salida y registro del gasto.
- **Distracción durante la validación**: solo P0 ahora.

## 10. Decisiones para el dueño (con recomendación)
1. **Hacer P0 ahora, en papel, con un solo cliente piloto más la prueba de utilidad** (sí: 0 USD). Necesito unos 10 minutos tuyos, saber cómo llegó ese cliente (frío, referido o red) y, si tenés, notas o emails de esa venta. El Cliente C (salud) queda afuera hasta que haya revisión legal.
2. **Construir P1 en adelante recién después de la decisión del ~2027-01-02** (o antes, si hay ≥ 2 positivas). P4 y P5 nunca sin tu OK.
3. **Pegar texto de LinkedIn**: recomiendo **no** pedirlo. Si lo pegás vos, queda como «dueño», nunca como dato. Confirmá si estás de acuerdo.

## 11. UI/UX (mockups)
Canvas privado de Claude Design (Opus): https://claude.ai/artifact/XHHza5ams9Z1ypmX53mik8 — mockups, **nada construido**, dibujados dentro del shell real de la app (barra lateral y paleta de `src/components/repme/App.tsx:180-212` y `src/app/globals.css:4-11`).
**Impacto en el menú**:
- En escritorio se agrega un ítem «Clientes modelo» (solo dueño, con la etiqueta «beta») entre «Perfil y misión» y «Ajustes».
- En el celular no se agrega una séptima pestaña a la barra inferior, que ya tiene 6. Se entra desde «Perfil y misión», que suma una tercera pestaña «Clientes modelo» junto a «Mi perfil profesional» y «Mi misión» (`Mission.tsx:24,103`).
- Para los invitados, Networking no cambia.

Pantallas:
0. Menú antes y después, en escritorio y en el celular.
1. Lista «Clientes modelo».
2. Alta en una caja tipo chat: texto de varias líneas, documentos arrastrados (PDF, DOCX, TXT, MD), «Analizar»; RepMe contesta en el hilo con el perfil, las fuentes que consultó y lo que descartó por la regla de redes, y repregunta lo que falta (origen, por qué compró, objeciones). Muestra el costo estimado y la casilla de consentimiento.
3. Ficha del persona con las capas Empresa y Decisor y las insignias Dato, Dueño e Inferencia.
4. Ficha de búsqueda y lookalikes.
5. Resultados por persona.
6. Ficha en el celular.

**Encabezado visual de la ficha («El cliente modelo en una mirada», pedido del dueño)**: no repite el radar con puntaje de Networking, porque un persona no tiene puntaje. Tiene tres piezas armadas solo con datos que el persona tiene:
1. **Camino de compra**: línea de tiempo desde el primer contacto hasta la compra, con el disparador previo y los intercambios de correo. Sale de Gmail (§15) y de las señales fechadas, y lo calcula el código.
2. **Huella de evidencia**: composición de las afirmaciones por nivel y el % verificado (Dato sobre el total).
3. **Retrato**: escalas de etapa y tamaño (punteadas si son estimadas) y chips de rubro, país, rol y origen.

Si falta un dato, la pieza lo muestra como faltante: nada se rellena.

Todo lo que es P4 o P5 está marcado «Etapa futura · requiere aprobación». Los mockups usan Cliente A/B/C, sin datos reales.

## 12. Revisión adversarial (2026-12-15)
**Fable** (solo lectura, contra el código). Puntos críticos, todos corregidos arriba:
1. P1 chocaba con la pausa y con la regla de aprendizaje: ahora solo P0.
2. La «tanda 4 por persona» contaminaba la validación: P0 no toca las tandas.
3. Pegar «Acerca de» de LinkedIn lo convertía en fuente: se saca y lo pegado nunca es dato.
4. El validador de citas era eludible y en parte circular: reglas nuevas en §3.
5. Las iniciales más la empresa identifican y la redacción era insuficiente: Cliente A/B/C, ejemplares sin nombre, redacción de nombres, cascade y exportación.

Además se corrigieron:
- Sesgo de supervivencia: campo `origen`.
- Estadística: métricas tempranas.
- Redirecciones a redes.
- Fixtures con `kind 'other'`.
- Costo subestimado: 0,05–0,10 USD.
- Apollo sin decisión de producto: ficha neutral respecto de la fuente.
- «Hecho» verificable.
- Motivo falso del jsonb y líneas de `callAI` y `prompts.ts`.

**OpenAI** (autorizada por el dueño, una llamada de unos centavos, texto completo en `docs/audit/OPENAI-ADVERSARIAL-BUYER-PERSONA.md`). Veredicto: **no construir todavía**. Lo que aporta, y cómo cambia el plan:
1. **Privacidad y reidentificación**: rubro, etapa, tamaño, país y rol juntos identifican en mercados chicos, y la salud reproductiva es sensible. → **El Cliente C (salud) sale del alcance** hasta que haya revisión legal. Se agrega una política de minimización: campos permitidos, fragmentos de fuente con retención de 90 días, solo el dueño los ve.
2. **Inyección de instrucciones**: se refuerza §3. Todo texto externo entra al modelo encerrado entre marcas de «datos no confiables» con un nonce. Hoy el producto usa etiquetas `untrusted="true"` sin nonce (`src/lib/run-agent.ts:100,121`, `src/lib/discovery/news-extract.ts:16`); acá se suma el nonce para que el texto no pueda cerrar la etiqueta. El validador en código es la defensa real: ninguna salida pasa a `dato` sin cita verificada. Se prueba con al menos 20 fixtures adversariales de citas incompletas, números faltantes y fuentes ambiguas, contando falsos positivos y falsos negativos.
3. **Mide fidelidad, no utilidad**. → **P0 suma una prueba de utilidad**. Se toman los ~10 leads ya trabajados en las tandas 1–3; el dueño los ordena sin el persona y con el persona; se mide el acuerdo y cuántos descarta bien o mal. Si el persona no cambia ninguna decisión, no se construye nada.
4. **Jerarquía de evidencia**:
   1. Material operativo del dueño (emails, notas de llamadas, propuesta o factura que él pega).
   2. Respuesta del dueño en el formulario.
   3. Sitio público.
   4. Inferencia.

   Cada afirmación muestra su nivel; «por qué compró» sin material operativo queda como hipótesis.
5. **Recortes aceptados**:
   - **P0 con un solo cliente piloto** (el Cliente A o el B, el que haya llegado en frío o el más parecido al segmento actual), no tres.
   - Ni `personaToSearchSpec` ni lookalikes hasta que P0 demuestre utilidad.
   - En P0, un JSON validado alcanza: nada de base de datos ni pantalla.

**Cambio pedido por el dueño después de las dos revisiones (2026-12-15)**: entrada en una caja tipo chat con documentos arrastrables e investigación web de la empresa con IA (§3). Ese diseño pasa por una segunda vuelta de Fable y de OpenAI (§13). P0 simula ese flujo a mano: el dueño pega en el chat de Claude lo que tenga, Claude investiga la web pública sin usar OpenAI y arma la ficha con el mismo esquema. Así se mide si la investigación web suma antes de pagarla.

**Estado tras las dos revisiones**: el plan se reduce a **P0 con un cliente piloto y la prueba de utilidad**, en papel y a 0 USD. Todo lo demás (P1–P5 y la pantalla de los mockups) queda condicionado a que P0 muestre que el persona cambia decisiones y a la decisión del ~2027-01-02.

## 13. Segunda vuelta adversarial (2026-12-15): caja tipo chat + investigación web
Revisaron el diseño nuevo de §3 Fable (solo lectura, contra el código) y OpenAI (`docs/audit/OPENAI-ADVERSARIAL-BUYER-PERSONA-2.md`, con permiso del dueño). Ambos coinciden: **no construir todavía tal cual está**. **Esta sección manda sobre §3, §6 y §11 donde difieran.** Decisiones:

1. **La búsqueda web de OpenAI no se usa en la primera versión.** Filtrar las fuentes después no impide que el modelo use lo que leyó en LinkedIn, X o Crunchbase: descartar la fuente borra la cita, no el contenido (`research.output_text` pasa entero a la segunda llamada, `src/lib/run-agent.ts:120`; `buildCatalog` solo mira `action.sources`, `:60-73`). El SDK solo permite una lista blanca (`filters.allowed_domains`, `node_modules/openai/resources/responses/responses.d.ts:9717-9724`): no hay exclusión. En su lugar, la investigación es **determinista y gratis**:
   - el sitio de la empresa con `createFetcher` (respeta `robots.txt`);
   - GDELT y Wikidata por API;
   - después, **una sola** `callAI` sin búsqueda web para estructurar.

   Si más adelante se suma la búsqueda web, va con `allowed_domains` (dominio de la empresa más prensa y registros elegidos) y, si cualquier fuente o acción de la respuesta tiene host de red social o de agregador de datos de personas, **se descarta la respuesta entera**. Lo mismo vale para P0 hecho a mano con Claude: se anota qué se descartó.
2. **Lo pegado nunca va a buscadores.** La investigación recibe solo `{empresa, dominio, país}`, extraídos en código y confirmados por el dueño. El texto pegado y los documentos van solo a la llamada de extracción, después de redactarlos y **con una vista previa obligatoria** de lo redactado antes de enviar. Entran con marca de datos no confiables y nonce.
3. **Documentos**:
   - P1 acepta solo texto pegado, TXT y MD.
   - PDF y DOCX vienen después, con extracción **local** (dependencia nueva a elegir) y nunca como `input_file`. `import-cv` manda el PDF entero sin redactar (`src/app/api/profile/import-cv/route.ts:46`): de ahí solo se reutilizan las validaciones.
   - Un archivo por petición, de 4 MB como máximo; se sacan metadatos, comentarios y texto oculto; un PDF escaneado sin texto falla de forma explícita.
   - DOCX: se valida por los bytes mágicos, se rechazan `.docm` y `vbaProject.bin`, se descomprime con tope (como `pdf-links.ts:34`) y sin parser XML.
   - **El archivo crudo no se guarda** (retención 0); de lo pegado no se persiste nada, solo los claims.
4. **La caja se ve como un chat, pero sin conversación con IA en la primera versión.** Es una caja grande con zona para soltar archivos, tres campos fijos que no usan IA (origen: frío, referido o red; por qué compró; objeciones) y un único «Analizar». Un hilo con repreguntas obligaría a guardar los mensajes, es decir, los emails del cliente: queda para P3, si hace falta.
5. **Listas de hosts separadas**: `NEVER` mezcla redes con Wikipedia, Wikidata, GitHub y portales de empleo (`src/lib/page-reader.ts:22-30`). Se separa en `SOCIAL` (ampliada con bsky.app, mastodon, threads.com, snapchat, twitch y discord) y `BROKERS`, y se chequean la URL pedida y la final.
6. **Tipo máximo por aspecto**:
   - Pueden ser `dato` (con cita leída por RepMe): rubro, país, etapa, financiación con fecha, eventos fechados, búsquedas laborales y rol.
   - La tecnología visible la detecta el código sobre el HTML, no el modelo.
   - Son siempre hipótesis editables: dolores, objeciones, anti-patrones y ángulo.
   - Un número o nombre propio sin cita verificada queda **«sin dato»**, no como inferencia.
   - `personaToSearchSpec` usa solo `dato` y `dueño`.
   - Cada ficha muestra el % de `dato` como métrica de corte.
7. **Sector sensible bloqueado en código** (salud, entre otros) hasta la revisión legal.
8. **Costo**:
   - Con la investigación determinista: **≈ 0,03–0,06 USD por persona**.
   - Con búsqueda web, más adelante: 0,20–0,35 USD (unas 8 llamadas web más el contexto).
   - Topes fijos de páginas, tokens y análisis por persona; si se pasa el cupo, falla en lugar de seguir. El costo se muestra antes de ejecutar y se mide con mediana y p95 en 10 casos.
9. **Fixtures** para `persona:extract` (y `persona:research` si vuelve la búsqueda web). Si no queda ninguna fuente, falla de forma explícita, como `NO_WEB_SOURCES` (`run-agent.ts:116`).

**Alcance que queda**:
- **P0** (ahora, en papel): un cliente piloto, investigación de la empresa solo en su sitio y en fuentes abiertas, y la prueba de utilidad ciega con los leads de las tandas (el dueño los ordena con y sin persona; criterio de corte fijado antes).
- **P1** (después de la decisión del ~2027-01-02): caja con texto, TXT y MD, más los tres campos fijos; investigación determinista y una `callAI`.
- PDF/DOCX, búsqueda web, hilo de chat y lookalikes: solo si P0 y P1 muestran utilidad, y con aprobación del dueño.

## 14. Pedido del dueño (2026-12-15): pegar LinkedIn e investigar a la persona en la web
El dueño pide tres cosas: pegar la web de la empresa, pegar el contenido del LinkedIn de la persona y que la investigación web analice también a la persona. **Las tres se pueden hacer**; §13 había sido más estricta de lo necesario. Esta sección manda sobre §3, §12 y §13 donde difieran.

1. **Pegar la web de la empresa**: sí. Ya estaba previsto: RepMe la lee con su propio lector.
2. **Pegar el texto del LinkedIn de la persona**: sí. El dueño **copia y pega él mismo**; RepMe nunca abre, lee ni scrapea LinkedIn ni ninguna red. Queda registrado como fuente «pegado por el dueño (LinkedIn)», nivel `dueño` (no `dato`, porque RepMe no puede verificarlo), y vale para cargo, trayectoria, rubro y vocabulario. Ese texto se manda redactado (sin emails ni teléfonos) a una sola llamada de extracción y **no se guarda crudo**: solo quedan los rasgos del perfil (rol, seniority, trayectoria resumida, temas). `CLAUDE.md` ya lo aclara: la regla de redes prohíbe que RepMe entre, scrapee, descubra o contacte por redes, no que el dueño pegue un texto que él mismo tiene (OK del dueño, 2026-12-15).
3. **Investigar a la persona y a la empresa en la web**: sí, pero **con Brave, no con la búsqueda web de OpenAI**.
   - Brave ya está en producción (`src/lib/discovery/brave.ts:1-24`): devuelve resultados que el código controla, y la lista `SKIP` descarta redes antes de que el modelo vea nada. Sus resultados no se guardan, porque sus términos no lo permiten.
   - Las páginas que quedan las abre nuestro lector (`createFetcher`, que respeta `robots.txt`), y recién ahí el texto va a **una** `callAI` sin búsqueda web.
   - Así el modelo nunca lee LinkedIn por su cuenta. La búsqueda de OpenAI no ofrece eso: solo acepta una lista blanca (`allowed_domains`), no una lista de exclusión.
   - Sobre la persona se buscan entrevistas, charlas, podcasts, notas de prensa, su sitio personal y premios; sobre la empresa, todo lo de §3.
   - Lo que sale de una página leída por RepMe, con cita, es `dato`.
   - Consultas: nombre de la empresa y de la persona confirmados por el dueño, nunca el texto pegado.
4. **Costo**: Brave cuesta 5 USD cada 1000 consultas (`brave.ts:2`); con 6–8 consultas por persona son ≈ 0,04 USD. Sumando la lectura (gratis) y una extracción (≈ 0,03–0,06), el total queda en **≈ 0,07–0,10 USD por persona, sin medir**.
5. **Privacidad**: el cliente es una persona real. Se guardan rasgos del perfil, no el texto pegado ni las páginas, y el dueño confirma que tiene derecho a usar esa información. El rubro salud sigue bloqueado hasta la revisión legal.
6. **Texto mezclado**: en la caja se puede pegar todo junto y sin ordenar (la web de la empresa, el LinkedIn de la persona, notas). La extracción separa cada afirmación en Empresa o Persona. Todo lo pegado tiene nivel `dueño`; solo lo que RepMe lee por su cuenta, con cita, llega a `dato`. Si en lo pegado aparecen varias personas o empresas, RepMe pregunta cuál es la del cliente modelo en vez de adivinar. Las búsquedas usan solo el nombre de la empresa y el de la persona que el dueño confirma en el campo de arriba.

## 15. Pedido del dueño (2026-12-15): leer la relación con el cliente en Gmail
Sí, se puede, y RepMe ya tiene casi todo lo necesario. La conexión de Gmail ya pide lectura (`gmail.readonly`, `src/lib/google.ts:9`; la app de Google es Internal y la usa solo el dueño) y ya lee hilos completos (`src/lib/followups.server.ts:39`). Lo nuevo es **buscar** en el buzón: hoy la regla es que solo se leen los hilos que envió RepMe y que la bandeja nunca se lista ni se busca (`followups.server.ts:54`). Este pedido abre una excepción acotada:
- **Solo a pedido y por un cliente**: el dueño escribe el correo del cliente y aprieta «Buscar en mi Gmail». La consulta es exactamente `from:<correo> OR to:<correo>` (y, opcionalmente, el dominio de la empresa). Nunca se lista ni se busca otra cosa.
- **El dueño elige qué hilos se analizan**: RepMe muestra los hilos encontrados (asunto, fecha y cantidad de mensajes) con un tope de 20 de los últimos 36 meses, y el dueño tilda cuáles. Lo no tildado no se lee.
- **Lo que se deduce en código, sin IA**: fecha y canal del primer contacto, quién escribió primero, cuántos días pasaron hasta la reunión y hasta la compra, cantidad de intercambios. El **origen** (frío, referido o red) se propone en código: si el dueño escribió primero, sin hilos previos ni copia a un tercero, sugiere «frío»; si el primer mensaje menciona a quien los presentó o tiene a un tercero en copia, sugiere «referido». Siempre lo confirma el dueño.
- **Lo que interpreta la IA** (una `callAI` sobre el texto redactado de los hilos tildados): por qué compró, objeciones y cómo se resolvieron, qué mensaje funcionó, vocabulario del cliente. Todo con nivel `dueño` (material operativo del dueño, el más alto de la jerarquía de §12), con fecha del mensaje como referencia.
- **Privacidad**:
  - Antes de enviar se redactan emails, teléfonos, firmas y nombres de terceros, con vista previa.
  - **Ni los hilos ni los mensajes se guardan**: solo los rasgos extraídos y metadatos mínimos (fecha del primer contacto, origen, días hasta la compra).
  - Se aplica a la propia casilla del dueño y a su propio cliente.
  - El rubro salud sigue bloqueado.
  - Se registra en el log de uso cuántos hilos se leyeron, nunca su contenido.
- **Costo**: Gmail no cobra; la extracción cuesta ≈ 0,02–0,05 USD según el largo de los hilos (con tope de caracteres).
- **Valor**: es la fuente más confiable para «por qué compró» y «cómo llegó», justo lo que las revisiones marcaron como más débil (memoria del dueño). En P0 se hace a mano: el dueño abre los hilos y Claude los lee con su permiso, o el dueño pega el texto.

## 16. Resultado de P0 (2026-12-15, a mano, 0 USD)
Se armaron dos fichas, a mano, con web pública (sin redes), lo que pegó el dueño, su Gmail (solo hilos con el correo del cliente, con su OK) y su calendario. Las fichas con nombres viven fuera del repo (notas privadas de la sesión); acá va solo el resultado.

| Persona | Ejemplar | Estado | Origen | % Dato + Material | Recupera al ejemplar |
|---|---|---|---|---|---|
| **P-FOUNDER-IA** · fundador serial (con exit) de startup de agentes de IA en MVP, no técnico, que publica que busca ingeniero de IA | Cliente B (EE. UU.) | convertido: prueba paga de 2 semanas | **aviso** público + intro de un conocido | 43 % | sí, si el aviso está también fuera de LinkedIn |
| **P-PYME** · pyme industrial/servicios consolidada (200–1.000 personas, > 20 años, dueño al frente), ya digitalizada (sistema propio), con IT mínimo (1 persona) | casi cliente (Rosario) | **en negociación** | frío al CEO → deriva a IT | 50 % | sí |

**Decisión del dueño (2026-12-15)**: las dos son **hipótesis** y se trabajan **en paralelo**, como dos canales y estrategias distintas; cada lead se etiqueta con su persona (`P-FOUNDER-IA`, `P-PYME` o `sin persona`). Nadie sabe aún cuál funciona: lo deciden las respuestas por persona (§5).

**Prueba de utilidad**: aplicada P-PYME a los 11 leads de las tandas 1–3 (sin uno que el dueño excluyó), cambia 9 decisiones: 3 empresas consolidadas suben o se mantienen y 7 startups de software bajan (anti-patrón). El hallazgo principal: la ficha no sirve tanto para **reordenar** la lista como para **cambiar de dónde salen los leads**. P-FOUNDER-IA no aplica a las tandas (otra oferta y otro país).

**Cambios al plan que salen de P0**:
1. El campo `origen` suma **`aviso`** (respondí a una necesidad publicada): frío / referido / red no alcanzaba.
2. El decisor tiene dos papeles: **quien abre** (dueño/CEO) y **quien evalúa** (IT/área). Quien firma puede quedar «sin dato».
3. Ejemplares con estado `convertido | en negociación | perdido`; uno en negociación cuenta como hipótesis más débil.
4. Señal «aviso de empleo»: hoy `page-reader.ts:26` bloquea bolsas generales (glassdoor, indeed, computrabajo, bumeran, zonajobs) y no las de startups; al separar la lista NEVER (§13) decidir qué bolsas se permiten como fuente de señales.
5. La transcripción automática de una llamada en español salió ilegible (idioma mal detectado): en el alta, las notas del dueño valen más que la transcripción.

**Visión del dueño (2026-12-15)**: los buyer personas son parte del motor, para que la búsqueda no vaya a ciegas. Dos fuentes se alimentan: la medición de leads (tandas, respuestas por persona) mejora el motor, y el minado de clientes modelo arma los personas. Hoy lo usa el dueño; la meta es que en 3–6 meses cualquier usuario cargue su CV y sus clientes modelo y RepMe le busque leads a su medida. Por eso nada del persona debe quedar atado al caso del dueño (rubro, país, oferta).

**Siguiente**: etiquetar por persona los leads de la próxima tanda; armar la primera tanda P-PYME con los filtros de la ficha y, cuando el dueño lo decida, una tanda P-FOUNDER-IA (otra oferta, en inglés).

**Etiquetas y geografía (decisión del dueño, 2026-12-15)**: P-EEUU pasa a llamarse **P-FOUNDER-IA**: el patrón es el fundador no técnico que busca ingeniero de IA, no el país. La geografía es un **filtro dentro de cada persona**, nunca un persona propio (no hay «P-LATAM»): una pyme uruguaya con el perfil de Cruci es P-PYME con país = UY. Un persona nuevo se justifica solo cuando un cliente o casi cliente compra por motivos distintos. **Quién etiqueta**: primero reglas deterministas en código con las puertas verificables del persona (tamaño, antigüedad, dueño al frente, IT, rubro excluido); el modelo solo propone en los casos dudosos (dato faltante o dos personas posibles), con motivo y cita, marcado «inferencia»; el dueño confirma o corrige al revisar, y sus correcciones ajustan las reglas.

## 17. Construcción (2026-12-15, decisión del dueño: construir ya)
El dueño adelanta la construcción (antes se esperaba al ~2027-01-02): P0 mostró utilidad (9 decisiones cambiadas) y las tandas 5–7 ya usan las etiquetas. P4 y P5 siguen sin construirse sin su OK.
**P1 hecha** (`src/lib/persona/`, 0 USD, no toca Networking):
- `hosts.ts`: listas `SOCIAL` y `BROKERS` separadas de `NEVER` de `page-reader.ts` (que no cambia); chequeo de URL pedida y final.
- `html-text.ts`: `htmlToText` (saca script, style, nav, head, formularios y comentarios) y `techFingerprint` (tecnología visible detectada por código).
- `schema.ts`: esquema zod (dos capas, decisor con quien abre, quien evalúa y quien firma; `origen` con `aviso`; ejemplares sin nombre con estado; puertas verificables por persona; sector sensible bloqueado).
- `validate-claims.ts`: el código decide el nivel: `dato` solo con cita literal de ≥ 25 caracteres en una página leída por RepMe que contenga cada número y nombre propio; lo pegado llega como máximo a `dueño`; número o nombre propio sin base = «sin dato»; huella de evidencia y nivel hipótesis/patrón.
- `redact.ts`: redacción de emails, teléfonos, perfiles de redes y nombres listados; envoltura de datos no confiables con nonce.
- `label.ts`: etiqueta por reglas sobre las puertas; `dudoso` cuando falta un dato o encajan dos personas; nunca elige en silencio.
- `to-search.ts`: ficha de búsqueda (solo `dato` y `dueño`) y su texto copiable.
- `scripts/test-persona.ts`: 45 pruebas offline, 23 casos adversariales del validador, todo ficticio.
**P2 hecha** (commit 52cbc4a, 0 USD en pruebas):
- `supabase/migrations/031_buyer_personas.sql`: `repme_buyer_personas` y `repme_buyer_persona_versions` (inmutables), RLS sin políticas. **Se aplica a mano en Supabase**; sin ella la pantalla muestra «Falta aplicar la migración 031» y nada más cambia.
- `research.ts`: lector del sitio (inicio + hasta 4 páginas útiles del mismo sitio, con `createFetcher`); descarta redes, agregadores y redirecciones a ellos.
- `extract.ts` / `extract.server.ts`: una llamada `callAI` (`kind: 'other'`, `label: 'persona:extract'`, sin búsqueda web, `store: false`), todo redactado y envuelto con nonce; el validador ve exactamente el texto que vio el modelo. Respuesta grabada en `scripts/fixtures/ai-responses.ts`.
- `store.server.ts` y `/api/persona` (solo dueño): listar, vista previa de lo que se envía (gratis), analizar (pide consentimiento, no guarda), guardar versión (un `dato` sin cita ni fuente baja a `dueño`), etiquetar un lead, borrar. La exportación de cuenta incluye los personas.
- `scripts/test-persona-p2.ts`: 9 pruebas (lector con fetcher falso, redacción y nonce, respuesta grabada por el validador real, límite al guardar).
**P3 hecha**: pantalla «Clientes modelo» (`ModelClients.tsx`), solo dueño: ítem del menú lateral entre «Perfil y misión» y «Ajustes» en escritorio, ícono en la barra superior en celular. Alta desde un cliente (sitio, texto pegado, por qué compró, objeciones, nombres a ocultar, vista previa redactada, consentimiento, costo visible), ficha con insignias Dato/Dueño/Inferencia (confirmar o borrar), puertas, motivo de versión, ficha de búsqueda copiable y prueba de etiqueta. Texto solo en español (pantalla interna del dueño). Sin migración aplicada no se pudo probar con sesión real: la verificación en el navegador queda para después de aplicar la 031.
**Primera carga real (2026-12-15, ~0,10 USD, 2 análisis)**: P-PYME v1 (casi cliente de Rosario: 2 dato, 22 dueño, 2 inferencia) y P-FOUNDER-IA v1→v2 (cliente de EE. UU.: 0 dato al principio). Lo que se vio al usarla y se corrigió (commit 01d042c):
- Quedaban muchos campos vacíos (tamaño, modelo, rubro, financiación) porque solo se leía el sitio, y ocultar el nombre de la empresa también lo borraba de las páginas públicas (sin cita posible). Ahora: **búsqueda web de la empresa** (Brave encuentra, el lector propio lee hasta 3 páginas que nombren el dominio o el nombre completo; redes, agregadores, bolsas de empleo y el propio sitio quedan afuera; ~0,01 USD, respeta el interruptor y el tope de Admin → Fuentes), y el nombre de la empresa se oculta **solo en las notas del dueño**.
- El lector tomaba copias traducidas del sitio (`/en-en/…`) en vez de las páginas en su idioma: ahora cada página cuenta una vez y primero las del idioma del sitio.
- El tamaño se descartaba siempre (el rango «201-1000» no aparece literal): ahora lo sostiene una cantidad de personas dentro del rango («450 colaboradores»).
- El modelo ponía hechos de la llamada en «señales públicas» y consejos de mensaje en «a quién no buscar»: instrucciones con definiciones explícitas.
- La pantalla: agregar y editar líneas a mano (quedan como «Dueño»), campos de lista que se pueden tipear, reglas sugeridas desde la ficha (país, etapa, tamaño), etapa en el probador de etiquetas, combos con flecha propia.
- **Medición (2026-12-15, misma empresa y mismas notas, ~0,06 USD, no guardada)**: con la búsqueda web, 21 % verificado y 7 dato (antes 8 % y 2); tamaño con cita («450 colaboradores» → 201-1000) y modelo completos; 3 páginas web (2 notas de prensa: Rosario Finanzas y La Nación). Decisión: mantener. Fallas vistas y corregidas sin otra corrida: el sitio geolocaliza y solo enlaza copias en inglés (ahora se pide la misma página sin el segmento de idioma); «búsquedas laborales» recibía cosas que no eran avisos (instrucción explícita: solo avisos; financiación: solo rondas, inversores, créditos o subsidios); otro subdominio de la empresa contaba como «web» (ahora se compara el dominio registrable). Financiación sigue vacía: no hay fuente pública que la nombre.
- **Segundo intento de v2 (2026-12-15, ~0,06 USD, NO guardado)**: salió peor que la v1 (0 dato, 17 dueño, 6 inferencia, 12 descartadas) y otra vez con las páginas en inglés. Causa: el sitio redirige a nuestro servidor (EE. UU.) a `/en-en/` y el idioma se tomaba de la página final, no de la dirección pedida. Corregido (04e9756): idioma de la dirección pedida, la función de análisis corre en São Paulo y las citas deben copiarse sin traducir. Lección: entre dos corridas iguales el resultado varió de 7 a 0 dato; una sola corrida no alcanza para decidir, y una versión nueva se guarda solo si no empeora a la anterior. P-PYME sigue en v1.
- **P-PYME v2 guardada (2026-12-15, tercer análisis, ~0,06 USD)**: con las correcciones de idioma ya lee `/pages/empresa` y no la copia `/en-en/`. Resultado: 21 % verificado, 6 dato (rubro, país, tamaño 201-1000 por «450 colaboradores», 3 eventos fechados), 22 dueño, 1 inferencia; «búsquedas laborales» vacía (no hay avisos). Curado por el dueño: etapa consolidada, quién firma y modelo de negocio desde sus notas; se borró un «a quién no buscar» sin base. Reglas de la v1 sin cambios; sigue con 1 ejemplar (no se duplicó). Gasto del día en análisis de personas: ~0,28 USD (5 análisis).
- **Prueba de la ficha de búsqueda de P-PYME v2 (2026-12-15, Apollo búsqueda de personas, gratis, sin enriquecer)**. Antes de probarla se corrigió la ficha (to-search.ts): las palabras clave salen de los rubros de las reglas (no del vocabulario de la venta, que pasa a una sección «para el mensaje"), y las señales solo de «señales públicas» y avisos de empleo (los eventos y disparadores del cliente modelo describen a esa empresa, no sirven para encontrar otras). Filtros traducidos 1:1: cargos CEO/dueño/owner/presidente (títulos exactos), AR/UY (persona y sede), 101–1000 empleados, rubros de las reglas como etiquetas, excluir NAICS 5415/5112 (software) y 62 (salud).
  - Universo: **313** personas con los 5 rubros; **148** sin «servicios». Muestra de 20 (17 empresas): mayoría fabricantes industriales que encajan (electrodomésticos, autopartes, tubos, alimentos, grúas); no encajan 1 revendedor de computación y 1 integrador de IT (entran por «servicios»), 1 ente público de turismo (entra por «turismo»), 2 «vicepresidente» (no deciden) y 2 empresas con 2 personas (deduplicar por empresa).
  - La búsqueda gratis no puede aplicar 3 de las 6 reglas: antigüedad (filtro pago en Apollo), área de IT ≤ 2 y dueño al frente. Esas se verifican por lead leyendo su sitio (P4); hasta entonces la etiqueta da «dudoso» casi siempre.
  - Recomendación al dueño: sacar «servicios» y «turismo» de rubros incluidos y agregar «organismos públicos» a excluir (v3, sin costo).
- **P-PYME v3 guardada (2026-12-15, 0 USD)**: rubros incluidos industria, fabricación, logística (sin «servicios» ni «turismo»); excluir software, salud, organismos públicos. Perfil y ejemplar sin cambios (1 ejemplar). La ficha ya refleja las reglas nuevas; universo esperado ≈ 148 decisores según la prueba anterior. Pendiente: confirmar o agregar «señales públicas» (hoy ninguna confirmada).

## Dónde quedamos (2026-12-15, cierre del día)
**Hecho y desplegado**
- **Subpágina de detalle del buyer persona** («Ver ficha» en Clientes modelo): cabecera tipo perfil de empresa (iniciales, nivel, versión, ejemplares, rubro, país, tamaño) con pestañas: Resumen (acerca de la empresa y del decisor, indicadores, dona de dato/dueño/inferencia, barras por sección), Empresa y decisor (la ficha completa, editable por «Nueva versión»), Señales (núcleo de 7 campos y eventos fechados), Reglas de búsqueda (con la ficha copiable) y Versiones (evolución del % verificado). Mockup en Claude Design, privado: https://claude.ai/artifact/LfnKkKhiGKRiXrGGVEMcUt.
- **«Quién es»:** resumen en lenguaje común armado solo con lo confirmado (dato o dueño); una inferencia nunca se escribe como hecho. El nombre de la empresa y de la persona no se guardan a propósito: para recordarlos, escribirlos en «Nombre» al hacer una versión nueva.
- **Núcleo de 7 campos y eventos fechados** (`src/lib/persona/nucleo.ts`, con pruebas): país y región, rubro, empleados, etapa, quién firma, avisos de empleo (vigentes 90 días) y eventos o señales (12 meses). Sin fecha, no cuenta como reciente.
- **P-PYME v3** guardada: 21 % verificado, rubros incluidos industria, fabricación y logística; excluidos software, salud y organismos públicos.

**Cómo se edita un perfil (2026-12-15):** tres caminos. «Editar» (en el detalle, sin re-analizar): confirmar, editar, borrar o agregar afirmaciones, cambiar las reglas y el nombre, cómo llegó y estado de cada cliente modelo; «Guardar cambios» crea la versión siguiente con un motivo automático editable. «Agregar cliente» abre el formulario de análisis y siempre suma un cliente modelo. «Volver a analizar» relee el sitio del mismo cliente y no suma ninguno. El nombre de la empresa es del cliente modelo (escrito por el dueño, solo para mostrar; nunca se busca ni entra en la ficha); el valor viejo de `perfil.empresa.nombre` pasa al primer cliente sin nombre al guardar, y las versiones anteriores no se tocan. El historial muestra el % confirmado de cada versión, qué cambió respecto de la anterior y su perfil en solo lectura (las reglas no se versionan).

**Pendiente (en este orden)**
1. Que el dueño cuente qué pasó en cada cliente modelo justo antes de comprar: define el disparador mejor que cualquier campo.
2. Guardar el universo hallado en Apollo por persona (hoy el 313 y el 148 de la prueba son cifras manuales) y mostrarlo en el detalle.
3. Campo `tipo` de persona (startup, clínica, agencia, pyme industrial, otro) y catálogo de extras por tipo, solo cuando haya un segundo ejemplar del mismo tipo.
4. Lector de avisos de empleo y de cambios regulatorios por rubro (F5, ver `PLAN-LEADS-FUENTES-EMPRESA.md` §9). El código inicial está en `src/lib/empresas/senales.ts`: sin pruebas ni conexión.
5. Gráficas de plantilla por área y crecimiento: solo con Apollo (1 crédito por empresa), para las finalistas.
6. P4 y P5 siguen sin construirse sin aprobación del dueño. El sector salud sigue bloqueado en código hasta la revisión legal.
