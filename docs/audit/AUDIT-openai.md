# Auditoría de UI/UX y funcionalidad — OpenAI (gpt-5.4-mini)

> Generada a partir del código de las pantallas principales (sin ver la app en pantalla). Revisión independiente.

## Veredicto

No está listo para invitar a 5 personas todavía. El producto ya tiene una base de flujos importantes, buen manejo de foco y varias protecciones de privacidad/seguridad visibles, pero todavía hay huecos funcionales y riesgos de confianza en estados críticos.
Hay fallas que pueden romper la comprensión del usuario, dejar acciones sin feedback claro o mostrar textos/estados inconsistentes entre pantallas.
También faltan piezas del MVP que el propio plan considera bloqueantes para la ola 1, sobre todo en trazabilidad, estados y cierre del ciclo.
Con estos puntos, yo no abriría la beta cerrada a 5 personas sin antes corregir al menos los bloqueos críticos y validar los flujos de búsqueda, contacto y contactos guardados.


## Críticos

### C1 · La app puede quedar bloqueada en carga infinita si falla getMe  _(esfuerzo M)_
- **Dónde:** src/components/repme/App.tsx
- **Problema:** En el branch `if (session)`, si `me` es null y `meErr` aún es null, se renderiza `<ShellSkeleton />` sin timeout ni error visible. `refreshMe()` solo setea error si no hay `meRef.current`, pero mientras la llamada está en curso o si no devuelve nunca, el usuario no avanza.
- **Impacto:** Rompe el acceso a toda la app para usuarios autenticados, especialmente en conexiones lentas o fallas transitorias.
- **Arreglo:** Agregar estado de carga explícito para `me`, timeout/reintento visible y un mensaje de error si la carga supera un umbral.

### C2 · El flujo de login/signup puede dejar una pantalla vacía para usuarios con sesión no resuelta  _(esfuerzo M)_
- **Dónde:** src/components/repme/App.tsx
- **Problema:** Cuando `session === undefined` se muestra `ShellSkeleton`, pero no hay fallback explícito si `sb().auth.getSession()` o el listener no resuelven correctamente. Además, el contenido privado depende de múltiples cargas encadenadas (`load`, `refreshMe`) sin un estado global consolidado.
- **Impacto:** Perdida de confianza y sensación de app colgada en el arranque; bloquea el uso del producto.
- **Arreglo:** Unificar el boot flow con estados `auth-loading`, `auth-ready`, `profile-loading`, `profile-error` y fallback de recuperación.

### C3 · La búsqueda por enlaces pegados permite hasta 3 URLs pero no informa claramente qué pasó si no hay resultados  _(esfuerzo M)_
- **Dónde:** src/components/repme/Opportunities.tsx
- **Problema:** El bloque de `urlsOpen` valida formato, pero la lógica solo llama `onFind(parsed)` y no muestra aquí un estado de resultados vacío/partial con detalle propio. En el archivo se ve el comentario de explicar honestamente los casos, pero la experiencia concreta depende de estados externos no visibles en este fragmento.
- **Impacto:** El usuario puede pensar que la app falló cuando en realidad no encontró nada o la búsqueda quedó pobre, dañando confianza en el motor determinista.
- **Arreglo:** Mostrar feedback inmediato y persistente para búsquedas por URLs: cuántos enlaces fueron aceptados, si faltaron fuentes y por qué se obtuvo un estado vacío.

### C4 · No hay evidencia en UI de límites deterministas de "hasta 3 personas reales" antes de ejecutar la búsqueda  _(esfuerzo S)_
- **Dónde:** src/components/repme/Opportunities.tsx; docs/PLAN-MVP-BETA.md
- **Problema:** El plan exige puertas deterministas y máximo 3 personas reales, pero en el código visible el `find` no expone ningún límite de conteo en la UI salvo el input de 3 enlaces en el modo manual. No se ve una restricción explícita de resultados a 3 personas en la experiencia de pantalla.
- **Impacto:** Riesgo de desalineación entre promesa del producto y lo que el usuario ve; puede afectar confianza y el cumplimiento del MVP.
- **Arreglo:** Hacer visible el límite en la interfaz y reforzarlo en copy/estado: "Te mostraré como máximo 3 personas" con explicación de selección.

### C5 · La acción de enviar por Gmail no deja claro que el usuario debe revisar antes de enviar  _(esfuerzo M)_
- **Dónde:** src/components/repme/ContactPanel.tsx
- **Problema:** La UI tiene un flujo `sendGmail` con envío real y estados internos, pero el fragmento no muestra el texto de confirmación final ni una barrera explícita de revisión antes del envío. La regla del producto exige nunca enviar sin clic del usuario, pero también que el usuario revise el mensaje.
- **Impacto:** Puede generar envíos precipitados o percepción de automatización opaca, afectando confianza y seguridad operacional.
- **Arreglo:** Introducir una pantalla de revisión/confirmación explícita previa al envío y copy que indique claramente "revisá antes de enviar".

### C6 · La carga de contactos puede fallar sin recuperación visible suficiente  _(esfuerzo S)_
- **Dónde:** src/components/repme/Contacts.tsx
- **Problema:** `load()` vacía `items` al iniciar (`setItems(null)`), y si falla termina con `setItems([])` más un `loadErr`. En la práctica, durante el refresh el usuario pierde la lista temporalmente y no hay preservación del estado anterior mientras se reintenta.
- **Impacto:** Ruptura del flujo de seguimiento; el usuario puede creer que perdió datos o que no tiene contactos.
- **Arreglo:** Mantener el listado previo durante la recarga, mostrar skeleton sobre el contenido existente y reintentar sin vaciar la UI.

### C7 · La edición y aprobación del borrador puede quedar bloqueada por conflictos de versión sin salida evidente  _(esfuerzo M)_
- **Dónde:** src/components/repme/ContactPanel.tsx
- **Problema:** `ensureApproved()` depende de `expected_version`; ante `VERSION_CONFLICT` solo se marca `conflict` y se muestra error. No se ve un flujo de resolver conflicto o recargar automáticamente en este componente.
- **Impacto:** Bloquea la acción central de copiar/enviar cuando el borrador cambió en paralelo.
- **Arreglo:** Añadir CTA de recargar/recuperar borrador y refresco automático de la versión conflictiva con explicación clara.

### C8 · La eliminación de cuenta no pide una confirmación robusta suficiente para un borrado irreversible  _(esfuerzo S)_
- **Dónde:** src/components/repme/Settings.tsx
- **Problema:** `deleteAccount` se dispara cuando el email coincide exactamente, pero no se observa doble confirmación ni explicación extra de consecuencias más allá del warning y del input. Dado que borra cuenta y luego hace signOut, el riesgo de error de usuario existe.
- **Impacto:** Pérdida irreversible de datos si el usuario comete un error al escribir su email o interpreta mal el control.
- **Arreglo:** Agregar confirmación escalonada con resumen de impacto, botón final separado y feedback de éxito/error persistente.

### C9 · El onboarding puede no avanzar si el guardado parcial falla y el usuario no entiende qué quedó persistido  _(esfuerzo M)_
- **Dónde:** src/components/repme/Onboarding.tsx
- **Problema:** `persist()` devuelve true cuando nombre/bio/ciudad están vacíos, pero `next()` solo avanza si `persist` devuelve ok. La combinación de validación parcial, guardado silencioso y múltiples pasos puede dejar al usuario sin una referencia clara de qué se guardó y qué no.
- **Impacto:** Fricción severa durante el alta; usuarios nuevos pueden abandonar antes de llegar al producto principal.
- **Arreglo:** Mostrar resumen claro de persistencia por paso, auto-guardado visible y mensajes de error específicos por campo.

### C10 · La vista pública de oportunidades puede mostrar datos ficticios si el perfil real aún no cargó  _(esfuerzo M)_
- **Dónde:** src/components/repme/App.tsx
- **Problema:** Aunque existe el comentario de no mostrar perfil demo, en el contenido se usa `const prof = profile;` y se mezcla con distintos estados de carga. Si `profile` tarda, la app alterna entre skeletons y luego contenido real; no se ve una garantía completa de que no haya fugas visuales de datos demo en la capa superior fuera de este fragmento.
- **Impacto:** Riesgo de desconfianza por mezcla de demo/real en beta cerrada.
- **Arreglo:** Separar visualmente demo y real con estados totalmente excluyentes y asserts de seguridad en render.


## Medios

### M1 · La navegación principal móvil carece de evidencia de cierre de estado activo suficientemente clara  _(esfuerzo S)_
- **Dónde:** src/components/repme/App.tsx; src/components/repme/Queue.tsx
- **Problema:** Los botones usan `aria-current={screen === k}` y hay barra fija inferior, pero no se ve un texto/indicador extra del estado actual en móvil más allá del estilo. En secciones densas, esto puede ser ambiguo.
- **Impacto:** Fricción de orientación en pantallas pequeñas.
- **Arreglo:** Agregar label visible del tab activo o un indicador textual resumido en el header móvil.

### M2 · No hay manejo visible de error para `load()` cuando fallan varias llamadas a la vez  _(esfuerzo M)_
- **Dónde:** src/components/repme/App.tsx
- **Problema:** `load()` hace `Promise.all([getProfile, getDashboard, getGoogle])`, pero setea un solo `loadErr` y mezcla el estado de perfil y dashboard. Si fallan varias fuentes, el usuario ve un único mensaje genérico y no sabe qué parte falló.
- **Impacto:** Dificulta diagnóstico y recuperación, especialmente en beta cerrada.
- **Arreglo:** Separar errores por recurso (`profile`, `dashboard`, `google`) y mostrar copy accionable por bloque.

### M3 · El modo oscuro depende de ThemeSwitch pero no hay evidencia de contraste verificado en todos los componentes  _(esfuerzo M)_
- **Dónde:** src/components/repme/App.tsx; src/components/repme/Landing.tsx; src/components/repme/Settings.tsx
- **Problema:** Varios componentes usan clases de color intensivas (`bg-side`, `text-onside`, `bg-warnbg`) pero no se ve prueba de contraste ni fallback específico en dark mode. Algunas piezas de marketing usan fondos muy saturados.
- **Impacto:** Riesgo de legibilidad inconsistente en dark mode.
- **Arreglo:** Pasar una auditoría de contraste token por token y corregir combinaciones de fondo/texto de alto riesgo.

### M4 · El texto de búsqueda manual habla de "hasta 3 enlaces" pero no explica los criterios deterministas visibles al usuario  _(esfuerzo S)_
- **Dónde:** src/components/repme/Opportunities.tsx; src/i18n/es/opps.ts
- **Problema:** La ayuda dice que un enlace pegado nunca basta por sí solo, pero no lista cuáles son las puertas deterministas ni qué cuenta como persona real. La experiencia queda opaca para el usuario.
- **Impacto:** Menor confianza en el ranking y en la selección de candidatos.
- **Arreglo:** Añadir un resumen de criterios visibles: identidad, ubicación, afinidad y evidencia mínima.

### M5 · El componente de contactos no expone una acción rápida para volver a la oportunidad original desde un contacto cerrado  _(esfuerzo S)_
- **Dónde:** src/components/repme/Contacts.tsx
- **Problema:** Hay `viewMessage` que abre la fila y resetea filtros, pero no se ve una navegación directa de vuelta al contexto de Oportunidades o a la persona seleccionada aparte de expandir la fila.
- **Impacto:** Fricción para cerrar el ciclo entre búsqueda, copia y seguimiento.
- **Arreglo:** Agregar botón "Abrir en Oportunidades" o equivalente por fila.

### M6 · La confirmación de Google conecta redirigiendo sin copia de seguridad del estado actual  _(esfuerzo S)_
- **Dónde:** src/components/repme/Settings.tsx
- **Problema:** `connect()` hace `window.location.assign(r.data.authUrl)` inmediatamente luego de obtener la URL. No hay guardado explícito del contexto visible ni una pantalla intermedia que explique la salida a Google.
- **Impacto:** Puede sorprender al usuario y cortar el contexto si no esperaba salir de la app.
- **Arreglo:** Agregar pantalla/diálogo previo explicando qué permisos se darán y que será redirigido fuera del sitio.

### M7 · El onboarding mezcla importación automática de CV con edición manual sin resumir cambios detectados  _(esfuerzo M)_
- **Dónde:** src/components/repme/Onboarding.tsx
- **Problema:** `importCv()` actualiza nombre, bio, ciudad y especialidades, pero el usuario no ve un diff claro de qué cambió respecto a lo que ya había escrito. Hay solo un mensaje genérico de éxito.
- **Impacto:** Puede generar sorpresa o pérdida percibida de control sobre sus datos.
- **Arreglo:** Mostrar un resumen de campos modificados por el PDF antes de aplicar o confirmar cambios.

### M8 · El menú de acciones de persona tiene muchas decisiones críticas agrupadas en un solo menú compacto  _(esfuerzo M)_
- **Dónde:** src/components/repme/PersonPanel.tsx
- **Problema:** El menú agrupa skip, note, feedback, no contactar y borrar. Aunque funcional, el agrupado en overflow puede ocultar acciones críticas detrás de `MoreHorizontal` en móvil y desktop.
- **Impacto:** Fricción y riesgo de errores por descubrimiento débil de acciones importantes.
- **Arreglo:** Separar las acciones destructivas/irreversibles en un bloque visible con confirmación explícita.

### M9 · La explicación de "por qué esta persona" no siempre muestra una justificación completa visible  _(esfuerzo M)_
- **Dónde:** src/components/repme/PersonPanel.tsx
- **Problema:** `sentence` cae a `decisionReason(t, o)` o a campos de strategy, pero el fragmento no muestra el detalle total del razonamiento ni el desglose completo de criterios en la vista principal.
- **Impacto:** Reduce transparencia sobre el porqué de la recomendación.
- **Arreglo:** Incluir un resumen de criterios cumplidos y enlaces a evidencia o fuentes en el panel principal.

### M10 · La vista "Mis contactos" no muestra claramente el estado vacío filtrado cuando no hay coincidencias  _(esfuerzo S)_
- **Dónde:** src/components/repme/Contacts.tsx
- **Problema:** Existe la traducción `contacts.noMatch`, pero en el fragmento no se ve su uso en la vista filtrada. Si el usuario busca y no encuentra, puede no recibir un estado explícito.
- **Impacto:** Fricción de descubrimiento y percepción de bugs en filtros.
- **Arreglo:** Renderizar un empty state específico para filtro/búsqueda sin resultados.

### M11 · No se ve un indicador visible de cuota antes de intentar buscar más en oportunidades  _(esfuerzo S)_
- **Dónde:** src/components/repme/Opportunities.tsx; src/components/repme/EmptyHome.tsx
- **Problema:** Hay lógica de bloqueo por cuota y un texto en Home, pero el botón principal de búsqueda solo se deshabilita. En oportunidades, el motivo exacto de bloqueo no aparece en el fragmento junto al CTA.
- **Impacto:** El usuario puede no entender por qué no puede seguir buscando.
- **Arreglo:** Mostrar el motivo de bloqueo junto al CTA principal y un link a cuotas/ayuda.

### M12 · La recuperación de contraseña está implementada pero no se ve claramente en el flujo principal de login  _(esfuerzo S)_
- **Dónde:** src/components/repme/App.tsx; src/components/repme/Login.tsx
- **Problema:** `Login` recibe `onForgot`, pero el acceso depende de la pantalla y no se ve una ruta visible desde la landing o un mensaje explicando recuperación y regreso al flujo principal.
- **Impacto:** Fricción para usuarios que no recuerdan la clave en beta cerrada.
- **Arreglo:** Agregar acceso más visible a "Olvidé mi contraseña" en el entrypoint y copy de ayuda.


## Bajos

### B1 · La pantalla de landing usa lenguaje muy promocional para una beta cerrada  _(esfuerzo S)_
- **Dónde:** src/components/repme/Landing.tsx
- **Problema:** El copy y la animación del robot son atractivos, pero el tono de marketing podría ser demasiado exuberante para una beta con restricciones fuertes.
- **Impacto:** Menor alineación con el tono honesto y controlado que necesita una beta cerrada.
- **Arreglo:** Bajar la exuberancia del hero y añadir un mensaje más explícito sobre límites de la beta.

### B2 · Algunos textos de navegación están mezclados entre español e inglés en claves técnicas visibles  _(esfuerzo S)_
- **Dónde:** src/components/repme/App.tsx; src/components/repme/Contacts.tsx
- **Problema:** Aunque el idioma está bien resuelto en general, se ven claves internas como `mode.networking` o etiquetas técnicas en el código que pueden traducirse de forma inconsistente si faltara alguna clave.
- **Impacto:** Riesgo leve de inconsistencias de copy.
- **Arreglo:** Revisar cobertura completa de i18n para menús y labels técnicos.

### B3 · El botón de modo oscuro no muestra contexto de estado actual en el fragmento visible  _(esfuerzo S)_
- **Dónde:** src/components/repme/App.tsx
- **Problema:** Se renderiza `ThemeSwitch`, pero no se ve en este código el estado actual ni un label textual cercano; depende de su implementación interna no mostrada.
- **Impacto:** Ligera fricción para saber qué tema está activo.
- **Arreglo:** Asegurar que el switch exponga estado actual con texto accesible.

### B4 · La barra inferior móvil puede ocupar demasiada altura en pantallas chicas  _(esfuerzo S)_
- **Dónde:** src/components/repme/App.tsx
- **Problema:** La navegación fija usa `min-h-14` por botón y `pb-[env(safe-area-inset-bottom)]`, lo que es correcto pero puede consumir mucho alto útil en móviles pequeños.
- **Impacto:** Fricción visual leve en pantallas compactas.
- **Arreglo:** Reducir densidad en breakpoints muy pequeños o compactar labels.

### B5 · El componente de seguimiento usa labels correctos pero muy densos para lectura rápida  _(esfuerzo S)_
- **Dónde:** src/components/repme/EmptyHome.tsx
- **Problema:** Las tarjetas de métricas y próximas acciones están bien estructuradas, pero el texto puede sentirse denso por la cantidad de información por tarjeta.
- **Impacto:** Ligera fatiga visual.
- **Arreglo:** Separar mejor métricas, estados y CTAs con más aire vertical.

### B6 · La pantalla de ajuste de Gmail repite información de conexión en varios bloques  _(esfuerzo S)_
- **Dónde:** src/components/repme/Settings.tsx
- **Problema:** El estado de Gmail se comunica con chips, párrafos y alertas distintas; no es incorrecto, pero puede sentirse repetitivo.
- **Impacto:** Pequeña carga cognitiva extra.
- **Arreglo:** Consolidar el estado principal en un bloque resumido y dejar el resto como detalle.

### B7 · Hay varios textos de ayuda que podrían ser más breves para móvil  _(esfuerzo S)_
- **Dónde:** src/components/repme/Onboarding.tsx; src/components/repme/Settings.tsx
- **Problema:** El onboarding y ajustes contienen ayudas largas y útiles, pero en pantallas chicas ocupan mucho espacio antes de los campos.
- **Impacto:** Menor escaneabilidad en mobile.
- **Arreglo:** Colapsar ayudas largas en detalles expandibles o tooltips.

### B8 · El botón de copiar muestra un fallback manual correcto, pero el mensaje puede ser técnico  _(esfuerzo S)_
- **Dónde:** src/components/repme/Contacts.tsx
- **Problema:** `contacts.msg.copyManual` explica Ctrl+C/Cmd+C; es funcional, aunque más técnico que el resto del copy.
- **Impacto:** Pequeña fricción para usuarios no técnicos.
- **Arreglo:** Simplificar el texto y añadir una indicación visual de selección.

### B9 · La lista de personas evaluadas en "Otros" no indica cuántas están omitidas por cada motivo  _(esfuerzo S)_
- **Dónde:** src/components/repme/Queue.tsx
- **Problema:** `OthersList` muestra decisión y razón, pero no agrupa ni resume por categoría. Esto no rompe nada, pero reduce explorabilidad.
- **Impacto:** Menor capacidad de inspección rápida.
- **Arreglo:** Agregar pequeños conteos por motivo o filtros rápidos.

### B10 · La vista de landing usa animaciones llamativas que podrían distraer en dispositivos menos potentes  _(esfuerzo S)_
- **Dónde:** src/components/repme/Landing.tsx
- **Problema:** Hay física de burbujas, gradientes y animaciones continuas. Aunque hay respeto por reduced-motion, en dispositivos modestos puede verse cargado.
- **Impacto:** Ligero costo de rendimiento percibido.
- **Arreglo:** Reducir complejidad visual o desactivar algunas animaciones en low-end.

### B11 · La app muestra los nombres completos de contactos en varios puntos sin opción visible de formato alternativo  _(esfuerzo S)_
- **Dónde:** src/components/repme/Queue.tsx; src/components/repme/Contacts.tsx
- **Problema:** La UI privilegia nombre completo en listas. Es coherente con el producto, pero para espacios estrechos no hay variante corta más allá de truncado visual.
- **Impacto:** Pequeña fricción en móviles o listas densas.
- **Arreglo:** Ofrecer un subtítulo o alias opcional para listas compactas.

### B12 · Faltan microcopys que expliquen que los datos guardados se pueden exportar desde Ajustes  _(esfuerzo S)_
- **Dónde:** src/components/repme/Settings.tsx
- **Problema:** La exportación existe, pero no aparece una referencia transversal desde otras pantallas a esa capacidad.
- **Impacto:** Descubrimiento menor de una función valiosa de confianza.
- **Arreglo:** Mencionar exportación de datos en onboarding o footer de privacidad.


## Quick wins
- Mostrar un error/reintento claro cuando `me` o `profile` tardan demasiado en cargar.
- Agregar un CTA visible de "Revisar antes de enviar" en el flujo Gmail/WhatsApp.
- Hacer visible el bloqueo por cuota junto al botón principal de búsqueda.
- Incluir un estado vacío explícito cuando los filtros de contactos no devuelven resultados.
- Añadir un resumen visible de criterios deterministas de recomendación en el panel de persona.


## Qué funciona bien
- La arquitectura de estados y pantallas está bastante ordenada para un MVP en beta cerrada.
- Hay buenas prácticas de accesibilidad visibles: foco, `aria-*`, traps en modales y navegación por teclado.
- El modo invitación/privado y la lógica de gating por plan están integrados en el shell principal.
- La app evita enviar sin interacción explícita del usuario y usa acciones separadas para copiar/abrir/enviar.
- La vista de contactos y la de oportunidades cierran parcialmente el ciclo de seguimiento, algo valioso para la beta.
- El soporte de i18n es/es-AR y el tono general ya apunta a un español local consistente.
