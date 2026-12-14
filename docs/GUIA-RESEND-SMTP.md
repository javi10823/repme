# Guía: SMTP propio con Resend y devlabs.dev (para hacer más adelante)

Objetivo: que los correos de acceso (invitación, recuperación, confirmación, cambio de email, enlace mágico) salgan como **RepMe <acceso@devlabs.dev>**, lleguen a cualquier persona (no solo al equipo de Supabase) y tengan un tope razonable. Estado: **pendiente, no ejecutado**. Costos y planes de Resend: confirmar en su sitio antes de empezar (a diciembre 2026, de memoria: gratis hasta 3.000 correos/mes y 100/día).

Antes: pegar las plantillas de `supabase/email-templates/` (ver su README). Es independiente y se puede hacer primero.

## 1. Crear la cuenta y el dominio en Resend
1. Crear cuenta en resend.com con un email del dueño.
2. Domains → Add Domain → `devlabs.dev`. Región: la más cercana a los usuarios (us-east-1 sirve). Conviene un subdominio de envío (`send.devlabs.dev`) para no mezclar con el correo de Gmail del dominio; si Resend lo ofrece, elegirlo.
3. Resend muestra los registros DNS a crear (SPF, DKIM y, según el caso, MX de retorno). Copiarlos tal cual.

## 2. Cargar los registros en Netlify DNS
Netlify → Domains → `devlabs.dev` → DNS settings → Add new record, uno por cada registro de Resend (tipo, nombre y valor exactos).
- **No tocar ni reemplazar** los registros existentes de Gmail/Workspace (MX, SPF `v=spf1 include:_spf.google.com ...`). Si Resend pide un SPF en la raíz y ya existe uno, **no crear un segundo**: un dominio solo puede tener un registro SPF; hay que combinarlos (`include:` de ambos). Con un subdominio de envío esto no ocurre.
- Netlify a veces agrega el dominio al nombre: si el panel ya muestra `devlabs.dev` al final, escribir solo la parte de la izquierda (`resend._domainkey`, `send`).
- DMARC (recomendado): registro TXT `_dmarc` con `v=DMARC1; p=none; rua=mailto:<email del dueño>`. Empezar en `p=none` y endurecer luego. Si ya existe, no duplicar.

## 3. Verificar
En Resend → Domains → Verify DNS Records. Tarda de minutos a unas horas. Debe quedar «Verified». Si falla: revisar que el nombre no esté duplicado y esperar la propagación.

## 4. Crear la clave
Resend → API Keys → Create API Key, permiso «Sending access», limitada al dominio `devlabs.dev`. Copiarla una sola vez. **No pegarla en el chat, en el repo ni en `.env.local`**: va solo en el panel de Supabase.

## 5. Configurar Supabase
Panel → Authentication → Emails → SMTP Settings (o `/dashboard/project/_/auth/smtp`) → activar «Enable custom SMTP»:
- Sender email: `acceso@devlabs.dev` (o `no-reply@send.devlabs.dev` si se usó subdominio)
- Sender name: `RepMe`
- Host: `smtp.resend.com`
- Port: `465`
- Username: `resend`
- Password: la API key
Guardar. Luego Authentication → Rate Limits: confirmar el tope de correos por hora (con SMTP desde el panel pasa a 30; subirlo si se invita a más gente de golpe).

## 6. Probar
1. «¿Olvidaste tu contraseña?» con un email externo al equipo de Supabase (por ejemplo uno personal del dueño): debe llegar de «RepMe», con la plantilla nueva y sin ir a spam.
2. Revisar el origen del mensaje (Gmail → Mostrar original): SPF, DKIM y DMARC en PASS.
3. Probar una invitación real con código de invitación (`/api/invite/claim` por email) con un destinatario de confianza.
4. En Resend → Emails se ve el estado de entrega de cada envío.

## 7. Después
- Desactivar el seguimiento de aperturas y de clics (tracking) en Resend para el dominio: reescribe los enlaces y rompe los de Supabase.
- Actualizar `docs/DEUDA-TECNICA.md` (ítem 2) y el README: quitar la nota de «remitente Supabase».
- Esto también habilita las alertas de presupuesto por email desde un remitente propio, si algún día se quiere.
- Plan B: tener un segundo proveedor (Amazon SES, ~0,10 USD por 1.000 correos) anotado por si Resend falla; Supabase recomienda un SMTP de respaldo.
- Fuentes: [Supabase, SMTP propio](https://supabase.com/docs/guides/auth/auth-smtp), [plantillas](https://supabase.com/docs/guides/auth/auth-email-templates).
