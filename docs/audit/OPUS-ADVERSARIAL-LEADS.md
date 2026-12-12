# Revisión adversarial de Opus al plan de leads (2026-12-12)

Solicitada por el dueño. Opus (solo lectura) leyó CLAUDE.md, los 4 planes, MOTOR-LOG y el código real. Resumen fiel de sus hallazgos; las dos afirmaciones sobre código (A2) fueron verificadas por mí. Lo legal y lo de términos de terceros sigue "a confirmar".

## Hallazgos (severidad)
- **C1 crítico:** el 20–30 % de correos aptos de la sección 11 se midió **con Apollo**, que RepMe no usa (sin bases compradas ni adivinar patrones). Sin Apollo, probablemente < 10 %. En Networking solo el 19 % de las recomendadas tiene canal de confianza alta.
- **C2 alto:** metas contradictorias entre documentos (≥ 80 % email válido y ≥ 3 viables en PLAN-LEADS §6 y MOTOR §8, vs. §11.1 que lo declara irreal). Separar "cuentas con señal y decisor" de "contactables".
- **A1 alto:** el rendimiento de las fuentes gratuitas no tiene evidencia a favor: Overpass falla 5/5, Brave en sombra dio 40 leads y 0 viables, news_local solo cubre Rosario, GDELT limita a 1 consulta cada 5 s, los ATS casi no existen en pymes argentinas, EDGAR solo EE. UU. E5.1 (medición gratis) está después de construir E4: adelantarla.
- **M1 medio:** el cuello es la capacidad, no el costo en dólares: ~1 lead enviable por búsqueda y 3–5 envíos por día exigen 3–5 búsquedas diarias (~20–30 USD/mes por usuario) contra un tope global de 50 USD. Medir costo por contacto enviable y por reunión.
- **M2 medio:** que web_search halle decisores ya lo contradice Networking (la puerta de identidad rechaza 3 de 7; muchos solo aparecen en LinkedIn).
- **C3 crítico:** los frenos de reputación del plan (3 % de rebotes, cualquier queja) dependen de señales que RepMe no ve: solo tiene `gmail.send`, los rebotes dependen del botón manual, las quejas de spam nunca llegan, Postmaster Tools no muestra datos con 3–10 envíos/día, y las respuestas "BAJA" no se procesan.
- **A2 alto (verificado):** `src/app/api/opportunity/send/route.ts` no consulta ZeroBounce ni `repme_email_checks`; en modo `on` el catch-all se mantiene con confianza media; `email_verify` es una única clave global, no por modo.
- **A3 alto:** el buzón que el dueño usa para prospección es el mismo cuya llegada a bandeja está en duda; MULTI-BUZON permite dos @gmail.com y el frío desde Gmail personal choca con las políticas de Gmail (a confirmar). Para leads, dominio propio nuevo con SPF/DKIM/DMARC.
- **M3 medio:** pausa por empresa solo por usuario: dos usuarios pueden escribirle al mismo decisor la misma semana. Pausa global por dominio ≥ 30 días.
- **M4 medio:** la migración 023 cambia la clave primaria de `repme_google_accounts` y toca la única ruta de envío que funciona, para algo que se usa recién en E6: posponer.
- **C4 crítico (WhatsApp, Argentina):** el Registro No Llame (Ley 26.951) cubre publicidad por telefonía; incluir WhatsApp es probable (a confirmar). RepMe redacta y elige el número, así que mandarlo a mano no traslada el riesgo. Sacar WhatsApp en AR de la versión 1 o exigir relación previa declarada.
- **A4 alto:** diferir lo legal hasta E6 condiciona estructuras construidas antes: la supresión compartida vuelve a RepMe responsable de una base de personas (posible inscripción y actualización de `/privacy`, a confirmar); el SHA-256 de un email sin sal es reversible por diccionario; una base de decisores para publicidad es el caso más regulado. Consulta legal acotada de ~1 hora **antes de E3**: (1) ¿inscribir bases? (2) ¿datos públicos para publicidad? (3) ¿No Llame cubre WhatsApp? (4) ¿quién es el "iniciador" bajo CAN-SPAM?
- **M5 medio:** la puerta de país detecta EE. UU. por indicios débiles (+1, .com); Canadá (CASL) es el error probable. Exigir prueba positiva.
- **B1 bajo:** CLAUDE.md dice "no usar LinkedIn ni redes" y el plan usa LinkedIn como canal: aclarar el texto.
- **C5 crítico:** no hay evidencia de demanda: 0 respuestas de 23 contactos (8 de RepMe + 15 manuales) y un solo perfil en la base. El plan optimiza el motor, no la respuesta.
- **A5 alto:** con 3/día 14 días y luego 5, juntar ~150 envíos lleva 5–6 semanas; con p = 2 % y n = 150 la chance de ver 0 respuestas es ~5 %. No hay cálculo de potencia ni fecha de decisión.
- **A6 alto:** la configuración de Misión es demasiado larga para un solo usuario: alcanza un JSON cargado por script.
- **A7 alto:** "reutilizar" está sobreestimado: `executeRun` está armado alrededor de personas (anillos, afinidad, geografía); Leads necesita cuenta, campaña, máquina de estados y seguimientos. `executeLeadsRun` es un motor nuevo; no forzar la misma firma.
- **M6/M7:** riesgo de regresión residual en filtros `mode='networking'` de métricas y en la 023; seguimientos inconsistentes (PLAN-LEADS §3 "máximo uno, a mano" vs. MISIÓN "máximo 2").
- **Falta:** criterio de abandono (propuesto: con 100 envíos que llegaron a bandeja y < 2 respuestas positivas y 0 reuniones, se congela el modo) y métricas (llegada a bandeja, contactables por búsqueda, minutos del usuario por lead, % de borradores enviados sin editar, costo por reunión, respuestas positivas por segmento).

## Recortes y orden que propone
- Recortar de la v1: WhatsApp en AR, campañas como lista (una sola), alianzas, "análisis del producto", importar planilla de Google (CSV por script), formulario completo de Misión, selector de modo y bandejas separadas.
- Posponer: migración 023 y E3 hasta E6.
- Orden: (1) prueba manual; (2) E5.1 mínima por script con fuentes gratuitas; (3) E4 mínimo; (4) E5 con 2 corridas pagas; (5) consulta legal de 1 hora; (6) E3; (7) E2 mínima; (8) 023 y E6.

## Prueba barata antes de E2 (0 USD, 2–3 semanas)
1. A mano, 30 empresas de las campañas del dueño, sin Apollo y sin adivinar correos: contar cuántas tienen decisor con nombre en fuente propia/prensa y correo publicado junto al nombre. Si < 3 de 30, el motor como está no sirve y se reabre la decisión de Apollo.
2. Llegada a bandeja con cuentas propias (Gmail, Outlook, Yahoo) desde el dominio de prospección.
3. Si llega, retomar a mano la campaña pausada con el mensaje del plan hasta ~60–100 envíos; con 0 respuestas positivas el problema es oferta o segmento.

## Veredicto de Opus
Frenar la construcción a partir de E2 hasta completar esa prueba; E1 queda como está. Solo avanzar (con los recortes) si da ≥ 3 de 30 empresas contactables y alguna respuesta positiva.
