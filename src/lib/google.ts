import 'server-only';
import { randomBytes, createHash } from 'node:crypto';
import { admin } from './supabase-server';
import { ApiError } from './env.server';
import { decrypt } from './crypto.server';

export const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
/** Lectura de los hilos que RepMe envió (respuestas y rebotes). gmail.metadata no sirve: no da el cuerpo, que hace falta para redactar la respuesta. Restringido, pero la app es Internal y solo la usa el dueño. */
export const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
/** Calendar de solo lectura: detecta las reuniones que la gente agenda (por tu link de Calendly) y las confirma. Solo se buscan invitados que RepMe contactó; no se guardan títulos ni descripciones. */
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
export const SCOPES = ['openid', 'email', SEND_SCOPE, READ_SCOPE, CALENDAR_SCOPE];
export const canCalendarScope = (scopes: unknown) => String(scopes ?? '').split(/\s+/).includes(CALENDAR_SCOPE);
export const canReadScope = (scopes: unknown) => String(scopes ?? '').split(/\s+/).includes(READ_SCOPE);

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_TOKEN_KEY);
export function redirectUri(req: Request): string {
  return process.env.GOOGLE_REDIRECT_URI || `${new URL(req.url).origin}/api/google/callback`;
}
export const b64url = (b: Buffer) => b.toString('base64url');
export const newVerifier = () => b64url(randomBytes(32));
export const challengeOf = (v: string) => b64url(createHash('sha256').update(v).digest());

/** Exchange a refresh token for a short-lived access token. `invalid_grant` marks the account as needing reconnection. */
export async function accessTokenFor(userId: string): Promise<{ token: string; email: string }> {
  const db = admin();
  const { data: acc } = await db.from('repme_google_accounts').select('*').eq('user_id', userId).maybeSingle();
  if (!acc) throw new ApiError(409, 'NOT_CONNECTED', 'Gmail is not connected');
  if (acc.needs_reconnect) throw new ApiError(409, 'GOOGLE_REAUTH', 'Gmail needs to be reconnected');
  let refresh: string;
  try { refresh = decrypt(acc.refresh_token_enc as string); } catch { throw new ApiError(409, 'GOOGLE_REAUTH', 'Gmail needs to be reconnected'); }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: refresh, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  const j = res ? await res.json().catch(() => ({})) : {};
  if (!res || !res.ok || !j.access_token) {
    if (j?.error === 'invalid_grant') {
      await db.from('repme_google_accounts').update({ needs_reconnect: true, last_error: 'invalid_grant' }).eq('user_id', userId);
      throw new ApiError(409, 'GOOGLE_REAUTH', 'Gmail needs to be reconnected');
    }
    throw new ApiError(502, 'SEND_FAILED', 'Could not reach Google');
  }
  return { token: j.access_token as string, email: acc.email as string };
}

const clean = (s: string) => { if (/[\r\n]/.test(s)) throw new ApiError(422, 'INVALID_DRAFT', 'Invalid characters in a header'); return s; };
const wrap76 = (b64: string) => b64.replace(/(.{76})/g, '$1\r\n');
/** RFC 2822 message, UTF-8, base64 body; headers are rejected if they contain CR/LF. */
export function fromHeader(name: string | null | undefined, email: string): string {
  const n = (name ?? '').replace(/[\r\n"<>]/g, '').trim();
  if (!n) return email;
  return /^[\x20-\x7e]+$/.test(n) ? `"${n}" <${email}>` : `=?UTF-8?B?${Buffer.from(n, 'utf8').toString('base64')}?= <${email}>`;
}
export function buildRaw(from: string, to: string, subject: string, body: string, reply?: { inReplyTo: string; references: string }): string {
  const head = [
    `From: ${clean(from)}`, `To: ${clean(to)}`,
    `Subject: =?UTF-8?B?${Buffer.from(clean(subject), 'utf8').toString('base64')}?=`,
    ...(reply ? [`In-Reply-To: ${clean(reply.inReplyTo)}`, `References: ${clean(reply.references)}`] : []),
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64',
  ].join('\r\n');
  return b64url(Buffer.from(`${head}\r\n\r\n${wrap76(Buffer.from(body.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64'))}`, 'utf8'));
}
