import 'server-only';
import { accessTokenFor, buildRaw } from './google';
import { env } from './env.server';
import { log } from './log';

/**
 * Budget alert by email: the owner's own Gmail connection sends a message to the owner's own address.
 * Never throws (an alert must not break a search); a failure (e.g. Gmail needs reconnecting) is logged as a warn row
 * so it is visible in Admin → Logs. The email contains only totals, no personal data of third parties.
 */
export async function sendBudgetAlertEmail(a: { threshold: number; percent: number; spendUsd: number; budgetUsd: number }): Promise<void> {
  try {
    const { token, email } = await accessTokenFor(env.ownerId);
    const blocked = a.threshold >= 100;
    const subject = `RepMe: ${a.threshold} % del presupuesto mensual${blocked ? ' (búsquedas pausadas para la beta)' : ''}`;
    const body = [
      `El gasto de OpenAI de este mes llegó a ${a.spendUsd.toFixed(2)} USD de ${a.budgetUsd.toFixed(2)} USD (${Math.round(a.percent)} %).`,
      '',
      blocked
        ? 'Las búsquedas de los usuarios de la beta quedan pausadas hasta que subas el tope o empiece el mes. Las tuyas siguen funcionando.'
        : 'Cuando llegue al 100 % se pausan las búsquedas de los usuarios de la beta. Podés subir el tope en Admin, Controles.',
      '',
      'Detalle por día y por usuario: Admin, Uso y costos.',
    ].join('\n');
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ raw: buildRaw(email, email, subject, body) }), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`gmail ${r.status}`);
  } catch (e) {
    log('warn', 'admin', 'BUDGET_ALERT_EMAIL_FAILED', 'Budget alert email could not be sent', { threshold: a.threshold, reason: e instanceof Error ? e.message.slice(0, 80) : 'unknown' });
  }
}
