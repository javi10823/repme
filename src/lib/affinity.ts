/** Affinity rings, derived from the evaluator's topical-fit score (the `goal` dimension), never from which search pass found the person. */
export type Ring = 1 | 2 | 3;
export const RING_MIN: Record<Ring, number> = { 1: 80, 2: 60, 3: 40 };
export const RING_LABEL: Record<Ring, string> = { 1: 'Close match', 2: 'Adjacent', 3: 'Community connector' };
export const ringOf = (goal: number | null | undefined): Ring | null => {
  const g = goal ?? 0;
  return g >= RING_MIN[1] ? 1 : g >= RING_MIN[2] ? 2 : g >= RING_MIN[3] ? 3 : null;
};
