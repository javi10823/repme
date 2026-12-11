# Registro de mejoras del motor
Formato: fecha · cambio · antes → después · decisión. Línea de base: `docs/audit/CALIDAD-recomendaciones.md`.

## 2026-12-11
- Línea de base (informe de calidad, motor viejo): precisión útil estimada 35-50 % por persona (~25 % por fila), 38 % de filas repetidas, 24 % de búsquedas con 0 recomendadas, 7 % de recomendadas con evidencia fechada, costo medio 0,155 USD.
- Corrida real (Rosario, misión actual, dueño): 3 candidatos (2 recomendados), 0,237 USD, 0 señales públicas (2 personas consultadas). Causa probable: pool agotado + tope de 3 candidatos por pasada + 45 nombres excluidos.
- Cambios aplicados: orden email > WhatsApp > resto; dedupe por URL de perfil; LinkedIn conserva la pregunta final; segunda ola solo si no hay recomendable (la de <5 costó más y no sumó). Señales públicas (GitHub, Wikidata, GDELT, OSM) como enriquecimiento.
- Pendiente (de MOTOR-opus / MOTOR-openai): descubrimiento con fuentes gratuitas, subir el tope de candidatos por pasada, ampliar el pool cuando la ciudad se agota.
