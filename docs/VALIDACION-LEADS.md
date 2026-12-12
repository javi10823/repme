# Validación manual del modo Lead generation (sin código, costo 0)

Aprobada por el dueño el 2026-12-12. Mientras no termine, **no se construye E2 en adelante** (E1 queda). Todo se anota con iniciales de personas; sin claves ni datos de terceros en el repo.

## Paso 1 · ¿Se puede contactar sin Apollo? (1 tarde)
Tomar 30 empresas de las campañas del dueño. Sin Apollo y sin adivinar correos, anotar por empresa:
| # | País/ciudad | Tamaño (confirmado/estimado/desc.) | ¿Decisor con nombre en fuente pública? (URL+fecha) | ¿Correo publicado junto al nombre? | ¿Señal fechada ≤ 180 días? (tipo) | Minutos que llevó |
Medidas: A = % con decisor nombrado; B = % con correo publicado junto al nombre; C = % con señal fechada. **Corte:** si B < 10 % (menos de 3 de 30), el diseño actual no alcanza y se reabre la decisión de Apollo / correo aportado por el usuario.

## Paso 2 · ¿Llega a la bandeja? (1 hora)
Desde el dominio de prospección, enviar el mismo mensaje tipo a cuentas propias de Gmail, Outlook y Yahoo. Anotar: bandeja principal / promociones / spam, por proveedor. Repetir con el buzón que usaría el modo leads.

## Paso 3 · ¿Responden? (2–3 semanas)
Solo si el paso 2 llega a bandeja: retomar la campaña pausada con el mensaje del plan (señal citada, una propuesta concreta, 20 min, baja incluida), 3–5 por día, hasta 60–100 envíos. Anotar por envío: segmento, ciudad, señal, enviado, rebote, respuesta (positiva/negativa/neutra), reunión.

## Criterios
- **Seguir:** B ≥ 10 % **y** llega a bandeja **y** al menos 1–2 respuestas positivas en los primeros ~60 envíos.
- **Reabrir Apollo / correo aportado:** B < 10 %.
- **Revisar oferta o segmento (no el motor):** llega a bandeja pero 0 respuestas positivas en 60–100 envíos. Con 100 envíos y < 2 positivas se congela el modo.
- Registrar el resultado en `docs/MOTOR-LOG.md` (fecha, cifras, decisión).

## Resultado del paso 1 (2026-12-12, medido por Claude con web pública, costo 0)
Muestra: 30 empresas de Argentina de la planilla del dueño (12 Rosario, 10 CABA, 8 Córdoba + 2 de Rosario), en 3 lotes revisados por agentes independientes, **sin ver los datos de Apollo**, sin LinkedIn, sin adivinar correos, sin OpenAI. Solo cifras agregadas (sin personas).

| Medida | Resultado |
|---|---|
| A · decisor nombrado en fuente pública | 14 de 30 (47 %) |
| B · correo publicado de esa persona | 2 de 30 (7 %), ambos con reservas |
| B · solo correo genérico (info@, ventas@…) | 18 de 30 |
| B · solo formulario o WhatsApp | 3 de 30 |
| B · ninguno | 7 de 30 |
| C · señal fechada ≤ 180 días | 2 de 30 (7 %; 3 si se cuenta una feria) |
| A y B juntos (decisor + correo suyo) | **2 de 30 (7 %)** |
| A + correo genérico de la empresa | 10 de 30 (33 %) |

**Corte fijado: < 3 de 30 con decisor y correo publicado → el diseño actual no alcanza.** Resultado 2 de 30: **el corte se activa** (por poco y con casos dudosos).
Salvedades: (1) mi herramienta de búsqueda web trae poca prensa de Argentina y no ve sitios hechos con JavaScript, así que A y C pueden estar subestimados; RepMe usa más fuentes (news_local, web_search de OpenAI, GDELT) que esta prueba; (2) una muestra de 30 de un solo usuario y un solo país es una alerta, no una constante; (3) no se midió catch-all ni llegada a bandeja (pasos 2 y 3 siguen pendientes y son del dueño).
Lectura: encontrar a la persona es factible (~47 %); lo que falta es **el correo directo**, que casi nunca está publicado. Para este segmento, RepMe rendiría sobre todo por LinkedIn/WhatsApp manual o con un correo que aporte el usuario.

## Paso 2 · envío de prueba (2026-12-12 ~20:42 UTC)
Enviados desde la cuenta conectada (confirmada) 2 mensajes de prueba con empresa y persona ficticias (plantilla del plan, baja incluida, un enlace al sitio, sin seguimiento): `[PRUEBA-BANDEJA-01]` a una cuenta Gmail del dueño y `[PRUEBA-BANDEJA-02]` a otra casilla del mismo dominio (no mide proveedor externo). **Pendiente del dueño:** anotar en qué carpeta cayó cada uno (principal, promociones, spam) y repetir con una cuenta Outlook y una Yahoo.

**Resultado paso 2 (reportado por el dueño, 2026-12-12):** los dos mensajes llegaron a **Principal** (Gmail externo y casilla del mismo dominio). Salvedad: es una muestra de 2, ambos destinatarios son cuentas del propio dueño que ya tienen historial con el remitente, y Gmail→Gmail es el camino más favorable; no demuestra que un mensaje frío a un desconocido llegue a bandeja. Pendiente: Outlook y Yahoo, y una prueba con un destinatario sin relación previa.

**Paso 2, tercer envío (2026-12-12):** `[PRUEBA-BANDEJA-03]` a una casilla Hotmail/Outlook de una persona conocida del dueño (sin Yahoo disponible). Pendiente: carpeta donde cayó. El mensaje aclara que es una prueba ficticia.

**Resultado `[PRUEBA-BANDEJA-03]` (2026-12-12): cayó en NO DESEADO en Hotmail/Outlook** (destinatario externo sin historial con el remitente). Es la prueba más parecida a un envío en frío real y falló.
**Diagnóstico de autenticación del dominio de envío (DNS público, consultado por DoH):**
- SPF: presente (`include:_spf.google.com ~all`), con `~all` (softfail).
- **DMARC: mal ubicado.** El registro `v=DMARC1; p=none;` está en la raíz del dominio y no en `_dmarc.<dominio>`; la consulta a `_dmarc` devuelve NXDOMAIN. En la práctica el dominio no tiene DMARC.
- **DKIM: no se ve el selector estándar `google._domainkey`** (NXDOMAIN). Puede haber otro selector, pero lo más probable es que DKIM del dominio no esté activado y Google firme con su dominio genérico (sin alineación).
- MX: correcto (Google).
Hipótesis principal del envío a spam: autenticación incompleta (sin DKIM propio alineado ni DMARC efectivo), más reputación nula del dominio como remitente frío en Microsoft. A confirmar con las cabeceras del mensaje recibido (Authentication-Results: spf/dkim/dmarc).
**Acciones del dueño (DNS y Google Admin, no automatizables por RepMe):** activar DKIM del dominio en Google Admin (Gmail → Autenticar correo) y publicar el TXT generado; crear TXT en `_dmarc` con `v=DMARC1; p=none; rua=mailto:<buzón>`; luego repetir la prueba a Outlook y Gmail antes de cualquier paso 3. Hasta entonces **no se recomienda enviar en frío desde este dominio**.

**Hallazgo (2026-12-12): el conector de Gmail reescribió el enlace.** Al leer el mensaje enviado a Hotmail (formato crudo) el texto trae `https://www.google.com/url?q=https://javierolivieri.com/&source=gmail&ust=…&sa=E` en lugar del enlace limpio, y además generó una parte HTML automática (multipart/alternative). Es un redireccionamiento (con vencimiento) que luce mal y es señal típica de spam. Esto lo hizo el **conector**, no el texto escrito ni la ruta de envío propia de RepMe (`/api/opportunity/send`, que arma su propio mensaje); por eso la prueba con el conector no representa del todo el envío de RepMe. Decisión: primer correo **sin enlaces** (el sitio va en el seguimiento o tras una respuesta) y probar de nuevo con un destinatario sin historial; verificar además el mensaje que arma la ruta de envío de RepMe.

**Envío `[PRUEBA-BANDEJA-04]` (2026-12-12, sin enlaces):** a la misma casilla Hotmail. Verificado en el mensaje crudo: no hay enlaces ni redirects (sí sigue la parte HTML automática que arma el conector). Pendiente: carpeta donde cayó. Lectura: si llega a Recibidos, el enlace reescrito era la causa; si vuelve a no deseado, apunta a la autenticación del dominio (DKIM/DMARC).

**Resultado `[PRUEBA-BANDEJA-04]` (sin enlaces): también a NO DESEADO en Hotmail.** Descarta el enlace reescrito como causa principal. Sin selector DKIM en ninguno de los nombres comunes consultados (google, default, selector1/2, k1, s1, mail, dkim, 2023-2025) y sin `_dmarc`. Causa más probable: dominio sin DKIM propio ni DMARC efectivo + sin reputación como remitente frío en Microsoft. Pendiente (dueño): activar DKIM en Google Admin, publicar `_dmarc`, repetir la prueba; confirmar con las cabeceras `Authentication-Results` del mensaje recibido. Hasta entonces, no enviar en frío desde este dominio.

**Confirmación con cabeceras reales (2026-12-12, mensaje `[PRUEBA-BANDEJA-01]` recibido en Gmail):** SPF **PASS** (IP de Google, dominio devlabs.dev); DKIM **PASS pero con el dominio genérico `devlabs-dev.20260707.gappssmtp.com`**, no con `devlabs.dev` (firma de Google sin alinear); **DMARC FAIL** (sin registro en `_dmarc`, y sin DKIM alineado). Confirma el diagnóstico: DKIM propio del dominio no está activado y no hay DMARC. Corrección propuesta (aditiva y reversible, sin tocar MX ni SPF): activar DKIM de `devlabs.dev` en Google Admin y publicar `_dmarc` con `p=none`. El DNS está en NS1 (Squarespace Domains/ex Google Domains).

## Corrección de autenticación del dominio (2026-12-12, hecha por Claude con permiso del dueño)
- El DNS de `devlabs.dev` está en **Netlify DNS** (NS1 por debajo; GoDaddy solo es registrador). Respaldo de los 9 registros previos guardado antes de tocar nada.
- Agregados **2 registros TXT nuevos**, sin modificar ni borrar ninguno existente: `google._domainkey` (DKIM de Google Workspace, 2048 bits, selector `google`) y `_dmarc` = `v=DMARC1; p=none` (solo monitoreo, sin `rua`). Verificados por DNS público (Cloudflare y Google): resuelven con el valor completo; MX y SPF intactos.
- En Google Admin → Gmail → Autenticar correo: DKIM **activado** para `devlabs.dev` (estado "Autenticando el correo electrónico con DKIM").
- Pendiente: confirmar con un mensaje nuevo que DKIM sale con `d=devlabs.dev` y DMARC en PASS (cabeceras `[PRUEBA-BANDEJA-05]` en Gmail) y repetir la prueba a Outlook. Si hay que revertir: borrar los dos registros nuevos y detener la autenticación en Google Admin.
- Nota: el DMARC viejo en la raíz (`devlabs.dev` TXT) sigue ahí; no cuenta y es inofensivo.

**Envío `[PRUEBA-BANDEJA-06]` (2026-12-12, sin enlaces, tras activar DKIM/DMARC):** a la misma casilla Hotmail. Pendiente: carpeta donde cayó y cabeceras de `[PRUEBA-BANDEJA-05]` (Gmail) para confirmar DKIM con `d=devlabs.dev` y DMARC PASS. Si DKIM aún firmaba con gappssmtp.com, este envío no prueba la corrección.

**Resultado `-05` y `-06` (2026-12-12):** cabeceras de `-05` en Gmail: SPF PASS, **DKIM PASS con `d=devlabs.dev` (alineado)**; DMARC figura FAIL pero sin línea `dmarc=` en Authentication-Results (probable caché negativa: el registro `_dmarc` se publicó minutos antes). `-06` (Hotmail, sin enlaces) **sigue en no deseado**. Enviado `-07` a Gmail para reconfirmar DMARC (el conector solo ve el buzón emisor; las cabeceras las pega el dueño). Lectura: la autenticación ya no es la causa principal en Outlook; queda reputación de dominio sin historial.

## Paso 3 · reglas fijadas ANTES del primer envío (2026-12-12; acordadas con el dueño y revisadas por Opus)
**Duración:** ~3 semanas: días 1–3 tanda 1 (6 envíos); días 4–14 a 3–5 por día hábil si no hay quejas ni rebotes altos (meta 50–60 envíos); días 15–21 solo esperar respuestas; decisión el día 21. Chequeo intermedio el día 10 (~30 envíos).
**Grupos (se registra el grupo de cada envío; se compara recién con ≥ 20 por grupo):**
- **Caliente:** señal fechada ≤ 90 días + decisor con nombre en fuente pública + correo propio de esa persona.
- **Tibio:** decisor con nombre + correo propio, sin señal reciente.
- **Genérico:** decisor con nombre pero solo casilla genérica (info@, ventas@); el mensaje nombra al decisor y pide que se lo reenvíen.
**Mensaje:** texto plano, sin enlaces, una propuesta concreta, línea de baja; un único seguimiento en el mismo hilo a los 5–7 días con algo nuevo. Solo Argentina; sin WhatsApp. Cada mensaje lo aprueba el dueño antes de enviarse; se envía desde javier@devlabs.dev.
**Se anota por envío:** grupo, tipo y antigüedad de la señal, proveedor del destinatario (Google/Microsoft/otro), minutos de investigación, rebote, respuesta (positiva/neutra/negativa) y reunión. Personas solo con iniciales.
**Corte:** cualquier queja, o > 5 % de rebotes → pausa. 50 envíos y 0 positivas → el problema es oferta o segmento, no el motor. ≥ 2 positivas → se construye un E4 mínimo que copie el flujo manual que funcionó. 1 positiva → una semana más. Chequeo del día 10: con ≥ 2 positivas se puede empezar a diseñar sin esperar.
**Sobre el "entrenamiento por usuario" dentro de RepMe (Opus):** no construir hasta ≥ 2 respuestas positivas; dejar previsto registrar juicio del usuario, ediciones al borrador y resultado de cada envío. Lo que se aprende de respuestas se agrega entre usuarios; lo que se calibra por usuario son preferencias.

## Medición de las tandas ya enviadas (2026-12-12, solo lectura: planilla del dueño + Gmail de javier@devlabs.dev; costo 0)
Alcance y salvedades: cifras aproximadas. Combinan lo anotado por el otro flujo del dueño (hojas "Control de envíos" y reportes 04/12, 07/12, 09/12, 10/12) con lo que vi en Gmail (rebotes y respuestas). Mezclan tandas comerciales con contactos de comunidad/alianzas/perfil; no distinguí cada respuesta por origen. Personas solo con iniciales en este documento.
- **Volumen:** unos 130–150 primeros contactos desde el 25/11 (26–27/11 ≈ 36; 04/12 = 30; 09/12 = 30; más tandas intermedias y envíos sueltos). Gmail muestra ~200 hilos enviados desde el 25/11 (incluye respuestas y otros usos).
- **Rebotes:** ~10 definitivos en Gmail desde el 25/11, casi todos de la tanda del 26/11 (casillas genéricas o adivinadas: dominios inexistentes, `ventas@` inexistente, bloqueo). En las tandas del 04/12 y del 09/12 (verificadas por Apollo) no se observó ningún rebote entre las 30 de cada una. Hay 1 rebote de hoy (12/12) de un envío de otro flujo a una casilla genérica.
- **Respuestas:** ≈ 14–16 conversaciones con interés o neutras (reuniones, "coordinemos por WhatsApp", pedido de CV, derivaciones) y ≈ 5 negativas. Tasa de respuesta del orden de **10 %** de los primeros contactos, bastante sobre el 3 % que se había supuesto; la cohorte del 04/12 por sí sola dio 1 de 30 positiva (3,3 %). Reuniones confirmadas: 1–2 (AgriRed; otras por coordinar).
- **Dónde caen:** a Gmail y dominios propios llegan; Outlook/Hotmail personal manda a spam (prueba propia). Muchas pymes argentinas usan Microsoft 365: sin medir por proveedor.
- **Lectura para el motor:** (1) la demanda existe; (2) la calidad del correo importa: casillas genéricas/adivinadas rebotan; las verificadas no; (3) varias respuestas positivas llegaron a casillas genéricas pero derivaron a una persona; (4) la señal más repetida en los positivos es el contacto con decisor nombrado y un mensaje breve con una idea concreta.
- **Decisión:** la prueba manual de 6 envíos queda descartada (el dueño ya envía ~30 por tanda). La validación pasa a ser: seguir la cadencia existente y medir por tanda (envíos, rebotes, respuestas, positivas, reunión) con el grupo caliente/tibio/genérico anotado. Pendiente: separar bien las respuestas por origen y por proveedor del destinatario.
