/** Result of an analysis in plain language: one sentence up front, the technical detail folded away (no internal ids anywhere). */
import { fraseAnalisis } from '@/lib/persona/clientes';
import { Analysis, etiquetaDe, Footprint, Huella } from './shared';

/** «empresa.com.ar/nosotros» for a URL; null when it does not look like an http(s) address. The href is the same address with its scheme. */
function enlace(url: string | null): { href: string; texto: string } | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return { href: u.href, texto: u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')) };
  } catch { return null; }
}

export function ResultadoAnalisis({ an, h }: { an: Analysis; h: Huella }) {
  const { frase, nota } = fraseAnalisis({ fuentes: an.fuentes, webApagada: an.web === null, sitioError: an.sitio_error }, h);
  const fuentes = an.fuentes.map(f => enlace(f.url)).filter((x): x is { href: string; texto: string } => !!x);
  const redes = an.sitio_descartadas.length + an.report.fuentes_descartadas.length;
  const sinBase = an.report.descartados;
  const hayDetalle = fuentes.length > 0 || redes > 0 || sinBase.length > 0 || an.tecnologia.length > 0;
  return <div className="mt-4 rounded-xl border border-line p-3 text-[13px]">
    <Footprint h={h} />
    <p className="mt-2 text-[14px]">{frase}</p>
    {nota && <p className="mt-1 text-ink2">{nota}</p>}
    {hayDetalle && <details className="mt-2"><summary className="cursor-pointer font-semibold">Ver detalle</summary>
      <div className="mt-2 space-y-2">
        {fuentes.length > 0 && <div><p className="font-semibold">Páginas que leí</p><ul className="list-disc pl-5">{fuentes.map(f => <li key={f.href}><a href={f.href} target="_blank" rel="noopener noreferrer" className="text-primary underline">{f.texto}</a></li>)}</ul></div>}
        {redes > 0 && <div><p className="font-semibold">No usé redes sociales ni agregadores</p><ul className="list-disc pl-5 text-ink2">
          {an.sitio_descartadas.map((d, i) => <li key={`s${i}`}>{enlace(d.url)?.texto ?? d.url} ({d.motivo})</li>)}
          {an.report.fuentes_descartadas.length > 0 && <li>{an.report.fuentes_descartadas.length === 1 ? '1 página más' : `${an.report.fuentes_descartadas.length} páginas más`}: {[...new Set(an.report.fuentes_descartadas.map(d => d.motivo))].join(' · ')}</li>}</ul></div>}
        {sinBase.length > 0 && <div><p className="font-semibold">{sinBase.length === 1 ? '1 afirmación descartada por no tener base' : `${sinBase.length} afirmaciones descartadas por no tener base`}</p><ul className="list-disc pl-5 text-ink2">{sinBase.map((d, i) => <li key={i}>{etiquetaDe(d.campo)}: {d.valor} ({d.motivo})</li>)}</ul></div>}
        {an.tecnologia.length > 0 && <div><p className="font-semibold">Tecnología que se ve en el sitio</p><p className="text-ink2">{an.tecnologia.join(', ')}</p></div>}
      </div></details>}
  </div>;
}
