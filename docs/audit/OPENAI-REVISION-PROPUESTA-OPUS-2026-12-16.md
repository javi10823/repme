# Revisión de OpenAI a la propuesta de Opus (2026-12-16)

Voy punto por punto:

1) **Apruebo con ajuste.** La regla del “resto del nombre” ataca bien el caso del gmail contaminado en páginas de terceros. **Riesgo que no vio:** el corte de “≥3 letras” es rígido y puede tirar alias/apodos legítimos o nombres compuestos. Lo usaría **solo fuera del sitio propio** y con logging de casos límite.

2) **Apruebo.** Es correcto que **solo el email de confianza alta** cuente como directo y que un mismo email/teléfono no “suba” a dos personas. **Riesgo:** un mail compartido de equipo/recepción puede ser legítimo; no lo haría blacklist permanente sin más evidencia. Mejor bloqueo duro en la corrida + revisión para persistencia.

3) **Ajusto, no apruebo tal cual.** Si de verdad `rank` nunca selecciona círculo 3, cortar su enriquecimiento ahorra costo. Pero el riesgo es real: perder cobertura en Rosario/provincia cuando faltan candidatos buenos. Haría el corte **condicional** (solo cuando ya hay 2 candidatos fuertes / no hay escasez). **Cifra no bien cerrada:** el ahorro “≈0,03” no está sustentado con frecuencia de uso de anillo 3.

4) **Apruebo.** Guardar las evaluadas/recortadas evita recomprar repetidos y es de bajo riesgo. Solo cuidaría que la exclusión use **fingerprint normalizado** (persona + contacto + fuente), no solo el row id.

5) **Ajusto.** Hay un error de razonamiento/cifra: **75,75,75,50,75 no “suma 71”**; falta fórmula o el ejemplo está mal. Además **14 de 21 es n chico** para concluir comportamiento estable. La idea de usar esa combinación como **desempate en contra** sí me parece razonable, no como regla principal.

6) **Apruebo con ajuste.** Usar rebotes / “mal dato” para una blacklist global es bueno. **Riesgo:** rebote temporal, buzón compartido o error de SMTP no deberían bloquear para siempre. Mejor **soft blacklist** por canal/fuente. Y ojo: con **0 respuestas** todavía no hay aprendizaje positivo.

7) **Apruebo.** Buena UX y baja el riesgo de enviar mails dudosos. **Riesgo:** más fricción, así que la casilla debería aparecer solo en **emails de confianza media fuera del sitio propio**, con la evidencia visible al lado.

8) **Apruebo con ajuste.** Determinizar la recencia es mejor que dejarla al modelo. **Riesgo:** los cortes 6/24 meses son arbitrarios y “sin fecha = 40” puede castigar perfiles evergreen. Yo separaría **“sin fecha”** de **“fecha vieja”**.

**Errores de razonamiento / cifras:**
- El **set dorado de 43 personas** sirve para regresión, pero es chico para afirmar mejoras de ranking con confianza.
- La frase **“75,75,75,50,75 suma 71”** está mal o incompleta.
- El ahorro estimado de la propuesta 3 no está justificado con datos de uso del anillo 3.

**3 mejoras nuevas y quirúrgicas:**
1) **Cache de fingerprint por URL + contacto normalizado** para no re-enriquecer páginas/candidatos ya vistos en otra corrida. Baja costo y repetidos.
2) **Separar “sin fecha” de “fecha vieja”** en el score: desconocido no debería equivaler a stale.
3) **UI: mostrar el snippet citado exacto junto al motivo de downgrade** en la tarjeta. Reduce fricción y errores de revisión.

**Top 3 final y orden:**
1. **4. Guardar todas las evaluadas**
2. **2. Confianza alta como directo + unicidad**
3. **1. Regla del resto del nombre**
