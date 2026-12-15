/**
 * Seal of a verified fact. The validator (validate-claims.ts) is the only place that can confirm a quote against a page RepMe read, and it runs at
 * analysis time. A claim that comes out of it as `dato` gets a seal (HMAC over field + text + quote with a server secret); on save, a `dato`
 * without a valid seal (or identical to one already stored for that perfil) is downgraded to `dueño`, so a quote cannot be made up by calling the
 * API directly. Pure: the key is passed in.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { allClaims } from './validate-claims';
import type { Claim, Profile } from './schema';

const mac = (key: string, campo: string, c: Claim) => createHmac('sha256', `persona-seal:${key}`).update(`${campo}\u0000${c.valor}\u0000${c.cita ?? ''}`).digest('hex').slice(0, 40);

/** Marks every `dato` claim of a freshly validated profile. Input is not mutated. */
export function sellar(p: Profile, key: string): Profile {
  const out = structuredClone(p);
  for (const { campo, claim } of allClaims(out)) { const c = claim as Claim; c.sello = c.tipo === 'dato' ? mac(key, campo, c) : undefined; }
  return out;
}

export function selloValido(key: string, campo: string, c: Claim): boolean {
  if (c.tipo !== 'dato' || !c.sello) return false;
  const a = Buffer.from(mac(key, campo, c)), b = Buffer.from(String(c.sello));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `campo|valor|cita` of the `dato` claims already stored: they were verified when they were saved, so saving the same profile again keeps them. */
export const huellasDeDatos = (p: Profile): Set<string> => new Set(allClaims(p).filter(x => x.claim.tipo === 'dato').map(x => `${x.campo}|${x.claim.valor}|${x.claim.cita ?? ''}`));
