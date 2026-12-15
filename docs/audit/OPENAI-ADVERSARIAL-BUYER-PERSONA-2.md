# Revisión adversarial de OpenAI al plan de buyer personas (2026-12-15, vuelta 2)

Autorizada por el dueño. Se envió el texto de docs/PLAN-LEADS-BUYER-PERSONA.md (clientes solo como Cliente A/B/C, sin empresas ni secretos). Opinión externa: no está verificada contra el código.

# Veredicto
**No construir todavía.**

## 1) Problemas más graves que quedan

### Crítico — La privacidad todavía está subespecificada para una entrada con documentos + web
**Por qué falla:**  
La caja tipo chat con archivos arrastrados abre una vía directa para meter datos sensibles mezclados: emails, propuestas, facturas, contratos, nombres de terceros, datos de salud, notas internas, metadatos de archivos y OCR. El plan dice “redactar antes de OpenAI”, pero eso no alcanza si:
- el documento se guarda crudo aunque sea temporalmente,
- el parser extrae metadatos o texto oculto,
- la redacción falla en PII embebida en PDF/DOCX,
- o el modelo ve el texto original antes de la redacción.

Con salud y otros rubros sensibles, el riesgo no es teórico: una sola ficha puede reidentificar a una persona/empresa chica por combinación de rol + etapa + rubro + país.

**Corrección concreta:**  
- **No aceptar archivos en la primera versión.** Arrancar con texto pegado manualmente y URLs explícitas.
- Si igual querés archivos: **procesamiento local primero**, sin enviar crudos a ningún modelo.
- **Eliminar metadatos, OCR, comentarios, revisiones, adjuntos y texto oculto** antes de cualquier llamada.
- **Retención por defecto = 0** para archivos crudos; guardar solo fragmentos mínimos necesarios.
- Agregar una **tabla de minimización**: qué campos se guardan, por cuánto tiempo y para qué.
- Bloquear rubros sensibles hasta tener revisión legal real, no “pendiente”.

---

### Crítico — La regla “sin redes sociales” no está garantizada de forma robusta
**Por qué falla:**  
La plancha dice que las redes sociales están prohibidas como fuente, pero la implementación propuesta depende de listas de hosts y del fetcher. Eso se rompe fácil:
- subdominios, redirects, CDNs y canonical URLs,
- snippets de búsqueda que ya traen contenido de redes,
- mirrors/embeds/iframes,
- páginas que linkean a perfiles sociales o los copian dentro del HTML,
- dominios nuevos o variantes que no estén en `NEVER`.

Además, si el modelo ve una URL de red social en contexto, puede usarla aunque luego la cites como “descartada”.

**Corrección concreta:**  
- Cambiar de **blacklist** a **allowlist** de fuentes permitidas para la investigación web.
- Aplicar el bloqueo en **tres capas**: búsqueda, fetch y citación.
- Rechazar toda fuente cuyo **host final** o cadena de redirección caiga en red social/agregador de datos.
- No dejar que snippets de búsqueda entren al modelo si no vienen de una URL permitida y leída.
- Si una afirmación depende de una fuente bloqueada, **no se guarda**; punto.

---

### Importante — La “investigación web con IA” va a alucinar más de lo que va a ayudar si no se acota
**Por qué falla:**  
El plan quiere que el modelo infiera rubro, etapa, tamaño, triggers, objeciones, anti-patrones y ángulo de mensaje desde web pública. Eso es demasiado para una sola pasada. El resultado típico será:
- inferencias plausibles pero no verificables,
- campos “rellenados” con certeza falsa,
- mezcla de evidencia pública con suposiciones del modelo,
- y una ficha que parece rica pero no mejora decisiones.

En especial, “dolores probables”, “anti-patrones” y “ángulo del mensaje” son campos de alto riesgo de alucinación: son valiosos solo si están respaldados por señales de venta reales, no por lectura superficial del sitio.

**Corrección concreta:**  
- Separar explícitamente **hechos** de **hipótesis**.
- Limitar la primera versión a **campos de alta verificabilidad**: rubro, tamaño aproximado, país, etapa, rol, señales públicas fechadas.
- Todo lo demás debe salir como **hipótesis editable por el dueño**, no como dato.
- Exigir **cita textual corta + URL + fuente leída** para cada dato.
- Medir el **porcentaje de campos no soportados** antes de habilitar cualquier uso operativo.

---

### Importante — La utilidad real para encontrar perfiles “similares” no está demostrada y puede ser baja
**Por qué falla:**  
El valor prometido es “convertir clientes modelo en perfiles reutilizables para buscar leads parecidos”. Pero el plan hoy mezcla:
- pocos casos,
- rubros heterogéneos,
- fuentes públicas incompletas,
- y la exclusión de redes sociales, que son justo donde muchas señales de compra viven.

Eso puede producir perfiles demasiado genéricos o demasiado específicos, sin poder discriminante real. En otras palabras: mucho trabajo para una ficha que no cambia la búsqueda.

**Corrección concreta:**  
- No construir lookalikes automáticos todavía.
- Probar primero con **evaluación ciega** sobre leads históricos:
  - ranking con persona,
  - ranking sin persona,
  - comparación del acuerdo del dueño.
- Definir un criterio de éxito duro: por ejemplo, **mejora en precisión@k o reducción de tiempo**.
- Si la persona no mejora selección o mensaje en una muestra chica, se corta.

---

### Importante — El costo está subestimado para el flujo completo, no para una demo
**Por qué falla:**  
El presupuesto estimado por persona asume una sola pasada de investigación y una sola extracción. Pero en este diseño habrá:
- múltiples consultas web,
- repreguntas en el hilo,
- reintentos por citas débiles,
- parsing de archivos,
- y posible re-ejecución por versión.

Con documentos adjuntos, el costo real se vuelve más variable y el “≈ 0,15–0,25 USD” deja de ser confiable.

**Corrección concreta:**  
- Poner **hard caps**: número máximo de archivos, páginas, búsquedas, tokens y repreguntas.
- Mostrar presupuesto **antes** de ejecutar.
- Si se supera el cupo, **fallar cerrado**.
- Medir costo real en un lote de prueba antes de prometer nada.

---

## 2) Supuestos sin medir y cómo medirlos barato

1. **“Los documentos del dueño aportan suficiente señal”**  
   - **Cómo medir barato:** 5 casos manuales con texto pegado y notas reales. Ver si el perfil cambia algo respecto de solo sitio web.

2. **“La web pública alcanza sin redes sociales”**  
   - **Cómo medir barato:** tomar 10 empresas históricas y hacer una búsqueda manual solo con fuentes permitidas. Medir cuántos campos útiles realmente salen completos.

3. **“La extracción no va a alucinar más de lo tolerable”**  
   - **Cómo medir barato:** 20 fixtures adversariales con citas incompletas, números faltantes, URLs rotas y fuentes ambiguas. Medir falsos positivos y campos sin soporte.

4. **“Los perfiles similares sirven para buscar mejor”**  
   - **Cómo medir barato:** test ciego con 10–15 leads viejos. Hacer que el dueño ordene relevancia con y sin persona y comparar coincidencia y tiempo.

5. **“El costo por persona cabe en el presupuesto”**  
   - **Cómo medir barato:** dry-run con 10 casos y logging exacto de llamadas, páginas y tokens. Tomar mediana y p95, no el mejor caso.

---

## 3) Qué recortaría

- **Sacaría los adjuntos** del MVP. Solo texto pegado y URLs.
- **Sacaría la investigación web automática** como producto inicial; como mucho, una investigación asistida con URLs permitidas que el dueño revise.
- **Recortaría la salida** a pocos campos de alta confianza. Nada de “dolores probables”, “anti-patrones” ni “ángulo de mensaje” hasta validar utilidad.
- **Sacaría lookalikes y encadenado de búsqueda** hasta demostrar que el perfil cambia decisiones.
- **Mantendría fuera** cualquier cosa que dependa de redes sociales o agregadores de datos personales.

Si querés, puedo devolverte una **versión recortada de §3** con un alcance mínimo viable y medible.
