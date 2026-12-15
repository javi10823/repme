/** Weight (out of 100) of each scoring dimension. Lives apart from opportunity-score.ts (server-only imports) so client code such as the printable sheet can read it. */
export const WEIGHTS = { goal: 30, mutual: 25, evidence: 20, timing: 15, feasibility: 10 } as const;
