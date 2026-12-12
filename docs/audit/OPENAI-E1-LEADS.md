# Opinión de OpenAI sobre la etapa E1 del plan de Lead generation (2026-12-12)

Solicitada por el dueño. Se envió solo el texto del plan (sin datos de personas ni secretos). Es una opinión externa, no una verificación.

Buen plan, pero E1 tiene 5 riesgos claros:

**1) 3 mayores riesgos**
1. **“Sin cambio de comportamiento” es fácil de violar por serialización**: hashes de prompts pueden cambiar por orden de claves, whitespace, defaults implícitos o timestamps, aunque la lógica sea igual.
2. **La interfaz ModeSpec puede filtrar demasiadas responsabilidades**: si “networking” solo “envuelve” pero termina reimplementando pesos/puertas/canales, se mete drift entre wrapper y código viejo.
3. **La migración puede introducir efectos colaterales**: defaults, índices o backfills pueden alterar queries/ranking si el código asume `null` vs `{}` o si `mode` queda ausente en lecturas existentes.

**2) Qué cambiaría o agregaría**
- Separaría la prueba en dos capas:  
  a) **golden de prompts normalizados**;  
  b) **golden de decisiones/ranking** con fixtures congelados.
- Agregaría un **normalizador canónico** de prompts antes de hashear: JSON stable stringify, sin campos volátiles, arrays ordenados si el orden no importa.
- Haría que `ModeSpec` sea un **adapter fino**, no una nueva lógica: solo referencias a funciones existentes + metadata declarativa.
- Agregaría un **test de equivalencia** que compare `run-agent.ts` viejo vs nuevo en la misma fixture.

**3) Cómo diseñar la prueba de referencia**
- Preferiría **snapshots legibles + hash**.  
  - Snapshot legible para revisar por qué cambió.  
  - Hash para detectar cambios no deseados rápido.
- Guardaría: input fixture, prompt normalizado, hash, y salida esperada de `decide()/rank()`.
- Para cambios intencionales: usar **“update golden” explícito** por fixture o por suite, y exigir PR con motivo. No auto-actualización silenciosa.
- Evitar snapshots de texto crudo si el orden o formatting puede variar; mejor un objeto canónico serializado.

**4) Forma mínima recomendable de ModeSpec**
```ts
type ModeSpec = {
  key: 'networking' | 'leadgen';
  prompts: {
    research: (ctx) => Prompt[];
    evaluate: (ctx) => Prompt[];
    style: (ctx) => Prompt[];
  };
  scoring: {
    weights: WeightSet;
    gates: GateSet;
    rank: (items, ctx) => Ranked[];
    decide: (item, ctx) => Decision;
  };
  allowedChannels: Channel[];
};
```
Mínimo: **key, prompts, scoring, allowedChannels**. Nada más.

**5) Trampas de la migración**
- `default '{}'` en `jsonb` puede ocultar ausencia de datos; distinguí “vacío” de “no migrado”.
- Índices “mínimos” deben alinearse con queries reales o agregan costo sin beneficio.
- Si `mode` en `repme_usage` tiene default `networking`, revisá reportes/analytics que dependan de `NULL`.
- No mezclen refactor con normalización de datos históricos en la misma PR.
