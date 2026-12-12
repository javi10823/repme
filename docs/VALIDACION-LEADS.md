# Validación manual del modo Lead generation (sin código, costo 0)

Aprobada por el dueño el 2026-12-12. Mientras no termine, **no se construye E2 en adelante** (E1 queda). Todo se anota con iniciales de personas; sin claves ni datos de terceros en el repo.

## Paso 1 · ¿Se puede contactar sin Apollo? (1 tarde)
Tomar 30 empresas de las campañas del dueño. Sin Apollo y sin adivinar correos, anotar por empresa:
| # | País/ciudad | Tamaño (confirmado/estimado/desc.) | ¿Decisor con nombre en fuente pública? (URL+fecha) | ¿Correo publicado junto al nombre? | ¿Señal fechada ≤ 180 días? (tipo) | Minutos que llevó |
Medidas: A = % con decisor nombrado; B = % con correo publicado junto al nombre; C = % con señal fechada. **Corte:** si B < 10 % (menos de 3 de 30), el diseño actual no alcanza y se reabre la decisión de Apollo / correo aportado por el usuario.

## Paso 2 · ¿Llega a la bandeja? (1 hora)
Desde el dominio de prospección, enviar el mismo mensaje tipo a cuentas propias de Gmail, Outlook y Yahoo. Anotar: bandeja principal / promociones / spam, por proveedor. Repetir con el buzón que usaría el modo leads.

## Paso 3 · ¿Responden? (2–3 semanas)
Solo si el paso 2 llega a bandeja: retomar la campaña pausada con el mensaje del plan (señal citada, una propuesta concreta, 20 min, baja incluida), 3–5 por día, hasta 60–100 envíos. Anotar por envío: segmento, ciudad, señal, enviado, rebote, respuesta (positiva/negativa/neutra), reunión.

## Criterios
- **Seguir:** B ≥ 10 % **y** llega a bandeja **y** al menos 1–2 respuestas positivas en los primeros ~60 envíos.
- **Reabrir Apollo / correo aportado:** B < 10 %.
- **Revisar oferta o segmento (no el motor):** llega a bandeja pero 0 respuestas positivas en 60–100 envíos. Con 100 envíos y < 2 positivas se congela el modo.
- Registrar el resultado en `docs/MOTOR-LOG.md` (fecha, cifras, decisión).
