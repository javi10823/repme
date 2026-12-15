# Plan de Seguimientos (2026-12-14)

## Hecho (etapa 1)
Ver README («Follow-ups») y `docs/MOTOR-LOG.md` (2026-12-14, noche). Código: `src/lib/followups.ts` (puro), `src/lib/followups.server.ts` (Gmail, base, OpenAI), `src/app/api/followups/route.ts`, `src/components/repme/Followups.tsx`, migración `026_followups.sql`.

## A hacer a mano por el dueño
1. Aplicar `supabase/migrations/026_followups.sql` en Supabase (crea `repme_followups`, la columna `in_person_scheduling_url`, el cupo `followup_draft` y siembra el link de café del dueño si su fila es `plan='owner'` en `repme_access`; verificar en Misión → Enlaces).
2. Desplegar y **reconectar Gmail** en Ajustes aceptando el permiso de lectura (`gmail.readonly`).
3. Abrir Seguimientos con el hilo de Alejandro D.: debe aparecer «Falta responder» con el extracto; «Redactar respuesta con IA» (cuesta unos centavos) debe proponer reunión con el link de café; «Aprobar y enviar» responde en el mismo hilo.

## Etapa 2 (no hecho)
- Redactar el seguimiento del día 7 y el cierre del día 14 con IA (hoy solo se avisa y se puede cerrar).
- Insertar en el borrador los horarios concretos que propuso la persona cruzándolos con Google Calendar.
- Detección incremental con `history.list` en vez de `threads.get` por hilo (menos llamadas).
- Aviso por email/push cuando llega una respuesta (hoy: al abrir la pantalla o con el cron diario de las 04:00 UTC).
- Extender a más usuarios requiere verificación de Google para `gmail.readonly` (restringido) o pasar a otra vía (reenvío a una casilla de RepMe).


## Rediseño como bandeja (2026-12-14)
- **Etapa 1 (en producción):** secciones por urgencia (te respondieron, reunión por cerrar, rebotaron, seguimiento día 7, cerrar día 14, esperando plegado), filas con avatar, "Respondió hace X", Abrir en Gmail, "Ya respondí por fuera", "Reunión confirmada", revisión de Gmail al abrir solo si pasaron más de 10 min.
- **Etapa 2 (en producción):** "Ver conversación" (el hilo se lee de Gmail al momento, no se guarda), tipo sugerido con reglas fijas (gratis), número en el menú y tarjeta en Inicio, "Reconectar Gmail" vuelve a Seguimientos, y borrador automático (máx. 2 por revisión, con el tope diario de 20 y la guarda de gasto; nunca se envía solo).
- **Diferido de la etapa 2:** revisión más liviana de Gmail (formato mínimo y solo leer completo si cambió el último mensaje). Con el límite de 10 min ya no pesa; se retoma si hace falta.
- **Etapa 3 (en producción):** seguimiento del día 7 y cierre amable del día 14 con plantilla fija y corta (sin IA, 0 USD), editable, enviada en el mismo hilo solo con el clic del dueño; "Posponer 3 días" mueve la fecha de próxima acción (el mismo reloj de Inicio y Contactos); un solo envío por persona y tipo; no se envía si la persona ya respondió o rebotó. Diferido: reescritura opcional con IA del seguimiento.
- **Etapa 4 (en producción, requiere reconectar Google y activar la API de Calendar):** permiso `calendar.readonly`; al revisar, RepMe lee TODOS los calendarios visibles de la cuenta conectada (hasta 8; incluye los que otra cuenta compartió; sin feriados ni cumpleaños), busca eventos donde la persona contactada es invitada (no rechazó, no cancelado, posterior al envío) y, si hay exactamente una reunión distinta (un evento en dos calendarios cuenta una vez), la confirma. Con varias reuniones no confirma sola. No se piden ni guardan títulos. Migración opcional 027 (`meeting_at`). Una segunda cuenta de Google **no** se conecta: la app de Google es Internal y solo acepta cuentas del Workspace; para sumar otro calendario se comparte con la cuenta conectada. Diferido: cruzar horarios que propone la persona con los libres.
- **Pendiente:** etapa 4 (hecha arriba), (Calendar de solo lectura), etapa 5 (aviso por email y métricas).

- **Etapa 5 (en producción):** el cron diario (movido a las 11:00 UTC = 08:00 ART) revisa los hilos y, si hay respuestas con más de **28 h** sin contestar, manda UN email al dueño (desde su propio Gmail a su propia casilla, sin servicio de correo extra), como máximo uno por día y un aviso por respuesta; el mail solo lleva nombre e inicial. Seguimientos muestra "Tu tiempo mediano para contestar" (últimos 30 días, con aviso de pocos datos si n < 5). **Límite honesto:** con un solo cron por día, una respuesta puede tardar hasta ~48 h en avisarse; cada hora requiere el plan Pro de Vercel o un disparador externo. Diferido: tira de métricas completa en Inicio.

## WhatsApp rescatado de la respuesta (etapa 1, 2026-12-15)
Si la persona deja su número en la respuesta por email, la tarjeta ("Te respondieron" y "Reunión por cerrar") muestra el botón "Escribir por WhatsApp" con el número completo y el fragmento donde aparece, para verificarlo. Abre `wa.me` con un mensaje fijo según el contexto (acepta café, propone horarios, interesado a distancia, pide información, otro); no hay botón si rechazó o es respuesta automática. Nada sale solo: el dueño toca enviar en WhatsApp y confirma con "Sí, ya le escribí".
- Extractor puro `src/lib/wa-reply.ts` (0 USD, sin llamadas nuevas a Gmail, sin migración): solo mensajes de la persona; ignora los números del dueño, fechas, CUIT/CBU/DNI, montos y pedidos; AR sin 0 ni 15 (`549` + 10 dígitos); fijos marcados; si hay dudas no preselecciona; sin código de área no hay botón (se pide completo); sin país conocido solo se aceptan números con `+` o `00`.
- El extracto guardado (280 caracteres) se evalúa al listar; al abrir "Ver conversación" se recalcula con el texto completo del hilo (en memoria, nunca se guarda).
- Etapa 2 (hecha): al tocar el botón el número queda en `contact_channels` de la persona (`whatsapp`, confianza alta, `sendable:false`, "Lo dio en su respuesta por email"; no se duplica si ya estaba) y se registra el evento `whatsapp_opened` sin el número (migración 028, que extiende el check de `repme_events.kind`; sin ella el contacto igual se guarda).
