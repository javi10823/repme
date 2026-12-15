# Plan: fuentes para completar los datos de empresa (AR, MX, CL, UY)

Estado: propuesta (2026-12-15), **nada construido**. Países vendibles por decisión del dueño: Argentina, México, Chile y Uruguay (Brasil no). Objetivo del dueño: **llenar los datos que hoy faltan**, sobre todo los que sirven para **encontrar empresas parecidas a un buyer persona** en el motor futuro (P4 de `PLAN-LEADS-BUYER-PERSONA.md`). Fuentes verificadas el 2026-12-15 (sin registrarse, sin captchas); lo no verificado va **[a confirmar]**. Personas: solo iniciales.

## 1. Qué falta y para qué sirve
| Dato | Regla o campo de la ficha de búsqueda | Hoy |
|---|---|---|
| Rubro con código oficial | `rubros_incluidos` / `excluidos` | palabras clave de Apollo, imprecisas |
| Antigüedad (fecha de constitución) | `antiguedad_min` | sin dato (filtro pago en Apollo) |
| Tamaño (personas) | `empleados` | Apollo, a veces vacío |
| Dueño al frente | `dueno_al_frente` | sin dato |
| Área de IT | `it_max` | sin dato |
| Avisos de empleo, noticias, financiación | señales públicas, ventana de frescura | 0–5 % con señal fechada (tandas 4–6) |

Principio de diseño: **primero lo que se filtra en masa** (sirve para descubrir parecidas), después las **señales** (ordenan por oportunidad) y al final lo que se consulta **empresa por empresa** (confirma un lead).

## 2. Fuentes por país (gratis salvo que se diga)
### Argentina (1.º)
- **Registro Nacional de Sociedades** (datos.jus.gob.ar, CC BY 4.0): descarga por año (2020–2026, act. 2026-11-20) con CUIT, razón social, **fecha del contrato social**, tipo societario, domicilios y actividad. Nacional. Sin autoridades ni tamaño. → antigüedad + rubro, en masa.
- **IGJ entidades** (datos.jus.gob.ar, CC BY 4.0, semestral, últ. 2026-12-04): **autoridades y socios** (separa autoridad de socio), balances, asambleas. **Solo sociedades de CABA.** → «dueño al frente» = un socio es también autoridad. Trae DNI y nombres: al cargar se calcula el booleano y **no se guardan nombres ni DNI**.
- Padrón de ARCA (A13, constancia): actividades y domicilio por CUIT, gratis con el **certificado fiscal del dueño** (lo tramita él; nunca lo carga Claude). Afip SDK Pro (25 USD/mes) solo si no se quiere manejar el certificado. Prioridad baja: el RNS ya da casi lo mismo.
- **No usar**: Boletín Oficial, segunda sección (robots.txt prohíbe `/seccion/segunda` y los avisos); boletín de Córdoba (bloquea bots de IA). Boletines de Santa Fe y Buenos Aires [a confirmar].
- Hueco: «dueño al frente» fuera de CABA (Rosario y Córdoba, donde hoy está P-PYME) no tiene fuente abierta → lectura del sitio de la empresa, marcado inferencia.

### México (2.º)
- **INEGI DENUE API** (oficial, token gratis por formulario; lo pide el dueño): por establecimiento, razón social, **actividad SCIAN**, **estrato de personal** («6 a 10 personas»…), domicilio, teléfono, **sitio web**, coordenadas. Filtra por área, actividad y estrato: es **descubrimiento directo** de parecidas. `Fecha_Alta` es el alta en el DENUE, no la constitución (sirve como piso de antigüedad, no como dato exacto). Cuotas [a confirmar].
- PSM (publicaciones de sociedades) y SIGER: web sin API, captcha y acceso [a confirmar] → no por ahora.
- Hueco: dueño al frente → sitio de la empresa.

### Chile (3.º)
- **SII nómina de personas jurídicas** (descarga): razón social, **fecha de inicio de actividades**, actividades, domicilios; archivos «Empresas» por año (2005–2025) con **tramo de ventas y número de trabajadores** (si traen RUT [a confirmar]). Sin licencia explícita: usar solo para filtrar, citar al SII, no republicar.
- **Registro de Empresas y Sociedades** (datos.gob.cl, CC BY): CSV por año 2013–2026 con RUT, fecha y tipo de actuación (constitución). Solo régimen simplificado (Ley 20.659). Sin socios.
- **No usar**: Diario Oficial (robots prohíbe `/publicaciones/`); consulta web del RES (captcha/ClaveÚnica [a confirmar]).
- Hueco: dueño al frente → sitio.

### Uruguay (4.º)
- **MIEM Directorio de Empresas Industriales** (catalogodatos.gub.uy, licencia DAG): RUT, CIIU, razón social, nombre comercial, **sitio web**, email y teléfono públicos, fecha de registro. **Solo industriales**, que es justo P-PYME. Sin tamaño ni dueños.
- No hay padrón abierto general (DGI/BPS no publican empresas activas). IMPO (avisos de estatutos): [a confirmar], sin API.
- Hueco: tamaño y dueño → Apollo y sitio.

### Para los cuatro países: señales
- **Get on Board API** (sin clave, probado): empresas con sitio y país, y avisos de empleo de tecnología (CL, MX, AR, UY). Señal clave para P-PYME: **busca gente de sistemas** ⇒ IT chico que no da abasto. robots: `search=yes, ai-train=no, use=reference` → no entrenar; pasar avisos al modelo [a confirmar].
- **Páginas de empleo propias** (schema.org `JobPosting`) y ATS públicos (Greenhouse, Lever, Workable, Ashby) con el lector propio.
- **GDELT DOC 2.0**: noticias de 3 meses, hasta 250 por consulta. Límite real: **1 consulta cada ~20 s** (con 6 s dio 429). Busca sobre la traducción al inglés («company», no «empresa»). Chile es `CI`. Cobertura de UY y CL [a confirmar].
- **Brave** (ya integrado, 5 USD/1.000; 5 USD gratis por mes): noticias, sitio y página de empleo por empresa, ~0,01 USD por lead.
- **No usar**: Computrabajo (sus términos prohíben robots). Bumeran/Laborum/Konzerta publican sitemaps de empresas y avisos, términos [a confirmar].

## 3. Fuentes pagas baratas (≤ 50 USD/mes)
- **Brave**: ya en uso; es la vía para noticias y empleo por empresa.
- **Apollo Basic** (~49 USD/mes anual, ~65 mensual por usuario; 1 crédito por enriquecimiento de empresa): único que da **personas por área (IT)** y filtro de año de fundación sin leer sitios; qué plan los habilita [a confirmar]. Probable origen influido por LinkedIn: **decisión del dueño** si se acepta. Probar antes con 20 empresas de la muestra de P-PYME para medir cobertura real en pymes de la región.
- **Serper** (~1 USD/1.000): más barato que Brave pero devuelve redes; por la regla de `CLAUDE.md` (excluir redes en código antes del modelo) sería posible, pero hoy se prefiere Brave. No por ahora.
- **Descartadas**: TheirStack (LinkedIn es fuente principal), People Data Labs, Coresignal, Proxycurl (derivadas de LinkedIn), OpenCorporates (£225/mes), Diffbot (299 USD), Crunchbase (sin plan barato, poca cobertura), NewsAPI y GNews (caros o sin uso comercial), burós de crédito (no hacen falta), «rutificadores» de Apify (scraping no oficial).

## 4. Cómo encaja en el motor
- Tabla nueva `repme_empresas` (migración aparte, RLS sin políticas, solo servidor): una fila por empresa con país, id fiscal (CUIT/RFC/RUT), razón social, actividad oficial, fecha de constitución, rango de personas, sitio, `dueno_al_frente` (booleano o nulo), fuente y fecha de carga. **Solo personas jurídicas; ningún dato de persona.**
- Cargadores por país (scripts, sin OpenAI): descargan el archivo oficial, filtran a las actividades de los rubros de los buyer personas y cargan. Se repiten con la frecuencia de cada fuente (semestral, anual).
- Tabla fija actividad oficial → rubro de la ficha (CLAE/ARCA, SCIAN, CIIU, SII), determinista.
- La ficha de búsqueda (`to-search.ts`) gana un modo «universo» que cuenta y lista empresas de `repme_empresas` que pasan las reglas; Apollo queda para encontrar al decisor y su email.
- `labelLead` recibe `fundada`, `empleados` y `dueno_al_frente` de la tabla en vez de «?».

## 5. Etapas, medición y costo
| Etapa | Qué | Hecho cuando | Costo |
|---|---|---|---|
| **F0** | Cerrar los [a confirmar] que bloquean: términos de SII y Bumeran, cuotas de DENUE, si los «Empresas» del SII traen RUT, cobertura de GDELT en UY/CL | Tabla de fuentes sin dudas bloqueantes | 0 |
| **F1 · AR** | Cargador RNS + IGJ, tabla de actividades, cruce por CUIT/razón social/dominio | De las 17 empresas de la muestra de P-PYME: % con antigüedad conocida y % con «dueño al frente» resuelto (esperado: alto en antigüedad, bajo en dueño fuera de CABA) | 0 |
| **F2 · MX** | DENUE como fuente de descubrimiento por SCIAN + estrato + estado; sitio web → lector propio | 1 corrida de universo P-PYME en un estado; % con sitio y estrato | 0 (token del dueño) |
| **F3 · CL** | SII nómina + RES | Universo P-PYME en Chile con trabajadores y antigüedad | 0 |
| **F4 · UY** | MIEM DEI (industriales) | Universo P-PYME industrial con sitio | 0 |
| **F5 · señales** | Get on Board, JobPosting/ATS, GDELT (20 s entre consultas), Brave por empresa | % de leads P-PYME con señal fechada ≤ 180 días (hoy 0–5 %) | ~0,01 USD/lead |
| **F6 · opcional** | Prueba de Apollo Basic con 20 empresas | % con personas de IT y año de fundación; decisión del dueño sobre el origen | ~49–65 USD un mes |

Meta por etapa (se mide contra la ficha de P-PYME): reglas resueltas por lead (hoy 3 de 6 quedan en «?»), universo de parecidas por país, costo por lead, y precisión en una muestra de 20 revisada a mano. Se registra en `docs/MOTOR-LOG.md`. Cada etapa es independiente y no toca Networking.

## 6. Reglas que no cambian
Nada de LinkedIn ni redes; no comprar bases de contactos; no saltear captchas ni ir contra robots.txt o términos; no inventar (sin dato = «?», el lead queda «dudoso»); datos de personas de los registros no se guardan; crawl-delay de cada sitio respetado; construir F1–F6 requiere el OK del dueño por etapa.

## 7. Recomendación
Empezar por **F1 (Argentina)** y **F5 (señales)**: gratis, cubren el país donde ya se envía y atacan el cuello de botella medido (señal fechada). Después México (DENUE es lo más potente para descubrir parecidas: actividad + tamaño + sitio en una sola API), Chile y Uruguay. Apollo Basic solo si F1–F5 dejan el área de IT sin resolver y el dueño acepta su origen.

## 8. Resultados de F1 y de la prueba de Apollo (2026-12-15)
**Decisión del dueño:** no guardar el padrón entero en la base. Medido: 977.045 sociedades con fines de lucro y actividad vigente; 301.765 en industria y logística. No trae tamaño ni sitio ni decisor, así que no sirve para descubrir.
- **Hecho (sin base de datos):** `scripts/empresas-ar.ts` arma un índice local fuera del repo (`~/.repme-data/empresas/`, 969.668 sociedades, 39 MB) y consulta por el CUIT que la empresa publica en su sitio o por nombre. `src/lib/empresas/ar.ts` y `rubros.ts` son lógica pura con pruebas.
- **Cobertura del RNS** sobre 18 empresas de P-PYME: 11 por nombre, 2 ambiguas, 5 sin dato. Por nombre, 1 de 5 coincidencias apuntaba a otra empresa: solo el CUIT del sitio cuenta como dato; el nombre es una pista. Fechas de relleno (1901-01-01) se tratan como sin dato.
- **IGJ:** autoridades y socios sin fecha de designación y solo CABA; no sirve para «dueño al frente». No se carga.
- **Apollo, búsqueda de empresas** (1 crédito, Argentina, 101–1000 empleados, fundada antes de 2011, rubros industria y logística): 1.298 empresas. En la página de 100 vienen año de fundación (100 %), dominio (93 %), NAICS (100 %) y SIC (90 %); **no** vienen empleados, ciudad ni área. Hay ruido: agencias de personal y laboratorios. Contrastado con el RNS, el año difiere unos años en algunos casos (SECIN: 1978 contra 1974).
- **Conclusión:** Apollo es la fuente para descubrir y filtrar por año, rubro y tamaño; el RNS verifica antigüedad y actividad oficial. El tamaño por área y los avisos de empleo exigen enriquecer (1 crédito por empresa), a evaluar solo para las finalistas.

## 10. Dónde quedamos (2026-12-15, cierre del día)
- **F1 Argentina:** hecho (sección 8). Índice local del padrón en la Mac del dueño (`~/.repme-data/empresas/`); se rearma con `npx tsx scripts/empresas-ar.ts build <zip>` cuando datos.jus.gob.ar publique un archivo nuevo (respetar 10 s entre pedidos). No está en la base ni en producción.
- **Apollo:** fuente principal para descubrir y filtrar por año, rubro y tamaño. La búsqueda de empresas cuesta 1 crédito por página de 100 y no trae tamaño exacto, ciudad ni área; eso pide enriquecer (1 crédito por empresa), solo para finalistas.
- **Núcleo y eventos (sección 9):** hecho y desplegado.
- **F5 señales:** reducida a lo que importa: avisos de empleo de sistemas y cambios regulatorios por rubro. Financiación y premios quedan fuera. `src/lib/empresas/senales.ts` tiene los lectores de Get on Board, JSON-LD y ATS públicos, GDELT y páginas de novedades: sin pruebas, sin conexión a la app.
- **México, Chile y Uruguay (F2 a F4):** sin empezar. Orden recomendado: Uruguay, luego México y Chile.
- **Decisión abierta del dueño:** qué pasó en cada cliente modelo justo antes de comprar.
