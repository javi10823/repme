# Revisión adversarial de OpenAI al plan de leads (2026-12-12)

Solicitada por el dueño. Se envió un resumen anónimo del plan (sin nombres ni secretos). Opinión externa: lo que dice sobre leyes, términos de uso o precios no está verificado.

Voy a ser directo: el plan está demasiado sobreajustado a supuestos no validados y mezcla validación de mercado con construcción de infraestructura que puede quemar reputación antes de aprender nada.

## Hallazgos

### 1) **Crítico** — Están modelando éxito sin evidencia de embudo
**Qué falla:** Estimás costo por búsqueda, 1–3 leads viables por búsqueda y potencial de reuniones sin medirlo. Hoy solo hay 1 usuario real y el antecedente operativo es muy malo: 0 respuestas de 8 contactos.  
**Escenario concreto:** construyen el modo Lead Gen, envían 50 búsquedas, obtienen 0–1 leads aptos por búsqueda y 0 respuestas; el producto “funciona” en UI pero no genera reuniones.  
**Qué cambiaría:** definir antes un embudo mínimo medible: búsquedas → leads aptos → emails enviados → respuestas → reuniones. Poner umbrales de corte. Ejemplo: si en 30 leads aptos enviados no hay 2 respuestas, la hipótesis se mata o se resegmenta.

### 2) **Crítico** — Entregabilidad frágil: Gmail frío + rampa baja no resuelve reputación
**Qué falla:** usar Gmail/OAuth y “2 buzones por usuario” no garantiza bandeja principal. Un buzón nuevo con 3/día durante 14 días sigue siendo un sender muy débil; si el contenido es frío, el riesgo de spam/quejas sigue. Además, compartir supresión entre usuarios no arregla reputación de dominio/buzón.  
**Escenario concreto:** el primer buzón de Lead Gen recibe 3–5 envíos/día, algunos bounces/quejas, cae la reputación, y empiezan a fallar también los envíos de Networking si comparten infraestructura o dominio.  
**Qué cambiaría:** validar entregabilidad antes de escalar. Un solo buzón, un solo dominio, un solo tipo de envío, con medición de inbox placement, rebotes, quejas y respuestas. No sumaría otro modo hasta ver inbox y reply rate aceptables.

### 3) **Alto** — Legal y privacidad están al revés: diferir revisión legal hasta el primer envío es un error
**Qué falla:** decís que Ley 25.326 / Registro No Llame / CAN-SPAM se revisan recién antes del primer envío. Eso es tarde. Además, datos públicos de personas siguen siendo datos personales; que una fuente sea pública no te libera automáticamente. Lo de WhatsApp/LinkedIn y su aplicabilidad exacta es **a confirmar** según canal/uso.  
**Escenario concreto:** un usuario contacta a una persona listada públicamente, ésta pide baja, y tu supresión compartida entre usuarios termina siendo un tratamiento transversal de datos sin política clara.  
**Qué cambiaría:** revisión legal y de privacidad **antes** de construir el flujo de envío. Definir base legal, retención, opt-out, minimización, y si la supresión es por tenant o global. Si es global, documentar por qué.

### 4) **Alto** — El producto asume que “se puede encontrar al decisor” con datos públicos, pero eso falla mucho
**Qué falla:** “una persona por empresa” y “solo páginas públicas de la propia empresa” suena bien, pero para pymes/startups de 1–10 personas muchas veces no hay nombre, cargo, ni correo utilizable. Ya viste que en una campaña 26 “Verified” terminaron siendo 19 catch-all y 1 académico; eso indica que la fuente/enriquecimiento no es confiable.  
**Escenario concreto:** el motor descarta empresas buenas porque no encuentra decisor público, o elige un contacto equivocado y el usuario cree que está prospectando bien.  
**Qué cambiaría:** si no hay decisor nombrado en fuente pública confiable, no es lead. Mejor pocos leads realmente contactables que una lista inflada.

### 5) **Alto** — La validación del “need signal” es demasiado laxa
**Qué falla:** admitir señales como una vacante sola, expansión o financiamiento como prueba de necesidad externa puede generar falsos positivos. Una vacante no implica necesidad de tu oferta.  
**Escenario concreto:** una empresa publica un puesto de marketing y el sistema la marca como lead para una herramienta de ventas; el mensaje queda irrelevante.  
**Qué cambiaría:** exigir señales de mayor fuerza o combinación de señales. Ejemplo: 1 señal fuerte o 2 moderadas; y registrar por qué una vacante sola no alcanza.

### 6) **Alto** — Están poniendo UI antes de probar el motor que produce valor
**Qué falla:** E2 (UI) antes de E4/E5 (motor y borradores) es orden incorrecto. La UI puede convertirse en deuda bonita.  
**Escenario concreto:** terminan selector, campañas y bandejas separadas, pero el motor no produce leads útiles ni borradores buenos; ya gastaron tiempo en pantalla.  
**Qué cambiaría:** primero un flujo mínimo end-to-end sin UI elaborada: entrada de campaña → una búsqueda → 5 candidatos → 1 lead apto → 1 borrador → revisión manual. Después UI.

### 7) **Medio** — El caso de uso inicial es demasiado complejo para un único usuario real
**Qué falla:** demasiadas opciones de configuración: oferta, intervenciones, ICP, señales, frescura, exclusiones, firma, postal, múltiples campañas. Para un solo usuario, eso aumenta errores y no generaliza.  
**Escenario concreto:** el dueño configura mal una campaña, el sistema devuelve basura, y el aprendizaje se contamina.  
**Qué cambiaría:** recortar a 3–4 campos obligatorios máximo y usar plantillas por vertical. No generalizar todavía.

### 8) **Medio** — El claim “1 a 3 leads viables por búsqueda” no está sustentado y puede destruir el funnel
**Qué falla:** si en la práctica sale 0 o 1 lead apto por búsqueda, el costo real por lead útil sube mucho y la economía no cierra.  
**Escenario concreto:** 10 búsquedas → 6 leads aptos → 0 respuestas. Ya no estás comprando reuniones, estás comprando investigación cara.  
**Qué cambiaría:** medir yield por etapa y definir abandono si el yield cae bajo un umbral.

### 9) **Medio** — La suposición de fuentes “gratuitas” y públicas es inestable
**Qué falla:** GDELT, SEC EDGAR, ATS, notas de prensa, directorios abiertos, Brave Search y web_search no son equivalentes en cobertura/calidad. Algunas fuentes serán ruidosas, otras incompletas, y algunas cambian sin aviso.  
**Escenario concreto:** un cambio de formato o bloqueo hace que la mitad del pipeline deje de encontrar leads sin que nadie lo note.  
**Qué cambiaría:** empezar con 1–2 fuentes máximas y métricas de precisión/recall por fuente. Todo lo demás va después.

### 10) **Bajo/Medio** — Falta criterio de éxito y criterio de abandono
**Qué falla:** no definiste cuándo “funciona” ni cuándo parar.  
**Escenario concreto:** siguen iterando por inercia aunque la señal real sea nula.  
**Qué cambiaría:** fijar metas mínimas:  
- Inbox placement aceptable  
- ≥X leads aptos por 10 búsquedas  
- ≥Y% de respuestas sobre enviados  
- ≥Z reuniones por mes  
Y un kill switch: si en 50 envíos a leads realmente aptos no hay respuestas, se frena.

---

## Los 5 problemas más graves, ordenados
1) **No hay evidencia del embudo ni de la economía del producto.**  
2) **Riesgo serio de quemar entregabilidad con Gmail frío.**  
3) **Legal/privacidad diferidos: mal ordenados.**  
4) **No se demuestra que se pueda encontrar decisor y señal válida de forma confiable.**  
5) **UI y complejidad antes de validar el motor real.**

## Qué recortaría / reordenaría
- **Recortar ya:** WhatsApp, LinkedIn manual, múltiples campañas, configuración extensa, scoring fino, y cualquier “modo 2” de UI.  
- **Reordenar:** legal/privacidad → entregabilidad → motor mínimo → borradores → UI.  
- **Postergar:** GDELT, múltiples fuentes, buzones por modo, generalización a AR+EE. UU. al mismo tiempo.

## La prueba más barata antes de construir la UI
Un experimento manual de 1 semana, sin UI:  
- 1 ICP, 1 país, 1 fuente de señales, 1 tipo de mensaje  
- 50 empresas objetivo  
- medir: cuántas terminan en lead apto, cuántos mails se pueden enviar, cuántas respuestas reales llegan  
**Mata la idea** si no lográs al menos algunos leads aptos y una señal temprana de respuesta.

## Veredicto
**Frenar.** Primero validar entregabilidad, legal y embudo con un piloto mínimo; después recién pensar en UI y expansión.
