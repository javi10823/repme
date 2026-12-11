# Motor: diagnóstico y mejoras — OpenAI (gpt-5.4-mini)

> Basado en el código del motor y los datos de una corrida real (3 candidatos, 0,237 USD).

## Causas de los pocos candidatos
- **[alto]** El descubrimiento se apoya casi solo en web_search de los anillos 1–2 y luego en una evaluación breve; eso agota rápido el pool local. — _run-agent.ts hace siempre wave1 con ring1 y ring2 en paralelo; `maxWebCallsFor` permite 4 y 3 llamadas; el costo histórico previo era 0,155 USD y la corrida real quedó en 0,237 USD con tres rings de investigación._
- **[alto]** La exclusión de personas ya vistas está cerrando demasiado el universo disponible en Rosario. — _run-agent.ts arma `prior` con hasta 45 nombres previos y excluye vistos recientes; además el usuario ya vio ~43 personas distintas en 54 búsquedas, y la corrida real terminó con solo 3 candidatos._
- **[medio]** `maxResearchCandidates` limita a 3 candidatos por pasada y luego `slice(0, AI.maxResearchCandidates)` corta cualquier hallazgo adicional antes de que el motor pueda ampliar el pool. — _AI.maxResearchCandidates = 3 en src/lib/ai.ts y en run-agent.ts se recorta `batch.candidates` a ese tope antes de `decide`; la corrida real produjo exactamente 3 candidatos._
- **[medio]** La segunda ola se dispara solo cuando `nReal()===0`, así que si hay pocos viables pero no cero, no compensa la escasez de candidatos. — _En executeRun la ola 2 solo corre si `nReal() === 0 && elapsed() < 45_000`; reportaste que una segunda ola se disparó por haber menos de 5 viables, pero no sumó al resultado final._
- **[alto]** `signals.ts` hoy solo enriquece candidatos ya hallados, por lo que no aporta nuevos nombres cuando el pool se agota. — _run-agent.ts llama `collectSignals` después de rankear y solo sobre `pick` de hasta 4 personas ya evaluadas; no se usa para discovery._
- **[medio]** La regla de selección favorece canal directo y umbrales, pero si la búsqueda no encuentra emails/WhatsApp publicados el pool cae mucho aunque haya personas relevantes. — _`decide()` marca `pending_contact` cuando no hay canal directo; `rank()` prioriza email > WhatsApp > resto; la corrida real dejó 1 rechazada por umbral y 2 seleccionadas, con costo alto por investigación adicional._

## Cómo ahorrar costo
- Hacer `signals.ts` primero como discovery liviano de Rosario/IA/automatización y usar web_search solo para verificar candidatos ya detectados. (ahorro ~0.04 USD; riesgo de calidad: Bajo si se exige corroboración posterior; medio si las fuentes de signals son ruidosas.)
- Reducir ring1/ring2 a 2 búsquedas útiles por pasada usando queries más amplias y listas de exclusión más cortas, en vez de gastar 3-4 llamadas para encontrar 3 nombres. (ahorro ~0.03 USD; riesgo de calidad: Medio; puede bajar recall en ciudades chicas.)
- Evitar la segunda ola cuando ya hay 5 candidatos totales aunque no todos sean directos; dejar la ampliación solo si hay menos de 3 viables reales. (ahorro ~0.06 USD; riesgo de calidad: Medio; si se afloja demasiado puede bajar la tasa de contacto directo.)
- Mover la exclusión de vistos de 45 nombres a una ventana adaptativa por saturación de ciudad/tema, para no sobreexcluir Rosario cuando el pool se agota. (ahorro ~0.02 USD; riesgo de calidad: Bajo; mejora cobertura sin tocar puertas de calidad.)
- Recortar un poco `researchMaxTokens` y registrar `incomplete` para evitar pagar investigaciones truncadas que luego no amplían el pool. (ahorro ~0.01 USD; riesgo de calidad: Bajo; solo evita desperdicio, no cambia ranking.)

## Descubrimiento con fuentes gratuitas
- **Wikidata**: Buscar por ciudad + ocupación/tema ('IA', 'automatización', 'software', 'data', 'no-code') y extraer personas con ítem, cargo y lugar documentado; usarlo para generar nombres semilla antes de web_search. Verificación: Cruzar nombre exacto con una URL pública propia o institucional y exigir una evidencia local adicional en web_search.
- **GitHub**: Buscar repositorios y perfiles de Rosario con keywords del objetivo; descubrir devs, founders y makers que publiquen proyectos de automatización o IA. Verificación: Verificar que el perfil tenga actividad pública y una segunda fuente con vínculo a Rosario o al área.
- **GDELT noticias**: Buscar noticias locales sobre meetups, charlas, lanzamientos, aceleradoras o empresas de IA/automatización en Rosario para sacar nombres nuevos. Verificación: Requerir coincidencia de nombre + evento + ciudad y luego una página personal o institucional con contacto público.
- **OpenStreetMap**: Consultar nodos/amenities de coworks, hubs, universidades, incubadoras y espacios tech de Rosario para descubrir organizadores y hosts. Verificación: Corroborar con sitio oficial del lugar y luego con una persona concreta vinculada a ese espacio.
- **OpenStreetMap + signals mezclado**: Usar OSM para armar una lista de lugares con comunidad tech y pasar nombres de esos lugares a signals para sacar personas conectores sin gastar búsquedas de personas primero. Verificación: La persona debe aparecer en una fuente pública del lugar y en una evidencia profesional independiente.

## Ampliar el pool
- Disminuir la exclusión de `prior` cuando la ciudad muestra saturación, usando una ventana dinámica por ciudad/tema en vez de fijar 45 nombres.
- Permitir ring 3 más temprano para conectores de comunidad en Rosario cuando la búsqueda de expertos puros cae por debajo de 5 viables.
- Usar fuentes externas para discovery de semillas: GitHub/Wikidata/GDELT/OSM antes de iniciar web_search de personas.
- Separar pool de expertos y pool de conectores; hoy ambos compiten por los mismos slots y eso reduce diversidad.
- Relajar la dependencia de la ciudad principal y tratar mejor barrios/localidades cercanas solo cuando haya evidencia local real.
- Agregar un paso de deduplicación semántica por organización/rol para no expulsar nombres nuevos por similitud superficial con los ya vistos.
- Crear una caché de candidatos por ciudad/tema con TTL corto para reusar hallazgos no contactados y no repetir búsquedas costosas.
- Permitir que señales locales de eventos, meetups y hubs entren como fuentes semilla para descubrir personas nuevas sin usar ChatGPT como buscador genérico.

## Cambios priorizados
1. **Agregar un paso de discovery antes de `analyze()` que use `signals.ts` para sacar 10–20 semillas por ciudad/tema, y luego pasar solo esas semillas a web_search para verificación.** (src/lib/run-agent.ts, antes de la ola 1; helper nuevo en src/lib/signals.ts o src/lib/run-plan.ts)
   - Candidatos: Sube el pool viable a 5+ con más cobertura local y menos dependencia de la búsqueda libre. · Costo: Baja o neutra: señales gratis, menos llamadas web para encontrar nombres. · Calidad: Alta si la verificación posterior sigue siendo obligatoria. · Medir: # candidatos viables por corrida, costo USD, % seleccionadas con evidencia local y canal directo.
2. **Hacer adaptativo el límite de exclusión `prior` y `seen` según saturación de ciudad/tema; en Rosario no excluir siempre 45 nombres si el pool ya es chico.** (src/lib/run-agent.ts, bloque donde arma `prior` y `seenRecent`)
   - Candidatos: Recupera nombres nuevos que hoy se descartan prematuramente. · Costo: Nulo. · Calidad: Alta si se mantiene la exclusión de rechazados reales y do-not-contact. · Medir: Nuevos nombres por corrida, repetición entre búsquedas y tasa de rechazo por duplicado.
3. **Bajar `AI.maxResearchCandidates` de 3 a 5 solo cuando la pasada trae señales de saturación local y exigir luego puertas duras de calidad.** (src/lib/ai.ts y `run-agent.ts` en el recorte `slice(0, AI.maxResearchCandidates)`)
   - Candidatos: Permite que una pasada con buen descubrimiento no se corte en 3 y llegue a 5 viables. · Costo: Ligeramente mayor en evaluación y persistencia; investigación casi igual. · Calidad: Media-alta si el filtro determinista sigue igual. · Medir: Promedio de candidatos viables por corrida, tasa de falsos positivos y costo medio.
4. **Cambiar la condición de ola 2: lanzarla cuando `nViable() < 5` pero solo si el primer pase ya no tiene candidatos nuevos semánticamente distintos.** (src/lib/run-agent.ts, bloque `if (nReal() === 0 && elapsed() < 45_000)`)
   - Candidatos: Aumenta la probabilidad de alcanzar 5 viables sin disparar una segunda ola inútil. · Costo: Puede subir algo, pero menos que hoy porque evitará olas vacías. · Calidad: Alta si la segunda ola usa seeds nuevas y no repite el mismo universo. · Medir: % de corridas con 5+ viables, cantidad de olas 2 inútiles evitadas y costo medio.
5. **Usar `signals.ts` también para discovery de conectores de comunidad (meetups, hubs, universidades) y no solo para personas ya halladas.** (src/lib/run-agent.ts, bloque `collectSignals`; ampliar la salida de `signals.ts`)
   - Candidatos: Abre un pool alternativo cuando faltan expertos puros. · Costo: Bajo: señales gratis. · Calidad: Media; conectores deben quedar claramente etiquetados como ring 3. · Medir: # conectores nuevos por ciudad, tasa de introducciones útiles y porcentaje de ring 3 aceptado.
6. **Loggear `research.status==='incomplete'` y reintentar solo si la investigación quedó truncada antes de producir fuentes suficientes.** (src/lib/run-agent.ts, `analyze()` después de `callAI` y antes de `buildCatalog()`)
   - Candidatos: Evita corridas que quedan en 3 candidatos por truncamiento accidental. · Costo: Neutral o menor, porque evita evaluar basura parcial. · Calidad: Alta. · Medir: Frecuencia de incomplete, candidatos por corrida y costo por candidato viable.
7. **Separar la priorización de canales: primero buscar email/WhatsApp solo en candidatos ya validados; si no aparecen 5 viables, aceptar manual/contact_form para completar el pool.** (src/lib/opportunity-score.ts, `validChannels()`, `tierOf()` y `rank()`)
   - Candidatos: Aumenta el número de viables sin perder precisión en la parte de contacto directo. · Costo: Nulo. · Calidad: Media; más candidatos pasan como viables aunque con menor canal directo. · Medir: Mix de email/WhatsApp/resto y tasa de respuesta por canal.
8. **Introducir una caché corta por ciudad/tema de nombres ya verificados para no repetir investigación profunda entre búsquedas consecutivas del mismo usuario.** (nuevo almacenamiento en Supabase o memoria de run; integración en `run-agent.ts`)
   - Candidatos: Amplía el pool disponible al reusar hallazgos no contactados. · Costo: Bajo: menos web_search repetido. · Calidad: Alta si expira rápido y se revalida antes de recomendar. · Medir: Reuso de candidatos, ahorro por corrida y repetición de identidad entre búsquedas.

## No tocar
- No tocar las puertas deterministas de identidad, ubicación, fuente y canal publicado.
- No bajar la exigencia de evidencia local ni permitir emails deducidos por patrón.
- No usar ChatGPT como buscador genérico sin fuentes: perdería la diferenciación del producto.
- No eliminar la exclusión de do-not-contact ni la deduplicación por identidad.
- No recomendar por popularidad o autoridad genérica; el objetivo sigue siendo afinidad temática real.
- No quitar la verificación determinista del canal directo con source_id y URL exacta.

## Idea diferenciadora
RepMe puede diferenciarse de ChatGPT si deja de ser solo un LLM que ‘piensa’ personas y pasa a ser un motor de discovery con capas: señales gratuitas para sembrar nombres, búsqueda web solo para verificar, y puertas deterministas para decidir. Así puede agotar menos el pool local, encontrar 5+ viables por corrida y seguir siendo auditable: cada candidato nace de una señal o fuente real, no de texto inventado.
