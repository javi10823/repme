// Run: npx tsx scripts/build-email-templates.ts
// Generates supabase/email-templates/*.html (Supabase Auth templates, Go-template variables) from one shared layout,
// so the five emails stay visually identical. Edit the copy here, regenerate, then paste into the Supabase panel.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

type T = { file: string; subject: string; preheader: string; title: string; body: string[]; button: string; note: string; en: string };

// Brand tokens from src/app/globals.css (light) and the dark overrides.
const C = { bg: '#F7F7F2', card: '#FFFFFF', ink: '#17211C', ink2: '#526058', line: '#E2E6E1', primary: '#135A42', onPrimary: '#FFFFFF', side: '#11382A', mint: '#B8EFD0' };

export const TEMPLATES: T[] = [
  { file: 'invite.html', subject: 'Te invitaron a RepMe: crea tu contraseña', preheader: 'Crea tu contraseña y empieza a conocer a las personas que importan para tu trabajo.',
    title: 'Te damos la bienvenida a RepMe',
    body: ['Alguien te invitó a la beta privada de RepMe, tu representante personal con IA: investiga personas reales, te muestra por qué encajan y redacta el primer mensaje. Tú revisas y decides qué enviar.', 'Para activar tu cuenta con <strong>{{ .Email }}</strong>, elige tu contraseña:'],
    button: 'Crear mi contraseña', note: 'Si no esperabas esta invitación, ignora este correo: no se creará nada.',
    en: 'You were invited to RepMe, a private beta. Use the button above to choose your password. If you did not expect this, ignore this email.' },
  { file: 'recovery.html', subject: 'Restablece tu contraseña de RepMe', preheader: 'Elige una contraseña nueva para tu cuenta de RepMe.',
    title: 'Restablece tu contraseña',
    body: ['Recibimos una solicitud para cambiar la contraseña de la cuenta <strong>{{ .Email }}</strong>. Pulsa el botón para elegir una nueva:'],
    button: 'Elegir nueva contraseña', note: 'Si no lo pediste, ignora este correo: tu contraseña actual sigue funcionando.',
    en: 'We received a request to reset your RepMe password. Use the button above to choose a new one. If you did not ask for it, ignore this email.' },
  { file: 'confirmation.html', subject: 'Confirma tu email para entrar a RepMe', preheader: 'Un clic para confirmar tu email y entrar a RepMe.',
    title: 'Confirma tu email',
    body: ['Gracias por unirte a RepMe. Confirma que <strong>{{ .Email }}</strong> es tuyo para terminar de activar tu cuenta:'],
    button: 'Confirmar mi email', note: 'Si no creaste una cuenta en RepMe, ignora este correo.',
    en: 'Thanks for joining RepMe. Use the button above to confirm your email. If you did not create an account, ignore this email.' },
  { file: 'email-change.html', subject: 'Confirma tu nuevo email en RepMe', preheader: 'Confirma el cambio de email de tu cuenta de RepMe.',
    title: 'Confirma tu nuevo email',
    body: ['Pediste cambiar el email de tu cuenta de RepMe de <strong>{{ .Email }}</strong> a <strong>{{ .NewEmail }}</strong>. Confirma el cambio aquí:'],
    button: 'Confirmar el cambio', note: 'Si no lo pediste, ignora este correo y tu email seguirá igual. Por seguridad, conviene que cambies tu contraseña.',
    en: 'You asked to change your RepMe email. Use the button above to confirm. If you did not, ignore this email.' },
  { file: 'magic-link.html', subject: 'Tu enlace para entrar a RepMe', preheader: 'Entra a RepMe con un solo clic, sin contraseña.',
    title: 'Entra a RepMe con un clic',
    body: ['Usa este botón para iniciar sesión en RepMe con <strong>{{ .Email }}</strong>, sin escribir tu contraseña:'],
    button: 'Entrar a RepMe', note: 'Si no lo pediste, ignora este correo: nadie puede entrar sin este enlace. Funciona una sola vez y caduca pronto.',
    en: 'Use the button above to sign in to RepMe. If you did not ask for it, ignore this email.' },
];

const F = `-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;

export function render(t: T): string {
  const paras = t.body.map(p => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${C.ink};" class="ink">${p}</p>`).join('\n              ');
  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${t.subject}</title>
<style>
  @media (prefers-color-scheme: dark) {
    .bg { background-color:#0E1013 !important; }
    .card { background-color:#16181C !important; border-color:#2A2E34 !important; }
    .ink { color:#ECEEF0 !important; }
    .ink2 { color:#9BA1A9 !important; }
    .btn { background-color:#6FD3A6 !important; }
    .btn a { color:#06241A !important; }
    .line { border-color:#2A2E34 !important; }
  }
  @media only screen and (max-width:620px) { .wrap { width:100% !important; } .pad { padding:24px 20px !important; } }
</style>
</head>
<body class="bg" style="margin:0;padding:0;background-color:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.bg};">${t.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background-color:${C.bg};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="wrap" style="width:600px;max-width:100%;">
      <tr><td style="padding:0 0 20px 4px;font-family:${F};">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="36" height="36" align="center" valign="middle" style="width:36px;height:36px;background-color:${C.side};border-radius:9px;color:${C.mint};font-family:${F};font-size:18px;font-weight:700;line-height:36px;">R</td>
          <td style="padding-left:10px;font-family:${F};font-size:20px;font-weight:700;color:${C.primary};" class="ink">RepMe</td>
        </tr></table>
      </td></tr>
      <tr><td class="card pad" style="background-color:${C.card};border:1px solid ${C.line};border-radius:16px;padding:32px 36px;font-family:${F};">
              <h1 style="margin:0 0 16px;font-size:24px;line-height:30px;font-weight:700;color:${C.ink};" class="ink">${t.title}</h1>
              ${paras}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
                <td class="btn" align="center" bgcolor="${C.primary}" style="background-color:${C.primary};border-radius:10px;">
                  <a href="{{ .ConfirmationURL }}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${F};font-size:16px;font-weight:700;color:${C.onPrimary};text-decoration:none;border-radius:10px;">${t.button}</a>
                </td>
              </tr></table>
              <p style="margin:0 0 8px;font-size:13px;line-height:20px;color:${C.ink2};" class="ink2">¿El botón no funciona? Copia y pega este enlace en tu navegador:<br><a href="{{ .ConfirmationURL }}" style="color:${C.primary};word-break:break-all;">{{ .ConfirmationURL }}</a></p>
              <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid ${C.line};font-size:14px;line-height:21px;color:${C.ink2};" class="ink2 line">${t.note}</p>
              <p style="margin:12px 0 0;font-size:12px;line-height:18px;color:${C.ink2};" class="ink2" lang="en">${t.en}</p>
      </td></tr>
      <tr><td style="padding:16px 4px 0;font-family:${F};font-size:12px;line-height:18px;color:${C.ink2};" class="ink2">RepMe · Tu representante personal con IA. Nunca envía nada sin tu confirmación.</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>
`;
}

if (require.main === module) {
  const dir = resolve(__dirname, '..', 'supabase', 'email-templates');
  mkdirSync(dir, { recursive: true });
  for (const t of TEMPLATES) writeFileSync(join(dir, t.file), render(t));
  console.log(`wrote ${TEMPLATES.length} templates to ${dir}`);
}
