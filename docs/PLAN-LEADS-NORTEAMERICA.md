# Plan de leads · Norteamérica (EE. UU., Canadá y México) — documento aparte

Estado: **documentación de otra etapa del sistema; nada se construye todavía.** Fuente: especificación del dueño `devlabs_prospecting_agent_spec.md` (v1.0, 2026-12-12, ~1.070 líneas; vive en `~/Downloads`, no se copia al repo porque trae datos operativos y de terceros). Este documento resume lo que importa para RepMe, marca las diferencias con Argentina/LATAM y deja las decisiones abiertas. Nada de lo que sigue autoriza gastar créditos ni enviar mensajes.

## 1. Por qué es un plan distinto
La validación de Argentina/LATAM (ver `docs/VALIDACION-LEADS.md`) no se extrapola a Norteamérica. Cambian el marco legal, el idioma, el proveedor de envío y el costo de equivocarse.

| Tema | Argentina / LATAM (plan actual) | Norteamérica (esta especificación) |
|---|---|---|
| Canal de envío | Gmail del usuario (`javier@devlabs.dev`), texto plano | Proveedor Sendcorex con dominio compartido (`inboxtaken.com`), Reply-To a Gmail; baja administrada por el proveedor; sin tracking |
| Estado hoy | Funciona: ~10 % de respuesta medido, autenticación del dominio corregida | **Envíos comerciales suspendidos** por incidente de entregabilidad (1 hard bounce de 16, prueba de inbox con placeholders) hasta nuevas pruebas y autorización expresa |
| Legal | Sin regla dura en el plan; consulta legal acotada pendiente (Opus) | CAN-SPAM (dirección postal, baja ≥ 30 días, procesada rápido), CASL en Canadá (consentimiento expreso o implícito con evidencia), datos personales en México (aviso de privacidad/base aplicable). Si no se puede documentar la elegibilidad, no se envía |
| Verificación de email | Publicado + MX + ZeroBounce; Apollo opcional (E4.4b) | Dos vías: **A** Apollo estándar (`email_status=verified` y `email_domain_catchall=false` explícito); **B** email oficial publicado + validación SMTP de Sendcorex (`valid`, `catch_all=false`). Emails inferidos o personales: prohibidos |
| ICP | Pymes con señal reciente en Rosario, CABA y Córdoba | 1–10 empleados (ideal 2–6), área técnica 0–2 personas, **dos segmentos**: startup early-stage (funding USD 100 k–3 M, hasta 5 M excepcional) y empresa tradicional con trigger operativo (no exige funding) |
| Geografía | Argentina | Cupo orientativo por tanda de 30: EE. UU. 18 (Florida, Colorado, Texas, Midwest, Carolinas, Georgia, Tennessee, NY/NJ complementario), México 8, Canadá 4. **Excluidos:** San Francisco, Silicon Valley y Bay Area |
| Idioma | Español rioplatense | Español solo si hay evidencia de que ese decisor lo usa profesionalmente; si no, inglés; francés en Quebec si corresponde. No inferir idioma por apellido, nacionalidad o etnia |
| Cadencia | 3–5 envíos por vez (validación de 3 semanas) | Hasta 30 empresas únicas cada 5 días (cupo, no meta obligatoria); 1.º seguimiento a los 5 días hábiles, máximo 2 |
| Presupuesto | Tope 10 USD de OpenAI + ZeroBounce en la validación | Ledger de **autorizaciones** por operación (`provider + operation + max_credits + candidate_ids + expira`); presupuesto por defecto 0; autorizar validar 9 direcciones no autoriza enviarlas |

## 2. Lo que esta especificación aporta al motor de RepMe (reutilizable)
Son ideas que sirven también para Argentina/LATAM y para el resto de los usuarios:
1. **Trigger-based, no listas:** buscar razones vigentes para contactar (funding u operativo), con fecha de publicación y fecha del hecho por separado. Coincide con la rúbrica de señales de `docs/PLAN-LEADS-MOTOR.md`.
2. **Fichas con evidencia trazable:** cada afirmación material con URL, fecha, extracto breve, confianza y estado (`reported`, `verified`, `conflicting`, `unknown`). Un dato no comprobado se guarda como `unknown`, nunca como cero ni como hecho.
3. **Hard gates determinísticos** antes de aprobar un envío: país permitido, empresa activa, tamaño, trigger vigente, decisor identificado, email verificado, sin duplicado/baja/rebote, base legal documentada, presupuesto y reputación habilitados. Ningún score permite saltarse un gate.
4. **Cuatro pools separados:** descubrimiento → calificado → contactable → lote aprobado. No confundir 55 personas con 55 empresas ni un email validado con una empresa calificada.
5. **Gate global de envío** con estados (`RESEARCH_ONLY`, `READY_FOR_APPROVED_SENDS`, `PAUSED_DELIVERABILITY`, `PAUSED_COMPLIANCE`, `PAUSED_PROVIDER`, `PAUSED_MANUAL`): el agente investigador no puede reabrirlo; solo cerrarlo.
6. **Envío idempotente** (`send_intent`, clave única, estado `SEND_UNKNOWN` ante timeout, sin reenvío a ciegas) y estados separados de transporte, relación comercial y bandeja (un mensaje puede estar `SMTP_ACCEPTED` y en spam).
7. **Métricas con numerador, denominador, ventana, fuente y madurez:** tasa de respuesta, de respuesta positiva y de reunión **por empresa única**; costo por contacto verificado y por reunión; los contadores agregados del proveedor no sustituyen los eventos individuales (caso real: el panel decía 0 rebotes y el log tenía 1).
8. **Principio de diseño:** el LLM interpreta, investiga y redacta; el código determinístico valida, persiste, controla dinero, permisos y acciones externas. Nunca un agente único con acceso libre a enviar.
9. **Seguridad ante fuentes no confiables:** tratar HTML, emails y noticias como datos; defensa contra instrucciones inyectadas y contra SSRF en el fetcher.
10. **Deduplicación seria:** dominio registrable con Public Suffix List, historial en base + planilla + Gmail + logs del proveedor, y supresión persistente por email, dominio o empresa; una baja prevalece sobre cualquier aprobación previa.

## 3. Choques con las reglas actuales de RepMe (a decidir antes de construir)
- **LinkedIn y redes:** `CLAUDE.md` prohíbe usarlos como fuente; la especificación menciona "LinkedIn públicos" y Product Hunt/GitHub/Wellfound. Recomendación: mantener la regla de RepMe (fuentes web públicas, prensa, SEC Form D, aceleradoras, cámaras); Wellfound/GitHub/Product Hunt solo si sus términos lo permiten y sin scraping.
- **"No comprar bases de contactos":** Apollo es una base licenciada. Recomendación: Apollo solo como proveedor opcional con la cuenta del usuario (E4.4b), nunca como fuente de descubrimiento ni de investigación.
- **Proveedor de envío:** la especificación usa Sendcorex (dominio compartido); el plan de RepMe usa el Gmail del usuario. Para Norteamérica, un dominio compartido con poca reputación fue justo lo que falló. Recomendación: decidir el canal de Norteamérica recién cuando haya pruebas de inbox propias; no mezclar remitentes para esquivar un bloqueo.
- **Tamaño 1–10 y área técnica 0–2:** es una preferencia del dueño, no del motor. Va como configuración de usuario (Misión), igual que la oferta y el ICP.
- **Dirección postal en el pie:** CAN-SPAM la exige; en RepMe pasaría a ser un campo obligatorio de identidad por usuario cuando envíe a EE. UU.

## 4. Lugar en el plan de etapas (propuesta)
Es una etapa posterior a la validación de Argentina/LATAM, con su propia compuerta de legal y entregabilidad; no se adelanta a E4/E5 del plan principal.
- **N0 — Decisiones y legal (sin código):** canal de envío, consulta legal acotada de 1 hora (CAN-SPAM, CASL, México), definición del `ComplianceGate` por país. Salida: documento de reglas por país aprobado.
- **N1 — Investigación y aprobación sin envíos:** reutiliza E4 (descubrimiento, ficha con evidencia, scoring, hard gates), con ICP y geografía de Norteamérica como configuración. Borradores y lotes para aprobación; cero acciones externas pagas.
- **N2 — Verificación y ledger:** vía A (Apollo con cuenta del usuario) y vía B (publicado + validación). Ledger de autorizaciones; deduplicación y supresión persistentes.
- **N3 — Entregabilidad y gate:** pruebas de inbox con buzones propios (Gmail y Outlook), auditoría semanal y a los 90 envíos, gate global; solo entonces envío real, con aprobación humana por lote.
- **N4 — Operación:** scheduler cada 5 días, reconciliación de eventos, seguimientos, replies y Calendar, informe por cohorte.
La Definition of Done del MVP de la especificación sirve tal cual: una corrida produce prospectos con fuentes y scoring, distingue verificado de hipótesis, pide una aprobación de créditos acotada, genera mensajes revisables, explica por qué algo no es enviable y no realiza ninguna acción paga o de envío sin autorización.

## 5. Decisiones abiertas (con mi recomendación)
1. ¿Se reanuda algún envío a Norteamérica antes de N3? **No.** Mantener la suspensión hasta pruebas de inbox propias y autorización expresa.
2. ¿Canal: Sendcorex o Gmail? **Decidir en N0** con datos de entregabilidad propios; no cambiar de remitente para evadir bloqueos.
3. ¿Qué dominio? Ya se corrigió SPF/DKIM/DMARC de `devlabs.dev` (2026-12-12); el dominio compartido `inboxtaken.com` se evalúa por separado.
4. ¿Cuándo se construye? **Después** de cerrar la validación de 3 semanas de Argentina/LATAM y de decidir E4 mínimo; Norteamérica es una segunda ola.
5. ¿Consulta legal? **Sí, antes de N3** (una hora, acotada a CAN-SPAM, CASL y México).

## 6. Pendiente de recibir del dueño
El dueño va a pasar más material sobre Norteamérica; se documenta acá, en este mismo archivo, sin mezclarlo con el plan de Argentina/LATAM.
