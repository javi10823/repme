# Plan: logo, tema Claro/Oscuro y modos (Opus, 2026-12-12)
Orden: 1 tema, 2 indicador de modo, 3 logo, 4 Negocios (espera decisión del dueño). Ninguno de los tres primeros usa OpenAI.

## Logo (hoy: "R" en 6 lugares: App.tsx:164,181; Skeleton.tsx:42,47; Landing.tsx:177; AuthParts.tsx:15; sin favicon/manifest/og)
Dirección recomendada A "Puente": dos puntos (vos y la otra persona) unidos por un arco = el representante que hace la presentación. Paleta real: `--color-side #11382A`, `--color-mint #B8EFD0` (globals.css:5-6).
Marca con verde: viewBox 32, rect rx8 fill #11382A; path `M9 20C9 10.5 23 10.5 23 20` stroke #B8EFD0 w3 round; círculos (9,21.5) y (23,21.5) r3.5 fill #B8EFD0. Monocromo: mismo dibujo con currentColor.
Pasos: componente `Logo.tsx` (brand|mono) que reemplaza los 6 sitios; `src/app/icon.svg`, `apple-icon.tsx`, `manifest.ts` (theme_color #11382A), `opengraph-image.tsx`; build y revisar favicon en pestañas claras/oscuras.

## Tema (ThemeSwitch.tsx:6-28, layout.tsx:8)
Solo Claro/Oscuro. Sin elección guardada → se toma prefers-color-scheme al cargar, sin guardar hasta el primer toque; se quita el listener de matchMedia; sin migración (quien tenía "Auto" no tiene clave). `src/lib/theme.ts` `resolveTheme`; borrar `theme.auto` (i18n es/en shell.ts:5); `scripts/test-theme.ts`.

## Modos
Ya existe `mode in ('networking','business')` en perfiles/corridas/oportunidades (migración 001) pero todo está forzado a networking (dashboard/route.ts:16, profile/route.ts:28, run/route.ts:40, run-agent.ts:418, App.tsx:66,103,114). Hoy el modo se ve solo en texto chico de la barra lateral (App.tsx:172), un ítem "Carrera · Negocios pronto" (App.tsx:167) y una tarjeta en Misión; en el celular no se ve.
Recomendación: Negocios es un MODO SEPARADO, no Networking ampliado (resultado distinto: cliente potencial vs reunión entre pares; mensaje con oferta + baja obligatoria; rúbrica de necesidad; riesgos de spam, límite de envíos, Ley 25.326, métricas contaminadas). Arquitectura: `mode` como eje; `repme_profiles.mode_prefs jsonb`; `src/lib/modes/{networking,business}.ts`; Networking idéntico a hoy con test de regresión; `salesPitch` dependiente del modo.
Etapas: E0 (ya, gratis): etiqueta fija "Networking" en encabezado de escritorio y celular con explicación al tocar, quitar el ítem desactivado, nombre unificado "Negocios". E1 (decisión del dueño): levantar "V2 prohibido" de CLAUDE.md y aprobar docs/PLAN-NEGOCIOS.md. E2: `mode` de punta a punta, solo dueño, filtros por modo y selector. E3: motor Negocios con fixtures; corridas reales con permiso. E4: abrir a invitados tras medir.

## Fotos (agregado por el dueño)
Diagnóstico: el lector de páginas solo leía a personas SIN canal directo, así que las recomendadas con email/WhatsApp nunca tenían foto (0 de 102). Corregido: también lee a las seleccionadas sin foto (prioridad menor) y `scripts/backfill-photos.ts` completó las existentes (30 fotos de 111). No se vuelven a usar avatares ilustrados para personas reales (podrían contradecir quién es la persona).
