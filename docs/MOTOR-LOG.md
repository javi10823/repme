# Registro de mejoras del motor
Formato: fecha · cambio · antes → después · decisión. Línea de base: `docs/audit/CALIDAD-recomendaciones.md`.

## 2026-12-11
- Línea de base (informe de calidad, motor viejo): precisión útil estimada 35-50 % por persona (~25 % por fila), 38 % de filas repetidas, 24 % de búsquedas con 0 recomendadas, 7 % de recomendadas con evidencia fechada, costo medio 0,155 USD.
- Corrida real (Rosario, misión actual, dueño): 3 candidatos (2 recomendados), 0,237 USD, 0 señales públicas (2 personas consultadas). Causa probable: pool agotado + tope de 3 candidatos por pasada + 45 nombres excluidos.
- Cambios aplicados: orden email > WhatsApp > resto; dedupe por URL de perfil; LinkedIn conserva la pregunta final; segunda ola solo si no hay recomendable (la de <5 costó más y no sumó). Señales públicas (GitHub, Wikidata, GDELT, OSM) como enriquecimiento.
- Pendiente (de MOTOR-opus / MOTOR-openai): descubrimiento con fuentes gratuitas, subir el tope de candidatos por pasada, ampliar el pool cuando la ciudad se agota.

## 2026-12-11 (tarde) · A/B motor A (actual) vs B (investigación ancha de 8 + borradores solo para los elegidos)
Gasto de pruebas con aprobación del dueño (tope 2 USD): 0,57 USD en 4 corridas. Perfil del dueño modificado temporalmente (ciudad y objetivo) y restaurado igual que estaba.
| Corrida | Pool | Candidatos / viables / elegidos | Costo | Tiempo |
|---|---|---|---|---|
| A, Rosario (antes de los cambios) | agotado | 3 / 2 / 2 | 0,237 | 70 s |
| B, Rosario | agotado | 1 / 1 / 1 (7 devueltos, 6 ya vistos) | 0,113 | 62 s |
| B, Córdoba | fresco | 6 / 6 / 2 (ambos con email y mensaje) | 0,184 | 90 s (con pasada de completado) |
| A, Mendoza | fresco | 6 / 5 / 2 (ambos con email y mensaje) | 0,158 | 44 s |
Conclusión: **el cuello de botella no es el tope de 3 por pasada sino el agotamiento del pool** (en Rosario, 6 de 7 devueltos ya estaban vistos). Con un pool fresco, A ya da 5-6 viables a 0,158 USD y 44 s; B no gana (+16 % costo, el doble de tiempo). Decisión: **B queda detrás del interruptor (`engine: 'B'` solo dueño, o `REPME_ENGINE=B`), A sigue por defecto.** Se mantiene de B lo útil: el borrador se escribe después, solo para los elegidos, cuando falta (cierra el caso "recomendada sin mensaje").
Hallazgo extra: el objetivo del usuario decide la ciudad más que el campo ciudad (si el objetivo dice "Rosario", el modelo busca en Rosario). Los objetivos no deberían nombrar la ciudad, o debería validarse.
Siguiente palanca: **ampliar el pool cuando la ciudad se agota** (radio y provincia automáticos o a propuesta del usuario) y **descubrimiento gratuito** (GitHub por ubicación/tema, Wikidata, GDELT, OSM) antes de gastar en web_search.
