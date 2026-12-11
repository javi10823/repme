# Deuda técnica

Lista viva de cosas que sabemos que faltan. Cada ítem dice por qué importa y qué lo destraba.

## 1. Observabilidad y presupuesto en USD: pendientes (Tanda 3, migración 009)
Hecho: `repme_usage_log` (una fila por llamada a OpenAI, también las fallidas), `repme_pricing`, `repme_logs` saneados, presupuesto mensual en USD (`monthly_budget_usd`, 50 por defecto) con corte `BUDGET_EXCEEDED`, tope opcional por usuario (`repme_access.monthly_usd_cap`), alertas 50/80/100 % como filas `warn` en `repme_logs`, API admin bajo `/api/admin/*`. Falta:
- **Precios sin confirmar:** la fila inicial de `gpt-5.4-mini` (0.75 / 0.075 / 4.50 por 1M y 10.00 por 1k búsquedas) tiene `confirmed=false`. Confirmarlos contra la página oficial de precios y cargarlos con `POST /api/admin/pricing` (queda `confirmed=true`). Tampoco se cobran los tokens de contenido de búsqueda que OpenAI pudiera facturar aparte; verificar en la factura real.
- **Estimación histórica:** las búsquedas anteriores a 009 tienen una fila `pass_label='backfill'` con costo estimado solo por tokens (sin caché ni `web_search_call`). El resumen avisa `includes_estimates`.
- **Alertas por email:** hoy las alertas son filas en `repme_logs` (`BUDGET_ALERT`). Falta enviarlas por email al dueño (requiere SMTP propio, ítem 2).
- **Retención programada:** existe `public.purge_old_logs()` (info 30 días; warn/error/security/admin 90 días; `repme_usage_log` nunca), pero no está programada. Si pg_cron está activo: `select cron.schedule('repme_purge_logs', '15 3 * * *', 'select public.purge_old_logs()');`.
- **Tokens de pasadas fallidas en `repme_runs`:** si la evaluación falla, los tokens de la investigación de esa pasada no se suman a `repme_runs.input_tokens/output_tokens` (sí quedan en `repme_usage_log`, que es la fuente de verdad del costo).
- **Caché por instancia:** gasto, presupuesto y precios se cachean 60 s por instancia del servidor; con varias instancias el corte puede llegar unos segundos tarde.
- **UI del panel admin:** el contrato está en `src/types/admin.ts`.

## 2. Registro sin SMTP propio ni captcha
- La confirmación de email usa el SMTP por defecto de Supabase (límite bajo de correos por hora). Antes de abrir más allá de unas pocas invitaciones: SMTP propio (Resend/Postmark) y Cloudflare Turnstile en registro, login y recuperación.

## 3. Google Sign-In
- El código está, pero necesita un cliente OAuth de Google para *inicio de sesión* (scopes básicos), distinto del de Gmail, configurado como proveedor en Supabase. La pantalla de consentimiento del proyecto actual es Interna (solo devlabs.dev): usar otro proyecto de Google Cloud en modo Externo para el login.

## 4. Gmail para usuarios que no son el dueño
- Hoy solo el dueño conecta y envía. Abrirlo exige consentimiento Externo y verificación de Google del scope `gmail.send` (dominio propio, política de privacidad pública, video demo). Hasta entonces los demás solo copian el mensaje.

## 5. Dominio propio
- Necesario para la verificación de Google y para los correos de confirmación. Hoy: `repme-seven.vercel.app`.

## 6. Retención de datos de terceros
- La política promete eliminar las personas no aprobadas a los 90 días. Falta el trabajo programado (pg_cron) que lo haga, más la limpieza de `repme_oauth_states` vencidos y una lista global "no contactar".

## 7. Otros
- `inflateSync` en `import-cv` sin `maxOutputLength` (posible zip bomb).
- `normName` duplicado en 4 lugares.
- Búsquedas síncronas de hasta 300 s: con muchos usuarios a la vez conviene una cola.
- `md-specs/CLAUDE.md` desactualizado (deadline, maxDuration, llamadas por búsqueda).
- `README.md` aún dice en un punto que toda la UI está en inglés.
- Selector de idioma del mensaje generado separado del idioma de la interfaz.
