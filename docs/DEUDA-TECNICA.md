# Deuda técnica

Lista viva de cosas que sabemos que faltan. Cada ítem dice por qué importa y qué lo destraba.

## 1. Medir el costo real por búsqueda (plan de Opus pendiente)
- **Qué falta:** hoy se guardan `input_tokens` y `output_tokens` por búsqueda (`repme_runs`), pero no la cantidad de `web_search_call` ni el costo en USD. No sabemos cuánto cuesta una búsqueda.
- **Por qué importa:** el presupuesto mensual (decidido: 50 USD para la beta) no se puede hacer cumplir sin esa medida. Mientras tanto hay un tope global de búsquedas por mes (`GLOBAL_MONTHLY_RUN_CAP`, 300 por defecto) que es un valor provisorio, no calculado.
- **Qué lo destraba:** encargar a Opus un plan de instrumentación y presupuesto: guardar `web_calls` por búsqueda, estimar USD con la tarifa vigente, tablero de costo diario/mensual, alertas al 50/80/100 %, y reemplazar el tope por búsquedas por un tope en USD (`MONTHLY_BUDGET_USD`) con corte automático (`BUDGET_EXCEEDED`).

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
