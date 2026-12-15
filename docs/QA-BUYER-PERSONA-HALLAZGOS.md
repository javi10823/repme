# Hallazgos de QA — Buyer persona («Clientes modelo»)

Fecha: 2026-12-15 · Ejecutó: agente QA con el arnés local `src/app/qa-persona` (fetch simulado, sesión simulada, Supabase y OpenAI nunca tocados) · Plan: `docs/QA-BUYER-PERSONA.md`.
Código probado: `main` en `f205fa2` + arnés del plan. **Aviso**: a mitad de la corrida alguien (otra sesión, no este agente) modificó `src/components/repme/ModelClients.tsx` en el árbol de trabajo (renombró «Dato/Dueño/Inferencia» a «Con cita/Lo sabés vos/Suposición», «Nuevo desde un cliente» a «Nuevo perfil», pestaña «Reglas de búsqueda» a «Reglas»). Solo cambian textos: la lógica no cambió y los hallazgos posteriores se reprodujeron igual. Los hallazgos usan los textos originales cuando se observaron antes del cambio. Este agente no modificó ningún archivo de la app.
Datos de terceros: solo ficticios del plan (L. F. G., M. I.). Evidencia: capturas en `/private/tmp/claude-501/s/365055876806/scratchpad/qa/`.

## Resultado de SEG-01 y de la regla 4
- Inicio: 0 pedidos de red a `supabase`, `openai`, `brave`, `/api/`; `__qa.bloqueadas` vacío; `preview_logs` sin líneas `/api/persona`. PASA.
- Final (tras ~90 acciones, ~25 pedidos en `__qa.log`, todos simulados): igual, 0 pedidos reales. PASA.

## Regresión del caso #1 (f205fa2)
**NIV-01: REGRESIÓN OK (arreglado).** Con E1 por pantalla, Nueva versión + pegado + Analizar: el formulario muestra `0 % verificado · 0 dato · 4 dueño · 13 inferencia`, que coincide con lo contado en pantalla (`{Dueño:4, Inferencia:13}`; antes decía 3/14). Tras confirmar las 13 inferencias el indicador del formulario pasa a `0 % verificado · 0 dato · 17 dueño · 0 inferencia`. Borrar, editar y agregar líneas también lo mueven (NIV-03 PASA: `30→32 %`, `26 %`, `25 %`, la tarjeta coincide). **Lo que sigue roto del caso #1** son sus causas 2 y 3: el «0 dato» (NIV-02) y el historial que guarda los números del análisis (NIV-04, NIV-05).

## Cobertura
Ejecutados 82 de 104 casos (algunos parciales: VER-02, VER-05, VER-06, DET-04). **No ejecutados**: VER-04, VER-14, NIV-06, NIV-12, PEG-05, PEG-13, FOR-02, FOR-06, FOR-18, FOR-20, DET-05, DET-06, DET-07, NUC-01, NUC-04, FIC-01, FIC-03, PER-01, PER-02, PER-03, ACC-02, ACC-05 (tiempo; ninguno bloqueado por un fallo). Casos que PASAN: SEG-01, SEG-04, SEG-07, SEG-08 (salvo DELETE inexistente = 200, igual que el servidor real), SEG-09, VER-01, VER-07, VER-09, VER-12, NIV-03, NIV-07, NIV-11, PEG-01, PEG-04, PEG-08, PEG-09, PEG-10, PEG-12, PEG-15, FOR-15, FIC-05, DET-02, PER-04, FOR-21 (sin desborde horizontal a 390 px en lista, formulario, detalle y las 5 pestañas).
Mediciones en 390 px: `scrollWidth <= innerWidth` en todas las pantallas.
**FOR-17 NO se reproduce con clic real**: el `double_click` real produjo 1 solo `save`; solo dos `.click()` síncronos del mismo tick producen 2 pedidos (no es un caso de usuario). Se descarta como hallazgo.

## Tabla resumen

| H | ID | Sev | Título | Reproducido |
|---|---|---|---|---|
| H-1 | NIV-02 | Crítica | Re-analizar en Nueva versión sin sitio pierde los 6 «dato» y baja a «inferencia» lo que el dueño escribió (objeciones, por qué compró) | Sí (pantalla) |
| H-2 | PEG-11 | Crítica | Nueva versión: «Personas a ocultar» arranca vacío y el nombre de la persona llega al modelo | Sí (pantalla + `lastModelInput`) |
| H-3 | VER-08 | Crítica | Abrir «Nueva versión» de otro cliente con el formulario abierto guarda lo de B dentro de A | Sí (pantalla) |
| H-4 | VER-13 | Crítica | Código duplicado en «Nuevo» pisa al cliente existente (perfil y ejemplares) | Sí (pantalla) |
| H-5 | VER-11 | Crítica | Dos pestañas: la segunda pisa a la primera en silencio | Sí (pantalla + API, copia de `savePersona`) |
| H-6 | VER-15 | Crítica | Lo editado/agregado antes de «Analizar» se pierde al analizar | Sí (pantalla) |
| H-7 | NIV-09 | Crítica | Tope de 12: el merge descarta los dolores del dueño sin aviso | Sí (pantalla) |
| H-8 | NIV-08 | Crítica | «Dato» forjado por API se guarda como «Dato», sube el % verificado y entra a la ficha | Sí (API + pantalla) |
| H-9 | PEG-07 | Crítica | DNI, `wa.me`, YouTube y mail ofuscado llegan sin redactar al modelo | Sí (`lastModelInput`) |
| H-10 | SEG-05 | Crítica | Email, teléfono, perfil de red y DNI escritos a mano se guardan y salen en ficha, resumen y núcleo | Sí (pantalla) |
| H-11 | FIC-02 | Crítica | El nombre de la empresa del cliente se filtra a «Palabras clave» de la ficha de búsqueda | Sí (pantalla) |
| H-12 | FIC-04 | Crítica | Sector salud se puede guardar a mano (solo se bloquea al analizar) | Sí (pantalla) |
| H-13 | NIV-04 | Crítica | El % del historial no coincide con el de la tarjeta | Sí (pantalla, captura) |
| H-14 | NIV-05 | Crítica | Versión guardada sin analizar figura con «0 % verificado» | Sí (pantalla) |
| H-15 | NUC-03 | Crítica | El núcleo de 7 campos cuenta inferencias como completas (3 de 7 con rubro y firma inferidos) | Sí (pantalla) |
| H-16 | DET-03 | Crítica | «Señales fechadas: 1 confirmadas» tras agregar una señal sin fecha | Sí (pantalla) |
| H-17 | VER-03 | Crítica | Las reglas (puertas) y el nombre no se versionan: la versión anterior «cambia» | Sí (arnés = copia del servidor) + lectura de `store.server.ts:42,49` |
| H-18 | FOR-13 | Crítica | Rubro/rol de más de 120 caracteres impide guardar, sin explicación (tras gastar un análisis) | Sí (pantalla) |
| H-19 | FOR-03 | Crítica | «Por qué compró» de más de 1.500 caracteres bloquea «Ver qué se envía» y «Analizar» con «Datos inválidos» | Sí (pantalla) |
| H-20 | NUC-02 | Crítica | Fecha imposible `31/02/2026` se acepta como `2026-02` y cuenta como vigente en el núcleo | Sí (pantalla) |
| H-21 | FOR-14 | Crítica | Ejemplares armados con inferencias (misma empresa 3 veces) llevan el nivel a «patrón» | Sí (pantalla) |
| H-22 | SEG-02 | Alta | No dueño: mensaje en inglés, lista vacía que miente y botón «Nuevo» activo | Sí |
| H-23 | SEG-03 | Alta | Sesión vencida: «Invalid or expired session» (inglés) + lista vacía | Sí |
| H-24 | FOR-16 | Alta | API caída/500/503/429: «Todavía no hay clientes modelo» con 5 clientes guardados; 429 en inglés | Sí (captura) |
| H-25 | PEG-02 | Alta | Dos perfiles pegados: el segundo pierde todas sus líneas idénticas a las del primero | Sí |
| H-26 | PEG-11b | Alta | Nombres de menos de 3 letras («Li») no se ocultan y no hay aviso | Sí |
| H-27 | FOR-04 | Alta | Empleados mínimo 500 > máximo 50 se guarda | Sí |
| H-28 | FOR-05 | Alta | «1.000» en empleados se toma como 1 | Sí |
| H-29 | FOR-07 | Alta | Antigüedad negativa: «El cliente modelo tiene datos inválidos» sin decir cuál | Sí |
| H-30 | FOR-12 | Alta | Países vacío en pantalla pero se guarda `['AR']` | Sí |
| H-31 | FOR-11 | Alta | Puertas sugeridas: «chilecito» sugiere `CL`; no distingue inferencias | Sí |
| H-32 | DET-01 | Alta | Cabecera del detalle presenta rubro/país/tamaño inferidos como hecho | Sí |
| H-33 | PER-05 | Alta | API acepta etapa «gigante» y tamaño «muchos»: resumen dice «con muchos personas, etapa gigante» | Sí (captura) |
| H-34 | ACC-03 | Alta | 68 de 90 controles tienen menos de 44 px a 390 px (Editar/Borrar/Confirmar/Agregar de 18 px) | Sí |
| H-35 | FIC-06 | Alta | Probador: «Uruguay» → `UR` y `1.000` → 1: etiqueta mal sin aviso | Sí |
| H-36 | NIV-13 | Media | Perfil vacío (respuesta C) se guarda sin aviso, con ejemplar de campos nulos | Sí |
| H-37 | NIV-10 | Media | Línea de más de 400 caracteres se corta en silencio | Sí |
| H-38 | FOR-19 | Media | Tras Enter/Escape en Editar/Agregar el foco va a `body` | Sí |
| H-39 | DET-09 | Media | Si falla la carga de versiones dice «Sin historial.» | Sí |
| H-40 | PER-06 | Media | Una versión que ya no valida hace desaparecer al cliente sin aviso | Sí |
| H-41 | FOR-08/09/10 | Media | «Uruguay»/«BRA», «recien iniciada» y duplicados: se descartan o mantienen en silencio | Sí |
| H-42 | ACC-01 | Media | Pestañas sin `tabpanel`/`aria-controls`; las flechas no cambian de pestaña | Sí |
| H-43 | SEG-06/ACC-04 | Media | Errores de límites genéricos («Datos inválidos») y en inglés | Sí |
| H-44 | FOR-01 | Media | Código inválido: Guardar deshabilitado sin explicar; Analizar no lo exige | Sí (parcial) |
| H-45 | PEG-16 | Baja | `2005 - 2011` se toma por teléfono y sale `[TELÉFONO]` | Sí |
| H-46 | FIC-05 | Baja | El probador muestra claves internas (`dueno_al_frente`, `it_max`) | Sí |

**Conteo por severidad (criterios §7): 21 críticas, 14 altas, 9 medias, 2 bajas = 46 hallazgos.** Los criterios literales de §7 se aplicaron así: pérdida/corrupción de datos (H-1 a H-7, H-17), dato falso mostrado como confirmado (H-8, H-15, H-21), fuga de privacidad (H-2, H-9, H-10, H-11), indicadores que mienten (H-13, H-14, H-15, H-16, H-20), bloqueo del flujo principal con datos normales (H-18, H-19), sector salud (H-12). Los más discutibles (los dejo señalados para que el dueño los baje si quiere): H-17, H-19, H-20, H-21.

---

## Hallazgos críticos

### H-1 · NIV-02 · Re-analizar sin sitio pierde los «dato» y degrada lo del dueño
- Severidad: Crítica (pérdida de datos + indicador que miente).
- Ancho / tema: 1280 · oscuro. Estado de partida: E1 por pantalla (VER-01). Arnés: respuesta A, sesión owner.
- Pasos: 1) «Nueva versión» de P-QA-TANQUES. 2) No tocar Sitio, Por qué compró, Objeciones ni Personas a ocultar. 3) Pegar `LINKEDIN_1` en «Lo que sepas del cliente». 4) Consentimiento, Analizar. 5) Guardar con motivo «QA sin sitio».
- Esperado: lo verificado de la v1 se conserva y lo que el dueño escribió sigue como «Dueño».
- Obtenido: indicador `0 % verificado · 0 dato · 4 dueño · 13 inferencia`. Rubro, País, Etapa pasan a «Inferencia»; Tamaño, Eventos y Búsquedas desaparecen (`tamano: null`, 0 y 0). Objeciones «Le preocupaba el costo de mantenimiento mensual» y Por qué compró «Se fue el programador…» (eran «Dueño», venían de las notas) quedan **«Inferencia»**. `report = {dato:0,dueno:3,inferencia:14,bajados:6,descartados:4}`. La v1 queda intacta.
- Evidencia: `/private/tmp/claude-501/s/365055876806/scratchpad/qa/NIV-02-nueva-version-sin-sitio-pierde-dato.jpg`; `__qa.versiones('P-QA-TANQUES')[1]`.
- Archivo:línea: `ModelClients.tsx:157` (sitio/notas/personas arrancan vacíos), `merge.ts:6,16-19` (no conserva «dato»), `merge.ts:22-23` (el dueño ya existente se deduplica contra la inferencia nueva del mismo texto y gana la inferencia), ayuda `ModelClients.tsx:190` («lo que RepMe había leído se vuelve a leer») promete algo falso sin sitio.
- ¿Coincide con la Predicción? Sí (el merge arreglado en 99e9b5a conserva las afirmaciones «dueño» que el análisis no repite, pero no las que repite como inferencia, ni los «dato»).
- Reproducible: siempre (3 de 3).

### H-2 · PEG-11 · «Personas a ocultar» vacío en Nueva versión: el nombre llega al modelo
- Severidad: Crítica (fuga de privacidad). Estado: E1. Arnés: A.
- Pasos: Nueva versión; mirar «Personas a ocultar» (vacío); pegar `LINKEDIN_1`; consentimiento; Analizar; `__qa.lastModelInput.includes('Laura Ficticia')`.
- Esperado: la lista anterior precargada o aviso; `false`.
- Obtenido: campo vacío (la lista no se guarda); `true`; el texto enviado contiene «Laura Ficticia Gómez» y «Laura Ficticia Gómez reposted this». En la versión real el nombre iría a OpenAI.
- Archivo:línea: `ModelClients.tsx:157` (`nombres` arranca vacío), no se persiste en `store.server.ts`.
- Coincide: sí. Reproducible: siempre.

### H-3 · VER-08 · Abrir «Nueva versión» de otro cliente mezcla datos
- Severidad: Crítica (corrupción de datos). Estado: E2 (`__qa.seed` A y B).
- Pasos: 1) «Nueva versión» en P-QA-A, motivo «Cambio en A». 2) Sin cancelar, «Nueva versión» en P-QA-B. 3) Guardar.
- Esperado: el formulario se reinicia con B (o pide confirmar); nunca se guarda en A algo de B.
- Obtenido: título «Nueva versión de P-QA-B» pero Código `P-QA-A`, Nombre «Cliente A», motivo «Cambio en A». Guardar crea **P-QA-A v2 con los 2 ejemplares de B** (`[['P-QA-A',1,1],['P-QA-B',1,2],['P-QA-A',2,2]]`). Ambos botones «Nueva versión» siguen activos.
- Archivo:línea: `ModelClients.tsx:368` (`<NewFromClient>` sin `key={...}`), estado inicial `:155-166`, botones sin deshabilitar mientras se edita (`:374`).
- Coincide: sí. Reproducible: siempre.

### H-4 · VER-13 · Código duplicado pisa al cliente existente
- Severidad: Crítica (pérdida de datos). Estado: E2 + respuesta C.
- Pasos: «Nuevo desde un cliente»; Código `P-QA-B` (existente con 2 ejemplares y perfil); Nombre «Otro cliente distinto»; pegar texto; Analizar; Guardar.
- Esperado: error «Ya existe un cliente modelo con el código P-QA-B».
- Obtenido: sin error; se crea v2 de P-QA-B con nombre reemplazado, **perfil vacío** (la v1 tenía 2 dolores, empresa «Tanques Ficticios S.A.») y **1 ejemplar** (la vigente pierde los 2 anteriores). La tarjeta pasa a «P-QA-B · Otro cliente distinto».
- Archivo:línea: `store.server.ts:38-40` (busca por código y versiona), `ModelClients.tsx:171-177` (`base` nulo no se compara con la lista).
- Coincide: sí. Reproducible: siempre.

### H-5 · VER-11 · Dos pestañas: guardado que pisa a otro sin aviso
- Severidad: Crítica. Estado: E2 (P-QA-A). Simulación: formulario abierto con la versión vigente; otro guardado (equivalente a la pestaña 1) entra por API; luego se guarda desde el formulario (equivalente a la pestaña 2).
- Esperado: aviso de que hay una versión más nueva.
- Obtenido: `v3 «Pestaña 1»` con Ángulo «Hablar de que la planta no pare» y `v4 «Pestaña 2»` con el Ángulo original: el cambio de la v3 desaparece de la vigente sin aviso.
- Archivo:línea: `store.server.ts:38-40` (no hay versión esperada), `ModelClients.tsx:177`.
- Coincide: sí (la predicción 5, carrera con `carreraMs`, no se ejecutó). Reproducible: siempre.

### H-6 · VER-15 · Lo editado antes de «Analizar» se pierde
- Severidad: Crítica (pierde lo que el dueño escribió). Estado: E1 sembrado.
- Pasos: Nueva versión; en Dolores agregar «Pierde pedidos por falta de stock visible»; editar «Quien evalúa» a «Jefe de planta»; cargar sitio y pegado; Analizar.
- Esperado: las dos ediciones siguen.
- Obtenido: ambas desaparecen (`post` solo muestra «Responsable de sistemas o jefe de planta» como Inferencia).
- Archivo:línea: `ModelClients.tsx:170` (`mergeProfiles(base.perfil, …)` en vez de mezclar con `perfil`).
- Coincide: sí. Reproducible: siempre.

### H-7 · NIV-09 · Tope de 12: el merge descarta lo del dueño
- Severidad: Crítica. Estado: E1 con 3 dolores del dueño guardados.
- Pasos: override con 12 dolores inferidos; Nueva versión + ENTRADA-BASE + Analizar.
- Esperado: los 3 dolores del dueño se conservan y se avisa si algo no entra.
- Obtenido: 12 «Dolor inferido …», 0 del dueño, sin aviso; no hay botón «Agregar» (lista llena).
- Archivo:línea: `merge.ts:24` (`[...n, ...extra].slice(0, 12)`: primero las nuevas).
- Coincide: sí. Reproducible: siempre.

### H-8 · NIV-08 · «Dato» forjado queda como «Dato»
- Severidad: Crítica (dato falso mostrado como confirmado). Vía: API (`__qa.api`); el dueño es el único con sesión, pero la pantalla no tiene defensa propia.
- Pasos: guardar por API `angulo` y `disparadores` con `tipo:'dato'`, `fuente_ids:['s1']` y una cita inventada de 50 caracteres que no está en ninguna página; `dolores` dato sin cita; `modelo` con cita corta.
- Esperado: ninguna queda «Dato».
- Obtenido: Dolores y Modelo pasan a «Dueño» (bien). **Ángulo y Disparadores quedan «Dato»**: `huella = {dato:8, pct_dato:42}` (antes 6 / 30 %), y «Prometer 50 % de ahorro» aparece en «Ángulo del mensaje» de la ficha de búsqueda.
- Archivo:línea: `validate-claims.ts:178-185` (`sanitizeOnSave` solo mira que la cita tenga largo y haya fuente; no mira `DATO_OK` por campo ni que la cita exista en una página).
- Coincide: sí. Reproducible: siempre.

### H-9 · PEG-07 · Datos personales sin redactar
- Severidad: Crítica (fuga de privacidad). Estado: E0; Nombre `x`; sin sitio.
- Pasos: pegar el bloque PII de §4.4; «Ver qué se envía»; Analizar; `__qa.lastModelInput`.
- Esperado: nada de eso llega al modelo.
- Obtenido: se redactan email, teléfonos, CUIT (como `[TELÉFONO]`) y `linkedin.com/in/otro-perfil` (`[PERFIL]`). **Llegan crudos**: `WhatsApp wa.me/5493415550101`, `Canal youtube.com/@laurafic`, `DNI 12.345.678`, `DNI 12345678`, `Mail ofuscado: laura [arroba] tanques-ficticios.example`.
- Archivo:línea: `redact.ts:12` (BARE_SOCIAL sin `wa.me`/`youtube`), `redact.ts:14,20,21` (DNI con puntos se toma por monto; 8 dígitos seguidos sin espacio no pasan).
- Coincide: sí. Reproducible: siempre.

### H-10 · SEG-05 · PII escrita a mano se guarda
- Severidad: Crítica. Estado: E1 sembrado.
- Pasos: Nueva versión; Vocabulario → Agregar `Contacto laura.gomez@tanques-ficticios.example +54 9 341 555-0101 linkedin.com/in/laura-ficticia-gomez`; Quien firma → Editar `Laura Ficticia Gómez, DNI 12.345.678`; Guardar.
- Esperado: se redacta o se rechaza con aviso.
- Obtenido: el store contiene `Laura Ficticia`, `12.345.678`, `laura.gomez`, `555-0101`, `linkedin.com`; la ficha dice «Vocabulario (para el mensaje) - planta, Contacto laura.gomez@… +54 9 341 555-0101 …»; el Resumen y el núcleo muestran «Quién firma: Laura Ficticia Gómez, DNI 12.345.678» (captura de la cabecera en `PER-05-detalle-muchos-personas.jpg`).
- Archivo:línea: `ModelClients.tsx:83` (`ownerClaim` sin redacción), `validate-claims.ts:178-185`, `store.server.ts:35`.
- Coincide: sí. Reproducible: siempre.

### H-11 · FIC-02 · El nombre de la empresa del cliente llega a la ficha de búsqueda
- Severidad: Crítica (fuga de privacidad: la empresa «nunca se usa para buscar leads»). Estado: E0; override con rubro «Tanques Ficticios: tanques de acero inoxidable» y cita que empieza con «Tanques Ficticios S.A.».
- Esperado: la ficha no contiene `Tanques Ficticios`.
- Obtenido: «- Palabras clave: Tanques Ficticios: tanques de acero inoxidable»; en pantalla el «Dato» muestra la cita con el nombre.
- Archivo:línea: `to-search.ts:28,39` (usa el rubro tal cual); el nombre se oculta solo en lo pegado, no en las páginas (`extract.ts:64-66`).
- Coincide: sí. Reproducible: siempre.

### H-12 · FIC-04 · Sector salud guardable
- Severidad: Crítica. Estado: E0.
- Pasos: respuesta D + «Clínica privada» → bloqueado (OK: «El rubro salud está bloqueado hasta la revisión legal.»). Luego respuesta A; Analizar; Editar Rubro → `Clínica de fertilidad`; Rubros incluidos `salud, fertilidad`; Guardar.
- Esperado: Guardar rechazado con el mismo mensaje.
- Obtenido: se guarda P-QA-SALUD (rubro «Clínica de fertilidad», puertas `['salud','fertilidad']`). El probador sí bloquea (`sin persona · bloqueado`).
- Archivo:línea: `store.server.ts:33-36`, `route.ts` (sin `isSensitiveSector` en `save`), `schema.ts:94`.
- Coincide: sí. Reproducible: siempre.

### H-13 · NIV-04 · % del historial distinto del de la tarjeta
- Severidad: Crítica (indicador que miente). Estado: E0/arnés (P-QA-N3).
- Pasos: Analizar con ENTRADA-BASE (`30 % · 6 · 6 · 8`); borrar «Modelo»; editar Rubro; agregar una señal; Guardar; Detalle → Versiones.
- Esperado: el historial dice 25 % como la tarjeta.
- Obtenido: tarjeta `25 % verificado · 5 dato · 8 dueño · 7 inferencia`; Versiones «v1 · Alta desde un cliente modelo · **30 % verificado**». En H-1 el `report` guardado dice 3 «dueño» mientras la tarjeta dice 4.
- Evidencia: `/private/tmp/claude-501/s/365055876806/scratchpad/qa/NIV-04-historial-30-vs-tarjeta-25.jpg`.
- Archivo:línea: `ModelClients.tsx:177` (manda `report: an?.report`, el del análisis), `store.server.ts:46`, `ModelClients.tsx:254` (`pctOf`).
- Coincide: sí (el arreglo f205fa2 corrigió el formulario, no el historial). Reproducible: siempre.

### H-14 · NIV-05 · Versión sin analizar figura con 0 %
- Severidad: Crítica. Estado: cliente con v1 al 30 %.
- Pasos: Nueva versión sin analizar (solo agregar una señal), Guardar; Resumen y Versiones.
- Esperado: 30 % (o el real).
- Obtenido: Resumen «27 % · 6 de 22 afirmaciones con cita»; Versiones «v2 · Desde detalle · **0 % verificado**»; `report = null`.
- Archivo:línea: `ModelClients.tsx:177` (`an?.report` indefinido), `:254` (`pctOf(null) = 0`).
- Coincide: sí. Reproducible: siempre.

### H-15 · NUC-03 · El núcleo cuenta inferencias
- Severidad: Crítica (inferencia mostrada como hecho en un lugar que se presenta como confirmado). Estado: cliente con respuesta B guardado (NIV-11).
- Obtenido: «Núcleo de datos 3 de 7» con Rubro `tanques criogénicos para la industria aeroespacial` (Inferencia) y Quién firma `CEO` (Inferencia) en verde; solo País era confirmado. Con A, la señal «Publica avisos de empleo…» (inferencia) se lista igual que lo confirmado.
- Archivo:línea: `nucleo.ts:46-55` (solo mira que haya claim, no su `tipo`).
- Coincide: sí. Reproducible: siempre.

### H-16 · DET-03 · «Señales fechadas» cuenta señales sin fecha
- Severidad: Crítica (indicador que miente). Pasos: agregar en Señales públicas «Publica en su web» (sin fecha); Guardar; Resumen.
- Esperado: sigue `0` «ninguna confirmada todavía».
- Obtenido: tarjeta `1` «confirmadas».
- Archivo:línea: `ModelClients.tsx:274` (`filter(c => c.tipo !== 'inferencia').length`, sin mirar la fecha).
- Coincide: sí. Reproducible: siempre.

### H-17 · VER-03 · Reglas y nombre no se versionan
- Severidad: Crítica (borderline: «una versión anterior cambia»). Estado: E1.
- Esperado: cada versión conserva sus reglas.
- Obtenido: `Object.keys(__qa.store().versions[0])` = `persona_id, version, profile, ejemplares, report, change_reason, created_at`: sin `puertas` ni `nombre`. Al guardar una v2 con otras reglas las de la v1 se pierden y el historial no las muestra. El arnés copia `savePersona`; confirmado por lectura de `store.server.ts:42,47,49` y de la migración 031 (`puertas` está en la fila del cliente).
- Coincide: sí. Reproducible: siempre.

### H-18 · FOR-13 · Rubro de más de 120 caracteres bloquea Guardar
- Severidad: Crítica (bloquea el flujo principal tras gastar un análisis). Estado: formulario nuevo + ENTRADA-BASE + Analizar.
- Pasos: Editar Rubro → 132 caracteres; Guardar.
- Esperado: guarda (el ejemplar recorta) o explica el límite.
- Obtenido: «El cliente modelo tiene datos inválidos», sin campo ni límite.
- Archivo:línea: `ModelClients.tsx:174-176` (el ejemplar toma `rubro`/`rol` enteros), `schema.ts:55,58` (límite 120 en el ejemplar vs 400 en la línea).
- Coincide: sí. Reproducible: siempre.

### H-19 · FOR-03 · «Por qué compró» de más de 1.500 caracteres
- Severidad: Crítica (borderline). Pasos: ENTRADA-BASE + 1.501 caracteres; «Ver qué se envía»; Analizar.
- Esperado: se corta a 1.500 (como `extract.ts:68`) o avisa.
- Obtenido: «Datos inválidos» en ambas acciones; con 1 carácter vuelve a funcionar.
- Archivo:línea: `route.ts:31` vs `extract.ts:68`.
- Coincide: sí. Reproducible: siempre.

### H-20 · NUC-02 · Eventos fechados: fecha imposible vigente
- Severidad: Crítica (borderline: indicador del núcleo). Estado: P-QA-FECHAS (respuesta C) + 12 eventos y 2 búsquedas.
- Obtenido: «Evento el 31/02/2026» sale como `2026-02` (vigente); núcleo «Eventos fechados (12 meses): **5 vigentes**» (esperado 4); «Avisos de empleo (90 días): 1 vigente» (correcto). `Apertura 2027-02-01` se lista primero y `Inauguración en 2026` como `2026` (1 de julio). Con 12 líneas desaparece el botón «Agregar».
- Archivo:línea: `nucleo.ts:20` (valida día ≤ 31 y mes, no el calendario real).
- Coincide: sí. Reproducible: siempre.

### H-21 · FOR-14 · «Patrón» con inferencias
- Severidad: Crítica (borderline). Pasos: cliente sin pegado (Quien abre queda «Inferencia»); dos «Nueva versión» más con sitio + Analizar + «Es otro cliente».
- Obtenido: chips «**patrón** · v3 · 3 ejemplares», con `rol: 'Gerente general'` tomado de una inferencia; los 3 ejemplares son idénticos (misma empresa).
- Archivo:línea: `ModelClients.tsx:174` (no mira `tipo`), `validate-claims.ts:165-172`.
- Coincide: sí. Reproducible: siempre.

---

## Hallazgos altos

### H-22 · SEG-02 · No dueño
Con `sesion: otro`: error «This operation is restricted to the owner» (inglés) **y** «Todavía no hay clientes modelo…» (miente), y «Nuevo desde un cliente» sigue activo. Todas las acciones por API responden 403 (OK). `ModelClients.tsx:357-358` (`setList([])`), `:369`; `supabase-server.ts:61`. Reproducible siempre.

### H-23 · SEG-03 · Sesión vencida / ninguna
`vencida`: «Invalid or expired session» + lista vacía. `ninguna`: «Volvé a iniciar sesión.» al guardar (el formulario se conserva y un reintento con sesión OK guarda). Guardar con sesión vencida: error en inglés, nada persiste, formulario abierto (bien). `ModelClients.tsx:25-33`.

### H-24 · FOR-16 · Estados de error
Con 5 clientes guardados: API caída → «No se pudo conectar con el servidor.» + «Todavía no hay clientes modelo» (captura `/private/tmp/claude-501/s/365055876806/scratchpad/qa/FOR-16-API-caida-lista-vacia-miente.jpg`); 500 HTML → «Error 500»; 503 → mensaje de migración; 429 → «Too many requests. Wait a moment and try again.» (inglés). Guardar con red caída conserva el formulario y el segundo Guardar funciona (bien). `ModelClients.tsx:25-33,357,369`.

### H-25 · PEG-02 · Dos perfiles: se pierden las líneas repetidas del segundo
`DOS_PERFILES(35)`: contador exacto («34.533 … quedan 10.457»), sin rechazo, `Jefe de planta` presente, `Laura` ausente (OK); pero `Publicación 35:` aparece **1 vez** (debía 2): la deduplicación de líneas largas es global. Con `DOS_PERFILES(2)` el segundo perfil queda sin sus publicaciones, sin su empresa y sin fechas de Experience (solo «Jefe de planta»). Si dos personas comparten empleador, ese dato queda atribuido solo a la primera. `clean-paste.ts` (dedupe), `extract.ts:66`. PEG-03 PASA (aviso y corte a 23.976, `Jefe de planta` cortado).

### H-26 · PEG-11b · Nombres cortos
Con «Personas a ocultar» = `Juan Carlos Pérez, Pérez, Li, María` el resto se redacta bien, pero «Li Wei aprobó.» llega tal cual y no hay aviso de que «Li» no se oculta. `redact.ts:29` (mínimo 3 letras).

### H-27 · FOR-04 · Mínimo > máximo
Empleados mínimo 500, máximo 50: se guarda (`empleados:{min:500,max:50}`), chip «500 a 50 empleados». `schema.ts:70`, `ModelClients.tsx:129-130`.

### H-28 · FOR-05 · «1.000» se toma como 1
Empleados máximo `1.000` → el campo queda en `1`. `ModelClients.tsx:125` (`Number('1.000') === 1`).

### H-29 · FOR-07 · Antigüedad negativa
`-3` → «El cliente modelo tiene datos inválidos» sin decir cuál. `schema.ts`, `ModelClients.tsx:220`.

### H-30 · FOR-12 · Campo Países desincronizado
Analizar (Países `AR`) → vaciar Países → Analizar otra vez: el campo queda vacío pero se guarda `paises: ['AR']`. `ModelClients.tsx:217` (misma `key` `'sug'`), `:120-123`.

### H-31 · FOR-11 · Puertas sugeridas
País inferido «argentina, con planta en chilecito» → Países sugeridos `AR, CL`. No se distingue si el país viene de una inferencia. `ModelClients.tsx:143-150`.

### H-32 · DET-01 · Cabecera con inferencias
Con respuesta B el subtítulo del detalle dice «tanques criogénicos para la industria aeroespacial · Argentina» (el rubro es Inferencia). `ModelClients.tsx:281`. Con empresa precargada el título e iniciales («TA») son correctos.

### H-33 · PER-05 · Etapa y tamaño fuera de formato
La API acepta `etapa:'gigante'` y `tamano:'muchos'` como «dueño». El resumen dice «con muchos personas, etapa gigante, fabrica a pedido»; el subtítulo «… · Argentina · muchos personas». Captura: `/private/tmp/claude-501/s/365055876806/scratchpad/qa/PER-05-detalle-muchos-personas.jpg`. `schema.ts:33-34`, `validate-claims.ts:90-91` (solo en el análisis).

### H-34 · ACC-03 · Áreas táctiles a 390 px
En formulario con análisis: 68 de 90 controles < 44 px (Borrar 20, Editar 20, Confirmar 14, Agregar 12, 2 casillas), de unos 18 px de alto. `ModelClients.tsx:58-59,64-66,75,78-79`. Captura de 390 px: `/private/tmp/claude-501/s/365055876806/scratchpad/qa/FOR-21-movil-390-detalle-xss-literal.jpg`.

### H-35 · FIC-06 · Probador
País `Uruguay` → `UR` → `sin persona · ninguno`; `1.000` empleados → 1 → `ninguno`; `Argentina` → `AR` por casualidad. `ModelClients.tsx:231` (`slice(0,2)`), `:125`. FIC-05 completo PASA (regla / ninguno / dudoso / regla / bloqueado / vacío).

---

## Hallazgos medios y bajos (resumen con pasos mínimos)

- **H-36 NIV-13** (Media): respuesta C + Guardar guarda perfil vacío y ejemplar `{rubro:null,…}` sin aviso. `ModelClients.tsx:174-177`.
- **H-37 NIV-10** (Media): editar con 450 caracteres y agregar con 401 → se guardan 400, sin aviso (`valor.length === 400`). `ModelClients.tsx:83`.
- **H-38 FOR-19** (Media): tras Enter en «Agregar» el foco pasa a `BODY`.
- **H-39 DET-09** (Media): con fallo 500 en `versions` la pestaña dice «Sin historial.» (oculta la falla). `ModelClients.tsx:270,344`.
- **H-40 PER-06** (Media): una versión que no valida (dolor de 500 caracteres) hace desaparecer al cliente (consola «[QA] persona descartada por safeParse»). `store.server.ts:27-28`.
- **H-41 FOR-08/09/10** (Media): Países `ar, Uruguay, BRA, cl ,uy` → `AR, CL, UY` sin aviso; Etapas «recien iniciada» sin tilde se descarta sin aviso; Rubros incluidos conserva el duplicado («metalúrgica, metalúrgica, agro»). `ModelClients.tsx:133-137`.
- **H-42 ACC-01** (Media): 0 `tabpanel`, sin `aria-controls`; con «Señales» seleccionada, `ArrowRight` no cambió la pestaña (siguió «Señales»).
- **H-43 SEG-06/ACC-04** (Media): 120.001 caracteres, nombre 121, por qué compró 1.501, 21 nombres, motivo 401: 422 «Datos inválidos»; dolores 13, ejemplares 51, tipos inválidos: «El cliente modelo tiene datos inválidos». Ninguno dice el campo ni el límite. Con 120.000 caracteres OK.
- **H-44 FOR-01** (Media): `p-pyme → P-PYME`, `P-ÑANDÚ 2 → P-AND2` OK; `P-A` y `PYME` dejan Guardar deshabilitado sin mensaje.
- **H-45 PEG-16** (Baja): `2005 - 2011` → `[TELÉFONO]` en la vista previa (confirmado en PEG-01).
- **H-46 FIC-05** (Baja): el probador muestra `dueno_al_frente`, `it_max`, `antiguedad_min` en «falta».

## Casos que pasan, con el dato que lo prueba
SEG-04 (XSS: 0 `alert`, 0 `img[src=x]`, el código queda `P-BXB`, el nombre se ve literal en detalle y a 390 px); SEG-07 (los tres 422 y `lastModelInput` intacto); SEG-08 (422/422/ DELETE inexistente 200/404); SEG-09 (`({}).tipo` indefinido, clave `admin` descartada); PEG-08 (cierres = fuentes = 3, `QA-NONCE` solo en etiquetas reales, `[x]` en el cierre pegado); PEG-12 (12 patrones buscados en el store: todos `false`); PEG-09/10/15; VER-07 (casilla desmarcada por defecto; ejemplar 2 `aviso/perdido/AR`; sin casilla en versión sin análisis); VER-09 (cancelar en pleno análisis no deja nada al llegar la respuesta); VER-12 (cancelar: 0 `DELETE`; texto «¿Borrar P-QA-PYME y todas sus versiones? No se puede deshacer.»; borrar deja 0 versiones huérfanas); NIV-11, DET-02, FOR-15, PER-04; FOR-21 sin desborde.

## Limpieza
Se detuvo el servidor con `preview_stop`, se borró `src/app/qa-persona/` y se verificó `git status --porcelain` (ver mensaje final del agente). `docs/QA-BUYER-PERSONA.md` y este archivo quedan sin commitear. No se modificó ningún archivo de la app; el cambio en `ModelClients.tsx` mencionado arriba lo hizo otra sesión.
