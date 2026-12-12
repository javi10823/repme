/** Registry of the product modes. One entry per mode; callers ask for the spec of the mode instead of importing the functions directly, so a new mode (Lead generation, docs/PLAN-LEADS.md) plugs in
 *  without touching Networking. Kept deliberately thin: references to functions plus declarative metadata, nothing else. */
import type { ObjectiveMode } from '@/types/ui';
import type { decide, rank } from '../opportunity-score';
import type { evalPromptFor, messageStylePrompt, researchPrompt, researchPromptWide } from '../prompts';
import { networking } from './networking';

export type ModeSpec = {
  id: ObjectiveMode;
  prompts: { research: typeof researchPrompt; researchWide: typeof researchPromptWide; evaluate: typeof evalPromptFor; messageStyle: typeof messageStylePrompt };
  scoring: { decide: typeof decide; rank: typeof rank };
  /** Whether a contact channel kind may be used in this mode. */
  allowsChannel: (kind: string) => boolean;
};

/** Modes that exist today. `business` (Lead generation) is registered when its engine is built (stage E4); asking for it before then fails loudly instead of silently running Networking. */
const REGISTRY: Partial<Record<ObjectiveMode, ModeSpec>> = { networking };

export function modeSpec(id: ObjectiveMode | null | undefined): ModeSpec {
  const m = REGISTRY[id ?? 'networking'];
  if (!m) throw new Error(`MODE_NOT_AVAILABLE: ${id}`);
  return m;
}
