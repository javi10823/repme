# Diseño · "Cómo contactarle"

Especificación de UI para implementar la función de canales de contacto. Mockups en Claude Design:
https://claude.ai/artifact/WJW2x81kYKTVPii5MHw65c (tableros `Contacto · A` a `Contacto · E`, debajo de "Círculos de afinidad").

Datos de ejemplo ficticios (Ana Pérez, Estudio Norte, `*.example`). Ningún dato real.

## 1. Reglas de producto

- **Orden de recomendación** (el primero disponible gana): email (confianza alta/media) > WhatsApp > LinkedIn > formulario > calendario > X > Instagram > sitio web > GitHub > teléfono.
  - Duda abierta: el mockup recomienda LinkedIn por encima de un email genérico (`hola@`, `info@`, `contacto@`) de la organización. Propuesta: un email de casilla genérica cuenta como confianza **Media** y baja **debajo de LinkedIn** cuando LinkedIn es personal y de confianza Alta. Confirmar antes de implementar.
- **Enviable**: solo email con Gmail conectado (y permitido). Todos los demás canales: **copiar mensaje + enlace para abrir** el canal.
- **Confianza** siempre como texto (Alta / Media / Baja) además del color: Alta = chip mint, Media = chip gris, Baja = chip amber.
- **Nunca** mostrar datos inventados. Cada canal lleva su fuente (`En: <dominio/ruta>` + enlace "Fuente ↗"). Sin canales → estado vacío.
- Íconos siempre acompañados de texto; el ícono va con `aria-hidden="true"`.
- RepMe nunca envía sin clic del usuario.

## 2. Tokens (de `src/app/globals.css`)

`primary #135A42`, `side #11382A`, `ink #17211C`, `ink2 #526058`, `ink3 #3D4A43`, `line #E2E6E1`, `input #B9C3BC`, `tint #F0FAF4` / `tintline #CFEBDC`, `mint #B8EFD0`, `warn #7A5000` / `warnbg #FFF7DF`, `neutral #EEF1EE`, `prov #1F4E80` / `provbg #E4EEF9`, `focus #2E8B65`, `shadow-soft`.
Componentes existentes: `Card`, `Chip` (tonos green/mint/amber/gray/blue), `Btn` (`min-h-11` = 44px), `Avatar`, `Spinner`. Tipografía 12/13/14/15 (+20 título del editor, 32 hero).

## 3. Pantallas

### A · Lista de oportunidades (`OppList`)

```
[AP] Ana Pérez                               Puntaje 86
     Directora de diseño · Estudio Norte
     Dirige proyectos de diseño de servicios públicos,…  (2 líneas, line-clamp)
     (Recomendada)(Círculo 1)(✉ Email +3)
[BS] Bruno Sosa … (Recomendada)(Círculo 2)(in LinkedIn +2)
[CR] Carla Ríos … (Contacto pendiente)(Sin canal)
Nota: El chip de canal muestra el recomendado; +N son los otros canales encontrados.
```
- Chip de canal: tono gray, ícono del canal recomendado + nombre + `+N` (N = canales − 1). `+N` con `aria-hidden` y texto sr-only "y N canales más".
- Sin canales: chip gray "Sin canal" (y la decisión ya muestra "Contacto pendiente" amber).
- Colores de círculo: se mantiene lo actual (Círculo 1 mint, Círculo 2 amber).

### B · Ficha / Hero

```
RepMe te recomienda
Tu primera recomendación: Ana Pérez
Directora de diseño · Estudio Norte
(Círculo 1 · Muy afín)(Tu misma ciudad)(in Contacto: LinkedIn · 4 canales)   ← chip mint
Recomendado: LinkedIn, es su único canal personal publicado.                ← 13px ink2
┌ HALLAZGO CLAVE ───────────────────────────┐
│ Encontramos: …  · Fuente                  │
└───────────────────────────────────────────┘
[Revisar mensaje →] [Saltar]   Ver investigación (12 fuentes)
```
- Chip: `Contacto: {canal} · {n} canales` (si n = 1: `Contacto: {canal}`). Sin canales: `Sin canal de contacto` (amber).
- Línea secundaria = `channel_reason` corto, una frase.

### C · Editor · Cómo contactarle (escritorio)

```
Mensaje para Ana                                   (Borrador 1 · sin aprobar)
┌ Cómo contactarle · 4 encontrados ─────────────────────────────────┐
│ (●) ☆ Recomendado                                                 │
│     in LinkedIn  (Confianza: Alta)                                │
│     linkedin.com/in/ana-perez                                     │
│     Es su perfil personal y el estudio lo enlaza desde su web.    │
│     En: estudionorte.example/equipo · Fuente ↗                    │
│ ( ) ✉ Email (Confianza: Media)  hola@estudionorte.example  …      │
│ ( ) Formulario de contacto (Media) …                              │
│ ( ) Sitio web (Confianza: Baja) …                                 │
│ Solo mostramos datos publicados, con su fuente.                   │
└───────────────────────────────────────────────────────────────────┘
Nota de conexión para LinkedIn
Las notas de conexión de LinkedIn admiten hasta 300 caracteres
┌ textarea ───────────────────────────────┐
└─────────────────────────────────────────┘              212/300 caracteres
┌ Lista de chequeo ─ ✓ … ✓ … ✓ … ✓ … ┐
▸ Vista previa (details, abierto en escritorio)
──────────────────────────────────────────
[⧉ Copiar mensaje]  [in Abrir LinkedIn ↗]  Cerrar
RepMe nunca envía nada sin tu clic.
```
- Radiogroup nativo: `<fieldset>` + `<legend class="sr-only">Elige por dónde contactar a {nombre}</legend>` + `<input type="radio">` dentro de `<label>`. Flechas para moverse (nativo). Opción elegida: borde 2px primary + fondo tint.
- Badge "Recomendado" = chip green con estrella (aria-hidden). Va solo en la opción recomendada aunque el usuario elija otra.
- Cada opción: nombre del canal + chip de confianza + valor (`break-all`) + motivo (1 frase) + fuente. En móvil, las opciones no elegidas se compactan (sin motivo/fuente).
- **Editor por canal**:
  - Email: Asunto (≤120) + cuerpo (70–120 palabras).
  - LinkedIn: "Nota de conexión", contador `{n}/300 caracteres`, `maxlength=300`. Al pasar 300, el contador en err y Copiar deshabilitado.
  - WhatsApp / X / Instagram / formulario: cuerpo corto (35–80 palabras).
  - Calendario: sin editor de mensaje obligatorio; solo nota y "Abrir agenda".
- Lista de chequeo (por canal): menciona algo concreto, dice quién eres y qué propones, cabe en el límite del canal, sin enlaces ni adjuntos (LinkedIn). Ítem que falla → ícono y texto en warn, con texto sr "(revisar)".
- **Estado "adaptando"** (al cambiar de canal se regenera el borrador): caja tint con `Spinner` + "Adaptando el mensaje a {canal}…" (`role="status"`, `aria-live="polite"`), textarea reemplazado por skeleton, botones de acción deshabilitados. No se pierde el texto editado sin avisar: si hay cambios sin guardar, preguntar antes de regenerar.

### C · Móvil 390

- Columna única, padding 16. Filas de canal ≥ 44px de alto; valores con `break-all`.
- Pantalla 1: título + lista de canales. Pantalla 2 (scroll): resumen "Por LinkedIn (Confianza: Alta) · Cambiar" (vuelve a la lista), editor, chequeo, vista previa (cerrada por defecto).
- **Barra inferior fija** (`sticky bottom`, fondo blanco 97%, borde superior): dos botones a mitad de ancho: [Copiar mensaje] primario + [Abrir {canal} ↗] secundario. Respetar `env(safe-area-inset-bottom)`.

### D · Acciones por canal

| Canal | Primario | Secundario | Nota |
|---|---|---|---|
| Email + Gmail conectado | Enviar por Gmail | Copiar | Abre el diálogo de confirmación existente (de / para / asunto / texto). Sin Gmail: Copiar + "Conectar Gmail". |
| WhatsApp | Copiar | Abrir WhatsApp | Pide confirmación (diálogo abajo). |
| LinkedIn / X / Instagram | Copiar mensaje | Abrir {canal} ↗ | Un solo botón Abrir, el del canal elegido. |
| Formulario / sitio | Copiar mensaje | Abrir formulario ↗ / Abrir sitio web ↗ | |
| Calendario | Abrir agenda ↗ | — | Nota tint: "RepMe no reserva por ti." |
| GitHub | Copiar mensaje | Abrir GitHub ↗ | (no diseñado; mismo patrón) |
| Teléfono | Copiar número | — | (no diseñado; nunca abrir `tel:` automáticamente) |

Diálogo WhatsApp (`role="dialog"`, `aria-modal`, foco inicial en Cancelar, Escape cierra, foco vuelve al botón):
```
¿Abrir WhatsApp?
Se abrirá WhatsApp con el texto precargado para +54 9 ••• ••••. Lo envías tú.
[texto del mensaje, gris, máx. 120px con scroll]
[Cancelar] [Abrir WhatsApp ↗]
```
- El número se enmascara en la UI; el enlace `wa.me` lleva el número completo.
- "Abrir …" son `<a href target="_blank" rel="noopener noreferrer">` con texto sr "(abre en otra pestaña)". Copiar sigue registrando el evento `exported` como hoy.

### E · Estado vacío

```
Cómo contactarle · 0 encontrados
(🔍✕)  No encontramos ningún canal público de Ana Pérez.
       No inventamos datos de contacto.
       Buscamos email, perfiles, formularios y agendas publicados en las fuentes de la investigación.
       [↻ Buscar contacto otra vez] [Ver investigación]
```
- "Buscar contacto otra vez" muestra Spinner + "Buscando contacto…" y respeta cuotas.

## 4. Microcopy (es / en)

| Clave sugerida | es | en |
|---|---|---|
| contact.title | Cómo contactarle | How to reach them |
| contact.found | {n} encontrados | {n} found |
| contact.recommended | Recomendado | Recommended |
| contact.confidence | Confianza: {Alta/Media/Baja} | Confidence: {High/Medium/Low} |
| contact.foundAt | En: {lugar} | Found at: {place} |
| contact.source | Fuente | Source |
| contact.onlyPublished | Solo mostramos datos publicados, con su fuente. | We only show published details, with their source. |
| contact.pick | Elige por dónde contactar a {name} | Choose how to reach {name} |
| contact.copy | Copiar mensaje | Copy message |
| contact.open | Abrir {channel} | Open {channel} |
| contact.adapting | Adaptando el mensaje a {channel}… | Adapting the message for {channel}… |
| contact.liNote | Nota de conexión para LinkedIn | LinkedIn connection note |
| contact.liLimit | Las notas de conexión de LinkedIn admiten hasta 300 caracteres | LinkedIn connection notes allow up to 300 characters |
| contact.counter | {n}/{max} caracteres | {n}/{max} characters |
| contact.sendGmail | Enviar por Gmail | Send with Gmail |
| contact.openCalendar | Abrir agenda | Open calendar |
| contact.noBooking | RepMe no reserva por ti. | RepMe doesn't book for you. |
| contact.waTitle | ¿Abrir WhatsApp? | Open WhatsApp? |
| contact.waBody | Se abrirá WhatsApp con el texto precargado para {phone}. Lo envías tú. | WhatsApp will open with the text prefilled for {phone}. You send it. |
| contact.cancel | Cancelar | Cancel |
| contact.emptyTitle | No encontramos ningún canal público de {name}. | We couldn't find any public channel for {name}. |
| contact.emptyBody | No inventamos datos de contacto. | We never make up contact details. |
| contact.retry | Buscar contacto otra vez | Search for contact again |
| contact.viewResearch | Ver investigación | View research |
| contact.neverSends | RepMe nunca envía nada sin tu clic. | RepMe never sends anything without your click. |
| list.channelMore | {channel} +{n} (sr: y {n} canales más) | {channel} +{n} (sr: and {n} more channels) |
| list.noChannel | Sin canal | No channel |
| hero.contactChip | Contacto: {channel} · {n} canales | Contact: {channel} · {n} channels |
| hero.recommendedLine | Recomendado: {channel}, {reason} | Recommended: {channel}, {reason} |

Nombres de canal: Email, WhatsApp, LinkedIn, Formulario de contacto / Contact form, Calendario / Calendar, X, Instagram, Sitio web / Website, GitHub, Teléfono / Phone.

## 5. Accesibilidad

- Radiogroup nativo (fieldset/legend/radio); nada de `div` clicables.
- Confianza y recomendado con texto, nunca solo color. Contraste ≥ 4.5:1 con los tokens actuales.
- Íconos `aria-hidden`; botones siempre con texto visible.
- Objetivos táctiles ≥ 44px (filas de canal en móvil, botones, "Cambiar").
- Enlaces externos con indicador ↗ (aria-hidden) + sr "(abre en otra pestaña)".
- Estados de carga y contador con `aria-live="polite"`; errores con `role="alert"`.
- Diálogos: foco atrapado, Escape, foco de retorno (mismo patrón que el diálogo de envío actual).
- `prefers-reduced-motion`: spinner sin animación (ya cubierto en globals.css).
