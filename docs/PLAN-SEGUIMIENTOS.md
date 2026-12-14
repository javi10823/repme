# Plan de Seguimientos (2026-12-14)

## Hecho (etapa 1)
Ver README («Follow-ups») y `docs/MOTOR-LOG.md` (2026-12-14, noche). Código: `src/lib/followups.ts` (puro), `src/lib/followups.server.ts` (Gmail, base, OpenAI), `src/app/api/followups/route.ts`, `src/components/repme/Followups.tsx`, migración `026_followups.sql`.

## A hacer a mano por el dueño
1. Aplicar `supabase/migrations/026_followups.sql` en Supabase (crea `repme_followups`, la columna `in_person_scheduling_url`, el cupo `followup_draft` y siembra el link de café del dueño si su fila es `plan='owner'` en `repme_access`; verificar en Misión → Enlaces).
2. Desplegar y **reconectar Gmail** en Ajustes aceptando el permiso de lectura (`gmail.readonly`).
3. Abrir Seguimientos con el hilo de Alejandro D.: debe aparecer «Falta responder» con el extracto; «Redactar respuesta con IA» (cuesta unos centavos) debe proponer reunión con el link de café; «Aprobar y enviar» responde en el mismo hilo.

## Etapa 2 (no hecho)
- Redactar el seguimiento del día 7 y el cierre del día 14 con IA (hoy solo se avisa y se puede cerrar).
- Insertar en el borrador los horarios concretos que propuso la persona cruzándolos con Google Calendar.
- Detección incremental con `history.list` en vez de `threads.get` por hilo (menos llamadas).
- Aviso por email/push cuando llega una respuesta (hoy: al abrir la pantalla o con el cron diario de las 04:00 UTC).
- Extender a más usuarios requiere verificación de Google para `gmail.readonly` (restringido) o pasar a otra vía (reenvío a una casilla de RepMe).
