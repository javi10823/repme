import type { gate as es } from '../es/gate';
export const gate: Record<keyof typeof es, string> = {
  "gate.title": "RepMe is in private beta",
  "gate.lead": "For now RepMe is invitation only. Your account is created and on the waitlist: redeem an invitation code to activate it and get started.",
  "gate.signedAs": "Signed in as {email}",
  "gate.code": "Invitation code",
  "gate.codeHint": "Type it exactly as you received it.",
  "gate.redeem": "Redeem code",
  "gate.redeeming": "Checking…",
  "gate.empty": "Enter your invitation code.",
  "gate.noCode": "Don't have a code? Ask whoever told you about RepMe; we will let you know when more spots open.",
  "gate.signOut": "Sign out",
  "errors.INVALID_INVITE": "That code is not valid, was already used, or has expired. Check it and try again.",
  "errors.TOO_MANY_ATTEMPTS": "Too many attempts. Wait a few minutes before trying again.",
  "errors.INVITE_EMAIL_TAKEN": "That email already has an account. Sign in or reset your password.",
  "errors.DRAFT_UNCHANGED": "The AI could not write a clearly different version from this person's saved facts. Edit the text by hand or try again.",
  "errors.NOT_ENTITLED": "Your account does not have access yet. Redeem an invitation code to activate it.",
  "errors.RUNS_DISABLED": "Searches are temporarily paused. Please try again later."
};
