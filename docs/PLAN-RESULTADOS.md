# Plan mínimo de resultados: respuestas y reuniones (Opus, 2026-12-12)
Objetivo del producto: conseguir reuniones. No se leen correos (Gmail pide permisos restringidos y verificación anual): el usuario marca a mano, igual para email, WhatsApp y LinkedIn.

Ya hecho: Gmail marca contactado con seguimiento; reunión sin respuesta previa cuenta como "respondió"; botón principal del canal marca contactado.

Pendiente, en pasos deployables (sin OpenAI):
1. `statusPatch` puro + tests; "cerrado sin respuesta" distinto de "cerrado tras reunión" (Contacts.tsx:86-88).
2. Migración 016: `outcome` (collab | keep_in_touch | no_match), `contacted_via`, `discovery_sources text[]`; evento `outcome`; acción `set_outcome` solo desde `meeting_confirmed`.
3. UI: en Contactos, con la persona en "nos reunimos", chips "¿Cómo fue?" (Conectamos para trabajar juntos / Buena relación, seguimos en contacto / No hubo match) + nota existente; Inicio: contactos / respondieron / reuniones (7 días).
4. Guardar `discovery_sources` al insertar la oportunidad (run-agent.ts ~418).
5. Vista `repme_outcomes_v` + `scripts/outcomes-report.ts` (respuesta y reunión por canal, fuente, afinidad mismo campo/complementaria, círculo; costo por reunión), con cuentas de prueba excluidas.
Muestra honesta: con ~20 contactos solo conteos; ninguna decisión del motor con menos de ~30 casos por grupo. No: ampliar permisos de Gmail/Calendar, clasificar con IA, marcar automático, texto libre extra.
