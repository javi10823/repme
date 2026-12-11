# Plan MVP para la beta cerrada

Objetivo: probar RepMe varias semanas con gente real, por invitación, sin dañar la confianza de nadie (usuarios ni personas contactadas) y sin pasarse de 50 USD/mes. Ya hecho y fuera de este plan: invitaciones, onboarding, cuotas, kill-switch, exportar/eliminar cuenta, /terms y /privacy, canal manual por perfil, i18n, redacción humana (etapas 1-3).

## 1. "Listo para invitar"

**Ola 1 (5 personas conocidas)**. Todo esto en verde:
- Tanda 0 y Tanda 1 terminadas (abajo).
- 0 personas omitidas, enviadas o "no contactar" reaparecen en búsquedas nuevas (test de relleno en verde).
- La retención de 90 días corre de verdad (pg_cron ejecutado al menos una vez, visible en `cron.job_run_details`).
- `NEXT_PUBLIC_CONTACT_EMAIL` configurado; /privacy y /terms muestran un email real.
- Ninguna búsqueda queda en `running` más de 6 minutos (barrido automático la pasa a `failed` y devuelve la cuota).
- 3 búsquedas reales de punta a punta en 3 ciudades distintas con cuenta de prueba `beta` (no dueño).
- Costo por búsqueda medido al menos de forma aproximada (tokens + `web_search_call`) y tope global ajustado a 50 USD.

**Ola 2 (hasta 20 personas)**. Además:
- Tanda 2 (fuentes de contacto) y Tanda 3 (observabilidad + presupuesto en USD) desplegadas.
- SMTP propio + Turnstile activos (el SMTP de Supabase no aguanta 20 altas).
- Ola 1 con: activación ≥ 60 %, ningún incidente de privacidad, costo medio ≤ 2 USD por usuario activo/semana, ningún error sin explicar en 7 días.

## 2. Roadmap por tandas

Regla de paralelización: un agente por grupo de archivos. `run-agent.ts`, `dashboard/route.ts`, `Opportunities.tsx`/`OppList.tsx` y las migraciones son "zonas calientes": nunca dos agentes a la vez. Cada migración nueva lleva número propio (`007_…`, `008_…`) asignado antes de lanzar agentes. Tests sin costo: funciones puras con Vitest (scoring, gates, style, validación de contactos, filtros de relleno) y rutas con fixtures (`ALLOW_FIXTURES=true` en local), nunca OpenAI.

### Tanda 0 — Base de pruebas (S) · BLOQUEANTE
- Vitest + ESLint + `npm run test`/`lint`; unificar `normName` en `src/lib/` (hoy duplicado).
- Fixtures de búsqueda (JSON) para correr `run-agent` sin OpenAI.
- Hecho: `npm run test` y `lint` pasan; al menos un test por cada función pura existente.
- Paralelo: no; es la base de todo.

### Tanda 1 — Confianza y cerrar el ciclo (L) · BLOQUEANTE para la ola 1
Ítems:
1. **Relleno**: excluir del relleno a quien tenga `skipped`, `sent_at`, `status` ≠ `candidate` o `do_not_contact`; hoy el relleno copia filas viejas y las reinicia a `candidate` (`run-agent.ts` ~221-241, `dashboard/route.ts` ~22-28).
2. **Mis contactos**: vista de todas las personas de todas las búsquedas (una fila por persona), con filtros por estado. Nueva ruta `GET /api/contacts` + componente nuevo.
3. **Estados manuales**: enviado / respondió / reunión / cerrado (la columna `status` ya admite esos valores); evento por cambio en `repme_events`.
4. **Copiar = marcar enviado**: tras copiar, preguntar "¿Lo enviaste?" y marcar `contacted`.
5. **Seguimiento a 7 días**: `next_action_at` = enviado + 7 días; aviso en la app (sin email por ahora).
6. **No contactar / borrar persona**: `do_not_contact` por usuario + lista global por `identity_key`/email que el motor respeta; borrado real de la fila.
7. **Retención 90 días** (`007_retention.sql`): pg_cron diario que borra personas no aprobadas ni contactadas >90 días y `repme_oauth_states` vencidos.
8. **"No era buena recomendación"**: botón con motivo corto, guardado como evento (insumo de calidad).
9. **Robustez**: barrido de búsquedas colgadas; búsquedas `partial` devuelven cuota; tope global sin contar al dueño; `import-cv` con `maxOutputLength` y `guardCostly` antes de descomprimir; traducir `CV_FAILED`/`CV_INVALID` y no mostrar códigos crudos; cabeceras de seguridad (CSP, `X-Frame-Options`) en `next.config`.

Áreas: `run-agent.ts`, `dashboard`, `opportunity`, `access.ts`, `import-cv`, `Opportunities.tsx`, `OppList.tsx`, `Editor.tsx`, `i18n`, migración 007.
Paralelo: agente A = ítems 1 + 6 (motor; zona caliente); agente B = 2 + 3 + 5 (nueva vista + ruta nueva); agente C = 7 + 9 (SQL, `access.ts`, `import-cv`, `next.config`). Ítems 4 y 8 tocan `Editor`/`Opportunities`: van después de B, no en paralelo.
Tests: relleno con fixtures (persona omitida/enviada nunca vuelve), transiciones de estado válidas, cuota devuelta en `partial`, función de retención en un esquema local, zip bomb rechazada.
Hecho: criterios de la ola 1 en verde.

### Tanda 2 — Fuentes de contacto (L) · BLOQUEANTE para la ola 2
Depende de: Tanda 1 (Mis contactos) y de `docs/diseno-contacto.md` (mockup en curso).
- `contact_points` (email, whatsapp, phone, website, contact_form, linkedin, github, x, instagram, calendar, other) con fuente y confianza (`008_contact_points.sql`).
- Validación determinista: email solo si aparece literal en la investigación con fuente HTTPS; sin ofuscados; nunca email con fuente LinkedIn.
- Orden de recomendación por canal; solo email se envía por Gmail; el resto copiar + abrir enlace.
- Borrador por canal, con adaptación bajo demanda (cuenta cuota).
- UI "Cómo contactarle", según la spec.
Paralelo: agente A = esquema + validación + tests (`src/lib/contact.ts`, nuevo); agente B = UI con datos de fixture. Integración en `run-agent.ts`/`prompts.ts` la hace uno solo al final.
Tests: tabla de casos de validación (email ofuscado, email en LinkedIn, http sin s, teléfono con formato raro).
Hecho: 0 contactos inventados en 10 búsquedas revisadas a mano.

### Tanda 3 — Observabilidad y presupuesto (M) · BLOQUEANTE para la ola 2
Puede empezar en paralelo con la Tanda 2 (archivos distintos) salvo el punto de registro en `run-agent.ts`, que se integra después.
- `repme_usage_log` (tokens, `web_search_call`, USD por llamada) y `repme_pricing` (tarifas editables).
- `MONTHLY_BUDGET_USD=50`; corte `BUDGET_EXCEEDED`; alertas al 50/80/100 % por email al dueño.
- Panel admin solo dueño: USD global y por usuario, búsquedas, errores, embudo de la beta (sección 4); `repme_logs` exportables a CSV.
- Reemplazar `GLOBAL_MONTHLY_RUN_CAP` por el tope en USD.
Tests: cálculo de USD con tarifas fijas; corte al superar el presupuesto; panel rechaza a no dueños.
Hecho: el costo de cada búsqueda de la ola 1 aparece en el panel y coincide ±15 % con la factura de OpenAI.

### Tanda 4 — Pulido (M) · puede esperar
Historial de búsquedas, nota privada por persona, cambiar email/contraseña, exportar contactos a CSV, favicon/manifest/OG, actualizar README y `md-specs/CLAUDE.md`. Todo paralelizable salvo lo que toque `Opportunities.tsx`.

### Tanda 5 — Redacción avanzada (M) · puede esperar
Preferencias de estilo en el perfil (tono, tú/vos/usted, firma) y botones Más corto / Más cálido / Más directo / Reescribir con cuota propia. Toca `prompts.ts`, `style.ts`, `Editor.tsx`, `Settings.tsx`: un solo agente.

Más adelante (no MVP): cola para búsquedas, Gmail para terceros, Google Sign-In.

## 3. Tareas humanas del dueño (empezar ya)

| # | Tarea | Espera típica | Bloquea |
|---|---|---|---|
| 1 | Configurar `NEXT_PUBLIC_CONTACT_EMAIL` en Vercel y redeploy | minutos | Ola 1 |
| 2 | Comprar dominio propio y apuntarlo a Vercel | 1 día (DNS) | 3, 4, 6 |
| 3 | SMTP propio (Resend/Postmark): verificar dominio (SPF, DKIM, DMARC) y configurarlo en Supabase Auth | 1-3 días | Ola 2 |
| 4 | Cloudflare Turnstile: crear sitio y pasar claves | 1 hora | Ola 2 |
| 5 | Revisión legal de /terms y /privacy por abogado (datos de terceros, Ley 25.326 y RGPD si hay europeos) | 1-3 semanas | Abrir más allá de la beta |
| 6 | Google Sign-In: proyecto de Google Cloud nuevo en modo Externo, cliente OAuth, proveedor en Supabase | 1 día; scopes básicos sin verificación larga | Opcional |
| 7 | Verificación de Google para `gmail.send` (dominio, política pública, video demo; posible evaluación de seguridad) | 4-8 semanas o más | Gmail para terceros |
| 8 | Activar pg_cron en Supabase y fijar alerta de facturación en OpenAI (límite duro mensual) | minutos | Tanda 1/3 |
| 9 | Elegir y contactar a las 5 primeras personas; crear un grupo/canal de feedback | 1 semana | Ola 1 |

Orden sugerido: 1, 8 y 2 hoy; 5 y 7 se lanzan esta semana porque son las esperas más largas; 3, 4 y 9 durante la Tanda 1.

## 4. Plan de la beta

- **Invitar**: un código por persona (de un solo uso) creado en Ajustes, enviado a mano con un mensaje personal y un video de 2 minutos.
- **Quiénes**: ola 1 = 5 personas de confianza con objetivos distintos (freelancer, búsqueda laboral, emprendedor, perfil técnico, perfil no técnico) y al menos 2 ciudades fuera de Rosario. Ola 2 = hasta 20, mitad conocidos de conocidos.
- **Qué medir** (en el panel admin, por ola):
  - Activación: % que completa el onboarding.
  - % que hace la primera búsqueda en 48 h.
  - % de personas recomendadas cuyo borrador se aprueba.
  - % de aprobados marcados como enviados.
  - % de enviados con respuesta (marcada a mano) y reuniones.
  - % de "no era buena recomendación".
  - Costo USD por búsqueda y por usuario activo.
  - Errores y búsquedas fallidas por día.
- **Feedback**: grupo de WhatsApp de la beta + botón "Contanos" en la app (mailto al email de contacto) + charla de 20 min con cada persona en la semana 2.
- **Ritmo**: revisión semanal fija (lunes) del panel + feedback → 3 prioridades de la semana; nota corta a los beta testers con lo que cambió.
- **Pausar** (kill-switch) si: gasto ≥ 80 % del presupuesto antes del día 20; > 20 % de búsquedas fallidas en 24 h; cualquier contacto inventado o queja de una persona contactada; incidente de privacidad.
- **Pasar a más abierto** cuando, con ≥ 20 usuarios por 4 semanas: activación ≥ 60 %, ≥ 30 % de aprobados enviados, respuestas > 0 de forma sostenida, costo por usuario activo dentro del presupuesto, legales revisados, SMTP y Turnstile activos, cero incidentes de privacidad. Entonces: lista de espera con invitaciones por tandas, no registro abierto.

## 5. Riesgos y mitigación

- **Spam y reputación del dominio de Gmail**: envío siempre manual con confirmación, límite diario, Gmail solo para el dueño hasta la verificación; SPF/DKIM/DMARC en el dominio propio; botón "no contactar" respetado globalmente.
- **Privacidad de terceros**: solo datos públicos con fuente, retención 90 días real, borrado bajo pedido, lista global "no contactar", email de contacto visible, revisión legal.
- **Costo**: cuotas actuales + tope en USD con corte automático + límite duro en OpenAI + alerta al 50/80/100 %.
- **Calidad por ciudad**: ciudades chicas dan pocos resultados; elegir testers en ciudades variadas, medir resultados por ciudad, mensajes honestos de cero resultados (ya hechos) y radio de búsqueda.
- **Soporte**: un solo canal (grupo + email), respuesta en 24 h hábiles, FAQ corta en la landing, errores con mensajes claros.

## 6. Decisiones abiertas

1. **¿Contar búsquedas `partial` como cuota?** Recomendación: no; devolver cuota si se recomienda a menos de 1 persona.
2. **¿Gmail para beta testers?** Recomendación: no en la beta; copiar + abrir enlace. Iniciar igual la verificación.
3. **¿Google Sign-In ya?** Recomendación: después de la ola 1; email + contraseña alcanza para 20 personas.
4. **¿Recordatorio de seguimiento por email o solo en la app?** Recomendación: solo en la app hasta tener SMTP propio.
5. **¿Lista "no contactar" global o por usuario?** Recomendación: ambas; global cuando la pide la persona contactada, por usuario cuando la marca el usuario.
6. **¿Cuotas de la beta (3/día, 15/mes)?** Recomendación: mantener y revisar con el costo real de la ola 1.
7. **¿Retención de personas contactadas?** Recomendación: conservarlas mientras la cuenta exista (son relación del usuario); borrar a los 90 días solo las no aprobadas ni contactadas.
8. **¿Presupuesto 50 USD fijo?** Recomendación: sí para la ola 1; recalcular antes de la ola 2 con el costo medido.
