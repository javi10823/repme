# Plan: verificación de emails (Opus, 2026-12-12)
Disparador: un email recomendado (genérico hello@ de una empresa) rebotó con "No se encontró la dirección" (550 5.1.1): el dominio SÍ tenía servidor de correo, no existía el buzón. Un chequeo de MX no lo habría evitado; solo lo detecta un verificador SMTP de terceros.

## Hallazgos del código
- Hoy no hay verificación de entregabilidad (ni MX ni SMTP). Un buzón genérico (info@, hello@, hola@) baja a confianza media (`contact-points.ts:92,253`) pero sigue siendo canal directo (`hasDirect`, :86), `email_status='published'` siempre (`run-agent.ts:422`) y enviable por Gmail (`send/route.ts:30-33`).
- No se pueden ver rebotes (permiso Gmail solo `gmail.send`).

## Apollo: NO
Es una base de contactos: obtener emails de ahí contradice CLAUDE.md (no comprar bases); ya descartado en `docs/PLAN-SCRAPING-CONTACTO.md:58`. Hunter/Snov: igual para su buscador. Lo permitido: VERIFICAR un email ya publicado por la persona.
Recomendación: ZeroBounce (~0,008-0,01 USD por email, ~100 gratis/mes; precios a confirmar) o alternativa más barata MillionVerifier (~0,004, más grueso con catch-all). Límite honesto: 15-30 % de dominios de empresa quedan "riesgoso/desconocido" (catch-all). Privacidad: mandar solo la dirección; mencionarlo en /privacy (Ley 25.326, RGPD).

## Arquitectura mínima
1. Gratis (ya): buzón genérico no cuenta como canal directo de la persona ni en la métrica del 91 %; etiqueta "Buzón general de la empresa"; confirmación explícita antes de enviar a un genérico; botón "rebotó" (evento `bounced`).
2. Gratis: `src/lib/email-verify.ts` `precheck` (sintaxis, MX con `node:dns/promises`, MX nulo RFC 7505, desechables), caché 7 días. No detecta buzón inexistente, lleno, catch-all.
3. Pago, en modo shadow primero: interfaz `EmailVerifier` + ZeroBounce; solo para el email recomendado de las `selected` (máx 3 por corrida, ~0,03 USD); caché `repme_email_checks` (migración 017, clave sha256 del email); entrada `email_verify` en catálogo de fuentes con tope 2 USD/mes (`source-control.ts`); `email_status` = verified|risky|invalid|published; `invalid` elimina el contacto y bloquea el envío; UI "verificado / sin verificar".
4. Menú: no una pantalla nueva; extender Admin → Fuentes con la sección "Complementos" (estado, tope, gasto, resultados), solo dueño.
Medición: rebotes por 100 envíos, inválidos evitados (shadow vs activo), costo por email verificado, % seleccionadas con email `valid` vs referencia 91 %. No hacer: Apollo/Hunter/Snov como fuente, adivinar patrones nombre@empresa, SMTP propio, pedir `gmail.readonly`.
