# Plan: ciudad de búsqueda libre (ej. Miami) con radio propio
Resumen del plan de Opus (2026-12-12). Estado: sin implementar.

1. Modelo: columna nueva `search_city text null` (migración 019; la 018 es de ZeroBounce); vacía = `profile.city`. `profile.city` sigue siendo dónde vive (firma, "probar otra ciudad"). Función pura `searchCityOf(profile)` en geo-steps.ts; reemplaza `profile.city` en run-agent.ts (94, 180, 185, 208, 376). `neutralizeGoal` borra también la ciudad de residencia del objetivo. El área se resuelve siempre (también con radio 0); si GeoNames no ubica la ciudad, 422.
2. Historial por ciudad de búsqueda (`GeoRecord.city`); inventario del dashboard compara `search_city ?? city` (profile_snapshot en run/route.ts:41, dashboard/route.ts:37).
3. Idioma/tratamiento del mensaje: `messageStyle` usa solo la etiqueta del área de búsqueda (Miami → inglés, Madrid → tú, Montevideo → vos).
4. Vínculo local: país tomado de la etiqueta (opportunity-score.ts:75-76, semantic-gates.ts:7 `FOREIGN_CC` por país); GitHub `cityIs` parametrizado (github.ts:40); Brave `search_lang` según país (brave.ts); news_local da 0 fuera de Argentina.
5. UI: `GET /api/geo/suggest?q=` (GeoNames, caché 30 días, mínimo 2 letras); en Mission.tsx campo "Buscar alrededor de" + "Usar mi ciudad" + chips Solo la ciudad / 10 / 25 / 50 / 100 / 200 km; textos de Home, Opportunities, PersonPanel con la ciudad de búsqueda.
6. Presencial vs virtual: distancia casa→centro de búsqueda; si > 100 km el borrador propone videollamada de 30 min en vez de café.
7. Riesgos: motor afinado para Rosario/AR (prompt en español, fuentes locales), costo igual (~0,25 USD), ciudades ambiguas (guardar etiqueta completa).
8. Entregas: (1) base pura sin cambio visible, (2) migración + servidor, (3) UI, (4) modalidad virtual, (5) corrida real en Miami 25 km con permiso del dueño; revertir/ocultar si 0 viables en 2 corridas.
