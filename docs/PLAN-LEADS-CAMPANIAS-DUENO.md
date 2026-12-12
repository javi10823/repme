# Campañas reales del dueño (Argentina y LATAM): qué dicen y qué aportan al motor

Fuentes (en `~/Downloads`, no se copian al repo): `Prospeccion_Argentina_Especificacion.md` (campaña Argentina vigente, 2026-12-12) y `especificacion_app_prospeccion.md` (campaña de startups con funding: AR, Chile, Uruguay, México). Norteamérica está aparte en `docs/PLAN-LEADS-NORTEAMERICA.md`. Todo lo específico del dueño (oferta, firma, ciudades, fechas de viaje) es configuración de usuario, no del motor.

## 1. Reglas de la campaña Argentina que hay que respetar al operar a mano
- Cadencia: una tanda cada 3 días calendario a las 8:00 ART, solo días hábiles; hasta 30 empresas únicas **por día entre todos los flujos** (si otro flujo ya contactó 12, quedan 18). Distribución orientativa 12 Rosario / 12 CABA / 6 Córdoba. Equipo de 1 a 50.
- **Verificación: Apollo `email_status=verified` para la dirección exacta** (primer contacto, copias, seguimientos, suplentes). Una dirección publicada en la web sin Apollo "queda fuera del envío". Apollo se consulta después de deduplicar y de estimar el puntaje máximo (si no llega a 55, se ahorra el crédito).
- Mensaje: ~100 palabras; detalle real; presentación fija «Soy Javier Olivieri, de Rosario. Hace más de 17 años que desarrollo software y hoy construyo agentes de IA en PeopleScape.AI»; una idea tentativa con demo gratuita de 1–2 días con datos ficticios; invitación de 30 minutos gratis; cierre con javierolivieri.com. Cierre por ciudad (café en Rosario, Meet en CABA con visita 6–8/01/2027, Meet en Córdoba).
- Seguimiento: día 1 envío; días 3–5 posible conexión LinkedIn (manual); días 7–9 aporte nuevo en el mismo hilo y revalidar en Apollo; día 14 cierre cordial.
- Registro: planilla maestra (Prospectos, Seguimientos, Control de envíos, reporte por fecha). "Enviado" exige confirmación de Gmail; "sin rebote conocido" no es "entrega confirmada".

## 2. Desvíos de la tanda 1 de la validación respecto de esas reglas (2026-12-12)
- Se verificó con **ZeroBounce sobre emails publicados**, no con Apollo (decisión tomada en el chat antes de leer estas guías). Las guías piden Apollo.
- Los mensajes no incluyeron «PeopleScape.AI» ni el enlace a javierolivieri.com (se omitió el enlace para entregabilidad) y ofrecieron una prueba medible en vez de la demo gratuita de 1–2 días.
- Se envió un sábado; las guías prevén tandas en días hábiles.
- Las 6 empresas cuentan para el cupo del día y ya figuran en "Control de envíos" (filas 273–278).
Correcciones propuestas para la tanda 2 y los seguimientos: verificar con Apollo (dirección exacta), usar la presentación y el cierre del dueño, enviar en día hábil, y contar el cupo compartido.

## 3. Qué sirve para el motor (reutilizable)
- Rúbrica discreta de puntaje (necesidad, actualidad, encaje, capacidad, acceso, personalización) con puntos por escalón, motivo y referencias; el LLM devuelve niveles y el código calcula el total. Se estima el máximo alcanzable antes de gastar créditos.
- Orden de operaciones: historial y exclusiones **antes** de gastar (`ALREADY_CONTACTED`), luego tamaño y evidencia, luego hipótesis y puntaje, luego verificación.
- Ficha de oportunidad: observación (con fuente y fragmento) → inferencia → persona → propuesta pequeña → validación medible → control histórico.
- Frase de apertura honesta según la fuente («leí que están proyectando…» vs «vi que ofrecen…») y chequeo de personalización (cambiar la marca por otra del rubro).
- Cupo compartido entre flujos con reserva transaccional, `send_slots`, outbox idempotente, `SEND_UNKNOWN` ante timeout y reconciliación con Gmail antes de reintentar.
- Eventos y estados separados (mensaje, entrega, permiso de contacto); una baja determinística prevalece sobre cualquier clasificación del modelo.
- Métricas por empresa con cohortes de igual tiempo de observación (14 días): respuesta, interés, reunión, reunión realizada, propuesta, cierre, costo de investigación.
- Tabla de pruebas de aceptación (domingo, mismo dominio dos marcas, rango 20–100, catch-all, créditos agotados, baja entre aprobación y envío, Sheets falla, etc.) y prompts de extractor / analista / redactor.
- Campaña startups (AR, CL, UY, MX): funding-triggered, tipos de evento (`funding_closed` ≠ `grant_awarded` ≠ `accelerator_admitted`), tamaño 1–10 documentado, suplentes verificados; para USA campaña separada y registro global de supresión compartido.

## 4. Choques con las reglas del producto RepMe (a decidir)
- LinkedIn/Instagram como fuente o paso de seguimiento: `CLAUDE.md` los prohíbe para RepMe; se mantienen solo como pasos manuales del dueño, fuera del motor.
- Apollo obligatorio: en RepMe va como proveedor opcional con la cuenta del usuario (E4.4b); en la campaña del dueño es obligatorio por su propia política.
- Tamaño 1–10 (startups) vs 1–50 (Argentina): es configuración de usuario.
