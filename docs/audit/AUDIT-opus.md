# Auditoría independiente de RepMe: producto, UX/UI y calidad funcional

Fecha: 11/12/2026 · Commit auditado: `a7b4ba4` (main) · Método: lectura de código, textos i18n (es/en), `docs/`, `npm run typecheck` / `npm test` (12/12 archivos pasan) y consultas de solo lectura a Supabase por REST (solo conteos y agregados; no se registró ningún dato de terceros). No se usó navegador ni OpenAI.

---

## 1. Resumen ejecutivo

**Veredicto: todavía no está listo para invitar a 5 personas. Con 1 o 2 días de arreglos concretos, sí.** El motor es serio y honesto: puertas deterministas, contactos que nunca se inventan y envíos solo con clic. Los controles de costo también son sólidos. Pero hay problemas que un invitado va a notar en su primera semana:

- **El camino del invitado nunca corrió en producción:** hay 0 invitaciones, 0 filas en `repme_access` y las 55 búsquedas son del dueño.
- **Las recomendaciones que no se trabajaron desaparecen** con la búsqueda siguiente. Hoy hay 59 en ese estado.
- **"No contactar" no es realmente permanente.**
- **El CV se manda a OpenAI antes de aceptar la política de privacidad.**
- **1 de cada 4 búsquedas termina sin nadie y consume cuota.**
- **El ciclo de seguimiento no se puede cerrar bien:** no hay forma de registrar "ya hice el seguimiento" y en Mis contactos no se ve el canal.

Hay que arreglar los críticos C1 a C6 antes de mandar la primera invitación. El resto se puede iterar con la beta en marcha.

Datos de producción usados como evidencia (solo agregados):

| Dato | Valor |
|---|---|
| Búsquedas | 55, de 1 solo usuario: 54 completas y 1 fallida (`PERSIST_FAILED`) |
| Duración de la búsqueda | p50 48 s, p90 111 s, máximo 126 s; 9 de 55 superan 90 s |
| Búsquedas completas sin ninguna recomendada | 13 de 54 (24 %) |
| Personas recomendadas que siguen en `candidate` sin acción | 59 |
| Personas recomendadas en más de una búsqueda | 6 |
| Nombres con más de una `identity_key` | 9 |
| Invitaciones y accesos beta | `repme_invites` = 0, `repme_access` = 0 |
| Precios en `repme_pricing` | sin confirmar (`gpt-5.4-mini`) |
| Gasto de diciembre | 6,27 USD; 51 de 98 filas son estimadas (kind `other`) |

---

## 2. Hallazgos

### CRÍTICOS

**C1. El flujo del usuario invitado nunca se ejercitó en producción**
- **Dónde:** BD de producción (`repme_invites` vacía, `repme_access` vacía, 1 solo perfil). Caminos involucrados: `InviteGate.tsx`, `api/invite/redeem/route.ts`, `lib/access.ts:105-124` (`guardCostly`, RPC `consume_quota`/`refund_quota`), `api/profile/import-cv/route.ts:39`, `api/opportunity/route.ts:35-41` (cuota de lecturas de páginas), `Onboarding.tsx` con un perfil vacío.
- **Problema:** todo lo que distingue a un invitado del dueño solo se ejecutó en tests con dobles, nunca de punta a punta en producción. Eso incluye plan waitlist→beta, cuotas y su devolución, el corte por presupuesto, el kill-switch, la cuota de CV y de lecturas de páginas, Gmail "no habilitado" y el borrado de cuenta. El dueño salta todas esas ramas (`plan === 'owner'`).
- **Impacto:** el primer invitado es el primer tester real. Un RPC que falte (`consume_quota` devuelve error y se responde `DB_ERROR`) bloquea todas sus búsquedas.
- **Arreglo:**
  1. Crear una invitación desde Admin › Controles.
  2. Registrar una cuenta secundaria por email y otra con Google.
  3. Canjear, hacer el onboarding completo, importar un CV y hacer 1 búsqueda real.
  4. Copiar el mensaje, marcarlo enviado, exportar los datos y borrar la cuenta.
  5. Anotar el resultado en `docs/`.
- **Esfuerzo:** S

**C2. Las recomendaciones que no se trabajaron desaparecen tras la siguiente búsqueda**
- **Dónde:** `api/dashboard/route.ts:19-25` (solo la última corrida), `api/contacts/route.ts:7,15` (solo aprobadas, en pipeline o con nota), `lib/run-agent.ts:124-132` (las excluye de búsquedas nuevas), `lib/maintenance.ts:29-34` (las purga a los 90 días).
- **Problema:** una persona recomendada (`selected`, estado `candidate`) que el usuario no aprobó ni anotó deja de aparecer en la cola apenas toca "Buscar más". Tampoco está en Mis contactos y el motor no la vuelve a proponer. Hoy hay 59 así. Pasa lo mismo con los "Seguimiento" de corridas viejas: la cola de Oportunidades solo muestra los de la última corrida.
- **Impacto:** se pierde trabajo ya pagado (cada búsqueda cuesta cuota y dinero). El usuario pensaba volver a ellas y no puede, sin aviso.
- **Arreglo:** la cola debería ser "todas las `selected` con estado `candidate`/`approved`, no saltadas, de cualquier corrida" más los seguimientos vencidos de cualquier corrida. Como mínimo, agregar un balde "Por contactar" en Mis contactos.
- **Esfuerzo:** S para el arreglo mínimo; M para rehacer la cola.

**C3. "No contactar" no es permanente, y alguien ya contactado puede volver a proponerse**
- **Dónde:** `lib/run-agent.ts:121-132` (bloqueo por `identity_key` más exclusión por nombre limitada a las últimas 40 filas `selected`/`reserve`, de las que se usan 30), `lib/opportunity-score.ts:24-34` (`identityKey` = URL de la fuente) y `:95`, `api/opportunity/route.ts:205-215` (borrar elimina la fila y con ella la exclusión).
- **Problema:** la promesa "RepMe no volverá a proponer a esta persona" (`editor.dnc.confirm`, `editor.dnc.done`) depende de que la persona aparezca con la misma URL. Ya hay 9 nombres con más de una `identity_key` y 6 personas recomendadas en más de una búsqueda.
  - Cuando el historial supere unas 40 filas, alguien marcado "No contactar" o ya contactado deja de estar excluido por nombre.
  - "Quitar de mi lista" sobre un contacto ya escrito borra la fila, así que la persona puede reaparecer.
- **Impacto:** se le puede volver a escribir a un tercero que pidió no ser contactado o que ya recibió el mensaje. Daña la confianza del usuario y la de terceros, y contradice la política de privacidad (§7).
- **Arreglo:**
  - En `executeRun`, cargar `normName` de todas las filas con estado distinto de `candidate`, sin límite, y sumarlas a `ex`, que es el filtro en código.
  - Bloquear también por nombre normalizado en `decide`.
  - Que "Quitar" de alguien contactado archive la fila en lugar de borrarla.
- **Esfuerzo:** S

**C4. El CV y el perfil van a OpenAI antes de aceptar Términos y Privacidad, y el servidor no exige el consentimiento**
- **Dónde:** `Onboarding.tsx:77-92` (importar CV en el paso 3) frente a `:103-111`/`:224-227` (casilla de términos en el paso 6). `api/profile/import-cv/route.ts:39` y `api/run/route.ts:35` no verifican `terms_version`. `api/me/route.ts:14` calcula `terms_accepted`, pero ningún componente lo usa.
- **Problema:** el invitado sube su CV, que se procesa con OpenAI, tres pasos antes de aceptar la política que lo informa. Por API se puede buscar sin haber aceptado nada. Si cambia `TERMS_VERSION`, nadie vuelve a pedir el consentimiento.
- **Impacto:** riesgo legal y de confianza en el primer contacto con el producto.
- **Arreglo:** pedir la aceptación en el paso 1, o antes del botón de CV. En `guardCostly`, exigir `terms_version === TERMS_VERSION` (409 `TERMS_REQUIRED`). Si cambia la versión, volver a pedir la aceptación.
- **Esfuerzo:** S

**C5. La política de privacidad promete una retención que el sistema no cumple**
- **Dónde:** `i18n/es/legal.ts` (`legal.privacy.s5.p1`: lo no aprobado "se elimina después de 90 días"), `lib/maintenance.ts:29-38` (solo borra `repme_opportunities`), `lib/run-agent.ts:242` (guarda `research_excerpt` de hasta 8000 caracteres y `sources` en `repme_runs`), `api/opportunity/send/route.ts:48,70` (guarda el email destinatario en `repme_events.payload`).
- **Problema:** el texto de investigación sobre terceros (nombres, cargos, extractos) y el catálogo de URLs quedan para siempre en `repme_runs`, aunque la persona se purgue.
- **Impacto:** la política publicada es inexacta justo en lo más sensible, que son los datos de terceros.
- **Arreglo:** en `purgeExpired`, vaciar `strategy_snapshot.research_excerpt` y `sources` de las corridas de más de 90 días y anonimizar `payload.to`, o corregir la política para que diga la verdad.
- **Esfuerzo:** S

**C6. Una de cada cuatro búsquedas no recomienda a nadie y aun así consume cuota**
- **Dónde:** `api/run/route.ts:47` (solo se devuelve la cuota si `failed`; ni `partial` ni "0 recomendadas"), `lib/access.ts:13` (3 por día, 15 por mes). La pantalla vacía (`opps.zero.poor.body`) dice "vuelve a intentar en un rato".
- **Problema:** 13 de 54 búsquedas completas terminaron con 0 recomendadas. La interfaz invita a reintentar, y cada reintento gasta otra búsqueda del cupo mensual.
- **Impacto:** un invitado puede gastar un tercio de su mes sin una sola persona útil. Es la forma más rápida de que abandone.
- **Arreglo:** devolver la cuota cuando no hay ninguna `selected` (y en `partial`). Decirlo en la pantalla ("Esta búsqueda no te descontó cupo"). Medir esa tasa en Admin.
- **Esfuerzo:** S

**C7. Los cambios al borrador se pierden sin aviso al cambiar de persona o de pantalla**
- **Dónde:** `ContactPanel.tsx:74-106` (estado local, se reinicia con `o.id`), `:128` (`dirty`), `:356` (solo un texto "sin guardar"). `PersonPanel.tsx:66-68` (nota privada). `Opportunities.tsx:120` (anterior/siguiente), la cola y la navegación entre pantallas.
- **Problema:** el texto editado solo se guarda al copiar, enviar o marcar enviado. Si el usuario pasa a otra persona, cambia de pestaña de la app o recarga la página, la edición se pierde sin confirmación. No hay autoguardado ni `beforeunload`.
- **Impacto:** pérdida de texto escrito a mano, que es justo lo que más le cuesta al usuario.
- **Arreglo:** autoguardado con `action: 'edit'` con debounce de unos 1,5 s, o confirmación al salir con cambios. Lo mismo para la nota.
- **Esfuerzo:** S–M

**C8. El ciclo de seguimiento no se puede completar**
- **Dónde:** `Contacts.tsx:84-89` (acciones: respondió, reunión, cerrar), `:101` (`channelLabel` solo muestra el tipo de canal, sin dirección), `api/opportunity/route.ts:153-158` (`contacted` solo desde `approved`; `closed` no tiene salida), `Queue.tsx:18`.
- **Problema:**
  - Cuando un seguimiento vence, no se puede registrar "hice el seguimiento" ni posponerlo: el recordatorio queda vencido para siempre y la insignia sigue contando.
  - En Mis contactos no se ve a qué email, WhatsApp o perfil se escribió (solo "Email").
  - No hay borrador de seguimiento.
  - Un "Cerrar" o "Respondió" por error no se puede deshacer.
- **Impacto:** el valor de un CRM de networking es el seguimiento, y hoy obliga a salir de la app y adivinar el canal.
- **Arreglo:**
  - Acción "Hice el seguimiento", que reprograma `next_action_at` a +7 días, más "Posponer".
  - Mostrar el canal y el valor usados (`sent_to` o canal recomendado) con botón de copiar o abrir.
  - Permitir volver al estado anterior.
  - Opcional: plantilla corta de seguimiento sin IA.
- **Esfuerzo:** M

**C9. El alta por email puede trabarse sin salida para el invitado**
- **Dónde:** `Login.tsx:15` (cualquier error se muestra como "email o contraseña incorrectos"), `Signup.tsx:28` (supone confirmación por email), no hay "reenviar confirmación". SMTP de Supabase: no verificable.
- **Problema:** si el correo de confirmación no llega, el invitado intenta entrar y ve "contraseña incorrecta". El correo puede no llegar por spam o por el límite de envíos del SMTP por defecto de Supabase. Nada le indica que confirme ni le ofrece reenviar.
- **Impacto:** el invitado queda bloqueado antes de canjear su código, y el dueño no lo ve porque Admin no lista cuentas sin uso (M8).
- **Arreglo:** detectar `email_not_confirmed` y mostrar "Confirmá tu email" con botón de reenvío (`auth.resend`). Configurar un SMTP propio antes de invitar. Avisar a cada invitado que también pruebe "Continuar con Google".
- **Esfuerzo:** S

**C10. Si la interfaz falla, el invitado ve una pantalla en blanco y el dueño no se entera**
- **Dónde:** `src/app/` no tiene `error.tsx` ni `not-found.tsx`. No hay `ErrorBoundary` ni captura de `window.onerror`/`unhandledrejection`. Toda la app es un único componente cliente (`App.tsx`).
- **Problema:** cualquier excepción de render deja la pantalla en blanco: un campo nulo inesperado en una fila vieja, un `t()` con parámetro faltante o un dato de la IA mal formado. `repme_logs` solo registra errores del servidor.
- **Impacto:** con 5 invitados remotos, un fallo así es un abandono silencioso.
- **Arreglo:** `app/error.tsx` y un `ErrorBoundary` por pantalla con "Reintentar", más un `POST /api/event` liviano (código y ruta, sin datos personales) que escriba en `repme_logs` con `source: 'client'`.
- **Esfuerzo:** S

### MEDIOS

**M1. Gmail solo para el dueño: los invitados ven una tarjeta muerta**
- **Dónde:** `api/google/route.ts:13` (`allowed` solo para el owner), `api/opportunity/send/route.ts:19`, `Settings.tsx:61` (`settings.gmail.notAllowed`). Además, la landing dice "lo envías" (`auth.landing.step3.desc`).
- **Problema:** el invitado entra a Ajustes y encuentra "Gmail… aún no está habilitado para tu cuenta", sin explicación ni alternativa.
- **Impacto:** expectativa rota. Parece una función rota.
- **Arreglo:** ocultar la tarjeta para quien no tiene permiso, o explicar "En la beta copiás el mensaje y lo enviás desde tu correo".
- **Esfuerzo:** S

**M2. Textos públicos que ya no son verdad**
- **Dónde:** `Landing.tsx:226` (`auth.landing.footnote`: "Avatares ilustrados, no fotos reales"), que contradice `photo_url` (commit 9663e85; ya hay fotos reales enlazadas). README: "Only the owner can run searches", "CV import… Owner only", "4 tables", "Interactive preview with fictional data", "Two model calls per run", "Built for the… hackathon".
- **Problema:** se afirma algo falso sobre fotos de terceros y el README contradice el producto actual. CLAUDE.md exige un README honesto.
- **Impacto:** honestidad del producto, que es justo su propuesta de valor.
- **Arreglo:** corregir la nota al pie ("Fotos solo desde el sitio propio de cada persona; si no hay, avatar ilustrado") y actualizar el README.
- **Esfuerzo:** S

**M3. La interfaz en español usa "tú", no voseo rioplatense, y los borradores salen en "vos"**
- **Dónde:** todo `src/i18n/es/*` ("puedes" 10 veces, "quieres", "eres", "Cuéntale quién eres", "Inicia sesión"). `common.ts:27` "Omitida por vos" es la única excepción. `lib/style.ts:15-18` redacta en "vos" para Argentina.
- **Problema:** el público objetivo es es-AR. La app le habla de "tú" y le propone mensajes en "vos", y los textos legales también usan "tú".
- **Impacto:** suena traducido y es inconsistente.
- **Arreglo:** pasar el diccionario es al voseo o crear un `es-AR`. Mantener los textos legales coherentes.
- **Esfuerzo:** M

**M4. El "mejor esfuerzo" se presenta como una recomendación normal**
- **Dónde:** `lib/run-agent.ts:154-159` (un casi-acierto pasa a `selected` con `reason_code: best_effort`), `PersonPanel.tsx:97` (para `selected` se muestra `opening_angle`, no la razón), `Queue.tsx:28` (sin chip).
- **Problema:** la aclaración honesta ("Afinidad media (mejor esfuerzo)…") solo aparece dentro de "Ver fuentes y evaluación".
- **Impacto:** el usuario cree que es una recomendación de primera.
- **Arreglo:** chip "Cerca del umbral" en la cola y en la cabecera, y mostrar la razón como primera línea.
- **Esfuerzo:** S

**M5. Una persona quitada reaparece al volver a Oportunidades**
- **Dónde:** `App.tsx:132-133` (no pasa `onRemoved`), `Opportunities.tsx:58,75,157` (el estado `removed` es local y se pierde al desmontar).
- **Problema:** después de "Quitar de mi lista", si el usuario pasa a otra pantalla y vuelve, la persona aparece otra vez. Cualquier acción sobre ella da `NOT_FOUND`.
- **Impacto:** confusión y sensación de que el sistema no hace caso.
- **Arreglo:** en `App`, quitar la persona de `dash.opportunities` con `onRemoved`.
- **Esfuerzo:** S

**M6. La búsqueda es una sola petición de hasta 126 s y el texto promete 40 a 90 s**
- **Dónde:** `App.tsx:107-116`, `api/run/route.ts:12` (`maxDuration` 300), `searching.notice` ("Tarda entre 40 y 90 segundos"); datos: p90 111 s. `Opportunities.tsx:23-44` (`RunBand` es código muerto) y `:252` (el `SearchingPanel` grande empuja la cola hacia abajo).
- **Problema:** en el móvil, si el usuario cambia de app durante la espera y la petición se corta, aparece el error "No se pudo conectar…" mientras la búsqueda sigue y termina igual. La estimación de tiempo es optimista.
- **Impacto:** mensajes contradictorios durante el momento más importante del producto.
- **Arreglo:** no mostrar error de red si el dashboard dice `running`. Cambiar el texto a "hasta 2 minutos". Usar el `RunBand` compacto cuando ya hay una cola.
- **Esfuerzo:** S

**M7. Sin rutas ni historial: recargar o tocar "Atrás" saca al usuario de donde estaba**
- **Dónde:** `App.tsx:30,35` (la pantalla es estado de React). No hay URL por persona ni por pantalla.
- **Problema:** el botón "Atrás" del navegador o del gesto de Android sale de la app. Al recargar, vuelve a Oportunidades. No se puede enlazar a una persona, por ejemplo desde un recordatorio.
- **Impacto:** fricción en el móvil, que es el uso principal.
- **Arreglo:** sincronizar `screen` y la persona seleccionada con `?screen=&id=` usando `history.pushState` y `popstate`.
- **Esfuerzo:** M

**M8. Admin no muestra el embudo ni a los que esperan**
- **Dónde:** `lib/admin-usage.ts:113-127` (solo usuarios con uso de IA), `api/admin/invites/route.ts:15` (no muestra quién canjeó cada código), `lib/budget-mail.ts:13` (las alertas de presupuesto dependen del Gmail del dueño; si no está conectado, solo queda un log).
- **Problema:** el dueño no ve:
  - quién se registró y está en espera, ni quién canjeó qué código;
  - quién se quedó en el onboarding;
  - la tasa de búsquedas sin recomendación;
  - las tasas de aprobado, enviado y respondido;
  - los motivos de "No era buena recomendación" ni los "No contactar".
- **Impacto:** no puede saber si la beta funciona ni a quién ayudar.
- **Arreglo:** una pestaña "Beta" con el embudo (registrado → canjeó → onboarding → 1.ª búsqueda → 1.er enviado → respuesta) por usuario, más las métricas de calidad. Alerta por log y email que no dependa del Gmail.
- **Esfuerzo:** M

**M9. Desde la interfaz no se puede suspender a un invitado ni ponerle tope**
- **Dónde:** `AdminControls.tsx` (solo invitaciones, pausa global, presupuesto y precios). `repme_access.monthly_usd_cap` existe pero no se puede editar. Los Términos (§7) prometen poder suspender cuentas.
- **Problema:** ante un abuso, la única salida es SQL o pausar a todos.
- **Impacto:** control operativo débil.
- **Arreglo:** acciones por usuario en Admin: revocar beta, tope en USD y ver cuota.
- **Esfuerzo:** S–M

**M10. La pausa global y el tope de presupuesto no se anuncian de antemano**
- **Dónde:** `Opportunities.tsx:91` (`blockReason` solo considera cuotas), `lib/access.ts:108,112`.
- **Problema:** con la pausa activa o el presupuesto agotado, el botón "Buscar más" sigue habilitado. El usuario se entera recién después de tocar, con la animación de búsqueda ya iniciada. Además, si fallan los RPC de gasto (`access.ts:64,91,106`), el control queda abierto y deja pasar búsquedas. Esto último lo limitan las cuotas.
- **Impacto:** frustración, y un riesgo de gasto acotado.
- **Arreglo:** exponer `runs_enabled` y `budget_blocked` en `/api/me` y deshabilitar el botón con el motivo. Ante un error de RPC, bloquear para los que no son dueños.
- **Esfuerzo:** S

**M11. "Quitar de mi lista" borra para siempre incluso a quien ya fue contactado**
- **Dónde:** `Contacts.tsx:154`, `api/opportunity/route.ts:205-215` (`delete`; en cascada se van también los eventos).
- **Problema:** se pierde el historial del mensaje enviado y la exclusión (ver C3). Contactos no tiene archivo ni deshacer.
- **Impacto:** pérdida de historial y riesgo de escribirle dos veces a la misma persona.
- **Arreglo:** archivar (ocultar) en lugar de borrar a quien ya fue contactado, y dejar el borrado para la privacidad de terceros.
- **Esfuerzo:** S

**M12. Con LinkedIn queda guardado un mensaje distinto del que se envió**
- **Dónde:** `ContactPanel.tsx:78,180` (la nota de conexión es estado local), `:229-243` (al marcar enviado se guarda el `body` completo).
- **Problema:** se envía la nota de 300 caracteres, pero en Mis contactos queda el mensaje largo.
- **Impacto:** historial incorrecto para el seguimiento.
- **Arreglo:** guardar el texto efectivamente copiado o enviado en el evento `exported` o en un campo `sent_text`.
- **Esfuerzo:** S

**M13. Promesas en textos que el sistema no cumple**
- **Dónde:** `gate.ts:11` ("te avisaremos cuando abramos más lugares": no hay ningún mecanismo de aviso), `opps.feedback.thanks` ("lo tendremos en cuenta": `feedback_adjustment` siempre es 0, `run-agent.ts:262`, y no hay vista en Admin).
- **Problema:** se dice que van a pasar cosas que no van a pasar.
- **Impacto:** honestidad del producto.
- **Arreglo:** reformular ("Guardamos tu motivo para mejorar las búsquedas") o implementar el aviso.
- **Esfuerzo:** S

**M14. Perfil y misión: sin aviso de cambios sin guardar, y el CV pisa la ciudad**
- **Dónde:** `Mission.tsx:69-75` (el CV reemplaza nombre, ciudad, bio y otros campos), `:179` (un solo botón guarda ambas pestañas con etiquetas distintas). No hay aviso al salir.
- **Problema:** importar un CV puede cambiar en silencio la ciudad de búsqueda. Si el usuario sale sin guardar, pierde los cambios.
- **Impacto:** búsquedas en la ciudad equivocada y trabajo perdido.
- **Arreglo:** mostrar un diff "El CV sugiere cambiar Ciudad: X → Y" con casillas, y confirmar al salir con cambios.
- **Esfuerzo:** S–M

**M15. Hay precios sin confirmar y la mitad del gasto es estimado**
- **Dónde:** `repme_pricing` (`gpt-5.4-mini` sin confirmar), `repme_usage_log` (51 de 98 filas de diciembre son kind `other` estimadas).
- **Problema:** el presupuesto de 50 USD y el corte de la beta se calculan sobre cifras no verificadas.
- **Impacto:** el tope puede cortar antes o después de lo debido.
- **Arreglo:** confirmar los precios contra la página oficial antes de invitar, como exige el CLAUDE.md, y separar las estimaciones del uso real en los KPIs.
- **Esfuerzo:** S

### BAJOS

**B1. Firma hardcodeada en español y clases sin definir**
- **Dónde:** `Mission.tsx:148` (la vista previa siempre empieza con "Saludos,", también en inglés), `:149` (`text-forest`), `:148` (`bg-paper`). Esos tokens no existen en `globals.css`.
- **Arreglo:** usar el cierre según el idioma y los tokens del tema.
- **Esfuerzo:** S

**B2. Las pestañas de Perfil no cumplen el patrón ARIA**
- **Dónde:** `Mission.tsx:85-89` (`role="tablist"` sin `tabpanel`, sin `aria-controls` y sin flechas).
- **Arreglo:** completar el patrón o usar botones con `aria-pressed`.
- **Esfuerzo:** S

**B3. Navegación lateral poco descriptiva para lectores de pantalla**
- **Dónde:** `App.tsx:161` (el `<nav>` de escritorio no tiene `aria-label`), `:162,184` (la insignia de seguimientos se anuncia solo como un número).
- **Arreglo:** `aria-label` en el nav e insignia con texto completo, por ejemplo "3 seguimientos vencidos".
- **Esfuerzo:** S

**B4. La vista de persona a pantalla completa en el móvil no es un modal**
- **Dónde:** `Opportunities.tsx:269-271`.
- **Problema:** Escape no la cierra, y la cabecera y el menú inferior siguen siendo enfocables detrás.
- **Arreglo:** marcar el fondo con `inert` mientras está abierta y cerrar con Escape.
- **Esfuerzo:** S

**B5. La confirmación de cuenta eliminada nunca se ve**
- **Dónde:** `Settings.tsx:128-129` (después de `signOut` se desmonta la tarjeta y aparece la landing).
- **Arreglo:** mostrar el aviso en la landing, por ejemplo con `?deleted=1`.
- **Esfuerzo:** S

**B6. Accesos y enlaces poco claros**
- **Dónde:** `App.tsx:146` ("Empezar" en la landing lleva a iniciar sesión, no a crear cuenta). No hay enlaces a /privacy, /terms ni /bot en la landing, en la app ni en Ajustes; solo aparecen en el registro y el onboarding.
- **Arreglo:** mandar el CTA a crear cuenta y agregar un pie con enlaces legales en la landing y en Ajustes.
- **Esfuerzo:** S

**B7. Días en UTC y días locales mezclados**
- **Dónde:** `homeStats.ts:29-33` ("esta semana" en UTC), `Contacts.tsx:29-31` (días locales), `quota.reset` (UTC).
- **Problema:** en Argentina la cuota se reinicia a las 21:00 y los conteos de "hoy" difieren entre pantallas.
- **Arreglo:** usar el día local en todo lo visible y decir la hora local del reinicio.
- **Esfuerzo:** S

**B8. Código muerto**
- **Dónde:** `mockApi` y `DEMO_PROFILE` en `App.tsx:9-10,48`, los banners `!live` de `Mission.tsx:90` y `App.tsx:175` (inalcanzables porque sin sesión se muestra la landing) y `RunBand`.
- **Arreglo:** eliminar o volver a conectar.
- **Esfuerzo:** S

**B9. Deduplicar por nombre fusiona a homónimos**
- **Dónde:** `api/dashboard/route.ts:30-31`, `api/contacts/route.ts:21`.
- **Problema:** dos personas distintas con el mismo nombre se muestran como una sola.
- **Arreglo:** usar nombre más organización como clave.
- **Esfuerzo:** S

**B10. La foto propia desaparece en sesiones largas**
- **Dónde:** `lib/profile.ts:40` (URL firmada de 1 h).
- **Problema:** pasado ese tiempo, la foto del usuario cae a iniciales.
- **Arreglo:** renovar al recibir un `onError`, o usar una URL más larga.
- **Esfuerzo:** S

**B11. El confeti celebra antes de que se envíe nada**
- **Dónde:** `ContactPanel.tsx:196,203` (se dispara al copiar o abrir el canal).
- **Arreglo:** dispararlo al marcar enviado.
- **Esfuerzo:** S

**B12. El mismo error se muestra dos veces en Perfil**
- **Dónde:** `Mission.tsx:91,178` (arriba con `role="status"` y abajo con `role="alert"`).
- **Arreglo:** dejar uno solo.
- **Esfuerzo:** S

**B13. Onboarding sin salida y con pérdida de datos al recargar**
- **Dónde:** `Onboarding.tsx:55-56`.
- **Problema:** no hay forma de cerrar sesión ni salir. El nombre y la ciudad de los pasos 1 y 2 no se guardan hasta el paso 3, así que se pierden si se recarga.
- **Arreglo:** guardar campos parciales y agregar "Cerrar sesión".
- **Esfuerzo:** S

**B14. Mis contactos no enlaza con la ficha completa**
- **Dónde:** `Contacts.tsx:124` (el único enlace es "Fuente" hacia el perfil). No hay forma de abrir la ficha con la evidencia.
- **Arreglo:** botón "Ver ficha" que abra el panel de la persona.
- **Esfuerzo:** S

---

## 3. Top 5 quick wins (alto impacto, esfuerzo S)

1. **C1:** recorrer de punta a punta el flujo del invitado con una cuenta de prueba y una invitación real antes de mandar ninguna.
2. **C3:** bloqueo por nombre normalizado, en código y sin límite, de todo "No contactar" y todo contacto ya escrito.
3. **C6:** devolver la cuota cuando una búsqueda no recomienda a nadie (y en `partial`), y decirlo en pantalla.
4. **C4:** aceptar términos antes de importar el CV o buscar, y exigirlo en el servidor (`guardCostly`).
5. **C2, versión mínima:** que el dashboard sume las `selected` todavía en `candidate`/`approved` de corridas anteriores, o un balde "Por contactar" en Mis contactos.

Inmediatamente después, también son S y de mucho valor: C10 (pantalla de error más log de cliente), C9 (reenvío de confirmación), M2 y M13 (textos falsos) y M15 (confirmar precios).

---

## 4. Qué funciona bien

- **Motor honesto:** las puertas y el ranking los decide TypeScript, no el modelo. El catálogo de fuentes sale de las fuentes reales de la herramienta, el canal lo elige el servidor y los contactos nunca se inventan. "Cero recomendadas" es un resultado válido y se explica en tres variantes.
- **Envío seguro:** el destinatario y el cuerpo se leen de la base, nunca del cliente. Hay bloqueo por versión y clave de idempotencia, diálogo de confirmación con trampa de foco, scope `gmail.send` únicamente, PKCE más `state` de un solo uso y tokens cifrados.
- **Control de costos:** cuotas atómicas por RPC con devolución ante fallos, presupuesto mensual con margen de una búsqueda, kill-switch con variable de entorno, tope por usuario, registro de uso por llamada y un modo de desarrollo sin OpenAI imposible de activar en producción.
- **Accesibilidad de base:** objetivos de 44 px o más, `focus-visible` en todo, regiones `aria-live` para estados, respeto de `prefers-reduced-motion`, navegación J/K en la cola, menú con flechas y Escape, formularios etiquetados.
- **i18n completo:** `tsc` obliga a que el inglés tenga las mismas claves. Verifiqué que todos los códigos de `ApiError` tienen traducción en `errors.*`.
- **Higiene de privacidad:** los logs no guardan cuerpos ni nombres, hay exportación y borrado de cuenta (revoca Google y borra los avatares), CSP y cabeceras, rate limit, bucket privado con RLS, y una página /bot honesta.

---

## 5. Lo que no pude verificar sin navegador

- El render real en el móvil (iOS/Android): zonas seguras, teclado sobre la barra de acción fija del panel de contacto, scroll bloqueado detrás de la vista a pantalla completa.
- El contraste medido en modo claro y oscuro sobre los componentes reales (los tokens parecen correctos), y que no haya parpadeo de tema al recargar.
- Portapapeles, bloqueo de pop-ups y comportamiento de `mailto:` y `wa.me` en Safari, Chrome Android y escritorio.
- Lo que realmente anuncian VoiceOver y NVDA en las regiones de estado, y el orden de foco en los diálogos y en la vista a pantalla completa.
- La configuración de Supabase Auth: si la confirmación por email está activa, si hay SMTP propio, sus límites de envío, el proveedor Google y las URLs de redirección. Tampoco el estado de la app OAuth de Google ("testing").
- Si Vercel sigue ejecutando la búsqueda cuando el cliente cierra la conexión, y los tiempos reales en redes móviles.
- Si el despliegue de producción corresponde exactamente a `a7b4ba4`.
- La calidad y el tono de los borradores con perfiles reales distintos del dueño (requiere OpenAI).
- El respeto real de robots.txt en lecturas de páginas en vivo (solo vi los tests).
