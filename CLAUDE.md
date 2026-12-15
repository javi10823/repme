# CLAUDE.md — RepMe

Representante personal con IA (V1 = Networking, ya en uso; V2 = modo Lead generation, habilitado por el dueño el 2026-12-12: se planifica en `docs/PLAN-LEADS.md` y se construye por etapas, con permiso del dueño para cada corrida real). Beta cerrada por invitación. Este archivo manda sobre `md-specs/CLAUDE.md` (documento viejo del Builder Day, desactualizado).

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

## Mejora continua del motor (meta: el mejor motor de recomendación; mejora diaria y medida)
Ciclo corto, un cambio por vez, siempre con número antes y después:
1. **Medir** con `docs/audit/CALIDAD-recomendaciones.md` como línea de base: precisión útil (juicio 1/2/3 de una muestra), % repetidos, % con evidencia de la persona (no de la empresa), % con evidencia fechada, % con email/WhatsApp de confianza alta, candidatos viables por corrida (meta ≥ 5), costo por búsqueda (meta ≤ 0,15 USD) y búsquedas con 0 recomendadas.
2. **Elegir** el cambio de mayor impacto de `docs/audit/CALIDAD-recomendaciones.md` y `docs/audit/MOTOR-*.md`; preferir cambios deterministas y gratuitos (código, fuentes públicas) antes que más llamadas a OpenAI.
3. **Probar** con fixtures y pruebas unitarias; una corrida real solo con permiso del dueño (cuesta dinero), siempre contra la misma ciudad y misión para comparar.
4. **Decidir y registrar** en `docs/MOTOR-LOG.md`: fecha, cambio, cifras antes/después, decisión (mantener / revertir). Si baja la calidad o sube el costo >20 % sin ganar candidatos o precisión, se revierte.
Principios: nunca bajar la calidad de la verificación para ahorrar costo; nunca inventar datos; equilibrio entre inteligencia y costo; el orden de contacto es email, luego WhatsApp, luego el resto; no comprar bases de contactos. LinkedIn y redes sociales (Instagram, X, Facebook, etc.): nunca entrar, scrapear, descubrir empresas ni contactar por ahí; solo se permite leer en Google (buscador público) los fragmentos de un perfil para confirmar identidad y cargo de alguien ya encontrado por otra vía (decisión del dueño, 2026-12-12; vale igual para todas las redes). La regla limita lo que hace RepMe, no lo que aporta el usuario: el texto que el usuario copia y pega él mismo de una red (por ejemplo el perfil de LinkedIn de un cliente suyo) sí se puede usar, marcado como «pegado por el usuario», sin guardarlo crudo (decisión del dueño, 2026-12-15). Las búsquedas web automáticas deben excluir redes en código antes de que el modelo vea el contenido (por eso Brave + lector propio y no la búsqueda web de OpenAI, que no permite excluir dominios).
