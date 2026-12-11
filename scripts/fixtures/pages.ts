// Synthetic HTML pages for scripts/test-page-reader.ts and scripts/test-safe-fetch.ts.
// Fictional people and *.example domains only (the real-case pattern is reproduced, not its data).

/** Cloudflare email protection encoding (inverse of decodeCfEmail): key byte + XOR'd bytes, hex. */
export function encodeCf(email: string, key = 0x4e): string {
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return hex(key) + [...Buffer.from(email, 'utf8')].map(b => hex(b ^ key)).join('');
}

/** Personal site with the real-case pattern: Cloudflare-protected "Write to me" button + JSON-LD Person with mailto email and sameAs. */
export const PERSONAL_CF = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ana Pérez · Diseño</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Person","name":"Ana Pérez","email":"mailto:ana.perez.design@gmail.com",
"sameAs":["https://www.linkedin.com/in/ana-perez-example","https://github.com/ana-example"],"jobTitle":"Diseñadora"}</script>
<script src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js"></script></head>
<body><section id="contact"><h2>Contacto</h2><p>Escribime: <span class="__cf_email__" data-cfemail="${encodeCf('ana.perez.design@gmail.com', 0x21)}">[email&#160;protected]</span></p>
<a class="btn" href="/cdn-cgi/l/email-protection#${encodeCf('ana.perez.design@gmail.com')}">Escribime</a>
<a href="https://www.linkedin.com/in/ana-perez-example">LinkedIn</a> <a href="https://github.com/ana-example">GitHub</a></section></body></html>`;

/** Organization team page: several people, generic mailbox, org phone. */
export const ORG_TEAM = `<html><body><h1>Equipo</h1>
<div class="p"><h3>Ana Pérez</h3><a href="mailto:aperez@estudionorte.example?subject=Hola">Email</a> <a href="https://www.linkedin.com/in/ana-perez-example">in</a></div>
<div class="p"><h3>Bruno Sosa</h3><a href="mailto:bruno.sosa@estudionorte.example">Email</a> <a href="https://www.linkedin.com/in/bruno-sosa-example">in</a></div>
<p>Escribinos a hola&#64;estudionorte.example o llamá al <a href="tel:+543414440000">+54 341 444-0000</a></p>
<a href="/contacto">Contacto</a></body></html>`;

/** Everything else the extractor must handle. */
export const MIXED = `<html><head><title>x</title>
<script type="application/ld+json">{"@graph":[{"@type":"Organization","contactPoint":{"@type":"ContactPoint","email":"contacto@anaperez.example","telephone":"+54 9 341 555 0199"}}]}</script>
<script>var tracking = "ana.hidden@anaperez.example"; Sentry.init({dsn:"https://abc@o1.ingest.sentry.io/1"});</script>
<style>.a{background:url(logo@2x.png)}</style></head><body>
<!-- old: ana.old@anaperez.example -->
<p>Mail: ana&#x40;anaperez.example · otro: ana%40anaperez.example</p>
<p>Plantilla: tu@email.com, your.name@example.com, info@example.com, ana@sentry.wixpress.com, logo@2x.png</p>
<a href="https://wa.me/5493415550188">WhatsApp</a>
<a href="https://api.whatsapp.com/send?phone=5493415550177&text=hola">WA2</a>
<a href="tel:341 555-0100">Tel local</a>
<a href="https://calendly.com/ana-perez-example/30min">Agendá</a>
<a href="https://x.com/anaperez_ex">X</a> <a href="https://www.instagram.com/ana.perez.example/">IG</a>
<a href="https://www.linkedin.com/company/estudio-norte">Company</a>
<a href="javascript:void(0)">js</a> <img src="mail@foto.example.png" alt="ana@imagen">
<p>Ofuscado: ana [at] anaperez [dot] example</p>
<p>Cloudflare placeholder: [email&#160;protected]</p>
</body></html>`;

export const CONTACT_FORM = `<html><body><h1>Contacto</h1><form action="/send" method="post"><input type="text" name="nombre"><input type="email" name="email"><textarea name="msg"></textarea></form></body></html>`;
export const NO_CONTACT = `<html><body><h1>Ana Pérez</h1><p>Diseño de servicios.</p><a href="/es/contacto">Contacto</a><a href="/blog">Blog</a></body></html>`;
export const BROKEN = `<html><body><a href="mailto:ana@anaperez.example>roto <div data-cfemail="zz"><a href=><script type="application/ld+json">{bad json</script><a href="https://github.com/ana-example"`;
