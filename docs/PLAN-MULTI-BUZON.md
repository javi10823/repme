# Plan: varios buzones de envío (Gmail principal + buzón de outreach en otro dominio)

Estado: diseño (2026-12-12), sin implementar. Parte de la regla decidida con el dueño: **un buzón por dominio, cada uno con su propia rampa, y un techo diario total por persona** para que abrir un buzón nuevo no sirva para esquivar el tope. Se basa en el plan de Opus sobre límites de envío (docs/MOTOR-LOG.md, 2026-12-12) y en `src/lib/send-quota.ts` (`sendCeiling`, `effectiveLimit`).

## Por qué
- La reputación de envío se construye **por buzón/dominio**, no por persona. Un buzón aparte en un dominio propio aísla el riesgo de la cuenta principal (la que se usa para trabajar y postular).
- Hoy hay una sola cuenta por usuario (`repme_google_accounts.user_id` es clave primaria) y el tope se cuenta por usuario.

## Reglas de producto
1. Máximo **2 buzones** por usuario: `main` (el actual) y `outreach`.
2. **Un buzón por dominio**: se rechaza un segundo buzón del mismo dominio (y un segundo `@gmail.com`). Evita "partir" el volumen dentro de un mismo reservorio de reputación.
3. **Tope por buzón**: cada uno calcula su `sendCeiling` con SU historial (primer envío, envíos y rebotes de 30 días). Un buzón nuevo empieza en 5/día durante 14 días y luego usa la rampa normal (básico 10; el Admin puede subirlo hasta 25 por buzón). Valores propios, a medir.
4. **Techo total por persona**: la suma diaria de todos los buzones nunca pasa de `PERSON_MAX = 30` (criterio propio, a revisar con datos). Existe para que el segundo buzón sea protección y no una vía para volumen.
5. Un rebote o una caída de salud en un buzón **no** frena al otro, pero sí cuenta para el total.
6. Siempre uno por uno, aprobado por la persona, desde ese buzón. Sin envío en tanda ni rotación automática de buzones. El usuario elige con cuál enviar (por defecto, `outreach` si existe y tiene cupo; si no, `main`).

## Datos (migración 023)
- `repme_google_accounts`: pasar la PK a `id uuid`; `unique (user_id, email)`; columnas `role text check (role in ('main','outreach')) default 'main'`, `domain text`, `send_cap_admin int null` (se mueve acá desde el perfil; el del perfil queda como respaldo), `connected_at` ya existe. Relleno: la cuenta actual pasa a `main`.
- `repme_events`: columna `mailbox_id uuid null` (para `sent` y `bounced`); los eventos viejos sin valor cuentan para `main`.
- `repme_opportunities`: `sent_from_mailbox_id uuid null`, para atribuir el rebote al buzón correcto cuando el usuario aprieta "Rebotó".
- `repme_oauth_states`: guardar `role` y `login_hint`.

## Código
- `src/lib/google.ts`: `accessTokenFor(userId, mailboxId?)`; por defecto el elegido o `main`.
- `src/app/api/google/connect` y `callback`: parámetro `role`; `prompt=select_account` y `login_hint` para poder elegir otra cuenta; `upsert` por `(user_id, email)`; validar las reglas 1 y 2 y devolver errores claros (`MAILBOX_LIMIT`, `MAILBOX_DOMAIN_TAKEN`).
- `src/app/api/google/route.ts`: GET devuelve `accounts: [{id, email, role, needs_reconnect, domain_check}]` manteniendo `email`/`connected` del principal (compatibilidad); DELETE recibe `?id=`.
- `src/lib/send-quota(.server).ts`: `sendQuotaOf(db, userId, mailboxId)` con `sendHealthOf` filtrando por `mailbox_id`; `personTotalLeft` para el techo total; el límite efectivo es el menor entre el del buzón y lo que queda del total.
- `src/app/api/opportunity/send/route.ts`: recibe `mailbox_id` opcional, valida que sea del usuario, cuenta el cupo de ese buzón, guarda `mailbox_id` en el evento `sent` y en la oportunidad. La acción `bounced` en `opportunity/route.ts` copia el buzón de la oportunidad.
- `src/app/api/me`: `send` pasa a ser por buzón (`send.mailboxes[]` + `send.total`); `Home.tsx` muestra "Te quedan X/Y emails hoy" del buzón por defecto y el detalle por buzón en un tooltip.
- UI: `Settings.tsx` lista de buzones con "Conectar buzón de outreach" y desconexión por buzón; `ContactPanel.tsx` selector "Enviar desde" solo si hay 2 buzones.
- Comprobación gratuita del dominio al conectar (`dns.resolveTxt`): avisa si falta SPF, DKIM (selector común de Google) o DMARC. Es una advertencia, no bloquea; solo aplica a dominios que no sean `gmail.com`.
- i18n es/en de todo lo nuevo; `/privacy`: mencionar que puede haber dos buzones conectados.

## Pruebas
- `test-send-quota.ts`: rampa por buzón (nuevo = 5 los primeros 14 días), un rebote en un buzón no afecta al otro, techo total 30, eventos viejos sin `mailbox_id` cuentan para `main`, 24 h móviles por buzón.
- Pruebas puras de reglas de conexión: mismo dominio rechazado, segundo `@gmail.com` rechazado, tercer buzón rechazado, `role` inválido.
- Verificación en el navegador del selector y de la lista de buzones. El envío real con el segundo buzón lo prueba el dueño a mano (nunca enviar a terceros en pruebas).

## Dependencias y riesgos
- **Modo prueba de Google**: el segundo buzón debe figurar como usuario de prueba de la app OAuth (lo agrega el dueño en Google Cloud). Salir del modo prueba exige verificación de Google y queda para después.
- **Calentar un dominio nuevo** lleva 2–4 semanas con volumen bajo; si se salta, cae en spam. No se puede acelerar por código.
- SPF/DKIM/DMARC del dominio de outreach los configura el dueño en su DNS. Solo advertimos.
- Las respuestas y rebotes llegan al buzón que envió: la persona debe mirar los dos (y apretar "Rebotó" si corresponde). Seguimos sin leer el correo (`gmail.readonly` es permiso restringido y se descarta).
- Las cifras de límites de Gmail que se citan en este plan son de memoria, a confirmar en la documentación de Google.

## Orden de trabajo
1. Antes de empezar: ≥ 30 envíos reales del buzón principal, ZeroBounce midiendo (clave en `.env.local` o corrida desde producción) y el dueño con un dominio de outreach listo.
2. Migración 023 + atribución de buzón en envío y rebote (sin cambiar la UI: todo sigue yendo a `main`).
3. Tope por buzón y techo total con pruebas.
4. Conexión del segundo buzón y lista en Ajustes.
5. Selector "Enviar desde" y contador por buzón.
6. Registrar en `docs/MOTOR-LOG.md` y medir rebotes/respuestas por buzón durante 2–4 semanas antes de subir topes.
