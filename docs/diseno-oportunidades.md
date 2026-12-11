# Diseño · Oportunidades v2

Mockups: https://claude.ai/artifact/WJW2x81kYKTVPii5MHw65c, bajo el título "Oportunidades v2" (tableros `Opp v2 · …`). Integra `docs/diseno-contacto.md` (tableros A–E): se reutilizan sus reglas de canal, confianza, fuente, diálogo de WhatsApp y microcopy. Datos ficticios.

## 1. Diagnóstico

- **Muchos bloques apilados por persona.** Hero + diagrama + hallazgo + rechazo destacado + editor + investigación, todo en una columna (`Opportunities.tsx:114-130`). El editor aparece *debajo* del hero y la investigación *debajo* del editor: hay que bajar mucho para actuar.
- **Tres clics antes de enviar.** Revisar mensaje → Guardar → Aprobar → Copiar/Enviar (`Editor.tsx:253-257`). "Aprobar" es un paso burocrático que el usuario no entiende.
- **Dos listas que compiten.** El hero elige a la persona (`Opportunities.tsx:40-41`) y la lista lateral elige otra (`OppList.tsx:37`), que solo cambia la investigación, no el hero. Confunde qué está seleccionado.
- **Lista ruidosa.** Cada fila tiene hasta 6 chips + 2 líneas de motivo + puntaje (`OppList.tsx:42-54`). Filtros "Todas/Recomendadas/Pendiente/Otras" mezclan rechazadas con las que hay que contactar.
- **Ruido técnico arriba de todo.** Resumen de métricas, estado de la corrida, cuota en tarjeta (`Opportunities.tsx:80, 96-97`). Gates, dimensiones y "inferencia" visibles (`Research.tsx:38-71`).
- **Rechazo destacado** (`Opportunities.tsx:128`, `Hero.tsx:90`) muestra a alguien que no recomendamos, en el mismo nivel que las recomendaciones.
- **Móvil:** botón "Ver todas" que alterna dos vistas en la misma pantalla (`Opportunities.tsx:107-113`), y la barra del editor queda pegada sobre la navegación (`Editor.tsx:251`).
- **Sin modo oscuro:** 126 colores fijos (`bg-white`, hex, rgba) en componentes; los peores: `SearchingPanel.tsx` (32), `Landing.tsx` (33, queda fuera: la landing es siempre oscura), `Editor.tsx` (7), `ui.tsx` (4).

## 2. Arquitectura nueva: bandeja "una persona a la vez"

- **Escritorio (≥1024):** lista compacta a la izquierda (360 px) + panel de la persona a la derecha. **Móvil:** la lista es la pantalla; tocar una fila abre la persona a pantalla completa (ruta/estado propio, botón atrás), sin barra inferior de navegación, con barra de acción fija abajo.
- **Lista = cola de trabajo**, dos secciones: "Seguimiento · n" (vencidos, arriba) y "Por contactar · n" (por puntaje). Fila de 64 px: avatar, nombre, cargo · organización (1 línea), canal recomendado con ícono y texto. Sin puntaje, sin chips de decisión. Al pie: "Ver n evaluadas que no recomendamos" (abre la lista de descartadas en el panel; ahí vive lo que hoy es `Rejection`).
- **Encabezado:** título, una línea de resumen ("4 por contactar · 1 seguimiento · búsqueda de hoy 09:40 · 38 fuentes"), cuota como texto ("1 de 3 búsquedas hoy") y "Buscar más" **secundario**. Se elimina `QuotaCard compact` de esta pantalla.
- **Panel de persona, en este orden:** cabecera (avatar, nombre, cargo, chips círculo + lugar; "1 de 4" con anterior/siguiente; menú ⋯ con Saltar, No contactar, Borrar) → **Por qué esta persona** (una frase = `opening_angle`, una línea "Tú aportas / Ella aporta", `<details>` "Ver fuentes y evaluación" que contiene todo `Research`) → **Contactar por** (pastillas radio de canales, el recomendado marcado "· Recomendado"; debajo valor + "En: …" + Fuente ↗) → **Mensaje** adaptado al canal (editable, contador, lista de chequeo en una línea) → **barra de acción**.
- **Una sola acción primaria visible por persona**, que depende del canal (tabla del tablero `Opp v2 · Panel por canal`):
  - Email + Gmail → "Enviar por Gmail" (diálogo actual). Email sin Gmail → "Copiar y abrir correo" (`mailto:` con asunto y cuerpo; si supera ~1800 caracteres, solo copiar).
  - LinkedIn → dos pasos en pestañas: "Nota de conexión" (≤300 caracteres, sin enlaces) y "Mensaje para charla"; primario "Copiar nota y abrir LinkedIn ↗".
  - WhatsApp → "Abrir WhatsApp ↗" con diálogo de confirmación (número enmascarado; `wa.me/<n>?text=`).
  - Formulario/sitio → "Copiar y abrir formulario". X / Instagram / GitHub → "Copiar y abrir perfil". Calendario → "Abrir agenda". Teléfono → "Copiar número".
  - Secundarios en texto: "Copiar" y "Saltar".
- **Aprobar desaparece de la UI.** El primario hace en cadena: guardar si hay cambios → `approve` → `prepare_copy`/`send`. Sin cambios de API.

### Flujo

Abrir persona → leer la frase de "Por qué" → canal recomendado ya elegido → mensaje listo → primario. Al volver de la otra pestaña (evento `focus`/`visibilitychange` tras abrir un enlace): "¿Le enviaste el mensaje a Bruno? [Sí, marcar enviado] [Todavía no]". Con Sí: `contacted`, seguimiento a 7 días, aviso "marcado como enviado · Deshacer" y se abre la siguiente. Gmail marca enviado solo.

### Estados

| Estado | Dónde | Qué se ve |
|---|---|---|
| candidata | Por contactar | flujo normal |
| aprobada (`approved`, sin enviar) | Por contactar | chip "Listo para enviar" en la fila |
| enviada (`contacted`+) | sale de la cola → Mis contactos | aviso con Deshacer |
| seguimiento vencido | sección Seguimiento | chip "Toca seguimiento"; panel con mensaje corto y "Enviar seguimiento" + Respondió / Cerrar |
| sin canal | Por contactar, chip "Sin canal" | caja punteada (diseño-contacto E); primario "Siguiente persona", secundario "Buscar contacto otra vez" |
| cero resultados | pantalla | texto honesto actual (`opps.zero.*`) + "Ver las 3" / "Pegar hasta 3 enlaces" |
| búsqueda en curso | primera vez: `SearchingPanel` completo; con resultados previos: banda compacta (paso, tiempo, barra) y la cola sigue usable |
| cola vacía | pantalla | "Al día" + Buscar más + Ir a Mis contactos |

### Oportunidades vs Mis contactos

Se **diferencian**, no se fusionan: Oportunidades = qué hacer hoy (candidatas, aprobadas, seguimientos vencidos). Mis contactos = historial y pipeline (enviado → respondió → reunión → cerrado, no contactar). Los vencidos aparecen en ambos; el badge de la navegación se mantiene.

### Qué se elimina u oculta

Diagrama tú/ella, hero grande y su título "Tu primera recomendación", `Rejection` destacado, puntaje en la lista, chips de decisión, filtros de la lista, métricas del encabezado, `QuotaCard compact`, procedencia y gates fuera del `<details>`, "Ver todas" de móvil, botón Aprobar. Nota privada, No contactar y Borrar pasan al menú ⋯ (nota también en Mis contactos).

## 3. Modo oscuro

- **Tokens:** en `globals.css`, `@theme` queda como tema claro; se agrega `[data-theme="dark"]{ --color-bg:…; }` que redefine las mismas variables (Tailwind v4 genera utilidades con `var(--color-*)`, así que todo lo que usa tokens cambia solo). `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));` para excepciones.
- **Tokens nuevos:** `surface` (reemplaza `bg-white`), `surface2` (= neutral), `onprimary`, `ok`/`okbg` (hoy hex fijo en `Chip green`), `scrim`, `shadow-soft` por tema. Primario oscuro = `#7DD9AE` con texto `#08231A`; el verde de marca `#135A42` sigue en claro y en la barra lateral.
- **Paleta oscura (contraste WCAG medido):** bg `#0F1512`, surface `#18211C`, surface2 `#26322C`, ink `#E6EEE9` (13,96:1 sobre surface), ink2 `#A7B6AE` (7,81), ink3 `#C9D5CE` (10,91), primary texto `#7DD9AE` (9,75), onprimary/primary 9,80, warn `#F2C46B`/`#2E2410` 9,36, err `#FF9C8F`/`#331815` 8,11, prov `#9CC3F0`/`#142436` 8,60, ok `#8FE3B8`/`#163024` 9,34, tint `#13261E` con primary 9,37, focus `#5FD1A0` 8,73, line `#2C3A33`, borde de input `#6B8076` (3,91, cumple 3:1 de no-texto). Barra lateral `#0A1611` con `#D5E8DE` (14,46).
- **Arreglo en claro de paso:** el borde de input `#B9C3BC` da 1,81:1 contra blanco (no cumple 3:1); pasar a `#7F8E85` (3,44).
- **Preferencia:** `localStorage['repme-theme'] = 'light'|'dark'|'system'` (por defecto `system`, respeta `prefers-color-scheme` y escucha cambios). **Sin destello:** script inline en `<head>` de `layout.tsx` que lee la clave y pone `data-theme` y `style.colorScheme` en `<html>` antes de pintar; `<html suppressHydrationWarning>`. `viewport.themeColor` en dos entradas con `media` (claro `#11382A`, oscuro `#0A1611`).
- **Switch:** escritorio, control de 3 opciones (Claro / Oscuro / Auto, radiogroup) al pie de la barra lateral, sobre el usuario. Móvil, botón ícono en la barra superior (luna/sol, `aria-pressed`, `aria-label="Modo oscuro"`) que alterna claro/oscuro; "Auto" en Ajustes.
- **Componentes a tocar:** `ui.tsx` (Btn, Chip, Card, Avatar ring), `App.tsx` (nav inferior `bg-white/90`), `Editor.tsx`, `Contacts.tsx`, `SearchingPanel.tsx` (gradientes y rgba → variables), `Research.tsx` (`#EEF3FA`), `OppList.tsx`, `Mission.tsx`, `Settings.tsx`, `Onboarding.tsx`, `AuthParts.tsx`, `LegalDoc.tsx`, inputs/textarea. `Landing.tsx` no cambia.

## 4. Accesibilidad

Lista como `<nav>` con `<button aria-current>`; canales como `fieldset` + radios; pestañas de LinkedIn como radiogroup; foco al título del panel al cambiar de persona; atajos J/K solo con foco dentro de la lista (sin listener global); anuncio `role="status"` al marcar enviado; aviso con Deshacer 8 s y foco no robado; objetivos ≥44 px; diálogos con foco atrapado y Escape; `prefers-reduced-motion` ya cubierto; contraste verificado arriba.

## 5. Etapas

| # | Etapa | Esfuerzo | Archivos | Paralelo |
|---|---|---|---|---|
| 1 | Tokens + tema + script + switch | M | `globals.css`, `layout.tsx`, `ThemeSwitch.tsx` (nuevo), `App.tsx` (solo montar switch) | Agente A |
| 2 | Barrido de colores fijos | M | `ui.tsx`, `SearchingPanel.tsx`, `Research.tsx`, `Mission.tsx`, `Settings.tsx`, `Onboarding.tsx`, `AuthParts.tsx`, `Contacts.tsx` | Agente B, tras 1 |
| 3 | `ContactPanel` por canal (acciones, mailto, wa.me, LinkedIn 2 pasos, "¿Lo enviaste?") con fixtures | L | `ContactPanel.tsx`, `channelActions.ts` (nuevos) + tests Vitest de `channelActions` | Agente C, en paralelo con 1–2 |
| 4 | Bandeja: `Queue.tsx` + `PersonPanel.tsx`, reescribir `Opportunities.tsx`, retirar `Hero`/`OppList` | L | zona caliente: un solo agente | Agente D, tras 3 |
| 5 | Móvil (pantalla de persona, barra fija), estados, i18n es/en, QA a11y | M | `Opportunities.tsx`, `dict` | Agente D |

`Editor.tsx` queda como base del panel (lógica de guardar/aprobar/enviar/estado) y se adelgaza en la etapa 4; nadie más lo toca en paralelo.

## 6. i18n (nuevas claves, es / en)

`opps.queue.follow` Seguimiento / Follow-up · `opps.queue.todo` Por contactar / To contact · `opps.queue.rejected` Ver {n} evaluadas que no recomendamos / See {n} we didn't recommend · `opps.why` Por qué esta persona / Why this person · `opps.why.more` Ver fuentes y evaluación / Sources and scoring · `opps.contactBy` Contactar por / Reach via · `opps.pos` {i} de {n} / {i} of {n} · `act.sendGmail` Enviar por Gmail / Send with Gmail · `act.copyMail` Copiar y abrir correo / Copy and open email · `act.copyLinkedIn` Copiar nota y abrir LinkedIn / Copy note and open LinkedIn · `act.openWa` Abrir WhatsApp / Open WhatsApp · `act.copyForm` Copiar y abrir formulario / Copy and open form · `act.copyProfile` Copiar y abrir perfil / Copy and open profile · `li.step1` Nota de conexión / Connection note · `li.step2` Mensaje para charla / Chat message · `sent.ask` ¿Le enviaste el mensaje a {name}? / Did you send it to {name}? · `sent.toast` {name} marcado como enviado · seguimiento el {date} / {name} marked as sent · follow-up on {date} · `queue.done` Al día: contactaste a las {n} de hoy / All done: you reached today's {n} · `theme.light/dark/auto` Claro/Oscuro/Auto · Light/Dark/Auto · `theme.toggle` Modo oscuro / Dark mode.
