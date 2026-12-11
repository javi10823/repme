# RepMe: evaluación de inversor (pre-seed)

Fecha: 11/12/2026. Fuentes: README, planes de `docs/`, `CLAUDE.md`, `src/lib/` y conteos agregados de Supabase (solo lectura). No leí otros informes de `docs/audit/`.

## 1. Veredicto

**No invertiría hoy; lo seguiría de cerca 60 días. Puntaje: 4/10.**

Hay un motor bien hecho y honesto, pero todavía no hay ni un usuario externo ni una respuesta registrada. El 4 se compone así:

- **Ejecución: 7.** En dos días (79 commits, 10 y 11 de diciembre) hay puertas deterministas, validación de contactos, cuotas, presupuesto en USD, retención y tests.
- **Evidencia de demanda: 1.** La base tiene 1 perfil (el dueño), 55 búsquedas, 199 personas evaluadas, 5 marcadas como contactadas, 3 aprobadas, 1 email enviado por Gmail, 0 respuestas, 0 reuniones, 0 invitaciones creadas y 0 búsquedas de terceros.
- **Foso: 2.** Casi todo se copia rápido (sección 3).

## 2. Problema y cliente

**Quién lo sufre.** Freelancers, consultores, gente en búsqueda laboral y fundadores tempranos que saben que deberían contactar gente y no lo hacen. El dolor existe, pero es intermitente: aparece al buscar trabajo, clientes o al mudarse, y después se apaga. Eso anticipa mala retención en un plan mensual.

**Cuál es el dolor real.** Mi hipótesis, sin datos que la respalden todavía:

| Paso | Peso del dolor | Qué tan resuelto está fuera de RepMe |
|---|---|---|
| Encontrar a la persona correcta en la ciudad, con un motivo concreto | Alto | Mal resuelto para perfiles locales fuera de LinkedIn |
| Escribir el mensaje | Bajo | ChatGPT lo hace gratis |
| Animarse a enviar | Alto, y es psicológico | Nadie lo resuelve; RepMe tampoco |
| Dar seguimiento | Medio | Una planilla o un recordatorio alcanzan |

RepMe invierte su mejor ingeniería en el primer paso y en no inventar contactos, que es lo correcto. Pero el cuello de botella probable es el envío: el propio dueño evaluó unas 67 personas seleccionadas y marcó 5 como contactadas.

**Disposición a pagar.** No hay ningún dato. En B2C de Argentina y LATAM, un plan de 5 a 10 USD por mes para "networking" es difícil de sostener. La disposición sube cuando el resultado es dinero: clientes para un freelancer (Negocios) o entrevistas (Carrera). V1 arranca por el modo con menor disposición a pagar.

## 3. Valor y diferenciación

| Alternativa | Qué hace mejor | Dónde RepMe tiene un ángulo |
|---|---|---|
| Sales Navigator | Cobertura y filtros de LinkedIn | Personas con sitio propio y motivo local, sin InMail |
| Apollo, Lusha, Hunter | Bases de emails masivas y baratas | Solo canales que la persona publicó, con fuente; menos riesgo legal |
| Clay | Enriquecimiento programable para equipos | Cero configuración para una persona sola |
| Lemlist, Instantly | Secuencias y entregabilidad a escala | Lo opuesto: pocos mensajes, revisados a mano |
| ChatGPT, Perplexity, agentes genéricos | Gratis o ya pagado; investigan y redactan | Puertas deterministas, exclusión de personas ya vistas, estados y seguimiento |

**Copiable en un fin de semana:** el prompt de investigación, la evaluación con salidas estructuradas, el puntaje ponderado, el editor y el borrador. Un usuario hábil obtiene el 70 % del resultado con un GPT personalizado y una planilla.

**Algo más difícil de copiar, pero no un foso:** la validación de contacto (email literal con fuente HTTPS, nunca deducido, nunca de LinkedIn), el lector de páginas con lista de hosts prohibidos y la disciplina de costos. Es ingeniería cuidadosa, replicable en dos o tres semanas.

**Lo único que podría volverse foso:** datos propios de resultado. Qué perfil, canal y gancho consiguen respuesta por ciudad y rubro. Hoy ese activo vale cero (0 respuestas) y depende de que el usuario marque estados a mano. Un segundo candidato es la confianza del lado receptor (lista global "no contactar", mensajes que no parecen spam), que todavía está en deuda técnica.

## 4. Economía unitaria

**Costo medido:** 0,155 USD por búsqueda, con precios sin confirmar (`confirmed=false`). Cerca del 58 % son llamadas a `web_search`. El plan de costos admite además unos 6 USD históricos sin contar y dudas sobre si se facturan `open_page` y tokens de contenido. Tomo 0,155 como piso y 0,25 como escenario prudente.

**Por usuario y mes con la cuota actual (15 búsquedas):**

| Escenario | Búsquedas | Costo a 0,155 | Costo a 0,25 |
|---|---|---|---|
| Usuario típico (supuesto mío) | 6 | 0,93 | 1,50 |
| Usuario al tope | 15 | 2,33 | 3,75 |

**Margen bruto por plan** (resto la comisión de cobro, supuesta en 2,9 % + 0,30 USD; costo a 0,155):

| Precio | Comisión | Margen usuario típico | Margen usuario al tope |
|---|---|---|---|
| 5 USD | 0,45 | 3,62 (72 %) | 2,22 (44 %) |
| 10 USD | 0,59 | 8,48 (85 %) | 7,08 (71 %) |
| 25 USD | 1,03 | 23,04 (92 %) | 21,64 (87 %) |

**Sensibilidad.** Si el costo real por búsqueda se duplica (0,31), el usuario al tope cuesta 4,65 y el plan de 5 USD queda en cero. A 10 USD sigue habiendo 48 % de margen. Si `web_search` pasara de 10 a 25 USD por mil llamadas, la búsqueda sube a cerca de 0,29, casi el mismo efecto.

**Precio mínimo viable:** 8 a 10 USD por mes con 15 búsquedas. El costo variable no es el problema. Los problemas son otros dos:

- **Costos fijos.** Supongo 45 a 70 USD por mes entre Vercel, Supabase, dominio y correo. Se cubren con unos 8 usuarios a 10 USD.
- **Costo por resultado.** Cada búsqueda da unas 2 personas seleccionadas. Si se envía el 30 % y responde el 15 % (supuestos), una respuesta cuesta cerca de 1,70 USD de OpenAI. Es barato si la respuesta vale un cliente y caro si es un café.

El presupuesto de 50 USD alcanza para unas 320 búsquedas, o 21 usuarios al tope. Sirve para la beta.

## 5. Riesgos existenciales

- **Dependencia de OpenAI.** Un solo proveedor, un solo modelo y una herramienta (`web_search`) cuya facturación el propio equipo no terminó de entender. Además, OpenAI y Perplexity pueden ofrecer "encontrá gente y escribile" como función nativa.
- **Gmail.** Solo el dueño puede enviar. La verificación de `gmail.send` lleva de 4 a 8 semanas, exige dominio propio (no existe aún) y puede pedir evaluación de seguridad. Sin envío integrado, el producto es "copiar y pegar", y se pierde la medición de enviados y respuestas.
- **LinkedIn.** El código no lo lee (está en la lista de hosts prohibidos), lo cual es correcto. Pero `web_search` devuelve datos de LinkedIn de forma indirecta y el canal más usado para networking queda como "abrir enlace".
- **Privacidad.** Se guardan perfiles de terceros sin su consentimiento. En Argentina (Ley 25.326) y sobre todo bajo RGPD hace falta base legal, informar al tercero y atender pedidos de borrado. LGPD aplica si entra Brasil. La revisión legal no está hecha y la lista global "no contactar" falta.
- **Spam y reputación.** El envío manual limita el daño, pero si diez usuarios de una ciudad chica contactan a las mismas personas, el producto quema su mercado. No hay control entre usuarios.
- **Calidad de datos.** La clave de persona es el nombre normalizado: los homónimos se fusionan. La referencia de "91 % con canal directo" sale de pruebas del dueño, con muestra chica. En ciudades pequeñas habrá resultados vacíos.
- **Abuso.** Un reclutador o vendedor agresivo puede usarlo como buscador de prospectos con cuentas múltiples. El límite de uso es en memoria por instancia y no hay captcha.
- **Riesgo de equipo.** Un solo fundador con varios proyectos abiertos y un producto de dos días. La atención sostenida es el riesgo menos visible.

## 6. Tracción y señales que faltan

Hoy no hay tracción. Con 5 personas no hay estadística, así que hay que mirar conteos absolutos y conducta, no porcentajes.

| Métrica | Umbral que me haría creer (ola de 5) |
|---|---|
| Activación: primera búsqueda en 48 h | 4 de 5 |
| Mensajes realmente enviados en 2 semanas | 15 o más en total, y al menos 3 personas con 3 o más |
| Tasa de respuesta sobre enviados | 20 % o más (el email frío ronda 1 a 5 %; menos de 10 % no justifica el producto) |
| Reuniones concretadas | 2 o más en 4 semanas |
| Retención semana 4 | 3 de 5 hacen una búsqueda sin que se lo pidan |
| "No era buena recomendación" | Menos de 20 % de las seleccionadas |
| Disposición a pagar | 2 de 5 pagan 10 USD por adelantado, con tarjeta, no de palabra |
| NPS | Poco útil con 5; reemplazar por "¿qué tan molesto estarías si desaparece?", con 2 o más "muy" |
| Contactos inventados o quejas de receptores | Cero; una sola pausa todo |

Falta además instrumentar el envío fuera de Gmail: hoy "contactado" es una marca manual y la respuesta también.

## 7. Mercado y distribución

**Nicho inicial razonable:** consultores y freelancers de servicios profesionales en ciudades hispanohablantes de 500 mil a 5 millones de habitantes. Estimación propia, sin fuente: 1 a 3 millones de personas en LATAM y España; alcanzables en dos años, 20 a 50 mil; a 1 a 2 % de conversión y 10 USD, entre 25 y 120 mil USD de ingreso anual. Es un negocio pequeño, no una tesis de fondo de riesgo, salvo que escale a equipos.

**Canal de adquisición:** no hay ninguno definido. Los plausibles son comunidades locales (cámaras, coworkings, grupos de freelancers), contenido del fundador en LinkedIn y el efecto de cada mensaje enviado (hoy sin firma ni enlace de RepMe, y agregarlo dañaría la naturalidad).

**B2C o B2B.** El B2C puro tiene baja disposición a pagar y alta rotación. Veo más dinero en:

- **Negocios para microagencias y consultoras de 1 a 10 personas**, que ya pagan Apollo o Lemlist y obtienen mala calidad local. Precio de 30 a 80 USD por puesto.
- **Carrera**, con cobro por período corto (un "sprint" de 30 días) en vez de suscripción.
- **Reclutadores**: mercado real, pero es otro producto y otro riesgo de privacidad.

## 8. Experimentos de 30 días

1. **Servicio manual.** Para 10 personas, entregar a mano 5 contactos con borrador (usando el motor). Medir cuántos mensajes envían. Costo: menos de 10 USD.
2. **Cobro previo.** Página con precio y botón de pago antes de dar acceso. Objetivo: 5 pagos de 10 USD entre 50 visitas calificadas.
3. **Prueba contra ChatGPT.** Tres testers hacen la misma tarea con RepMe y con ChatGPT, a ciegas sobre cuál se espera que gane. Si no prefieren RepMe con claridad, no hay producto.
4. **Prueba de respuesta.** 40 mensajes reales enviados por los testers, mitad con borrador de RepMe y mitad escritos por ellos. Comparar respuestas.
5. **Negocios sin código nuevo.** Dos freelancers usan el modo actual con objetivo "conseguir clientes". Medir reuniones comerciales y si pagarían 30 USD.

**Pivote más prometedor si el uso es bajo:** prospección local verificada para microagencias y consultores (B2B chico). Se conserva lo mejor del motor (contactos publicados con fuente, puertas, cero inventos) y se vende a quien ya tiene presupuesto y un dolor recurrente. Segunda opción: vender el resultado, cobrando por reunión conseguida.

## 9. Preguntas incómodas para el fundador

1. De las 67 personas que el sistema te recomendó, contactaste 5. ¿Por qué no a las otras 62?
2. ¿Qué hace RepMe que un GPT personalizado con una planilla no haga en una tarde?
3. ¿Quién pagó alguna vez por algo parecido y cuánto? Nombres, no segmentos.
4. Si OpenAI triplica el precio de `web_search` o lanza esto como función, ¿qué queda?
5. ¿Cómo vas a saber que un mensaje se envió y se respondió sin Gmail verificado?
6. Cuando una persona contactada pida saber qué datos suyos guardás y por qué, ¿qué le respondés y en qué plazo?
7. ¿Cuántas horas semanales reales tiene este proyecto frente a tus otros trabajos, y por cuántos meses?
8. Construiste cuotas, presupuesto, i18n y modo oscuro antes de invitar a una sola persona. ¿Qué te impidió mandar cinco invitaciones el primer día?
