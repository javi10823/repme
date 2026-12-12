# Plan: modo Lead generation (Negocios)

Estado: plan con las decisiones del dueño cerradas (2026-12-12); E1 ya desplegada (sin cambio de comportamiento); el resto NO se construye hasta que el dueño apruebe el plan completo. El dueño levantó la prohibición del V2 el 2026-12-12 (CLAUDE.md). Plan elaborado por Opus en solo lectura sobre el código y los docs; todo lo legal, los límites de Gmail, el precio de ZeroBounce y las condiciones de uso de fuentes externas están **sin verificar** y se marcan "a confirmar". Complementa `docs/PLAN-MULTI-BUZON.md` y las etapas del esbozo en `docs/PLAN-MARCA-TEMA-MODOS.md`.

## 1. Producto
- **Lead**: una empresa que encaja con el cliente ideal del usuario y tiene una señal pública fechada de que necesita lo que vende. El contacto es una persona con nombre y cargo que decide, publicado en el sitio de la empresa. Una empresa que solo tiene info@ no cuenta como lead en la primera versión. **Canales de contacto permitidos (decisión del dueño): email, WhatsApp y LinkedIn**, en el orden de CLAUDE.md: email, luego WhatsApp, luego LinkedIn.
- **Resultado**: una reunión de descubrimiento de 20–30 minutos agendada con su enlace. No es una venta ni un café entre colegas.
- **Datos nuevos** en `repme_profiles.mode_prefs.business` (jsonb): oferta y problema que resuelve; cliente ideal (industrias, tamaño, cargos, países/ciudades); casos de éxito con URL; empresas y dominios a excluir (clientes actuales, competidores); `scheduling_url` propio del modo; remitente legal (nombre, empresa, dirección postal).
- **Nombres**: «Negocios» en español, «Lead generation» en inglés; `business` en la base de datos y `leads` como grupo de buzón.

## 2. Motor (`src/lib/modes/business.ts`)
- **Rúbrica**: ajuste al cliente ideal 30, necesidad documentada 25, evidencia 20, oportunidad en el tiempo 15, acceso a quien decide 10.
- **Puertas**: la sede de la empresa en la zona sí vale (al revés que en Networking); ajuste al cliente ideal comprobado en código contra la evidencia citada; al menos una señal de necesidad con URL y fecha de 180 días o menos; cargo que decide (lista fija de títulos); dominio no excluido; no contactar a dos personas de la misma empresa en 90 días.
- **Señales gratuitas y deterministas**: avisos de empleo en la página de empleos de la propia empresa (Greenhouse/Lever publican JSON; condiciones de uso a confirmar); tecnología usada, detectada por huellas en el HTML de la portada con `safe-fetch`; GDELT, Wikidata y OSM (ya están en `signals.ts`, que tiene el tipo `business_signal`).
- **OpenAI**: una pasada ancha de investigación y una evaluación; no se suman llamadas.
- **Se reutiliza**: `identityOk`, `source_ids`, `validatePoints`, chequeo de servidor de correo, ZeroBounce, exclusión de personas ya vistas, lista de no contactar.
- **No se hace**: usar LinkedIn, X o Instagram como fuente de descubrimiento ni raspar sus páginas (sigue vigente el principio de CLAUDE.md); comprar bases; adivinar emails por patrón. Nunca inventar datos ni bajar la calidad de la verificación.
- **LinkedIn y WhatsApp como canales (decisión del dueño)**: solo se ofrecen si el dato aparece en una fuente pública citada por el motor (como hoy en Networking); RepMe no envía ni automatiza nada por esas vías: redacta un mensaje corto y el usuario lo manda a mano desde su propia cuenta (enlace `wa.me` / perfil). No cuentan para el tope de email ni pasan por ZeroBounce; se registran como contactados y alimentan la supresión (si la persona dice que no, queda como no contactar). Riesgos a vigilar (sin verificar, a confirmar): WhatsApp y LinkedIn pueden limitar o bloquear cuentas que envían mensajes comerciales no solicitados, y las reglas de WhatsApp para mensajes comerciales piden consentimiento previo; por eso el orden de preferencia sigue siendo email primero, y los mensajes por estas vías son más cortos, sin enlaces de seguimiento y con una salida clara («si no te interesa, decímelo y no te escribo más»).
- **Presupuesto por búsqueda**: hasta 0,15 USD de OpenAI más hasta 0,05 USD de verificación de emails (Networking cuesta hoy ~0,155 USD).

## 3. Mensaje
- Asunto concreto, sin "re:" falso ni nada engañoso. Cuerpo de 60–90 palabras: la señal de la empresa con su fuente citada; la oferta en una frase y una prueba (caso con resultado); un pedido chico (20 minutos, con el enlace para agendar).
- **Lo agrega el servidor, no el modelo**: pie con el remitente, la dirección postal y "Si no querés recibir más mensajes, respondé BAJA o usá este enlace"; encabezado `List-Unsubscribe`.
- Sin seguimientos automáticos; como máximo uno, a mano.
- **Legal (todo a confirmar con un abogado o la fuente oficial; nada de esto está verificado en el repo)**: CAN-SPAM (EE. UU.) permitiría el email comercial no solicitado si no engaña en encabezados ni asunto, se identifica como publicidad, incluye una dirección postal válida y ofrece una baja que se cumple; GDPR/ePrivacy (UE/RU) pide base legal (interés legítimo) e informar el origen de los datos, y algunos países exigen consentimiento previo incluso entre empresas; la Ley 25.326 (Argentina) tiene reglas para datos usados con fines publicitarios y un derecho de retiro o bloqueo (no se citan artículos).
- **Primera versión**: solo destinatarios de Argentina y EE. UU. (decisión del dueño). Se bloquea UE/RU por dominio de país y país de la empresa.
- **Revisión legal: el dueño decidió NO hacerla ahora y retomarla más adelante.** Queda registrado como riesgo asumido: las etapas E1–E5 no envían nada; antes de E6 (primer envío real) se vuelve a poner este punto sobre la mesa. Mientras tanto se mantienen los resguardos técnicos (pie con remitente y dirección, baja, supresión, solo AR/EE. UU.).

## 4. Reputación y envío
- Se monta sobre `PLAN-MULTI-BUZON` con el grupo `leads` (mapear el modo `business` al grupo `leads` del buzón en `modeGroupOf`).
- **Cambio a la regla 2 de ese plan**: Lead generation **no** envía desde el buzón de Networking. Si no hay buzón propio del modo, solo redacta.
- **Topes del buzón de Lead generation**: 3 por día los primeros 14 días, después 5, con máximo 10 (Networking: 10, hasta 25). El techo total por persona de 30 no cambia. Valores propios, a medir.
- **Frenos**: un rebote congela el buzón 7 días; 3 % o más de rebotes, o cualquier queja, lo pausa hasta que el dueño lo revise.
- **Solo se envía a emails que ZeroBounce marca `valid`** (`email_verify` en `on` para este modo, con tope propio de 3 USD por mes). Un `catch-all` no se envía.
- **Supresión**: tabla `repme_suppressions` (hash del email, dominio, motivo, `user_id` vacío = global). Una baja o una queja en este modo suprime esa dirección para todos los usuarios. Página `/baja/[token]` y eventos `unsubscribed` y `complaint`.

## 5. Arquitectura y archivos
- `src/lib/modes/{index,networking,business}.ts`: por modo, los prompts, pesos, puertas, `rank` y canales permitidos. `networking.ts` solo envuelve lo que existe hoy en `prompts.ts` y `opportunity-score.ts`.
- **Quitar lo forzado a networking**, detrás de un permiso `businessEnabled(user)` (solo el dueño al principio): `run/route.ts:40`, `profile/route.ts:28` (`z.literal`), `dashboard/route.ts:16`, filas de `run-agent.ts:448`, `App.tsx:69,107,118`, `Mission.tsx:64`, `Onboarding.tsx:51`, `CAPS.business`. (Números de línea del momento del plan: verificar.)
- **Migraciones** (la 023 queda para buzones): 024 `mode_prefs` y `repme_usage.mode`; 025 supresión, tokens y nuevos tipos de evento.
- **Métricas separadas por modo**: filtrar `mode='networking'` explícitamente en `admin-usage.ts`, estadísticas de Home, `outcomes-report.ts` y la línea de base de calidad.
- **Prueba de referencia** `scripts/test-mode-networking-golden.ts`: hashes de `researchPrompt`/`evalPromptFor`/`messageStylePrompt` y salida de `decide()` sobre `scripts/fixtures/ai-responses.ts`, tomados antes de tocar nada.
- **UI**: selector de modo en el encabezado (escritorio y celular), onboarding y misión por modo, textos es/en.
- **Bandejas separadas por modo (decisión del dueño en conversación, 2026-12-12)**: cada modo tiene su propia bandeja. El selector del encabezado cambia todo el espacio de trabajo (Inicio, Oportunidades, Mis contactos, contador de envíos) al modo elegido; cada fila ya guarda su `mode` (`repme_opportunities.mode`). Las personas de Networking y los leads no se mezclan en la misma lista por defecto, porque tienen otras métricas, otro buzón y topes, otro estilo de mensaje y otras obligaciones legales. En las pantallas donde convivan (por ejemplo «Mis contactos» con la opción «Todos los modos») cada persona lleva una etiqueta de modo («Networking» / «Lead»), igual que hoy la etiqueta de ciudad. Se implementa en E2.

## 6. Etapas (cada una desplegable)
1. **E0**: este plan aprobado por el dueño.
2. **E1**: prueba de referencia, registro de modos y migración 024, sin cambios de comportamiento. Salida: referencia idéntica, `npm run check` en verde y una corrida con fixtures igual fila por fila.
3. **E2**: perfil, onboarding, selector y dashboard por modo, solo el dueño. Salida: guarda `mode_prefs` y la interfaz de Networking no cambia (revisado en el navegador).
4. **E3**: cumplimiento antes de cualquier mensaje (supresión, baja, encabezado, pie legal). Salida: pruebas unitarias y una baja de prueba con un email del propio dueño.
5. **E4**: motor solo con fixtures. Casos difíciles: solo info@, señal vieja, solo LinkedIn, empresa excluida, destinatario en la UE, instrucciones incrustadas en una página, dos personas de la misma empresa. Costo estimado contando tokens, sin llamar a OpenAI.
6. **E5**: **pedir permiso al dueño** para 2 corridas reales (~0,20 USD cada una), mismo cliente ideal y misma ciudad, solo borradores. Salida: ≥ 3 leads viables por corrida, 100 % con señal de necesidad citada, ≥ 80 % con email `valid`, ≤ 0,20 USD, ≥ 60 % juzgados 2–3 por el dueño.
7. **E6**: enviar, cuando estén listos los pasos 2–5 de multi-buzón y el dominio esté calentado. El dueño manda a mano los primeros 20. Salida: < 2 % de rebotes y 0 quejas.
8. **E7**: abrir a invitados con ≥ 50 envíos dentro de esos límites y la revisión legal hecha.

## Riesgos
Quejas que dañen la reputación de un dominio; métricas de Networking mezcladas con las de Lead generation; falsos positivos de necesidad (un aviso de empleo no siempre es compra); `/api/opportunity/send` hoy está limitado al dueño (`requireOwner`, por el modo prueba de Google).

## Decisiones del dueño (2026-12-12)
1. Lead = persona con nombre que decide en la empresa + señal de necesidad fechada. Canales: **email, WhatsApp y LinkedIn** (orden: email, WhatsApp, LinkedIn). Los dos últimos son manuales, sin automatizar.
2. Primera versión solo para destinatarios de **Argentina y EE. UU.**
3. Supresión (baja y quejas) **compartida entre todos los usuarios** de RepMe. Aprobado.
4. **Revisión legal: no ahora; se retoma después** (a más tardar antes de E6, el primer envío real). Riesgo asumido por el dueño.
5. **Envío por Gmail** (Argentina y EE. UU.): los emails de leads salen por Gmail con OAuth, como Networking, sin servicio de envío masivo. Va por un **buzón propio del modo** (ver `docs/PLAN-MULTI-BUZON.md`); puede ser una cuenta de Google Workspace con dominio propio (por ejemplo la que el dueño ya usa para prospección). Si hay un solo Gmail conectado, sirve a todos los modos pero lo recomendado es separar. Topes de arranque conservadores (3/día 14 días, luego 5, máximo 10) con la rampa por salud.
Pendientes de la recomendación de Opus que no se discutieron: envío solo a emails `valid` desde un buzón propio del modo, bandejas separadas por modo con etiqueta, nombres «Negocios» / «Lead generation». Se dan por aceptados salvo objeción.

## Primer paso concreto
La prueba de referencia de Networking (E1) antes de cualquier refactor: no cuesta nada y protege lo que ya está en uso.


## Revisión adversarial (2026-12-12): Opus y OpenAI coinciden en frenar antes de E2
Detalle en `docs/audit/OPUS-ADVERSARIAL-LEADS.md` y `docs/audit/OPENAI-ADVERSARIAL-LEADS.md`. Ambos: veredicto **frenar la construcción a partir de E2** hasta validar con una prueba barata; coinciden en (1) no hay evidencia de demanda (0 respuestas de 23 contactos), (2) entregabilidad sin señales visibles (quejas y rebotes que RepMe no ve), (3) lo legal diferido condiciona estructuras que se construyen antes, (4) hallar al decisor y su correo con datos públicos rinde menos de lo estimado y el 20 % de la sección 11 se midió con Apollo, (5) la UI va antes que el motor.
**Recomendación pendiente de aprobación del dueño:** E1 queda; E2 pasa después del motor mínimo; antes se ejecuta una validación manual de 2–3 semanas sin código (medir 30 empresas sin Apollo, prueba de llegada a bandeja con cuentas propias, reintentar la campaña pausada) con criterio de abandono explícito. Metas del plan (≥ 80 % de email válido, ≥ 3 viables) quedan **suspendidas** hasta esa medición.

**Decisión del dueño (2026-12-12): validar primero, barato.** Se pausa E2 en adelante; se ejecuta `docs/VALIDACION-LEADS.md`. Apollo: no se suma ahora; se decide con el resultado del paso 1.
