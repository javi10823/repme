/** Networking: the mode in production today. A thin adapter over the existing functions, no logic of its own (docs/PLAN-LEADS.md stage E1; reference test scripts/test-mode-networking-golden.ts). */
import { evalPromptFor, messageStylePrompt, researchPrompt, researchPromptWide } from '../prompts';
import { decide, rank } from '../opportunity-score';
import type { ModeSpec } from './index';

export const networking: ModeSpec = {
  id: 'networking',
  prompts: { research: researchPrompt, researchWide: researchPromptWide, evaluate: evalPromptFor, messageStyle: messageStylePrompt },
  scoring: { decide, rank },
  /** No channel is excluded in Networking (email, WhatsApp, forms, site, profiles). */
  allowsChannel: () => true,
};
