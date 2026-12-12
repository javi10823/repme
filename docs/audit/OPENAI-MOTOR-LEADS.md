# Opinión de OpenAI sobre el motor de búsqueda de leads (2026-12-12)

Solicitada por el dueño. Se envió solo una descripción del producto (sin datos de personas ni secretos). Es una opinión externa: nada de lo que dice sobre precios, términos de uso o leyes está verificado.

Aquí va un diseño concreto y crítico para el **motor de búsqueda de leads** de RepMe, optimizado para **precisión, verificación y costo**.

---

## 1) De dónde salen las empresas candidatas

**Principio:** no construir un “listado maestro” genérico. Para lead gen, la mejor fuente es **señal primero**: empresas que ya muestran una necesidad pública. Después se valida empresa y persona.

| Fuente | Qué trae | Calidad | Costo | Determinista |
|---|---|---:|---:|---|
| **Web search (OpenAI/Brave)** con queries por dolor/industria/ciudad | URLs, snippets, páginas relevantes | Media-alta si hay buen query | Bajo, ya existe en tu stack | Sí, si guardás query + resultado |
| **Sitio oficial de la empresa** (about, team, careers, blog, pricing, docs) | Identidad, roles, señales, contactos públicos | Alta | Gratis | Sí |
| **GDELT / noticias locales** | Expansión, financiación, cambios, contratación, problemas | Alta para frescura | Gratis | Sí |
| **Jobs / careers pages** | Vacantes, stack, prioridades, dolores operativos | Alta | Gratis | Sí |
| **OpenStreetMap + Overpass / GeoNames** | Negocios locales, ubicación, categoría, web | Media | Gratis | Sí |
| **Registros oficiales / filings / procurement** | Razón social, dirección, directivos, actividad | Muy alta | Gratis o muy bajo; cobertura a confirmar según país | Sí |
| **OpenAlex** | Útil si el ICP incluye investigación/educación/labs | Alta en ese vertical | Gratis | Sí |
| **GitHub** | Señales para tooling/devtools: ciudad, empresa, bio | Media | Gratis | Sí |

**Qué haría:**  
1. usar **señal-first** para descubrir empresas;  
2. usar **registros/OSM** para confirmar que existen y ubicar;  
3. usar **web/Noticias/Jobs** para detectar necesidad;  
4. evitar depender de una base comprada o de LinkedIn.

---

## 2) Cómo pasar de la empresa a la persona que decide

**Regla:** nunca adivinar. Solo usar personas **nombradas públicamente** y con **rol inferido por evidencia pública**.

### Pipeline determinista
1. **Mapear el problema al buying function**  
   Ej.: ventas/marketing/ops/finanzas/IT/HR/CEO según la oferta.

2. **Buscar personas nombradas en fuentes públicas**:
   - página de liderazgo / about / team;
   - bio en conferencias, podcasts, eventos, notas de prensa;
   - bylines de blog corporativo;
   - filings/registries cuando listan directivos;
   - páginas de autores, speakers, advisors;
   - directorios públicos de asociación/industria.

3. **Elegir el decisor probable por jerarquía**:
   - SMB: founder/CEO/owner suele decidir;
   - mid-market: director/VP del área dueña del dolor;
   - enterprise: director/VP + procurement/IT si aplica.

4. **Confirmación obligatoria**:
   - nombre + cargo + empresa coinciden;
   - fuente pública citada;
   - fecha visible;
   - si no hay persona clara, **descartar**.

**No usar:** inferencia por patrón, directorios privados, scraping de redes.

---

## 3) Catálogo de señales de necesidad

Escala sugerida: **peso relativo**, **frescura máxima**, **riesgo de falso positivo**.

| Señal | Peso | Frescura | FP |
|---|---:|---:|---|
| Vacante con dolor explícito (“build/scale/fix X”) | 25 | 30-90 días | Bajo-medio |
| RFP / procurement / compliance / security notice | 25 | 180 días | Bajo |
| Cambio de stack / migración / integración / status page | 20 | 180 días | Medio |
| Crecimiento de hiring en función relacionada | 15 | 90 días | Medio |
| Expansión / nueva ciudad / nuevo mercado | 10 | 180 días | Bajo |
| Financiamiento / adquisición / reestructuración | 10 | 180 días | Medio |
| Quejas públicas / reviews / incidentes / downtime | 8 | 30 días | Alto |
| Contenido propio que admite el problema (“manual”, “lento”, “cuello de botella”) | 12 | 180 días | Medio-alto |

**Regla de oro:** una señal sola no alcanza si no hay **fecha + fuente + vínculo con el problema**.

---

## 4) Puertas y puntaje

### Puertas duras
- País: **Argentina o EE. UU.**
- Empresa dentro del **ICP**
- Señal pública **citada** y **≤180 días**
- Persona **nombrada** y con cargo útil
- Canal de contacto público con confianza suficiente
- Email solo si pasa **MX + ZeroBounce**; si no, no se fuerza

### Score
Usá tu rúbrica actual:
- **Ajuste al ICP:** 30
- **Necesidad documentada:** 25
- **Evidencia:** 20
- **Oportunidad en el tiempo:** 15
- **Acceso a decisor:** 10

### Corte recomendado
- **≥75:** lead viable para salir
- **60-74:** revisar manualmente
- **<60:** descartar

**Penalizaciones deterministas:**
- señal vieja >180 días: rechazo;
- persona no decisora: -20 o rechazo;
- contacto sin cita/fuente: rechazo;
- empresa dudosa/duplicada: rechazo.

---

## 5) Costo por etapa y rendimiento esperado

Objetivo: **≤0,20 USD por búsqueda total**.

| Etapa | Costo estimado |
|---|---:|
| Candidate discovery (fuentes gratis + queries) | 0,00-0,02 |
| Normalización / dedup / geocoding | ~0 |
| 1 llamada OpenAI para investigar y citar | 0,05-0,10 |
| Evaluador/citador | 0,03-0,05 |
| Verificación email (si hay email) | 0,01-0,05, a confirmar según plan |
| Total | **0,09-0,20** |

**Rendimiento razonable por corrida:**
- **1-3 leads viables** en la mayoría de los casos;
- **4-7** solo cuando el ICP es muy acotado y hay señales frescas abundantes;
- si el objetivo es amplio, lo normal es menos.

**Clave para no pasarte:** priorizar filtros deterministas antes de más llamadas a OpenAI.

---

## 6) Cómo medir calidad sin gastar

### Casos de prueba fijos
Armá un set interno de 50-100 casos con:
- leads verdaderos conocidos,
- no-leads obvios,
- casos ambiguos,
- empresas homónimas,
- señales viejas,
- personas no decisoras,
- contactos sin prueba pública.

### Métricas
- **Precision@1 / @5**
- **Precision de gate**: % de leads aceptados que realmente cumplen
- **Cobertura de cita**: % de outputs con evidencia válida
- **Cumplimiento de frescura**: % con señal ≤180 días
- **Exactitud de persona**: nombre+cargo+empresa correctos
- **Tasa de falsos positivos por fuente**
- **Costo por lead viable**
- **Tasa de abstención sana**: rechazar cuando no hay prueba

### Tests obligatorios
- “La señal existe pero es vieja” → debe caer
- “Empresa correcta, persona incorrecta” → debe caer
- “Hay cargo pero no nombre” → debe caer
- “Email inferido
