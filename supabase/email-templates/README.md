# Plantillas de correo de acceso (Supabase Auth)

Los HTML de esta carpeta son la copia versionada de las plantillas. **Viven en el panel de Supabase**: editarlos aquí no cambia nada hasta pegarlos allí. Se generan con `npx tsx scripts/build-email-templates.ts` (un solo diseño compartido; el texto de cada correo está en ese script). Vista previa: `npx tsx scripts/preview-email-templates.ts` y abrir `.email-preview/index.html`. Prueba offline: `npx tsx scripts/test-email-templates.ts` (corre con `npm test`).

## Qué pegar en cada plantilla

Panel → proyecto → **Authentication → Email Templates** (en algunos paneles: Configuration → Emails).

| Pestaña del panel | Asunto (Subject) | Archivo |
|---|---|---|
| Invite user | Te invitaron a RepMe: crea tu contraseña | `invite.html` |
| Reset password | Restablece tu contraseña de RepMe | `recovery.html` |
| Confirm sign up | Confirma tu email para entrar a RepMe | `confirmation.html` |
| Change email address | Confirma tu nuevo email en RepMe | `email-change.html` |
| Magic link | Tu enlace para entrar a RepMe | `magic-link.html` |

Pasos por pestaña: 1) pegar el asunto en *Subject*; 2) borrar el contenido de *Message body* y pegar el HTML completo del archivo; 3) *Save*. Después, probar: en RepMe usar «¿Olvidaste tu contraseña?» con un email del equipo y revisar el correo (el remitente seguirá siendo Supabase hasta tener SMTP propio).

No hace falta tocar «Reauthentication» ni las notificaciones de seguridad (RepMe no las usa).

## Qué se puede y qué no (docs oficiales de Supabase)

- **Variables** usadas: `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .NewEmail }}` (solo cambio de email). Existen además `.Token`, `.TokenHash`, `.SiteURL`, `.RedirectTo`, `.Data`. [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates).
- **Idioma:** plantilla y asunto son **por proyecto**, no por usuario; no hay i18n nativo. Por eso cada correo va en español con una línea corta en inglés abajo.
- **Remitente:** el correo por defecto sale del SMTP de Supabase («Supabase Auth <noreply@mail.app.supabase.io>»). Nombre y dirección de remitente solo se eligen al configurar **SMTP propio** (Authentication → SMTP Settings). El servicio por defecto es «best effort», sin SLA, **solo entrega a miembros del equipo de la organización de Supabase** (a otros falla con «Email address not authorized») y tiene un tope de 2 correos por hora igual en todos los planes. [Send emails with custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp). Con SMTP propio configurado desde el panel el tope pasa a 30 por hora (ajustable en Authentication → Rate Limits).
- **Escáneres de enlaces:** algunos antivirus de correo abren el enlace y lo gastan («Token has expired or is invalid»). Si pasa con algún invitado, la salida documentada es un enlace a una página de RepMe que pida un clic para confirmar. Hoy no se ha visto; no se implementó.

## SMTP propio: opciones (no se creó nada ni se tocó DNS)

Necesita un dominio con SPF, DKIM y DMARC. Remitente sugerido: `RepMe <acceso@devlabs.dev>` (o un dominio propio de RepMe, deuda ítem 5).

| Opción | Costo | Notas |
|---|---|---|
| **Resend** (recomendada) | Gratis hasta 3.000 correos/mes y 100/día | Alta en minutos, panel simple, SMTP `smtp.resend.com`, usuario `resend`, contraseña = API key. Verificar el dominio con 3 registros DNS. |
| Amazon SES | ~0,10 USD por 1.000 correos | Más barato a escala, pero más pasos (salir del sandbox, IAM, región). |
| Gmail/Workspace de devlabs.dev | Sin costo extra | No recomendado: límites bajos de envío y el remitente queda atado a una persona. |

Pasos con Resend: crear cuenta → Domains → agregar `devlabs.dev` → cargar en Netlify DNS los registros que indique (SPF, DKIM; DMARC si no existe) → esperar «Verified» → crear API key → en Supabase, Authentication → SMTP Settings: activar, remitente, nombre «RepMe», host, puerto 465, usuario, contraseña → Save. Verificar los precios vigentes en cada proveedor antes de decidir.
