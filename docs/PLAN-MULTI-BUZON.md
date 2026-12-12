# Plan: dos buzones de envío, uno por grupo de modos (Networking y búsqueda laboral / Lead generation)

Estado: diseño (2026-12-12), sin implementar. Decisión del dueño (versión final): **cada usuario asigna cada buzón a un modo**: un buzón para Networking y búsqueda laboral, otro para Lead generation. Cada buzón tiene su propia rampa y hay un techo diario total por persona, para que un buzón extra no sirva para esquivar el tope. Reemplaza la idea anterior de buzón principal/outreach con selector por mensaje. Se basa en el plan de Opus sobre límites de envío (docs/MOTOR-LOG.md, 2026-12-12) y en `src/lib/send-quota.ts` (`sendCeiling`, `effectiveLimit`).

## Por qué
- La reputación de envío se construye **por buzón/dominio**, no por persona. Un buzón aparte en un dominio propio aísla el riesgo de la cuenta principal (la que se usa para trabajar y postular).
- Hoy hay una sola cuenta por usuario (`repme_google_accounts.user_id` es clave primaria) y el tope se cuenta por usuario.

## Reglas de producto
1. Máximo **2 buzones** por usuario. Cada buzón se asigna a un **grupo de modos**: `networking` (Networking y búsqueda laboral, comparten buzón) o `leads` (Lead generation). Un buzón por grupo.
2. **No hay selector por mensaje**: el modo del mensaje decide el buzón. Con un solo buzón conectado, sirve a todos los modos (como hoy). Con dos, cada modo usa el suyo.
3. **Tope por buzón**: cada uno calcula su `sendCeiling` con SU historial. Un buzón nuevo empieza en 5/día durante 14 días y luego usa la rampa normal (básico 10; el Admin puede subirlo hasta 25 por buzón). Valores propios, a medir.
4. **Techo total por persona**: la suma diaria de todos los buzones nunca pasa de `PERSON_MAX = 30` (criterio propio, a revisar con datos), para que el segundo buzón sea aislamiento de riesgo y no una vía para más volumen.
5. Un rebote o una caída de salud en un buzón **no** frena al otro, pero sí cuenta para el total. Es la razón de separar: el lead generation rebota y recibe más quejas que el networking; así no contamina el buzón con el que contactás personas y postulás.
6. Siempre uno por uno, aprobado por la persona. Sin envío en tanda ni rotación automática.
7. Se puede usar el mismo dominio o dos `@gmail.com` distintos (cada buzón tiene su reputación). Para Lead generation se recomienda un dominio propio y no tu Gmail personal.
8. Ver `docs/PLAN-LEADS.md`: Lead generation **no envía desde el buzón de Networking**; sin buzón propio del modo solo redacta, y su buzón empieza más conservador (3/día 14 días, luego 5, máx. 10).
9. **Lead generation todavía no existe** y CLAUDE.md prohíbe el V2: asignar buzón a ese grupo queda deshabilitado hasta que el dueño levante la prohibición. Mientras tanto se construye la asignación por grupo y solo `networking` está activo.

## Datos (migración 023)
- `repme_google_accounts`: pasar la PK a `id uuid`; `unique (user_id, email)`; columnas `mode_group text check (mode_group in ('networking','leads')) default 'networking'`; `unique (user_id, mode_group)`, `domain text`, `send_cap_admin int null` (se mueve acá desde el perfil; el del perfil queda como respaldo), `connected_at` ya existe. Relleno: la cuenta actual pasa a `networking`.
- `repme_events`: columna `mailbox_id uuid null` (para `sent` y `bounced`); los eventos viejos sin valor cuentan para el buzón `networking`.
- `repme_opportunities`: `sent_from_mailbox_id uuid null`, para atribuir el rebote al buzón correcto cuando el usuario aprieta "Rebotó".
- `repme_oauth_states`: guardar `mode_group` y `login_hint`.

## Código
- `src/lib/google.ts`: `accessTokenFor(userId, modeGroup)`: el buzón asignado a ese grupo; si hay uno solo, ese.
- `src/app/api/google/connect` y `callback`: parámetro `mode_group`; `prompt=select_account` y `login_hint` para poder elegir otra cuenta; `upsert` por `(user_id, email)`; validar las reglas 1 y 2 y devolver errores claros (`MAILBOX_LIMIT`, `MAILBOX_DOMAIN_TAKEN`).
- `src/app/api/google/route.ts`: GET devuelve `accounts: [{id, email, mode_group, needs_reconnect, domain_check}]` manteniendo `email`/`connected` del principal (compatibilidad); DELETE recibe `?id=`.
- `src/lib/send-quota(.server).ts`: `sendQuotaOf(db, userId, mailboxId)` con `sendHealthOf` filtrando por `mailbox_id`; `personTotalLeft` para el techo total; el límite efectivo es el menor entre el del buzón y lo que queda del total.
- `src/app/api/opportunity/send/route.ts`: resuelve el buzón por el modo de la oportunidad, cuenta el cupo de ese buzón, guarda `mailbox_id` en el evento `sent` y en la oportunidad. La acción `bounced` en `opportunity/route.ts` copia el buzón de la oportunidad.
- `src/app/api/me`: `send` pasa a ser por buzón (`send.mailboxes[]` + `send.total`); `Home.tsx` muestra "Te quedan X/Y emails hoy" del buzón del modo activo.
- UI: `Settings.tsx` lista de buzones: cada uno muestra su cuenta y un selector "Usar para: Networking y búsqueda laboral / Lead generation (próximamente)", con conectar y desconectar por buzón; `ContactPanel.tsx` solo muestra "Se envía desde …" (sin selector).
- Comprobación gratuita del dominio al conectar (`dns.resolveTxt`): avisa si falta SPF, DKIM (selector común de Google) o DMARC. Es una advertencia, no bloquea; solo aplica a dominios que no sean `gmail.com`.
- i18n es/en de todo lo nuevo; `/privacy`: mencionar que puede haber dos buzones conectados.

## Pruebas
- `test-send-quota.ts`: rampa por buzón (nuevo = 5 los primeros 14 días), un rebote en un buzón no afecta al otro, techo total 30, eventos viejos sin `mailbox_id` cuentan para el buzón `networking`, 24 h móviles por buzón.
- Pruebas puras de reglas de conexión: tercer buzón rechazado, dos buzones del mismo grupo rechazados, `mode_group` inválido, el grupo `leads` deshabilitado mientras el modo no exista, un solo buzón sirve a todos los modos.
- Verificación en el navegador del selector y de la lista de buzones. El envío real con el segundo buzón lo prueba el dueño a mano (nunca enviar a terceros en pruebas).

## Dependencias y riesgos
- **Modo prueba de Google**: el segundo buzón debe figurar como usuario de prueba de la app OAuth (lo agrega el dueño en Google Cloud). Salir del modo prueba exige verificación de Google y queda para después.
- **Calentar un dominio nuevo** lleva 2–4 semanas con volumen bajo; si se salta, cae en spam. No se puede acelerar por código.
- SPF/DKIM/DMARC del dominio del buzón de Lead generation los configura el dueño en su DNS. Solo advertimos.
- Las respuestas y rebotes llegan al buzón que envió: la persona debe mirar los dos (y apretar "Rebotó" si corresponde). Seguimos sin leer el correo (`gmail.readonly` es permiso restringido y se descarta).
- Las cifras de límites de Gmail que se citan en este plan son de memoria, a confirmar en la documentación de Google.

## Orden de trabajo
1. Antes de empezar: ≥ 30 envíos reales del buzón principal, ZeroBounce midiendo (clave en `.env.local` o corrida desde producción) y el dueño con un dominio de outreach listo.
2. Migración 023 + atribución de buzón en envío y rebote (sin cambiar la UI: todo sigue yendo a `main`).
3. Tope por buzón y techo total con pruebas.
4. Conexión del segundo buzón y lista en Ajustes.
5. Selector "Usar para" por buzón y contador del modo activo.
6. Registrar en `docs/MOTOR-LOG.md` y medir rebotes/respuestas por buzón durante 2–4 semanas antes de subir topes.
