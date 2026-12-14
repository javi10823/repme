# Guía para salir a producción / abrir a más usuarios (para ver luego)

Lista viva de lo que falta antes de pasar de ~5 invitados a ~20 o más. Detalle de cada ítem en `docs/DEUDA-TECNICA.md`. Marcar al completar.

> Decisión del dueño (2026-12-14): el SMTP propio y las plantillas de correo se hacen al salir a producción, no ahora. Mientras tanto no se invita a gente de afuera (el correo por defecto de Supabase solo entrega al equipo).

- [ ] **SMTP propio (Resend + devlabs.dev):** sin esto, los correos de acceso salen de «Supabase Auth», solo llegan a miembros del equipo de Supabase y el tope es de 2 por hora. Guía paso a paso: `docs/GUIA-RESEND-SMTP.md`. **Recomendado antes de la próxima tanda de invitados.**
- [ ] **Plantillas de correo pegadas en el panel:** `supabase/email-templates/README.md` (no dependen del SMTP; se pueden pegar ya).
- [ ] **Captcha (Cloudflare Turnstile)** en registro, login y recuperación.
- [ ] **Revisión de costos** (`docs/PLAN-COSTOS.md`) antes de invitar y de subir cuotas o el tope.
- [ ] **Google Sign-In** con cliente OAuth propio de login (ítem 3 de la deuda técnica).
- [ ] **Dominio propio** para RepMe (ítem 5 de la deuda técnica).
- [ ] **Gmail para usuarios que no son el dueño:** consentimiento externo y verificación de Google (ítem 4).
- [ ] **CI** con `npm run check` y `npm run lint` antes de cada deploy.
