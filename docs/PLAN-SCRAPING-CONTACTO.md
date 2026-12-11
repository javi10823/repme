# Plan: lectura de páginas propias para encontrar contacto publicado

Fecha: 2026-12-11. Caso testigo: C.F., sitio https://constantinoferrucci.com.ar/es/#contact.

## 1. Diagnóstico (caso C.F.)

**Cómo publica el sitio el email** (GET al HTML inicial, sin JS):
- Botón "Escribime": `<a href="/cdn-cgi/l/email-protection#4e2d…">`. Es la **ofuscación de Cloudflare** (XOR con la primera clave hex; el sitio carga `email-decode.min.js`). Decodificado da un gmail, idéntico al del JSON-LD.
- JSON-LD `Person` en `<head>`: `"email": "mailto:…@gmail.com"` en claro, más `sameAs` con LinkedIn y GitHub.
- LinkedIn y GitHub como `<a href>` normales. Sin formulario ni imagen. Todo está en el HTML inicial: no hace falta ejecutar JS.

**Base de datos**: hay dos filas. La de la corrida `7bf3ee59` es `pending_contact` y tiene 0 canales. La de `1f8b44e5` es `selected` (promovida) y tiene solo `website`, que en `gates.direct_channel.params.why` muestra que LinkedIn y GitHub se descartaron con "URL is not in the real source catalog". **El modelo nunca propuso un email** (no hay ningún descarte de tipo email en `why`). La URL del sitio sí estaba en el catálogo (`s6`/`s8`) y aparece como fuente de toda la evidencia. En `timings`, la ola 1 terminó en 46,4 s, así que la ola 2 de enriquecimiento (`elapsed() < 45_000`) no corrió.

**Dónde se rompe la cadena**
1. `run-agent.ts:20-33` (`buildCatalog`) solo guarda `url` y `title` de `web_search_call.action.sources`. El web_search de OpenAI **no entrega la página**: el texto que ve la validación es `output_text`, un resumen del modelo de unas 90 palabras por persona (`prompts.ts:17`).
2. El texto visible del sitio dice "Escribime" o "[email protected]" (así lo reescribe Cloudflare). El email legible solo está en un `<script type="application/ld+json">`, y un extractor de texto lo descarta. Lo más probable es que el email nunca llegara al modelo.
3. Si hubiera llegado como `cdn-cgi` o "email protected", el prompt manda ignorarlo (`prompts.ts:10`: "no uses emails ocultos (... "email protected")") y el validador lo tira (`contact-points.ts:80` regex `OBFUSCATED` con `email[-_ ]?protect|cdn-cgi`, aplicado en `:207`).
4. Aun con el email en claro, `contact-points.ts:213` exige que aparezca literal en `researchText` (`run-agent.ts:91`). Un email que el servidor lee de la página no tiene cómo pasar.
5. LinkedIn y GitHub cayeron en `contact-points.ts:242` porque esas URLs exactas no eran fuentes del web_search, aunque el sitio propio de la persona las enlaza.

**Conclusión**: no hay ningún paso que lea páginas. Toda la información de contacto depende de lo que el modelo resume a partir de snippets. Las reglas anti-alucinación (catálogo y literalidad) están bien pensadas para lo que inventa el modelo, pero no tienen una vía para datos que el servidor observa por sí mismo.

## 2. Solución: lector determinista de páginas propias (`page-reader`)

Paso en servidor, sin tokens. Para cada candidato `selected`, `reserve` o `pending_contact` con el gate de identidad aprobado:

**Qué URLs lee** (máx. 3 por persona, unas 10 por búsqueda): las URLs del catálogo de esa persona, es decir `profile_source_id` y los `source_id` de su evidencia y sus canales. Se priorizan su sitio personal, la página de contacto o equipo de su organización y el sitio `website` validado. Se excluyen LinkedIn, X, Instagram, Facebook, buscadores, agregadores y PDF. Si la página es la home, la segunda pasada prueba `/contact`, `/contacto`, `/es/contacto` y los enlaces internos cuyo texto o `href` contenga contact|contacto|about|equipo|team, siempre del mismo host registrable.

**Qué extrae** (parser HTML liviano, sin ejecutar JS):
- `mailto:` en `<a href>`, emails en texto visible y JSON-LD (`Person.email`, `sameAs`, `ContactPoint`).
- `tel:`, `wa.me/…` y `api.whatsapp.com/send?phone=`.
- Enlaces a perfiles de LinkedIn, GitHub, X e Instagram, a agendas (Calendly, Cal.com…) y formularios (`<form>` con campo email en página de contacto).
- **Decodificación de ofuscaciones**: se aceptan Cloudflare `data-cfemail` / `/cdn-cgi/l/email-protection#hex` y las entidades HTML (`&#64;`, `%40`). Son transformaciones exactas y reversibles que aplica el propio sitio o su CDN, así que el resultado es el email que la persona publicó para ser contactada. No es una deducción. `[at]`/`(arroba)` **solo** se acepta como patrón local estricto (`usuario [at] dominio [dot] tld`, en una página de la propia persona, resultado con `EMAIL_RE` válido) y con confianza `medium`. Se rechaza en páginas de terceros. Siguen prohibidos las imágenes, el OCR y la deducción por patrón.

**Validación**: se agrega a `contact-points.ts` el `ValidateOpts.observed: {kind,value,url,source_url}[]` y la `Provenance` `'page'`. Un punto observado sustituye la regla de literalidad, porque la evidencia es el HTML que bajó el servidor, y la regla del catálogo, porque la `source_url` es una URL del catálogo o una subpágina del mismo host registrable. Todo lo demás se mantiene: formato, no-reply, desechables, genéricos, perfil exacto y `SOCIAL_HOSTS`. La confianza es `high` si el dominio del email coincide con el host de la página propia o si la página es el `profile_source_id` (sitio personal con gmail incluido). Es `medium` para casillas genéricas o páginas de organización que no nombran a la persona. La regex `OBFUSCATED` sigue aplicándose a lo que propone el modelo y no a lo que decodifica el servidor.

**Enganche**: se agrega una función `enrichFromPages(items)` en `run-agent.ts` que corre después de `merge()` de la ola 1 y **antes** de decidir la ola 2. Re-ejecuta `decide` solo para los candidatos que cambian; es determinista, no llama al modelo. Si aparece un canal directo, `nReal()` sube y la ola 2, que cuesta tokens, se evita. Si el borrador se escribió para `website` y ahora hay email, se reescribe el canal recomendado y el asunto con `polishDraft` (sin LLM), o se marca para redactar al promover.

**Re-enriquecimiento a pedido**: la acción `promote` de `api/opportunity/route.ts:36` lee las páginas antes de comprobar `NO_CHANNEL`. Hoy la fila `pending_contact` de C.F. devolvería 409. Hace falta un límite por usuario de 20 lecturas por día. También conviene un botón "Buscar contacto en su sitio" para filas `website`.

## 3. Seguridad (SSRF) y límites

- Solo `https:`, puerto 443 y host con punto, sin credenciales en la URL.
- Resolución DNS propia (`dns.lookup` con `all: true`): se rechaza si **cualquier** IP es privada, loopback, link-local, CGNAT, `169.254.169.254`, `fd00::/8`, `::1` o IPv4-mapeada. Se conecta a la IP verificada (agent con `lookup` fijado) para evitar DNS rebinding.
- Redirects manuales (`redirect: 'manual'`), máximo 3, revalidando esquema, host e IP en cada salto.
- Timeout de 6 s por página, corte a 1 MB leyendo el stream, `content-type` debe ser `text/html`, `Accept-Encoding` gzip.
- Concurrencia de 4, máximo 3 páginas por persona y 10 por búsqueda. Presupuesto de pared de 8 s: corre en paralelo con el arranque de la ola 2 o antes de ella, dentro de `maxDuration = 300` (`api/run/route.ts:11`) y del corte de 45 s.
- User-Agent honesto: `RepMeBot/1.0 (+https://<dominio>/bot)`. Se respeta `robots.txt` (cache por host durante la búsqueda). Si responde 401/403/429 o hay challenge, se abandona sin reintentos ni rotación. No se evaden bloqueos.
- No se guarda el HTML. Solo se persisten los puntos validados y la `source_url`. El log registra host y cantidad, nunca valores.

## 4. Privacidad y legalidad

Solo se toman datos que la persona publicó en su propia página o en la de su organización para ser contactada. No se cruza información entre fuentes ni se infieren datos. La política de privacidad debe agregar: "RepMe lee páginas públicas citadas para extraer canales de contacto publicados; no almacena su contenido". "No contactar" y el borrado siguen aplicando.

## 5. JS y alternativas descartadas

- Sitios renderizados en cliente: segunda pasada con `/contact` y `sitemap.xml` (URLs con contact|contacto). Si no aparece nada, se mantiene `website`. Un navegador headless queda descartado en Vercel por el tamaño de Chromium, el tiempo de arranque y la superficie de ataque. El caso C.F. no lo necesita.
- Apollo/Hunter: costo, base de terceros y datos que la persona no publicó. Se descartan.
- Deducir emails por patrón: prohibido (regla existente).

## 6. Tests

- Sin red, en `scripts/test-page-reader.ts` con fixtures en `scripts/fixtures/pages/`: mailto, cfemail en las dos variantes, JSON-LD, entidades, `[at]` en sitio propio y en tercero (rechazo), wa.me, tel nacional (rechazo), página sin contacto, HTML de 2 MB (corte), `content-type` PDF.
- SSRF con un resolver inyectado: `127.0.0.1`, `10.x`, `169.254.169.254`, `[::1]`, redirect a IP privada, `http:`, puerto 8080, DNS con una IP pública y otra privada, robots `Disallow`.
- `test-contact-points.ts`: provenance `page` evita la literalidad; un email `page` en LinkedIn se rechaza.
- Caso real, manual y de solo lectura: script que lee el sitio indicado y emite el resultado enmascarado.

## 7. Etapas

| # | Qué | Archivos | Esfuerzo |
|---|---|---|---|
| 1 | Fetch seguro (SSRF, límites, robots) y sus tests | `src/lib/safe-fetch.ts`, `scripts/test-safe-fetch.ts` | 1 d |
| 2 | Extractor y decodificadores con fixtures | `src/lib/page-extract.ts`, `scripts/test-page-reader.ts` | 1 d |
| 3 | `observed` y provenance `page` en la validación | `contact-points.ts`, `opportunity-score.ts` | 0,5 d |
| 4 | Enganche en la búsqueda, re-decide y timings | `run-agent.ts` | 0,5 d |
| 5 | Re-enriquecimiento en `promote` y botón | `api/opportunity/route.ts`, UI | 0,5 d |
| 6 | Política de privacidad y página `/bot` | docs y UI | 0,25 d |

Las etapas 1 y 2 se pueden hacer en paralelo, y la 3 también, porque solo depende del tipo `observed`. Las etapas 4 y 5 vienen después de 1 a 3.

## 8. Criterios de hecho

- Para el sitio indicado se detecta el gmail (desde cfemail y desde JSON-LD, deduplicado) con `provenance: 'page'`, confianza `high` y `recommended_channel = 'email'`. LinkedIn y GitHub quedan como canales válidos.
- Promover la fila `pending_contact` de C.F. ya no devuelve `NO_CHANNEL`.
- Todos los tests SSRF pasan y ninguna IP privada recibe conexión (lo verifica el resolver espía).
- El lector suma 8 s o menos de pared por búsqueda (p95), no consume tokens de OpenAI y no persiste HTML.
- En 10 búsquedas reales, la proporción de personas `website`-only que pasan a tener email o WhatsApp se mide y se reporta en Admin.
