# Auditoría independiente de RepMe (producto, UX/UI y calidad funcional)

Fecha: 2026-12-11 · Commit auditado: `a7b4ba4` (main) · Auditor: Fable (independiente, sin leer otras auditorías)

Método: lectura completa del código (`src/`, migraciones, `docs/`, textos `src/i18n/{es,en}`), consultas agregadas de solo lectura a Supabase (REST, sin imprimir secretos ni datos personales), `GET` público a `/auth/v1/settings` y a las páginas públicas de producción (cabeceras y presencia de textos). Sin navegador, sin llamadas a OpenAI, sin cambios de código.

Datos de producción usados como evidencia (agregados): 1 usuario (el dueño), 55 búsquedas en 2 días (54 completas, 1 `PERSIST_FAILED`), 199 personas evaluadas, 69 recomendadas, 8 aprobadas, 5 contactadas, 0 filas en `repme_access`, 0 invitaciones creadas, precios `confirmed=false`.

---

## 1. Resumen ejecutivo

**Veredicto: hoy NO está listo para invitar a 5 personas. Está a 2-3 días de trabajo enfocado de estarlo.**

El núcleo (buscar, evaluar con puertas deterministas, redactar, enviar solo con clic) está bien construido y es honesto. El problema es que **el camino del invitado nunca se ejecutó en producción y hoy está cortado en la primera pantalla**: Supabase tiene el registro deshabilitado (`disable_signup: true`), el botón "Continuar con Google" termina en un JSON de error de Supabase, y los correos de confirmación dependen del SMTP por defecto. No existe ni una fila de acceso beta ni una invitación creada: cuotas, puerta de invitación y onboarding no tienen ni una pasada real.

Segundo bloque de riesgo, ya para quien logre entrar: **las recomendaciones de búsquedas anteriores quedan inaccesibles** (83 % de las personas recomendadas al dueño están huérfanas en la base), una búsqueda fallida esconde la cola anterior mientras la UI dice que se conserva, y **las búsquedas fallidas sí consumen cuota** (el reembolso nunca se ejecuta). Con 3 búsquedas por día, eso se siente el primer día.

Con C1-C7 resueltos y una prueba completa con una cuenta `beta` real, sí invitaría a 5 personas de confianza.

---

## 2. Hallazgos

Esfuerzo: S = horas, M = 1-2 días, L = más de 2 días.

### CRÍTICOS

**C1 · El registro está deshabilitado en Supabase: nadie puede crear cuenta**
- Dónde: configuración de Supabase Auth (`GET /auth/v1/settings` devuelve `disable_signup: true`); `src/components/repme/Signup.tsx:20-26`.
- Problema: la Landing y la pantalla de acceso ofrecen "Crear cuenta", pero Supabase rechaza toda alta. La UI lo traduce al error genérico "No pudimos crear la cuenta con esos datos. Si ya tienes una, inicia sesión o restablece tu contraseña".
- Impacto: el invitado no pasa de la primera pantalla y el mensaje lo manda a recuperar una contraseña de una cuenta que no existe. Bloqueo total de la beta.
- Arreglo: decidir el modelo. (a) Habilitar el registro en Supabase y dejar la puerta de invitación como control (lo que el código asume), o (b) mantenerlo cerrado y crear las 5 cuentas desde el panel de Supabase (invitación por email), quitando "Crear cuenta" de la UI. En ambos casos, mapear el error `signup_disabled` a un texto propio.
- Esfuerzo: S.

**C2 · Confirmación de email y recuperación de contraseña dependen del SMTP por defecto de Supabase, y el login no distingue "email sin confirmar"**
- Dónde: `mailer_autoconfirm: false` (settings de Auth); `docs/DEUDA-TECNICA.md` §2 (SMTP propio pendiente); `src/components/repme/Login.tsx:15`; `Signup.tsx:28`; `ForgotPassword.tsx`.
- Problema: el SMTP por defecto de Supabase tiene un límite muy bajo de correos por hora y, según su documentación actual, solo entrega a direcciones del equipo del proyecto. Si el correo no llega, el usuario intenta entrar y recibe "El email o la contraseña son incorrectos" (cualquier error de `signInWithPassword` cae ahí, incluido `email_not_confirmed`). No hay "reenviar correo de confirmación".
- Impacto: aun arreglando C1, es probable que 5 personas externas no reciban el correo y queden trabadas con un mensaje falso. La recuperación de contraseña sufre lo mismo. Además, con el registro abierto y sin captcha, cualquier alta ajena consume el cupo de correos.
- Arreglo: para la ola 1, o SMTP propio (Resend, 1 hora con dominio verificado) o crear las cuentas confirmadas desde el panel. En `Login`, tratar `email_not_confirmed` con texto propio y botón "Reenviar confirmación" (`auth.resend`).
- Esfuerzo: S (cuentas a mano) / M (SMTP + reenvío).

**C3 · "Continuar con Google" lleva a una página de error cruda de Supabase**
- Dónde: `src/components/repme/AuthParts.tsx` (`GoogleButton`), usado en `Login.tsx` y `Signup.tsx`. Verificado: `GET /auth/v1/authorize?provider=google` responde `400 {"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}`.
- Problema: `signInWithOAuth` no valida el proveedor en el cliente: redirige el navegador. El manejo de error previsto (`auth.google.unavailable`) nunca se ejecuta; el usuario queda en `*.supabase.co` mirando un JSON.
- Impacto: es el primer botón de ambas pantallas de acceso. Primera impresión rota y sensación de producto inseguro justo antes de pedir datos personales.
- Arreglo: ocultar el botón detrás de una variable (`NEXT_PUBLIC_GOOGLE_LOGIN=1`) hasta configurar el proveedor.
- Esfuerzo: S.

**C4 · El recorrido del invitado no se probó nunca de punta a punta**
- Dónde: datos de producción (1 usuario, 0 filas en `repme_access`, 0 invitaciones, 55 de 55 búsquedas del dueño); `docs/PLAN-MVP-BETA.md` §1 ("3 búsquedas reales con cuenta de prueba `beta`"); `docs/DEUDA-TECNICA.md` §8 (sin pruebas de rutas ni CI).
- Problema: todo lo específico del invitado (alta, confirmación, puerta, canje, onboarding de 6 pasos, cuotas, `guardCostly`, reembolso, límites de lectura de páginas, borrado de cuenta) solo existe como código. El dueño tiene un camino distinto en casi todos esos puntos (`plan === 'owner'` sale antes de cuotas, presupuesto y kill-switch). C1, C3 y C7 son justamente fallos que esa prueba habría mostrado.
- Impacto: los 5 invitados serían los primeros testers de la mitad del producto.
- Arreglo: antes de invitar, una pasada completa con una cuenta `beta` real en producción (alta, canje, onboarding con y sin CV, 3 búsquedas hasta agotar el día, una fallida, exportar, eliminar cuenta) y dejarla escrita como lista de verificación. Después, una prueba de integración de `/api/run` con fixtures.
- Esfuerzo: M.

**C5 · Las recomendaciones de búsquedas anteriores quedan inaccesibles (no hay historial)**
- Dónde: `src/app/api/dashboard/route.ts:19-25` (solo la última búsqueda); `src/app/api/contacts/route.ts:15` (solo aprobadas, en pipeline o con nota); `src/lib/run-agent.ts:124-132` (excluye de búsquedas futuras a quien ya fue recomendado); `Opportunities.tsx:172-176` ("Buscar más" habilitado con la cola llena).
- Problema: al lanzar otra búsqueda, las personas recomendadas que el usuario todavía no trabajó desaparecen de Oportunidades, no aparecen en Mis contactos y, al estar excluidas, no vuelven a salir. El README todavía describe un "relleno" con personas anteriores que el motor ya no hace (`refilled: false` fijo).
- Evidencia: en producción, **57 de 69 personas recomendadas (83 %)** están en estado `candidate`, sin saltar, sin aprobar, y fuera de la última búsqueda: no hay pantalla que las muestre.
- Impacto: el usuario paga cuota por recomendaciones y borradores que pierde por tocar "Buscar más" antes de terminar. Con 3 búsquedas diarias, pasa el primer día.
- Arreglo: mínimo, que el tablero devuelva además las recomendadas pendientes de búsquedas anteriores (cola "Pendientes de antes") o que Mis contactos tenga un filtro "Sin trabajar". Mejor: selector de búsquedas anteriores. Mientras tanto, avisar al pulsar "Buscar más" con gente por contactar.
- Esfuerzo: M.

**C6 · Una búsqueda fallida esconde la cola anterior y la UI afirma lo contrario**
- Dónde: `src/components/repme/Opportunities.tsx:71-75` (los resultados previos solo se usan mientras la búsqueda corre), `:211` (`homeMode`), `:239` (`opps.keptResults`: "Se conservan tus resultados anteriores."); `dashboard/route.ts:19`.
- Problema: si la búsqueda nueva falla, la "última búsqueda" pasa a ser la fallida, sin personas. La pantalla muestra el error con la frase "Se conservan tus resultados anteriores" y debajo el tablero "Ideas para seguir", sin la cola. Al recargar sigue igual.
- Impacto: el usuario pierde de vista su trabajo pendiente justo cuando algo salió mal, y el texto dice que no pasó. Rompe la regla del producto de no afirmar lo que no es cierto.
- Arreglo: en el tablero, usar la última búsqueda **con personas** cuando la más reciente falló (y mostrar la fallida como aviso). Mantener `prev` en la UI cuando `run.status` es `failed`.
- Esfuerzo: S.

**C7 · Las búsquedas fallidas consumen cuota: el reembolso no se ejecuta**
- Dónde: `src/app/api/run/route.ts:45-47`; `src/lib/run-agent.ts:297-300`.
- Problema: `executeRun` marca la búsqueda como fallida y **vuelve a lanzar** el error; la ruta no lo captura, así que `if (done?.status === 'failed') await guard.refund()` (comentado como "a search that failed costs the user nothing") nunca corre. Solo se reembolsa el caso `PERSIST_FAILED`, que retorna sin lanzar. Las búsquedas vencidas a los 200 s en `run/route.ts:30` tampoco reembolsan, y las `partial` (`NO_WEB_SOURCES`) tampoco.
- Impacto: con 3 por día y 15 por mes, dos timeouts de OpenAI dejan al invitado bloqueado hasta mañana sin haber visto a nadie, mientras `errors.STALE_RUN` promete que "no se descontó". No se pudo confirmar con datos porque no hay búsquedas de usuarios no dueños (ver C4).
- Arreglo: envolver `executeRun` en `try/catch/finally` en la ruta: leer el estado final y reembolsar si es `failed` o `partial`, luego relanzar. Añadir una prueba con fixtures.
- Esfuerzo: S.

**C8 · El ciclo de seguimiento no cierra: Mis contactos no muestra a dónde se escribió ni permite registrar el seguimiento**
- Dónde: `src/components/repme/Contacts.tsx:84-89, 99-127` y `util.ts` (`channelLabel` devuelve solo "Email", "LinkedIn"…); `Contacts.tsx:230-244` (aviso "¿le escribes otra vez?" con un único botón "Ver mensaje"); `opportunity/route.ts:153-156`.
- Problema: (1) la ficha de un contacto muestra el mensaje y un enlace "Ver ficha de origen", pero no la dirección de email, el número ni la URL del canal usado. Para personas de búsquedas anteriores tampoco se puede abrir el panel de persona (C5). (2) Cuando vence el seguimiento, las únicas salidas son "Respondió", "Reunión" o "Cerrar sin respuesta": no hay "Ya hice el seguimiento" ni "Posponer", aunque el servidor admite volver a marcar `contacted` y reprogramar 7 días. El aviso y el contador rojo quedan para siempre. (3) No se ofrece borrador de seguimiento.
- Impacto: la promesa de "seguimiento a 7 días" termina en una insignia que no se puede resolver sin mentirle al sistema, y el usuario tiene que buscar el email en su propio cliente de correo.
- Arreglo: mostrar el canal con su valor y un botón de copiar/abrir en la ficha; botón "Hice el seguimiento" (reprograma) y "Posponer 7 días"; registrar el evento `followup_confirmed`, que ya existe en el esquema.
- Esfuerzo: M.

**C9 · Protección de terceros incompleta: "No contactar" y "Quitar de mi lista" no impiden que la persona vuelva a aparecer, y no existe lista global**
- Dónde: `src/lib/run-agent.ts:121-122` (bloqueo por `identity_key`), `:128-132` (exclusión por nombre limitada a las últimas 40 recomendadas); `src/lib/opportunity-score.ts:24-34` (`identity_key` derivada de la URL del perfil); `opportunity/route.ts:205-215` (borrado físico); `docs/DEUDA-TECNICA.md` §6; `/privacy` §7.
- Problema: (1) "No contactar" bloquea por una clave basada en URL: la misma persona encontrada por otra URL (sitio propio en vez de LinkedIn) no coincide, y el filtro por nombre solo cubre las últimas 40. (2) "Quitar de mi lista" borra la fila y con ella toda memoria: la siguiente búsqueda puede proponerla de nuevo. (3) No hay lista de supresión entre usuarios, pero la política promete atender a quien pida no ser contactado.
- Impacto: riesgo de volver a escribirle a alguien que el usuario (o la propia persona) pidió excluir. Es el incidente que el plan define como motivo para pausar la beta.
- Arreglo: bloquear también por nombre normalizado (ya existe `normName`) sin límite de 40 para `do_not_contact`; que "Quitar" deje una marca mínima (hash del nombre + clave) en una tabla de supresión; tabla global `repme_suppressions` consultada por el motor, editable desde Admin.
- Esfuerzo: M.

**C10 · A personas reales se les asigna una cara ilustrada al azar**
- Dónde: `src/components/repme/ui.tsx` (`assignAvatars`, `Avatar`), `public/avatars/avatar-01..10.webp`; usado en `Queue.tsx:75`, `PersonPanel.tsx:160`, `Contacts.tsx:95`.
- Problema: cuando no hay foto del sitio propio (198 de 199 personas hoy), cada persona recibe por hash uno de 10 retratos ilustrados con género, edad y rasgos definidos. El aviso "Avatares ilustrados, no fotos reales" solo está al pie de la Landing; dentro de la app no hay ninguna etiqueta.
- Impacto: un hombre puede verse como una mujer joven con lentes, y viceversa. En un producto cuya promesa central es "no inventar nada", es el único dato inventado sobre un tercero y es lo primero que se ve. Daña la confianza y puede incomodar a quien luego conozca a la persona.
- Arreglo: usar iniciales sobre color (el componente ya lo hace como último recurso) y dejar los retratos solo para el robot y la Landing.
- Esfuerzo: S.

### MEDIOS

**M1 · Acciones irreversibles sin deshacer: "Ya lo envié", "Cerrar" y "No contactar"**
- Dónde: `opportunity/route.ts:142-166, 204-213`; `ContactPanel.tsx:236-243, 257-270`; `Contacts.tsx:160-161`.
- Problema: marcar enviado deja el mensaje en solo lectura y no hay vuelta a "por enviar"; "Cerrado" no se reabre; "No contactar" es permanente y además no se puede borrar (`KEEP_BLOCK`). Solo "Saltar" tiene deshacer.
- Impacto: un toque equivocado en el móvil (los botones de texto están juntos en la barra inferior) deja a la persona en un estado falso para siempre.
- Arreglo: "Deshacer" de 8 s en el aviso para los tres casos (ya existe el patrón) y transiciones inversas `contacted→approved`, `closed→contacted`, `do_not_contact→candidate` con evento.
- Esfuerzo: M.

**M2 · Las ediciones del borrador no se guardan hasta usar el botón principal**
- Dónde: `ContactPanel.tsx:98-104, 128, 144-158, 356`; texto `cp.msg.unsaved`.
- Problema: no hay guardar ni autoguardado. Cambiar de persona, ir a Mis contactos o recargar descarta lo escrito sin avisar. El error `NOT_APPROVED` ("Aprueba la versión actual antes de copiar") habla de un botón "Aprobar" que ya no existe.
- Impacto: pérdida silenciosa de texto escrito a mano, justo la parte donde el usuario pone su voz.
- Arreglo: autoguardado con retardo (la acción `edit` ya versiona) o borrador local por persona en `sessionStorage`; reescribir `errors.NOT_APPROVED`.
- Esfuerzo: S-M.

**M3 · El español de la interfaz es tuteo neutro, no es-AR con voseo, y está mezclado**
- Dónde: `src/i18n/es/*` (más de 60 formas de tú: "Inicia sesión", "Cuéntale quién eres", "puedes", "Revisa tu correo") frente a `common.ts:27` ("Omitida por vos"); `searching.tip.strategy.4` ("para que suene a ti"); `src/lib/style.ts` (los borradores para Argentina sí salen con voseo).
- Problema: el público de la ola 1 es rioplatense y el producto escribe sus mensajes con vos, pero le habla al usuario de tú. Queda como traducción, no como voz propia.
- Impacto: tono inconsistente en un producto cuyo valor es redactar bien.
- Arreglo: pasar `es` a voseo completo (o decidir tuteo y corregir "por vos"), con una prueba que busque formas prohibidas.
- Esfuerzo: M.

**M4 · Importar el CV en el onboarding pisa en silencio el nombre y la ciudad ya elegidos; la "validación de ciudad" anunciada no existe**
- Dónde: `Onboarding.tsx:89-90` (`city: c.city ?? p.city`, `name: c.display_name ?? p.name`); texto `onboarding.city.hint`; `profile/route.ts:48-49`; `geo.ts:39-40`.
- Problema: en el paso 3, el CV reemplaza nombre y ciudad de los pasos 1 y 2 y el aviso dice "revisa los campos de abajo", donde esos dos campos no están. Además el texto promete que "la ciudad se valida al guardar": solo se geocodifica si el radio es mayor que 0, y si falla no se avisa en el onboarding.
- Impacto: alguien que vive en una ciudad y quiere buscar en otra termina buscando donde dice su CV, y gasta su primera búsqueda.
- Arreglo: no pisar nombre ni ciudad si ya tienen valor (o preguntar); geocodificar siempre y mostrar "Entendimos: Ciudad, Provincia, País"; corregir el texto.
- Esfuerzo: S.

**M5 · El onboarding no conserva el avance y no tiene salida**
- Dónde: `Onboarding.tsx:24, 55-60`; `App.tsx:154`.
- Problema: el paso actual vive en memoria y los pasos 1 y 2 no se guardan hasta que hay bio. Recargar o volver del correo de términos reinicia en el paso 1 con nombre y ciudad vacíos. No hay "Cerrar sesión" ni selector de tema en esas 6 pantallas.
- Impacto: fricción en el primer minuto; quien entró con la cuenta equivocada queda atrapado.
- Arreglo: guardar borrador y paso en `localStorage`; enlace "Cerrar sesión" en la cabecera.
- Esfuerzo: S.

**M6 · Sin rutas ni historial: recargar vuelve a Oportunidades y "atrás" saca de la app**
- Dónde: `App.tsx:30-35` (pantalla en estado de React), `Opportunities.tsx:55, 129-134` (persona a pantalla completa en móvil sin entrada de historial).
- Problema: no hay URL por pantalla ni por persona. En Android, el botón atrás con una persona abierta cierra la app en vez de volver a la lista. No se puede compartir ni guardar un enlace a "Mis contactos". El título del documento no cambia.
- Impacto: comportamiento inesperado en móvil, que es donde se va a usar WhatsApp y LinkedIn.
- Arreglo: `history.pushState` al abrir persona o cambiar de pantalla y escuchar `popstate`; `?screen=` ya se usa para el retorno de Google.
- Esfuerzo: M.

**M7 · La pantalla de búsqueda promete "entre 40 y 90 segundos" y no deja cancelar**
- Dónde: textos `searching.notice`, `onboarding.first.p1`; `SearchingPanel.tsx:160-175`; `run-agent.ts:82, 99, 225`.
- Problema: en producción el p50 es 50 s pero el p90 es 111 s y el máximo 126 s: una de cada diez supera lo prometido. El cronómetro se reinicia al recargar (usa el montaje, no `run.started_at`). Las etapas pueden retroceder porque dos pasadas concurrentes escriben `stage` y la ola 2 vuelve a "research". No hay cancelar. `RunBand` (`Opportunities.tsx:23-44`), que sí usaba la hora real, quedó sin uso.
- Impacto: ansiedad y sensación de cuelgue en el momento de mayor expectativa.
- Arreglo: "Suele tardar alrededor de un minuto; a veces hasta dos"; cronómetro desde `started_at`; etapa monótona (`max`); mensaje a los 90 s que explique que puede cerrar y volver.
- Esfuerzo: S.

**M8 · Una búsqueda sin recomendados cuesta lo mismo que una buena**
- Dónde: `access.ts:118`; `docs/PLAN-MVP-BETA.md` §6.1 (recomendación propia no implementada).
- Evidencia: 12 de 53 búsquedas con personas (23 %) terminaron con 0 recomendadas.
- Impacto: casi una de cada cuatro búsquedas del día se va en "Nadie con buena afinidad esta vez". Honesto, pero caro con 3 diarias, y peor en ciudades chicas.
- Arreglo: devolver la cuota cuando `selected = 0` (o contar media) y decirlo en la tarjeta de cero resultados.
- Esfuerzo: S.

**M9 · Pausa, presupuesto agotado y cuota se descubren recién al pulsar**
- Dónde: `access.ts:108-112`; `api/me/route.ts` (no expone `runs_enabled` ni estado del presupuesto); `Opportunities.tsx:172-176`; textos `quota.reset`, `quota.blocked.*` ("hora UTC").
- Problema: con el kill-switch activo o el presupuesto alcanzado, el botón sigue habilitado y el error aparece después del clic, sin fecha estimada. Los límites se reinician a medianoche UTC (21:00 en Argentina) y la UI solo dice "hora UTC".
- Impacto: el usuario no entiende por qué "mañana" llega a las 9 de la noche ni cuándo vuelve el servicio.
- Arreglo: incluir `runs_enabled` y `budget_blocked` en `/api/me`, mostrar una franja y deshabilitar el botón; expresar el reinicio en hora local.
- Esfuerzo: S.

**M10 · No hay canal de ayuda ni enlaces legales dentro de la app, ni en la Landing**
- Dónde: `App.tsx` (shell), `Settings.tsx`, `Landing.tsx` (sin ningún `href`); el plan (§4) prometía un botón "Contanos".
- Problema: después de iniciar sesión no hay forma de reportar un problema, escribir al dueño ni releer Términos o Privacidad. La Landing tampoco enlaza a `/privacy`, `/terms` ni `/bot`.
- Impacto: en una beta, el feedback es el objetivo; y un tercero que llega a la Landing no encuentra cómo pedir que borren sus datos.
- Arreglo: pie con Términos · Privacidad · Bot · Contacto en Landing y Ajustes; botón "Contanos" (mailto con versión y pantalla).
- Esfuerzo: S.

**M11 · Al dueño le faltan las métricas que su propio plan dice que va a mirar**
- Dónde: `AdminUsage.tsx`, `AdminControls.tsx`, `types/admin.ts`; `docs/PLAN-MVP-BETA.md` §4; `CLAUDE.md` (revisión de costos, punto 4).
- Problema: Admin muestra costo, tokens, errores y registros, pero no: embudo (invitado → cuenta → canje → onboarding → primera búsqueda en 48 h → aprobado → enviado → respuesta), % de recomendados con canal de confianza alta (la referencia del 91 % no se puede leer en ninguna pantalla), % de búsquedas con 0 recomendados por ciudad, motivos de "No era buena recomendación", lista de usuarios con email, plan y última actividad. Las invitaciones no muestran quién las canjeó ni se pueden revocar; el acceso y el tope por usuario no se editan desde la UI.
- Impacto: la revisión semanal obliga a consultas SQL a mano, y el criterio de "pausar" o "abrir más" no es medible.
- Arreglo: una pestaña "Beta" con esos contadores (son `count` sobre tablas existentes) y la tabla de usuarios e invitaciones.
- Esfuerzo: M.

**M12 · Los correos enviados por Gmail no generan seguimiento**
- Dónde: `src/app/api/opportunity/send/route.ts:71`; `ContactPanel.tsx:217`.
- Problema: el envío por Gmail pone `status: 'contacted'` y `sent_at`, pero no `contacted_at` ni `next_action_at`. El aviso dice "seguimiento el {fecha}" con una fecha calculada en el cliente que el servidor no guardó.
- Evidencia: la única fila enviada por Gmail en producción tiene `sent_at` y ningún `next_action_at`; las 4 marcadas a mano sí lo tienen.
- Impacto: hoy solo afecta al dueño (Gmail es solo suyo), pero es el canal estrella y promete algo que no ocurre. Tampoco muestra "Enviado hace N días" en Mis contactos.
- Arreglo: añadir `contacted_at`, `next_action` y `next_action_at` (+7 días) al `update` del envío.
- Esfuerzo: S.

**M13 · No se registra por qué canal se contactó realmente**
- Dónde: `api/event/route.ts:21` (descarta `channel` del payload); `ContactPanel.tsx:167`; `Contacts.tsx:101`.
- Problema: el usuario puede elegir LinkedIn aunque lo recomendado sea email; Mis contactos sigue mostrando el recomendado y el evento `exported` no guarda el canal.
- Impacto: historial incorrecto y métrica de canales inútil para decidir qué fuentes priorizar.
- Arreglo: guardar `channel` en el evento y un `contacted_channel` en la fila al marcar enviado.
- Esfuerzo: S.

**M14 · Mensajes de error que desorientan**
- Dónde: `import-cv/route.ts:53-55` (`CV_FAILED`, `CV_INVALID` sin clave `errors.*`: salen en inglés); `es/gate.ts` (`TOO_MANY_ATTEMPTS`: "espera unos minutos", pero el tope es 10 por día); `Login.tsx:15`; `invite/redeem/route.ts:24`.
- Problema: textos en inglés dentro de la UI en español, una espera que no es cierta, y si el `upsert` de acceso falla tras descontar el uso, el código queda gastado sin acceso y sin error.
- Arreglo: añadir las dos claves; corregir el texto a "inténtalo mañana"; comprobar el error del `upsert` y revertir el uso.
- Esfuerzo: S.

**M15 · Faltantes que un usuario espera en un MVP de networking**
- Dónde: `Settings.tsx`, `Contacts.tsx`, `Mission.tsx`.
- Problema: no hay cambio de email ni de contraseña desde Ajustes; no hay exportación de contactos a CSV (solo el JSON completo de la cuenta); no hay historial de búsquedas (C5); no hay fecha ni recordatorio propio por contacto; no se puede agregar a mano una persona ni un dato de contacto que el usuario ya conoce (`add_contact` responde "no habilitado"); no hay registro de la respuesta recibida más allá de un estado.
- Impacto: el usuario termina llevando una planilla aparte, que es lo que el producto quiere reemplazar.
- Arreglo: por orden de valor: CSV de contactos (S), cambiar contraseña (S), fecha de seguimiento editable (S), agregar contacto a mano (M).
- Esfuerzo: S a M por ítem.

**M16 · Costos: precios sin confirmar y costo por búsqueda por encima del objetivo**
- Dónde: `repme_pricing` (`confirmed=false`); `docs/PLAN-COSTOS.md`; `access.ts:55-80`.
- Evidencia: costo medio por búsqueda medido 0,176 USD (p50, 11 búsquedas con registro real) frente al objetivo de 0,13; máximo 0,30. 51 de 98 filas del registro son estimaciones del backfill.
- Impacto: el corte por presupuesto se calcula con tarifas no verificadas. Con 5 usuarios el riesgo es bajo (tope teórico: 5 × 15 × 0,30 ≈ 22 USD), pero el dueño no cuenta contra ninguna cuota.
- Arreglo: confirmar precios contra la factura y fijar el límite duro en OpenAI (tarea 8 del plan) antes de invitar.
- Esfuerzo: S.

**M17 · Perfil y misión: un solo "Guardar" para dos pestañas, sin aviso de cambios sin guardar**
- Dónde: `Mission.tsx:37-52, 85-88, 179`; `Mission.tsx:35, 76`.
- Problema: el botón cambia de nombre según la pestaña pero guarda todo; salir sin guardar pierde los cambios sin avisar. La "experiencia" importada del CV se guarda pero no se muestra ni se puede editar en ninguna parte.
- Impacto: el usuario cree que cambió su objetivo y la siguiente búsqueda usa el anterior; hay datos suyos que no puede ver.
- Arreglo: indicador "Cambios sin guardar" y confirmación al salir; mostrar la experiencia como lista editable.
- Esfuerzo: S.

**M18 · Canjear la invitación exige cuatro pasos antes de ver valor**
- Dónde: `InviteGate.tsx`; `App.tsx:153`; texto `account.invites.redeemHint`.
- Problema: crear cuenta, confirmar email, iniciar sesión, escribir el código a mano. No hay enlace de invitación (`/?invite=RM-XXXX-XXXX`) que lo precargue.
- Impacto: abandono antes del onboarding; el dueño tiene que explicar el proceso por WhatsApp.
- Arreglo: aceptar `?invite=` (guardarlo en `sessionStorage` y canjearlo al primer inicio de sesión) y que Admin copie el enlace completo.
- Esfuerzo: S.

**M19 · Legales todavía de borrador para datos de terceros**
- Dónde: `src/i18n/es/legal.ts`; `docs/PLAN-MVP-BETA.md` §3.5.
- Problema: los Términos no indican titular, jurisdicción ni edad mínima; la Política no menciona los registros de uso que no se purgan (`repme_usage_log`), ni que la foto de una persona se carga desde su sitio en el navegador del usuario, ni la base legal para tratar datos de terceros. La retención de 90 días depende de `CRON_SECRET` en Vercel (no verificable desde aquí).
- Impacto: aceptable con 5 conocidos, no para la ola 2.
- Arreglo: completar titular y contacto, y confirmar con `cron.job_run_details` o el log `RETENTION_PURGE` que el cron corrió (hoy no hay ninguna fila con ese código en `repme_logs` de nivel warn/error; revisar nivel info).
- Esfuerzo: S (textos) / L (revisión legal).

### BAJOS

**B1 · Faltan favicon, `robots.txt`, manifest y Open Graph** · `src/app/` (producción responde 404 en `/favicon.ico`, `/robots.txt`, `/manifest.webmanifest`). Pestaña sin ícono y vista previa pobre al compartir el enlace de invitación por WhatsApp. Arreglo: `app/icon.png`, `app/robots.ts`, `opengraph-image`. Esfuerzo S.

**B2 · README desactualizado** · `README.md`. Dice "no public signup", "only the owner can run searches", 4 tablas, relleno con personas anteriores y avatares "labeled as such"; el código ya no es así. Contradice la regla "mantener el README honesto". Esfuerzo S.

**B3 · El pie de la Landing dice "no fotos reales" y la app ya muestra fotos del sitio propio** · `es/auth.ts` (`auth.landing.footnote`), `ui.tsx` (`Avatar`). Actualizar el texto y etiquetar la foto ("foto de su sitio") dentro de la app. Esfuerzo S.

**B4 · Clases de color inexistentes y texto fijo en la firma** · `Mission.tsx:148-149`: `bg-paper` y `text-forest` no están en `globals.css`; la vista previa siempre dice "Saludos," aunque la interfaz esté en inglés. Usar `bg-surface2` y `text-primary`, y traducir el cierre. Esfuerzo S.

**B5 · Pestañas de Perfil y misión sin semántica completa; error duplicado** · `Mission.tsx:85-88` (`role="tab"` sin `tabpanel`, `aria-controls` ni flechas), `:91` y `:178` (el mismo error se pinta arriba y abajo). Esfuerzo S.

**B6 · Objetivos táctiles por debajo de 44 px y texto de 10-11 px** · `LangSwitch.tsx` (36 × 40), "Cerrar sesión" en `App.tsx:169, 180` (`min-h-9`), pestañas de `Mission` (`min-h-10`), "pronto" a 10 px con 50 % de opacidad (`App.tsx:163`), etiquetas de la barra inferior a 11 px. Esfuerzo S.

**B7 · Avance automático a los 8 s tras marcar enviado** · `ContactPanel.tsx:244-247`. La pantalla cambia de persona sola; quien usa lector de pantalla o estaba leyendo pierde el contexto (WCAG 2.2.1 y 3.2). Dejar el aviso y un botón "Siguiente persona", que ya existe. Esfuerzo S.

**B8 · "Contactaste a las {count} de hoy" cuenta la búsqueda, no el día** · `Opportunities.tsx:179`, `EmptyHome.tsx:130`. Puede decir "de hoy" sobre contactos de la semana pasada. Esfuerzo S.

**B9 · El mensaje "Tu cuenta fue eliminada" nunca se ve** · `Settings.tsx:128-129`: se cierra sesión antes de mostrarlo y el componente se desmonta; el usuario cae en la Landing sin confirmación. Pasar el aviso a la Landing. Esfuerzo S.

**B10 · Explicación incorrecta al promover** · `PersonPanel.tsx:290-293`, `opps.promote.hint`: "Quedó en reserva porque RepMe recomienda como máximo 2" se muestra también a quienes quedaron sin contacto o son conectores de comunidad. Usar el motivo real (`decisionReason`). Esfuerzo S.

**B11 · Código y API muertos** · `Opportunities.tsx:23-44` (`RunBand`), `api/reply`, acción `add_contact`, `analyzeReply`, `contacts/route.ts:16-18` (`Promise.resolve({ data: null })`), tipos de evento sin uso, capacidades `CAPS` fijas. Confunden al mantener. Esfuerzo S.

**B12 · El servidor permite editar, saltar o aprobar una fila ya contactada** · `opportunity/route.ts:168-198`: solo se comprueba `do_not_contact`; un `edit` sobre una fila `contacted` la devuelve a `candidate`. La UI lo impide, la API no. Añadir la comprobación `LOCKED`. Esfuerzo S.

**B13 · `theme-color` sigue al sistema, no al tema elegido** · `layout.tsx` (`viewport.themeColor` por `prefers-color-scheme`): con tema oscuro forzado en un sistema claro, la barra del navegador móvil queda verde. Esfuerzo S.

**B14 · Mis contactos fusiona homónimos y corta en 300** · `contacts/route.ts:15, 19-23`: una fila por nombre normalizado; dos personas con el mismo nombre se ven como una. Deduplicar por `identity_key` cuando exista. Esfuerzo S.

**B15 · El número de WhatsApp o teléfono va enmascarado incluso al confirmar** · `channelActions.ts:114-118`, `ContactPanel.tsx:411`: el diálogo dice "para +54 ••• ••34"; el usuario no puede cotejarlo con la fuente antes de abrir WhatsApp. Mostrarlo completo en el diálogo. Esfuerzo S.

**B16 · Sin enlace "saltar al contenido" ni título por pantalla** · `App.tsx`, `layout.tsx`. Con teclado hay que recorrer la barra lateral en cada pantalla. Esfuerzo S.

**B17 · La tarjeta de Gmail encabeza Ajustes para quien no puede usarla** · `Settings.tsx:49-89`: a un invitado le aparece primero "El envío con Gmail aún no está habilitado para tu cuenta". Moverla al final o plegarla para no dueños. Esfuerzo S.

**B18 · CSP con `'unsafe-inline'` y límite de peticiones por instancia** · `next.config.mjs`, `ratelimit.ts` (deuda ya anotada). Aceptable para 5 personas; no para la ola 2. Esfuerzo M.

---

## 3. Top 5 quick wins (alto impacto, esfuerzo S)

1. **Abrir de verdad la puerta** (C1 + C3): habilitar el alta o crear las 5 cuentas a mano, y ocultar "Continuar con Google". Sin esto no hay beta.
2. **Reembolsar la cuota en búsquedas fallidas** (C7): un `try/finally` en `src/app/api/run/route.ts`.
3. **No esconder la cola cuando la última búsqueda falló** (C6): el tablero usa la última búsqueda con personas; la frase "Se conservan tus resultados" deja de ser falsa.
4. **Iniciales en lugar de caras inventadas** (C10): quitar `oid` del `Avatar` para personas encontradas.
5. **Seguimiento también para envíos por Gmail y dirección visible en Mis contactos** (M12 + parte de C8): tres campos en un `update` y una línea en la ficha.

Mención: enlace de invitación con `?invite=` (M18) y pie con Contacto · Términos · Privacidad (M10).

---

## 4. Qué funciona bien

1. **Envío solo con clic, y blindado en el servidor**: el cuerpo y el destinatario se leen de la base, nunca del cliente; aprobación versionada con comparación atómica; candado de idempotencia por versión; diálogo con De, Para, Asunto y cuerpo antes de enviar; límite diario.
2. **Honestidad del motor**: catálogo de fuentes tomado de la herramienta y no del texto, puertas deterministas, el email debe aparecer literal en la investigación, canales con fuente y nivel de confianza, y estados de "cero recomendados" que explican por qué en vez de rellenar.
3. **Control de costos**: toda llamada pasa por `callAI` con registro por llamada, presupuesto mensual con corte, tope por usuario, kill-switch y panel de uso con exportación.
4. **Base de accesibilidad cuidada**: foco visible global, diálogo con trampa de foco y Escape, regiones `aria-live`, navegación J/K en la cola, menú con flechas, `prefers-reduced-motion` respetado en todas las animaciones, casi todos los controles con 44 px.
5. **Privacidad del usuario**: tablas solo de servidor con RLS, exportar y eliminar cuenta reales (con revocación en Google y borrado de fotos), token de Gmail cifrado, cabeceras de seguridad presentes en producción, página `/bot` con respeto a `robots.txt`, email de contacto visible en `/privacy`, `/terms` y `/bot`.
6. **i18n disciplinado**: paridad exacta de claves es/en verificada por tipos, códigos de error estables traducidos (solo faltan 2), idioma del mensaje según la ciudad del destinatario.

---

## 5. Lo que no pude verificar sin navegador

- Render real: contraste efectivo en claro y oscuro, desbordes en móvil, la barra de acción fija sobre el teclado virtual, la persona a pantalla completa y el bloqueo de scroll.
- Recorridos con teclado y lector de pantalla de punta a punta (orden de foco real, anuncios).
- Portapapeles, `mailto:`, apertura de pestañas y bloqueo de ventanas emergentes; el aviso "¿Lo enviaste?" al volver a la pestaña.
- Entrega real de correos de Supabase (confirmación y recuperación) y si hay SMTP propio configurado: la API pública no lo expone. C2 se apoya en `DEUDA-TECNICA.md` §2 y en la documentación de Supabase.
- Variables de Vercel (`CRON_SECRET`, `NEXT_PUBLIC_CONTACT_EMAIL` sí aparece renderizado) y que el cron de retención haya corrido; límite duro en OpenAI.
- Flujo real de Gmail (OAuth, envío, reconexión) e importación de CV (requiere OpenAI).
- C7 con datos: no existen búsquedas de usuarios no dueños; el hallazgo sale de leer el código.
- Rendimiento percibido (primer render, peso de la Landing animada) y calidad lingüística completa de `en`.
- Otras auditorías en `docs/audit/`: no las leí, por independencia.
