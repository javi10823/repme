# Deuda técnica

Lista viva de cosas que sabemos que faltan. Cada ítem dice por qué importa y qué lo destraba.

## 1. Observabilidad y presupuesto en USD: pendientes (Tanda 3, migración 009)
Hecho: `repme_usage_log` (una fila por llamada a OpenAI, también las fallidas), `repme_pricing`, `repme_logs` saneados, presupuesto mensual en USD (`monthly_budget_usd`, 50 por defecto) con corte `BUDGET_EXCEEDED`, tope opcional por usuario (`repme_access.monthly_usd_cap`), alertas 50/80/100 % como filas `warn` en `repme_logs`, API admin bajo `/api/admin/*`. Falta:
- **Precios sin confirmar:** la fila inicial de `gpt-5.4-mini` (0.75 / 0.075 / 4.50 por 1M y 10.00 por 1k búsquedas) tiene `confirmed=false`. Confirmarlos contra la página oficial de precios y cargarlos con `POST /api/admin/pricing` (queda `confirmed=true`). Tampoco se cobran los tokens de contenido de búsqueda que OpenAI pudiera facturar aparte; verificar en la factura real.
- **Estimación histórica:** las búsquedas anteriores a 009 tienen una fila `pass_label='backfill'` con costo estimado solo por tokens (sin caché ni `web_search_call`). El resumen avisa `includes_estimates`.
- **Alertas por email:** hoy las alertas son filas en `repme_logs` (`BUDGET_ALERT`). Falta enviarlas por email al dueño (requiere SMTP propio, ítem 2).
- **Tokens de pasadas fallidas en `repme_runs`:** si la evaluación falla, los tokens de la investigación de esa pasada no se suman a `repme_runs.input_tokens/output_tokens` (sí quedan en `repme_usage_log`, que es la fuente de verdad del costo).
- **Caché por instancia:** gasto, presupuesto y precios se cachean 60 s por instancia del servidor; con varias instancias el corte puede llegar unos segundos tarde.
- **UI del panel admin:** el contrato está en `src/types/admin.ts`.

## 2. Registro sin SMTP propio ni captcha
- **Decisión del dueño:** esto se hace AL FINAL, justo antes de abrir el ingreso a más usuarios (pasar de ~5 invitados a ~20). Mientras se invite de a pocos con aprobación manual, no hace falta. Requiere dominio propio (ítem 5).
- Guía lista: `docs/GUIA-RESEND-SMTP.md` (lista general en `docs/GUIA-SALIR-A-PROD.md`).
- La confirmación de email usa el SMTP por defecto de Supabase (límite bajo de correos por hora). Antes de abrir más allá de unas pocas invitaciones: SMTP propio (Resend/Postmark) y Cloudflare Turnstile en registro, login y recuperación.

- **Plantillas de correo de acceso:** están redactadas en `supabase/email-templates/` (invitación, recuperación, confirmación, cambio de email, enlace mágico), pero **viven en el panel de Supabase**: hay que pegarlas a mano (pasos en el README de esa carpeta). Mientras no haya SMTP propio, el remitente sigue siendo «Supabase Auth <noreply@mail.app.supabase.io>», solo llega a miembros del equipo de la organización de Supabase y el tope es de 2 correos por hora; las plantillas no pueden cambiar eso.

## 3. Google Sign-In
- El código está, pero necesita un cliente OAuth de Google para *inicio de sesión* (scopes básicos), distinto del de Gmail, configurado como proveedor en Supabase. La pantalla de consentimiento del proyecto actual es Interna (solo devlabs.dev): usar otro proyecto de Google Cloud en modo Externo para el login.

## 4. Gmail para usuarios que no son el dueño
- Hoy solo el dueño conecta y envía. Abrirlo exige consentimiento Externo y verificación de Google del scope `gmail.send` (dominio propio, política de privacidad pública, video demo). Hasta entonces los demás solo copian el mensaje.

## 5. Dominio propio
- Necesario para la verificación de Google y para los correos de confirmación. Hoy: `repme-seven.vercel.app`.

## 6. Retención de datos de terceros
- Hecho: cron diario de Vercel (`vercel.json`, 04:00 UTC) → `GET /api/cron/maintenance` (protegido con `CRON_SECRET`): borra candidatos nunca aprobados de más de 90 días (se conservan aprobados, pipeline, notas y "no contactar"), corre `purge_old_logs()` (info 30 días; warn/error/security/admin 90 días; `repme_usage_log` nunca) y cierra búsquedas colgadas devolviendo la cuota.
- Falta: limpieza de `repme_oauth_states` vencidos y una lista global "no contactar" (entre usuarios). Si `CRON_SECRET` no está configurado en Vercel, el endpoint queda cerrado y no se purga nada: verificarlo en cada entorno.

## 7. Otros
- Búsquedas síncronas de hasta 300 s: con muchos usuarios a la vez conviene una cola.
- `md-specs/CLAUDE.md` desactualizado (deadline, maxDuration, llamadas por búsqueda).
- Selector de idioma del mensaje generado separado del idioma de la interfaz.
- Falta mostrar en Admin los motivos agregados de "No era buena recomendación" (`repme_opportunities.feedback_reason`, eventos `bad_recommendation`) y usarlos para ajustar el scoring.

## 8. Seguridad y pruebas: pendientes (endurecimiento previo a invitar)
Hecho: descompresión acotada de PDFs en `import-cv` (`src/lib/pdf-links.ts`: 8 MB por stream, 200 streams, 32 MB en total; después de `guardCostly`), cabeceras de seguridad y CSP en `next.config.mjs`, límite de uso por usuario/IP y ruta (`src/lib/ratelimit.ts`, 429 `RATE_LIMITED` con `Retry-After`), `normName` unificado en `src/lib/norm.ts` (ya no borra nombres no latinos), `npm run check` (typecheck + todos los `scripts/test-*.ts`) y `npm run lint` (ESLint 9 + eslint-config-next). Falta:
- **CSP sin `'unsafe-inline'` en scripts:** requiere nonce por request vía middleware (todas las páginas pasan a dinámicas). Hoy la CSP no frena un XSS que logre inyectar un `<script>` inline; sí frena scripts y conexiones a otros orígenes, framing y `<object>`. Probar a mano login (email y Google), avatar, tema y búsqueda tras cada cambio de cabeceras (lista en el comentario de `next.config.mjs`).
- **Rate limit global:** el actual es en memoria por instancia (mejor esfuerzo). Para uno global: Upstash Redis / Vercel KV (`@upstash/ratelimit`), una función Postgres atómica, o reglas de Vercel Firewall sobre `/api`.
- **Lint estricto:** hoy 0 errores y ~50 avisos (`no-explicit-any`, deps de hooks, `prefer-const`). Limpiarlos y subir reglas a `error` de a una. Ignora `design-mockup/` y `md-specs/`. typescript-eslint todavía no declara soporte oficial de TypeScript 6.
- **Pruebas de rutas:** los tests cubren lógica pura (sin red, Supabase ni OpenAI). Faltan pruebas de integración de rutas (auth, RLS, cuotas) contra un Supabase local, y correr `npm run check` + `npm run lint` en CI (GitHub Actions) antes de cada deploy.
- **Clave de persona por nombre:** `normName` es una clave de deduplicación; dos personas homónimas se fusionan y en cirílico `й`/`и` coinciden (NFD quita la breve). Una identidad por URL/canal verificado sería más robusta.

## Fuentes con clave o cuenta (pendiente, decidido con el dueño el 2026-12-11)
Hecho sin claves: GitHub, Wikidata, GDELT (noticias) y OpenStreetMap (`src/lib/signals.ts`, evidencia fechada con URL, solo si coincide el nombre completo y un segundo dato).
Falta, y necesita que el dueño cree cuentas o claves (no se hace sin su permiso):
1. **Eventos** (Meetup, Eventbrite, Sessionize): sus APIs exigen clave/OAuth. Da el "por qué ahora" más fuerte.
2. **Google Places** (negocios locales para el modo leads): clave con facturación.
3. **Otro buscador web** (p. ej. uno especializado en personas) como complemento y plan B si OpenAI sube precios: verificar costo por búsqueda antes de elegir.
4. **Medios locales por RSS** de cada ciudad: lista curada por mercado.
Regla que se mantiene: nunca LinkedIn ni redes, ni comprar bases de contactos; respetar robots.txt y términos de cada sitio.
