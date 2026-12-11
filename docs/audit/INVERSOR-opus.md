# RepMe vista por un inversor pre-seed escéptico

Fecha: 11/12/2026. Fuentes: README, CLAUDE.md, docs/PLAN-MVP-BETA.md, docs/PLAN-COSTOS.md, docs/DEUDA-TECNICA.md, `src/lib/*` (prompts, puntaje, puntos de contacto, plan de corrida) y consultas agregadas de solo lectura a Supabase. No se llamó a OpenAI ni se leyeron datos de terceros.

## 1. Veredicto

**No invertiría hoy. Lo seguiría de cerca si en 30 días muestra respuestas reales de personas contactadas. Puntaje: 3/10.**

Por qué: es una demo de hackathon bien hecha (79 commits entre el 10 y el 11/12/2026), con una disciplina de ingeniería poco común (puertas deterministas, contactos nunca inventados, costo instrumentado por llamada). Pero no tiene **ningún** usuario que no sea el fundador. La base dice:

| Métrica (todo el historial) | Valor |
|---|---|
| Usuarios con perfil / con onboarding | 1 / 1 (el dueño) |
| Invitaciones creadas / canjeadas | 0 / 0 |
| Búsquedas | 55 (54 completas, 1 fallida), todas del dueño |
| Personas evaluadas | 199: 69 seleccionadas, 13 reserva, 56 contacto pendiente, 61 rechazadas |
| Borradores aprobados | 8 |
| Marcadas como contactadas / enviadas por Gmail | 4 / 1 (9 copias exportadas) |
| Respuestas / reuniones | 0 / 0 |
| Gasto OpenAI registrado | ~6,3 USD (subestimado ~6 USD por el backfill) |

El dato más incómodo: **el propio fundador contactó a ~5 de 69 personas seleccionadas (7 %)**. Parte es uso de prueba, pero si quien construyó el producto no lo usa para escribirle a gente, la hipótesis de valor no está probada ni en n=1. La tecnología no es el riesgo; el riesgo es si alguien quiere esto lo suficiente como para pagar y volver.

## 2. Problema y cliente

**Quién lo sufre.** Tres perfiles plausibles, con dolor muy distinto:
- Freelancers y consultores independientes que necesitan clientes locales (dolor alto, recurrente, ligado a ingresos).
- Personas en búsqueda laboral o cambio de carrera (dolor alto pero episódico: 2-4 meses y churn garantizado al conseguir trabajo).
- Profesionales que "quieren hacer networking" en una ciudad nueva (dolor difuso, baja disposición a pagar; es un "debería", no un "necesito").

V1 = "Networking" apunta al tercero, el de menor dolor. Ese es el error de posicionamiento principal.

**¿Qué parte duele?** Mi lectura:
- *Encontrar a la persona*: es el dolor real para quien no sabe a quién buscar en una ciudad. Es donde RepMe aporta algo (afinidad temática + vínculo local + canal verificado).
- *Escribir el mensaje*: commodity. ChatGPT lo hace gratis y el usuario ya lo sabe.
- *Dar seguimiento*: dolor real pero lo resuelve una planilla, Notion o cualquier CRM ligero. Un recordatorio a 7 días no es razón de compra.

El valor está en "encontrar a alguien concreto, relevante, local y alcanzable, con un motivo para escribirle". Todo el resto es periferia.

**Disposición a pagar.** Sin datos. Supuesto: B2C de networking en LatAm paga 0-5 USD/mes, con conversión a pago de 1-3 %. Freelancers que consiguen un cliente por esta vía pagarían 10-20 USD. Reclutadores y SDR pagan 50-150 USD/mes por herramientas equivalentes, pero exigen volumen que RepMe hoy no da (2 personas por búsqueda, 15 búsquedas al mes = ~30 personas/mes).

## 3. Valor y diferenciación

| Alternativa | Qué hace mejor | Dónde RepMe es distinto |
|---|---|---|
| LinkedIn Sales Navigator | Base completa, filtros por ciudad/rol, InMail | No da email ni motivo; RepMe da canal publicado y "por qué esta persona" |
| Apollo / Lusha / Hunter | Emails y teléfonos en volumen, verificación | RepMe solo usa canales publicados con fuente; más ético, mucho menos volumen |
| Clay | Enriquecimiento + IA componible, ya hace "investigá y redactá" | RepMe es opinado y para no técnicos; Clay cuesta 150+ USD/mes |
| Lemlist / Instantly | Secuencias y envío masivo | RepMe deliberadamente no envía en masa |
| ChatGPT / Perplexity / agentes | "Buscame 3 personas de X en Rosario y redactame un mail" ya funciona razonablemente | Puertas deterministas, no inventa contactos, exclusión de vistos, pipeline |
| Meetup, Luma, cámaras, comunidades locales | Encuentros cara a cara, confianza | RepMe es asincrónico y frío |

**Copiable en un fin de semana:** el flujo completo (web_search + evaluación estructurada + borrador). Un usuario avanzado lo replica con un prompt y un GPT personalizado. Clay lo replica como plantilla. OpenAI, LinkedIn o Perplexity pueden lanzarlo como función.

**Defendible (débil):** (a) la disciplina de "no inventar" (validación literal del email con fuente HTTPS, rechazo de emails vistos en LinkedIn, lector de páginas propio) es un diferencial de confianza real frente a agentes genéricos que alucinan contactos; (b) los datos de resultados (qué mensaje, a quién, en qué ciudad, obtuvo respuesta) podrían ser un foso si llegaran a escala. Hoy hay cero respuestas registradas, así que ese foso es teórico. No hay efecto de red ni costo de cambio.

## 4. Economía unitaria

**Supuestos:** precios de `repme_pricing` provisorios (gpt-5.4-mini 0,75/0,075/4,50 USD por 1M; web_search 10 USD/1000). Costo medido: 0,155 USD/búsqueda con palancas (3 corridas), 0,19 sin palancas, 0,30 si corre la ola 2. Web_search es el 59 % del costo. Comisión de cobro LatAm (Mercado Pago/Stripe + impuestos) ~8 %.

**Costo de IA por usuario activo/mes:**
- Tope de cuota (15 búsquedas): 15 × 0,155 = **2,33 USD**; peor caso con ola 2 siempre: 15 × 0,30 = 4,50.
- Uso típico supuesto (6 búsquedas): ~0,95 USD.
- Infra fija (Vercel + Supabase pagos): ~45 USD/mes, irrelevante por usuario a partir de ~100 pagos.

**Costo por resultado útil:** con ~1,25-2 seleccionadas por búsqueda, **0,08-0,12 USD por persona recomendada con canal**. Si solo 7 % se contacta (dato actual) y suponiendo 15 % de respuesta, el costo de IA por conversación iniciada es ~7-11 USD. Esa es la métrica que importa, no el costo por búsqueda.

**Margen bruto por plan (costo de IA + comisión):**

| Precio/mes | Uso típico (0,95) | Tope de cuota (2,33) | Peor caso (4,50) |
|---|---|---|---|
| 5 USD | ~73 % | ~45 % | ~2 % |
| 10 USD | ~82 % | ~69 % | ~47 % |
| 25 USD | ~88 % | ~83 % | ~74 % |

**Precio mínimo viable:** 8-10 USD con la cuota actual. A 5 USD el margen depende de que la gente no use el producto, lo cual es una mala señal estructural. Con 50 USD/mes de presupuesto alcanzan ~320 búsquedas: ~20 usuarios activos al tope o ~50 típicos.

**Sensibilidad a OpenAI:** si la web_search sube a 25 USD/1000 (rango de precios previos de búsqueda en modelos de OpenAI), el costo sube a ~0,29/búsqueda (+85 %) y el tope por usuario a 4,35 USD; el plan de 5 USD queda en pérdida para usuarios intensos. Si los tokens se duplican, +0,04 (+25 %). Si se mueve a un proveedor de búsqueda más barato (Brave, Tavily, Exa ~3-5 USD/1000), baja a ~0,08-0,10. La economía es buena **por** estar subsidiada por precios de un tercero que no están confirmados.

## 5. Riesgos existenciales

1. **No hay demanda probada (el mayor).** Cero usuarios externos, cero respuestas. Todo lo demás es secundario.
2. **Dependencia de OpenAI.** Modelo, búsqueda web y calidad de fuentes dependen de un proveedor que puede cambiar precios, deprecar `gpt-5.4-mini` o lanzar esto mismo dentro de ChatGPT. Mitigable (la capa de IA está aislada en `callAI`), pero el motor de búsqueda no tiene reemplazo probado.
3. **Gmail y LinkedIn.** La verificación de `gmail.send` tarda 4-8 semanas o más, puede exigir evaluación de seguridad (CASA) con costo, y requiere dominio propio que todavía no existe. LinkedIn: RepMe no scrapea (solo enlaza perfiles que aparecen como fuente), lo cual es correcto, pero el canal más usado por profesionales queda como "copiar y pegar".
4. **Privacidad y regulación.** Perfilar a terceros sin su consentimiento: en Argentina (Ley 25.326) se apoya en datos de fuentes de acceso público irrestricto, pero el puntaje y el "por qué esta persona" son tratamiento con finalidad comercial. Con europeos, RGPD exige interés legítimo documentado, aviso al interesado (art. 14) y derecho de oposición efectivo; con brasileños, LGPD análogo. La lista global "no contactar" aún no existe y la revisión legal de /terms y /privacy está pendiente. Un solo reclamo público ("una IA me investigó") puede matar la marca.
5. **Spam y reputación.** El diseño es defensivo (envío manual, límite diario, sin masivo), y eso protege, pero también limita el caso de uso B2B que paga. Si se abre envío por Gmail a terceros, la reputación del dominio es la del usuario, no la de RepMe: riesgo acotado.
6. **Calidad de datos.** 28 % de las evaluadas queda en "contacto pendiente" y 31 % se rechaza. Ciudades chicas dan pocos resultados. Homónimos se fusionan por `normName`. La calidad varía por ciudad sin métrica por ciudad todavía.
7. **Abuso.** Usar la herramienta para investigar a una persona concreta (acoso, ex parejas) mediante "perfiles aportados". Las cuotas y la beta cerrada lo contienen hoy; al abrir es un riesgo reputacional real.

## 6. Tracción: qué medir en la beta de 5 y qué me haría creer

Con n=5 no hay estadística; hay señales cualitativas fuertes o débiles. Umbrales:

| Métrica | Definición | Me haría creer |
|---|---|---|
| Activación | Onboarding + 1.ª búsqueda en 48 h | 5/5 |
| Mensajes enviados | Marcados como enviados por usuario en 2 semanas | ≥ 5 por usuario, en ≥ 4 de 5 usuarios |
| Tasa de respuesta | Respuestas / enviados (marcado a mano + verificado en la charla) | ≥ 20 % (frío local bien dirigido; < 8 % es ruido) |
| Reunión | Al menos una reunión o llamada | ≥ 3 de 5 usuarios |
| Retención semana 4 | Búsqueda o envío en la semana 4 sin que el fundador lo pida | ≥ 3 de 5 |
| "No era buena recomendación" | Sobre recomendadas | < 20 % |
| NPS / Sean Ellis | "¿Qué tan decepcionado estarías si desaparece?" | ≥ 2 de 5 "muy decepcionado" |
| Disposición a pagar | Pago real (aunque sea 5 USD por adelantado) | ≥ 2 de 5 pagan |

Advertencia: los 5 son "personas de confianza" del fundador. Eso infla todo. Pediría al menos 2 desconocidos en la ola 1.

## 7. Mercado y distribución

**Nicho inicial razonable:** freelancers y consultores independientes de servicios profesionales en ciudades medianas de LatAm de habla hispana. Orden de magnitud supuesto: algunos millones de independientes profesionales en Argentina, México, Colombia y Chile; si 1 % prueba y 5 % de esos paga 10 USD, son decenas de miles de USD de ingreso anual recurrente. Es un negocio de nicho, no venture, salvo que se expanda.

**Canal de adquisición:** el producto genera un canal natural débil: cada mensaje enviado es una impresión hacia un profesional. Más realistas: comunidades de freelancers, coworkings, cámaras de comercio locales, contenido en LinkedIn ("cómo conseguí 3 clientes en Rosario"), alianzas con bootcamps para la búsqueda laboral. CAC pagado en B2C de 5 USD/mes no cierra.

**Expansión:** "Carrera" (búsqueda laboral) tiene más dolor pero churn estructural. "Negocios" (prospección de clientes locales) es donde está la plata y donde la competencia es más dura (Apollo, Clay). Mi apuesta sería **prosumer B2B pequeño**: consultores, agencias chicas, inmobiliarias, asesores que venden localmente, a 15-30 USD/mes, no reclutadores ni equipos SDR (necesitan volumen y CRM, y ahí RepMe pierde).

## 8. Cinco experimentos baratos (30 días)

1. **Prueba de humo de valor sin producto (0 USD):** que el fundador haga a mano, con RepMe, 10 búsquedas para 5 freelancers reales y les entregue las personas + borrador por WhatsApp. Medir cuántos envían y cuántas respuestas. Si ni así envían, el problema no es la interfaz.
2. **Prepago:** ofrecer 3 meses a 10 USD por adelantado a los beta testers y a 20 desconocidos de una comunidad de freelancers. Pago real o nada.
3. **Ablación del valor:** a la mitad de los usuarios mostrarles solo "persona + motivo + canal" sin borrador; a la otra mitad, el paquete completo. Si envían igual, el borrador no importa y el foco es la investigación.
4. **Comparación contra ChatGPT:** 5 usuarios hacen la misma búsqueda en RepMe y en ChatGPT con un prompt dado; calificar a ciegas relevancia, contactos válidos y contactos inventados. Si RepMe no gana claramente en "contactos verdaderos", no hay producto.
5. **Vertical "Negocios" con 3 consultores/agencias:** misma tecnología, objetivo "clientes potenciales locales". Medir respuestas y si pagarían 25 USD.

**Pivote más prometedor si el uso es bajo:** de "representante de networking" a **"investigador de cuentas locales verificadas" para pequeños vendedores de servicios B2B**: el usuario da su oferta y su ciudad; RepMe devuelve 10 cuentas por semana con decisor, motivo y canal publicado con fuente, exportables a su CRM. Se apoya en el activo real (verificación honesta de contactos y relevancia local) y en el segmento que sí paga. La alternativa es convertir la verificación de contactos en API para otras herramientas (menos atractivo, más commodity).

## 9. Ocho preguntas incómodas

1. Creaste 69 recomendaciones y contactaste a ~5. ¿Por qué no le escribiste vos a las otras 64?
2. ¿Cuántas personas fuera de tu círculo te pidieron acceso sin que se lo ofrecieras?
3. ¿Qué hace RepMe que no haga ChatGPT con un buen prompt, medido, no argumentado?
4. ¿Por qué "networking", el caso de menor urgencia, y no clientes o trabajo?
5. Si OpenAI triplica el precio de la búsqueda web o lanza "encontrar personas" en ChatGPT, ¿qué te queda?
6. Una persona europea descubre que fue perfilada y puntuada por tu sistema: ¿cuál es tu base legal escrita hoy y cuánto tardás en borrarla de todas las cuentas?
7. ¿Cuánto pagaría tu usuario ideal y de qué presupuesto sale ese dinero?
8. Construiste cuotas, kill-switch, panel de costos, CSP y retención antes de tener un usuario externo. ¿Qué te impide salir a buscar usuarios esta semana?
