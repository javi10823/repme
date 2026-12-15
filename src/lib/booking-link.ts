/** Opción "link de agenda solo en reuniones por videollamada" (Ajustes). PURO: sin red ni base. docs/PLAN-SEGUIMIENTOS.md.
 *  Quita de un texto ya guardado las líneas que RepMe misma agrega con el link de agenda; nunca toca lo que escribió el dueño. */

const LINE = /^(?:Si te queda cómodo, podés elegir un horario acá|If it suits you, pick a time here|Y si te viene mejor por videollamada, acá podés elegir un horario online|Or if a video call suits you better, you can pick an online time here):\s*(https:\/\/\S+)\s*$/;

/** Saca los párrafos-línea de agenda (los 4 textos fijos de RepMe) cuyo link es uno de `urls`. `leftover` = el link de agenda sigue dentro de un texto que no es una línea de RepMe (lo escribió el dueño): se avisa pero no se toca. */
export function stripBookingLines(body: string, urls: (string | null | undefined)[]): { body: string; removed: number; leftover: boolean } {
  const mine = urls.map(u => String(u ?? '').trim()).filter(Boolean);
  if (!mine.length || !body) return { body, removed: 0, leftover: false };
  const paras = body.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  let removed = 0;
  const kept = paras.filter(p => { const m = p.trim().match(LINE); if (m && mine.includes(m[1])) { removed++; return false; } return true; });
  const out = removed ? kept.join('\n\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim() : body;
  return { body: out, removed, leftover: mine.some(u => out.includes(u)) };
}

/** ¿El texto (sin la firma) todavía lleva alguno de estos links de agenda? Para el control de seguridad antes de enviar o copiar. */
export function hasBookingLink(body: string, urls: (string | null | undefined)[], signature?: string | null): boolean {
  let t = String(body ?? ''); const sig = String(signature ?? '').trim();
  if (sig && t.trimEnd().endsWith(sig)) t = t.trimEnd().slice(0, -sig.length);
  return urls.some(u => { const x = String(u ?? '').trim(); return !!x && t.includes(x); });
}
