# Leads: dónde buscar, qué se puede leer y segmentos nuevos (2026-12-13)

Estado: investigación inicial, **nada construido**. Todo lo legal y los términos de uso de cada sitio están **sin verificar** (a confirmar fuente por fuente). Datos de personas: solo iniciales.

## 1. Qué se puede leer (regla práctica)
Orden de preferencia: (1) API oficial o datos abiertos; (2) página pública sin login, con `robots.txt` que lo permita y términos que no lo prohíban; (3) todo lo demás queda fuera. En EE. UU. el caso hiQ vs. LinkedIn indica que leer datos públicos no viola la CFAA, pero no resuelve los términos de uso ni la privacidad; en Argentina rige la Ley 25.326 y pesa más cuando el dato es de una persona que no actúa como empresa. Se arma una lista blanca: cada fuente pasa por revisión de `robots.txt`, términos y existencia de API antes de entrar.
LinkedIn y redes sociales: nunca entrar, leer ni contactar; solo fragmentos públicos vía Google para confirmar identidad y cargo (regla en `CLAUDE.md`, 2026-12-12).

## 2. Directorios y fuentes por país (hallazgos)
- Argentina: Next from Argentina (Cancillería, ya usado); CORLAB Córdoba (Startup Monitor y anuarios en PDF, organismo público: la más limpia); notas de premios y programas (sección 4). LAVCA (solo con > 1 M USD, edición 2021) no sirve para startups chicas. StartupBlink y Crunchbase son comerciales: no se scrapean.
- Chile, Uruguay, México: sin directorio abierto único hallado; candidatos sin verificar: Start-Up Chile, ANII, programas de aceleradoras. A investigar antes de ampliar.
- Programas con ganadores públicos (premios, aceleradoras, concursos) son la mejor fuente de señal fechada.

## 3. Segmento nuevo: "fundador solo, no técnico" (persona, no empresa)
- Hoy el modo Lead exige empresa con dominio, persona que decide y señal fechada: un fundador solo sin sitio no pasa esas puertas. No lo detecta.
- Señales posibles: pedido público de ayuda o de socio técnico, lanzamiento de producto, admisión a un programa, ronda en preparación. Contacto: la persona. Mensaje: en primera persona de Javi (no como empresa).
- Dónde publican que buscan socio técnico (sin verificar términos): Indie Hackers ("Looking to Partner Up"), hilos de cofundadores de Hacker News (tiene API pública), r/cofounder. El matching de Y Combinator exige login: fuera. La mayoría está en inglés y los argentinos son poco visibles ahí. Indie Hackers y Reddit son comunidades sociales: por la regla de redes quedan fuera como descubrimiento salvo que su API y términos lo permitan; Hacker News por API oficial podría entrar.
- Legal: dato de persona natural, no de empresa; más sensible (Ley 25.326). Revisión legal diferida por el dueño hasta antes de enviar en el motor.
- **Decisión (recomendación aceptada por el dueño): no construir.** En la tanda 2, probar a mano 3 fundadores solos como segmento aparte y medir si responden como las empresas.
- Búsquedas de Google que el dueño usó como ejemplo (fuente de ideas, solo leer resultados públicos): "founder startup argentina busco cto fondeo".

## 4. Grupo nuevo de envío: "exploratorio" (sin señal caliente)
A pedido del dueño: en algunas tandas se puede enviar también a leads sin señal ≤ 90 días. Reglas: máximo 1 de cada 3 envíos de la tanda; mismo mensaje honesto (sin inventar una novedad: se apoya en lo que la empresa hace); mismas verificaciones de email y mismos cortes por rebote o queja; se registra el grupo en `VALIDACION-TANDAS.md` para comparar su respuesta contra caliente y tibio.

## 5. Fuentes nuevas aportadas por el dueño (2026-12-13) y candidatos para la tanda 2 (sin verificar)
- Premios Tech.La (DossierNet, 04/12/2026; ceremonia 26/11/2026; 11 ganadoras): señal fechada ≤ 90 días. Candidatas por encaje con IA/integraciones: CORE Desarrollos (Mendoza, inteligencia operativa industrial), Launchkit (agente de marketing para e-commerce), cer0.ai (IA para riesgo de cheques), Empujón (educación con IA), Alloc (patrimonio personal), P4D (agentes virtuales; podría ser competencia o socio). Hashi ya levantó 4 M USD y probablemente supera el tamaño objetivo.
- LEGADO 2026 de Bayer (18/08/2026, ~117 días: señal tibia; 10 ganadoras de 10 países): argentinas Nat4BIO y Sylvarum (biotecnología y plasma para semillas; encaje con software más débil). Las demás son de otros países: fuera del alcance Argentina.
- iProUP (nota del 16/04/2026 según Google): DevFactory, fundador de 22 años de Mendoza, prepara ronda seed de 500 mil USD; cuerpo de la nota no se pudo leer. Candidato al segmento "fundador solo" o equipo mínimo; señal vieja (~8 meses): exploratorio.
- Para todas: verificar tamaño, decisor y email con Apollo (`email_status`) antes de enviar; deduplicar contra "Control de envíos" y Gmail.
