// Spanish is the source of truth: English must define exactly the same keys (checked by tsc).
export const gate = {
  "gate.title": "RepMe está en beta privada",
  "gate.lead": "Por ahora RepMe funciona solo por invitación. Tu cuenta está creada y en lista de espera: con un código de invitación la activas y puedes empezar.",
  "gate.signedAs": "Sesión iniciada como {email}",
  "gate.code": "Código de invitación",
  "gate.codeHint": "Escríbelo tal como te lo enviaron.",
  "gate.redeem": "Canjear código",
  "gate.redeeming": "Verificando…",
  "gate.empty": "Escribe tu código de invitación.",
  "gate.noCode": "¿No tienes un código? Pídele uno a quien te habló de RepMe; te avisaremos cuando abramos más lugares.",
  "gate.signOut": "Cerrar sesión",
  "errors.INVALID_INVITE": "Ese código no es válido, ya se usó o venció. Revísalo e inténtalo de nuevo.",
  "errors.TOO_MANY_ATTEMPTS": "Demasiados intentos. Espera unos minutos antes de volver a probar.",
  "errors.INVITE_EMAIL_TAKEN": "Ese email ya tiene una cuenta. Inicia sesión o restablece tu contraseña.",
  "errors.DRAFT_UNCHANGED": "La IA no logró una versión claramente distinta con los datos guardados de esta persona. Edita el texto a mano o inténtalo de nuevo.",
  "errors.NOT_ENTITLED": "Tu cuenta todavía no tiene acceso. Canjea un código de invitación para activarla.",
  "errors.RUNS_DISABLED": "Las búsquedas están pausadas temporalmente. Inténtalo más tarde."
} as const;
