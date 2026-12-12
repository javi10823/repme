# Plan: sección «Lead generation» en Perfil y misión (qué datos pedir)

Estado: propuesta (2026-12-12), **sin construir**. Basada en las tres estrategias manuales del dueño (`docs/PLAN-LEADS-MOTOR.md`, sección 11), en `docs/PLAN-LEADS.md` y en la pantalla actual `src/components/repme/Mission.tsx`. Se guarda en `repme_profiles.mode_prefs.business` (jsonb, migración 024 ya aplicada, vacío hoy), con un campo `version` para poder evolucionar el formato.

## Principio de diseño
**Todo lo que se pide acá es del usuario, no del producto.** Los tres MD del dueño son un ejemplo de cómo una persona llena estos campos (su oferta de servicios de IA, sus ciudades, su estilo); otro usuario con otra oferta, otro país y otro tono pone lo suyo, y el motor no asume nada de lo del dueño. Los ejemplos de este documento (ciudades, viajes, cifras) son ilustrativos.

El dueño, por ejemplo, no tiene una sola búsqueda sino **tres campañas** con reglas distintas (Argentina pymes y startups de 1–50 personas; startups de 1–10 personas con financiación; Norteamérica). Por eso la sección guarda **una lista de campañas**: arriba lo que es del usuario y no cambia (oferta y credenciales); abajo, cada campaña con su cliente ideal, geografía, señales, mensaje y ritmo. Empezar con una campaña y poder duplicarla. Se rellena de a bloques plegables y se puede guardar con lo mínimo.

## A. Una vez por usuario (identidad comercial)
Casi todo ya existe en el perfil o el CV: se precarga y solo se confirma.
1. **Qué ofrecés, en una frase** (obligatorio). Ej. del dueño: «socio técnico hands-on para agentes de IA, integraciones y evaluación»; otro usuario: «software de facturación para estudios contables».
2. **Intervenciones concretas que sabés ejecutar** (lista corta, libre; con etiquetas sugeridas según el rubro que declaraste; ej. del dueño: evaluación de agentes, integraciones y APIs, automatización, full-stack/MVP, fractional CTO). Alimentan la «propuesta concreta por vertical»: el motor nunca puede decir «podemos incorporar IA a tu empresa».
3. **Presentación en 1–2 frases** (años de experiencia, dónde vivís, especialidad) y **sitio web**. Ya está en el perfil.
4. **Casos de éxito o pruebas** con URL (opcional pero muy valioso: es la «prueba» del mensaje).
5. **Oferta de entrada** (opcional): demo gratuita de 1–2 días con ejemplos ficticios o autorizados, charla de 20–30 min sin costo. Con la regla fija: no prometer ahorros, credenciales inventadas ni decir que la demo ya existe.
6. **Remitente legal**: nombre y firma comercial, empresa y **dirección postal** (obligatoria para destinatarios de EE. UU.; no se inventa si falta: el envío queda bloqueado) y el correo desde el que escribís.
7. **Enlace para agendar** (ya existe: `scheduling_url`).
8. **Ubicación y viajes presenciales**: ciudad base (ya está) y **viajes con fechas** (ej.: «Buenos Aires, 6–8 de enero»; cada usuario carga los suyos). El mensaje menciona el viaje solo mientras la fecha es futura. La regla de café ≤ 15 km se mantiene.

## B. Por campaña (cliente ideal y búsqueda)
**Imprescindibles** (sin estos no se puede buscar):
1. **Nombre de la campaña** y **tipo de cuenta**: cliente (versión 1). Socio/alianza queda como siguiente.
2. **Tipo de empresa**: startup con financiación / pyme tradicional / ambas.
3. **Tamaño** (mínimo y máximo de personas) y **capacidad técnica propia** (0–2 personas de tecnología = prioridad, con necesidad que su equipo no cubre). Aviso en pantalla: el tamaño casi nunca está publicado y se marca como confirmado, estimado o desconocido.
4. **Sectores** (chips con los rubros más comunes —software, salud, finanzas, logística, comercio, inmobiliario, construcción, agro, industria, educación…— más campo libre; la lista de sectores no es la del dueño sino una lista general editable).
5. **País y ciudades** (en la versión 1 solo Argentina y EE. UU.), con **cupo por ciudad** opcional (ej.: Rosario 12, CABA 12, Córdoba 6) y zonas a excluir (San Francisco / Bahía).
6. **Señales que te importan** (casillas): financiación, expansión, lanzamiento o MVP, primeras contrataciones de ingeniería, vacantes de un rol que vos mapeás, nuevas integraciones, programa de partners, publicaciones técnicas. Con **ventana de frescura** (30 / 90 / 180 días; hasta 12 meses si hay señal reciente) y la pregunta clave **«¿una vacante de X significa que necesitan ayuda o que lo resuelven adentro?»** (por defecto: no cuenta como necesidad).
7. **A quién escribir**, por orden de preferencia: fundador técnico o CTO; fundador o CEO; responsable de producto o ingeniería; responsable del área afectada. **Una sola persona por empresa.**

**Recomendados** (mejoran mucho la calidad):
8. **Etapa y monto de financiación** (angel, pre-seed, seed; rango en USD) y si se excluyen scaleups y empresas grandes.
9. **Exclusiones**: dominios y empresas (competidores, clientes actuales) y **importar los ya contactados** (CSV o planilla con dominios, empresas, correos y bajas). Sin esto RepMe volvería a escribir a empresas que ya contactaste fuera de la app.
10. **Idioma y tono por país** y **longitud** (Argentina ≈ 100 palabras; Norteamérica 100–170), **cierre por ciudad** (café en la ciudad base si ≤ 15 km; videollamada en las demás).
11. **Ritmo**: empresas por tanda, cadencia (cada 3 o 5 días), días hábiles y hora; **seguimientos** (cuántos, a los cuántos días; por defecto día 7–9 y cierre al día 14, máximo 2) con regla fija de detenerse ante respuesta, negativa o baja.
12. **Canales permitidos** y orden (email, WhatsApp, LinkedIn) y **qué hacer con un correo catch-all** (por defecto: queda pendiente, no se envía). Los datos del dueño muestran que ~70 % de los correos «verificados» de startups chicas son catch-all: conviene avisarlo en pantalla.
13. **Buzón asignado** a esta campaña (ver `docs/PLAN-MULTI-BUZON.md`).

**Avanzados** (colapsados): palabras clave extra, fuentes a priorizar o bloquear, puntaje mínimo, propuestas por vertical editables, **pegar el enlace o texto de una publicación** que vos encontraste como señal (RepMe no la busca en redes).

## C. Qué NO se pide
Precios y descuentos (el mensaje no los menciona), promesas de resultados, contraseñas o tokens de Apollo, Sendcorex u otros servicios (decisión pendiente en el plan del motor, 11.2), ni datos de personas: las personas las encuentra el motor con fuentes citadas.

## D. Cómo se ve
Dentro de Perfil y misión, un bloque «Lead generation» visible según el modo activo (y solo para el dueño al principio, detrás de `businessEnabled`). Arriba un resumen en una línea («Startups 1–10 · Rosario, CABA · financiación 90 días»), campañas en tarjetas plegables, y un **panel de «consulta armada»** que muestra, antes de buscar, cómo se traduce la configuración (empresas por buscar, señales activas, exclusiones, costo estimado). Un asistente de IA opcional (≈ 0,001 USD, una vez) sugiere palabras clave y propuestas por vertical a partir de la oferta y el sector; el usuario edita.

## E. Validaciones
Oferta, al menos una intervención, tamaño mínimo ≤ máximo, país en la lista permitida (AR/US), dirección postal si hay EE. UU., enlace para agendar con https, dominios válidos en exclusiones. Mensajes de error claros y guardado parcial: una campaña incompleta no se puede lanzar, pero se guarda.

## Decisiones para el dueño
1. **Campañas como lista** (recomendado) o una sola configuración.
2. **Importar contactados**: CSV en la primera versión (recomendado), conexión directa con la planilla de Google después.
3. **Dirección postal**: dónde se guarda (perfil, no visible a terceros) y si se bloquea el envío a EE. UU. sin ella (recomendado: sí).
4. **Los tres campos que yo haría obligatorios**: oferta, tipo y tamaño de empresa, país/ciudades. Todo lo demás con valores por defecto sensatos.
