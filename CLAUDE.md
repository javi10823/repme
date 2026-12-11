# CLAUDE.md — RepMe

Representante personal con IA (V1 = solo Networking; V2 prohibido). Beta cerrada por invitación. Este archivo manda sobre `md-specs/CLAUDE.md` (documento viejo del Builder Day, desactualizado).

## Reglas permanentes
- Responder al dueño en español. Decidir las dudas abiertas con criterio propio y recomendar; no devolver decisiones.
- Subir cada tarea directo a `main` (sin PRs). Mantener el README honesto.
- Nunca simular éxito en vivo: el modo en vivo jamás cae a mocks. El modo sin OpenAI (`REPME_DEV_FIXTURES=1`) existe solo en local y falla al arrancar en producción.
- Todo uso de OpenAI pasa por `callAI` en `src/lib/usage.ts`. Nunca llamar a OpenAI en pruebas sin pedir permiso al dueño: cada búsqueda real cuesta dinero.
- Secretos (`.env.local`, claves, tokens de sesión, `CRON_SECRET`): nunca imprimirlos ni commitearlos. Datos de terceros: solo iniciales en informes.
- Antes de desplegar: `npm run check` (typecheck + tests) y `npm run build`. Despliegue: push a `main` y `vercel deploy --prod --yes`.

## Revisión periódica de costos (obligatoria)
Cada ~2 semanas, y siempre antes de invitar una nueva tanda de usuarios o de subir cuotas/tope:
1. Mirar Admin → Uso y costos: gasto del mes contra el tope (50 USD), costo medio por búsqueda y por usuario, y los avisos de "precios sin confirmar" / "incluye estimaciones".
2. Comparar contra la cifra de referencia de `docs/PLAN-COSTOS.md` (~0,19 USD por búsqueda antes de las palancas; objetivo ~0,13) y revisar si los precios de `repme_pricing` están confirmados (Admin → Controles). Contrastar con el panel de uso de OpenAI: las búsquedas web son lo que más pesa.
3. Separar gasto de pruebas del uso real (por `user_id`); no sacar conclusiones con datos de pruebas.
4. Vigilar a la vez la efectividad: % de personas seleccionadas con canal de contacto de confianza alta (referencia 91 %, piso 80 %). Reducir costo nunca puede bajar la calidad de la verificación de datos.
5. Si el costo por búsqueda sube más de un 20 % o el gasto proyectado supera el 80 % del tope, parar y proponer ajustes antes de seguir.
Registrar el resultado en `docs/PLAN-COSTOS.md` (fecha, cifras, decisión).
