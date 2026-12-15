'use client';
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import type { OpportunityView } from '@/types/ui';
import { radarPoint, radarPolygon, sheetDocTitle, sheetModel, MAX_SHEET_EVIDENCE, type ConnectReason, type SheetModel, type SourceType } from '@/lib/profile-sheet';
import { Avatar } from './ui';

/**
 * Printable two-page A4 sheet of one opportunity ("Descargar ficha (PDF)"). Rendered in a portal on document.body,
 * hidden on screen; while body has `rm-printing` it is the only thing printed (src/app/globals.css). Fixed colors, so the
 * sheet is white in the dark theme too. No contact data: no email, phone, WhatsApp, channel, source URL, message or subject.
 */

const P: Record<string, string> = {
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16 10"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  puzzle: '<path d="M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
  school: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.4"/><path d="M5.5 16c.8-1.8 2-2.6 3.5-2.6s2.7.8 3.5 2.6M15 10h3M15 13h3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  news: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
  hand: '<path d="M8 13l3 3 6-6M3 12l4-4 4 2 3-2 7 5-6 6-4-2-4 1z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-4.5"/>',
  code: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>',
};
const PRI = '#135A42', MINT = '#B8EFD0';
function Ico({ n, c = PRI, cls = 'rs-ic' }: { n: keyof typeof P; c?: string; cls?: string }) {
  return <svg className={cls} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden dangerouslySetInnerHTML={{ __html: P[n] }} />;
}
const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="16" fill={PRI} /><circle cx="16" cy="16" r="9" fill="none" stroke={MINT} strokeWidth={2.4} /><circle cx="16" cy="16" r="3.4" fill={MINT} /></svg>
);
const OkIcon = () => <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="11" fill={PRI} /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></svg>;
const NoIcon = () => <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="11" fill="#B42318" /><path d="M8 8l8 8M16 8l-8 8" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" /></svg>;

const DIM_ICON = { goal: 'target', mutual: 'hand', evidence: 'shield', timing: 'clock', feasibility: 'bolt' } as const;
const KIND_ICON = { identity: 'id', location: 'pin', professional_hook: 'doc', business_signal: 'chart' } as const;
const SRC_ICON: Record<SourceType, keyof typeof P> = { own_site: 'globe', news: 'news', institution: 'school', event: 'mic', code: 'code', profile: 'id', media: 'mic', web: 'globe' };
const SHEET_GATES = new Set(['identity', 'local', 'professional_hook', 'source_ids', 'mutual', 'eligible', 'no_contact_list', 'not_duplicate', 'complement', 'threshold_goal', 'threshold_base', 'threshold_evidence', 'threshold_mutual', 'direct_channel']);

/**
 * Prints the sheet: marks body so only the sheet prints, sets document.title (the browser suggests it as the PDF name)
 * and restores both on afterprint.
 */
export function printSheet(name: string, opts: { prefix?: string; onDone?: () => void } = {}) {
  const body = document.body; const prev = document.title;
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    body.classList.remove('rm-printing'); document.title = prev;
    window.removeEventListener('afterprint', finish); opts.onDone?.();
  };
  body.classList.add('rm-printing');
  document.title = sheetDocTitle(opts.prefix ?? 'Ficha', name);
  window.addEventListener('afterprint', finish);
  try { window.print(); } catch { finish(); }
}

/** Waits (up to `ms`) for the sheet's images and fonts, so the photo is in the PDF. */
async function settle(root: HTMLElement, ms = 2500) {
  const imgs = [...root.querySelectorAll('img')].filter(i => !i.complete);
  const loaded = Promise.all(imgs.map(i => new Promise<void>(r => { i.addEventListener('load', () => r(), { once: true }); i.addEventListener('error', () => r(), { once: true }); })));
  const fonts = typeof document !== 'undefined' && document.fonts ? document.fonts.ready.then(() => undefined) : Promise.resolve();
  await Promise.race([Promise.all([loaded, fonts]), new Promise(r => setTimeout(r, ms))]);
  await new Promise(r => requestAnimationFrame(() => r(null)));
}

/** Mounted only while printing: renders, waits for the photo, prints, then calls onDone (after afterprint). */
export function ProfileSheet({ o, nSources, onDone }: { o: OpportunityView; nSources: number; onDone: () => void }) {
  const { t, locale } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const m = useMemo(() => sheetModel(o, nSources), [o, nSources]);
  const doneRef = useRef(onDone); doneRef.current = onDone;

  useEffect(() => {
    if (started.current || !root.current) return;
    started.current = true;
    let alive = true;
    settle(root.current).then(() => { if (alive) printSheet(m.name || o.full_name, { prefix: t('sheet.docPrefix'), onDone: () => doneRef.current() }); });
    return () => { alive = false; document.body.classList.remove('rm-printing'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div ref={root} className="rm-sheet-root" lang={locale} aria-label={t('sheet.aria', { name: m.name })}>
      <SheetPages m={m} o={o} />
    </div>,
    document.body,
  );
}

export function SheetPages({ m, o }: { m: SheetModel; o: OpportunityView }) {
  const { t, locale } = useI18n();
  const loc = locale === 'es' ? 'es-AR' : 'en-US';
  const today = new Date().toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
  const num = (x: number) => x.toLocaleString(loc, { maximumFractionDigits: 1 });
  const ringText = m.ring ? t(`ring.${m.ring}` as TKey) : null;
  const shortDim = (k: string) => t(`sheet.dim.${k}` as TKey);
  const who = [m.role, m.organization].filter(Boolean).join(' · ');
  const sourcesTxt = t('opps.run.sources', { count: m.nSources });
  const foot = t('sheet.foot', { date: today });
  const monthFmt = (d: Date) => d.toLocaleDateString(loc, { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '');
  const evDate = (iso: string | null) => (iso ? monthFmt(new Date(`${iso}T00:00:00Z`)) : t('sheet.undated'));
  const ago = (d: number | null) => {
    if (d == null) return t('sheet.mom.none');
    const when = d === 0 ? t('sheet.mom.lastToday') : d < 14 ? t('sheet.mom.days', { count: d }) : d < 60 ? t('sheet.mom.weeks', { count: Math.round(d / 7) }) : t('sheet.mom.months', { count: Math.round(d / 30) });
    return t('sheet.mom.last', { when });
  };
  const reasonText = (r: ConnectReason) =>
    r.kind === 'local' ? t('sheet.reason.local', { place: r.place })
      : r.kind === 'affinity' ? t(`sheet.reason.affinity.${r.ring}` as TKey, { n: r.value })
        : t(`sheet.reason.strategy.${r.key}` as TKey);
  const reasonIcon = (r: ConnectReason): keyof typeof P => (r.kind === 'local' ? 'pin' : r.kind === 'affinity' ? 'target' : 'puzzle');
  // Score thresholds are already in the detail above: listed only when one is not met.
  const gates = m.gates.filter(g => SHEET_GATES.has(g.key) && (g.passed ? !g.key.startsWith('threshold_') : true));
  const passed = gates.filter(g => g.passed).length;
  const radarList = m.dims.map(d => `${shortDim(d.key)} ${d.value ?? t('sheet.noData')}`).join(', ');
  const hasWhy = !!(m.hook || m.youBring || m.theyBring || m.reasons.length);
  const firstName = m.name.split(/\s+/)[0] ?? m.name;
  const confLevel = m.confidence.level ? t(`sheet.conf.${m.confidence.level}` as TKey) : t('sheet.noData');

  return (
    <>
      {/* HOJA 1 */}
      <article className="rs-sheet rs-p1" aria-label={t('sheet.page', { i: 1, n: 2 })}>
        <div className="rs-run">
          <div className="rs-brand"><Logo /><span><b>RepMe</b> · {t('sheet.brandTag')}</span></div>
          <span>{t('sheet.analysis', { date: today })}</span>
        </div>

        <section className="rs-hero">
          <div className="rs-av" role="img" aria-label={t('sheet.photoAlt', { name: m.name })}>
            <div className="rs-av-in"><Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={144} eager /></div>
          </div>
          <div className="rs-who">
            <h2>{m.name}</h2>
            {who && <div className="rs-role">{who}</div>}
            {m.place && <div className="rs-city"><Ico n="pin" c={MINT} />{m.place}</div>}
            <div className="rs-kpis">
              <span className="rs-kpi"><Ico n="doc" c={MINT} /><b>{m.nEvidence}</b> {t('sheet.kpi.findings', { count: m.nEvidence })}</span>
              {m.nSources > 0 && <span className="rs-kpi"><Ico n="search" c={MINT} /><b>{m.nSources}</b> {t('sheet.kpi.sources', { count: m.nSources })}</span>}
              {m.identityOk && <span className="rs-kpi"><Ico n="check" c={MINT} />{t('sheet.kpi.identity')}</span>}
            </div>
          </div>
          <div className="rs-gauge" role="img" aria-label={ringText ? t('sheet.score.ariaRing', { n: m.score, ring: ringText }) : t('sheet.score.aria', { n: m.score })}>
            <ScoreRing v={m.score} of={t('sheet.score.of')} />
            {ringText && <span className="rs-pill">{ringText}</span>}
          </div>
        </section>

        <section className="rs-sec">
          <h3 className="rs-h3">{t('sheet.glance')} <small>{t('sheet.glance.sub')}</small></h3>
          <div className="rs-charts">
            <div className="rs-radar" role="img" aria-label={t('sheet.radar.aria', { list: radarList })}>
              <Radar labels={m.dims.map(d => shortDim(d.key))} values={m.dims.map(d => d.value)} noData={t('sheet.noData')} />
            </div>
            <div>
              {m.dims.map(d => (
                <div key={d.key} className="rs-row">
                  <span className="rs-nm">{shortDim(d.key)}<small>{t('sheet.weight', { n: d.weight })}</small></span>
                  <span className="rs-pt">{d.value == null ? t('sheet.noData') : num(d.points)} <small>{t('sheet.points', { n: d.weight })}</small></span>
                  <div className="rs-wt" style={{ width: `${d.trackPct}%` }}><b style={{ width: `${d.value ?? 0}%` }} /></div>
                </div>
              ))}
              <div className="rs-tot"><span>{t('sheet.total')}</span><b>{m.score}/100</b></div>
              <p className="rs-cap">{t('sheet.barsCap')}{m.adjustment ? ` ${t('sheet.adjust', { n: m.adjustment > 0 ? `+${m.adjustment}` : String(m.adjustment) })}` : ''}</p>
            </div>
          </div>
        </section>

        <section className="rs-sec rs-grow">
          {hasWhy && <>
            <h3 className="rs-h3">{t('sheet.why')}</h3>
            {m.hook && <p className="rs-hook rs-clamp3">{m.hook}</p>}
            {(m.youBring || m.theyBring) && (
              <div className="rs-give">
                {m.youBring && <div className="rs-gv"><Ico n="chart" /><h4>{t('sheet.youBring')}</h4><p className="rs-clamp3">{m.youBring}</p></div>}
                {m.theyBring && <div className="rs-gv"><Ico n="hand" /><h4>{t('sheet.theyBring', { name: firstName })}</h4><p className="rs-clamp3">{m.theyBring}</p></div>}
              </div>
            )}
            {m.reasons.length > 0 && (
              <div className="rs-rs">
                {m.reasons.map((r, i) => <div key={i} className="rs-r"><Ico n={reasonIcon(r)} /><span>{reasonText(r)}</span></div>)}
              </div>
            )}
          </>}
        </section>

        <footer className="rs-foot">
          <p>{foot}</p>
          <p className="rs-pg">{t('sheet.page', { i: 1, n: 2 })}</p>
        </footer>
      </article>

      {/* HOJA 2 */}
      <article className="rs-sheet rs-p2" aria-label={t('sheet.page', { i: 2, n: 2 })}>
        <div className="rs-run">
          <div className="rs-brand"><Logo /><span><b>RepMe</b> · {[m.name, m.organization].filter(Boolean).join(', ')}</span></div>
          <span>{m.score}/100{ringText ? ` · ${ringText}` : ''}</span>
        </div>

        <section className="rs-sec">
          <h3 className="rs-h3">{t('sheet.findings')} <small>{t('sheet.findings.sub', { cited: m.nEvidence, sources: sourcesTxt })}</small></h3>
          {m.evidence.length === 0
            ? <p className="rs-note">{t('sheet.findings.none')}</p>
            : (
              <div className="rs-ev">
                {m.evidence.map(e => (
                  <div key={e.id} className="rs-e">
                    <span className="rs-bub"><Ico n={KIND_ICON[e.kind] ?? 'doc'} cls="" /></span>
                    <span className="rs-k">{t(`sheet.kind.${e.kind}` as TKey)}</span>
                    <p className="rs-clamp3">{e.claim}</p>
                    <span className="rs-s"><Ico n={SRC_ICON[e.source]} c="#526058" cls="" />{t(`sheet.src.${e.source}` as TKey)} · {evDate(e.date)}</span>
                  </div>
                ))}
              </div>
            )}
          {m.nEvidence > MAX_SHEET_EVIDENCE && m.nEvidence > m.evidence.length && <p className="rs-note">{t('sheet.findings.more', { n: m.nEvidence - m.evidence.length })}</p>}
          <div className="rs-duo">
            <div className="rs-box">
              <h4><span>{t('sheet.conf.title')}</span></h4>
              <div className="rs-conf">
                <HalfGauge v={m.confidence.value} label={confLevel} sub={m.confidence.value == null ? '' : t('sheet.detail.aria', { n: m.confidence.value })} aria={t('sheet.conf.aria', { level: confLevel, n: m.confidence.value ?? 0 })} />
                <ul>
                  <li><b>{t('sheet.conf.ofN', { a: m.confidence.aboutPerson, n: m.nEvidence })}</b> {t('sheet.conf.about')}</li>
                  <li><b>{t('sheet.conf.ofN', { a: m.confidence.dated, n: m.nEvidence })}</b> {t('sheet.conf.dated')}</li>
                  <li><b>{m.confidence.sourceTypes}</b> {t('sheet.conf.types', { count: m.confidence.sourceTypes })}</li>
                </ul>
              </div>
            </div>
            <div className="rs-box rs-mom">
              <h4><span>{t('sheet.mom.title')}</span>{m.timing != null && <span>{m.timing}/100</span>}</h4>
              <Timeline m={m} monthLabel={(mo, y) => new Date(Date.UTC(y, mo, 1)).toLocaleDateString(loc, { month: 'short', timeZone: 'UTC' }).replace('.', '')} window={t('sheet.mom.window')} today={t('sheet.mom.today')} aria={t('sheet.mom.aria', { n: m.confidence.dated, last: ago(m.timeline.lastDays) })} />
              <div className="rs-m"><span>{ago(m.timeline.lastDays)}</span></div>
            </div>
          </div>
        </section>

        <section className="rs-sec">
          <h3 className="rs-h3">{t('sheet.detail')} <small>{t('sheet.detail.sub')}</small></h3>
          <div className="rs-det">
            {m.dims.map(d => (
              <div key={d.key} className="rs-d">
                <Ico n={DIM_ICON[d.key]} />
                <span className="rs-nm">{shortDim(d.key)}<small>{d.weight} %</small></span>
                <div className="rs-trk" role="img" aria-label={d.value == null ? t('sheet.noData') : t('sheet.detail.aria', { n: d.value })}>
                  <b style={{ width: `${d.value ?? 0}%` }} /><i style={{ left: '25%' }} /><i style={{ left: '50%' }} /><i style={{ left: '75%' }} />
                </div>
                <span className="rs-v">{d.value ?? t('sheet.noData')}</span>
                {d.reason && <><span /><span /><span className="rs-why">{d.reason}</span></>}
              </div>
            ))}
          </div>
        </section>

        {gates.length > 0 && (
          <section className="rs-sec rs-grow">
            <h3 className="rs-h3">{t('sheet.criteria')} <small>{t('sheet.criteria.sub', { a: passed, n: gates.length })}</small></h3>
            <ul className="rs-chips" style={{ listStyle: 'none' }}>
              {gates.map(g => (
                <li key={g.key} className={`rs-chip${g.passed ? '' : ' rs-off'}`}>
                  {g.passed ? <OkIcon /> : <NoIcon />}
                  <span>{t(`sheet.gate.${g.key}` as TKey)}{g.passed ? '' : <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}> ({t('sheet.criteria.no')})</span>}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {gates.length === 0 && <div className="rs-grow" />}

        <footer className="rs-foot">
          <p>{foot}<br />{t('sheet.foot.private')}</p>
          <p className="rs-pg">{t('sheet.page', { i: 2, n: 2 })}</p>
        </footer>
      </article>
    </>
  );
}

function ScoreRing({ v, of }: { v: number; of: string }) {
  const r = 40, C = 2 * Math.PI * r, A = C * 0.75, f = Math.max(0, Math.min(100, v)) / 100;
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(184,239,208,.18)" strokeWidth={9} strokeLinecap="round" strokeDasharray={`${A} ${C}`} transform="rotate(135 50 50)" />
      {f > 0 && <circle cx="50" cy="50" r={r} fill="none" stroke={MINT} strokeWidth={9} strokeLinecap="round" strokeDasharray={`${A * f} ${C}`} transform="rotate(135 50 50)" />}
      <text x="50" y="55" textAnchor="middle" fontFamily="Manrope,Inter,sans-serif" fontWeight={800} fontSize={30} fill="#fff">{v}</text>
      <text x="50" y="69" textAnchor="middle" fontFamily="Inter,sans-serif" fontSize={9} fill={MINT}>{of}</text>
    </svg>
  );
}

function Radar({ labels, values, noData }: { labels: string[]; values: (number | null)[]; noData: string }) {
  const cx = 160, cy = 148, R = 96, n = values.length;
  const ring = (f: number) => values.map((_, i) => radarPoint(i, n, f, cx, cy, R).join(',')).join(' ');
  const poly = radarPolygon(values, cx, cy, R);
  return (
    <svg viewBox="-34 0 388 284" aria-hidden>
      {[0.25, 0.5, 0.75, 1].map(f => <polygon key={f} points={ring(f)} fill={f === 1 ? '#F0FAF4' : 'none'} stroke="#CFEBDC" strokeWidth={1} />)}
      {values.map((_, i) => { const [x, y] = radarPoint(i, n, 1, cx, cy, R); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#CFEBDC" />; })}
      <polygon points={poly.map(p => p.join(',')).join(' ')} fill="rgba(46,139,101,.28)" stroke={PRI} strokeWidth={2.4} strokeLinejoin="round" />
      {poly.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4.2} fill={PRI} stroke="#fff" strokeWidth={1.6} />)}
      {labels.map((l, i) => {
        let [x, y] = radarPoint(i, n, 1.13, cx, cy, R);
        const anc = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end';
        if (i === 0) y -= 20; if (i === 2 || i === 3) y += 10;
        x = Math.round(x); y = Math.round(y);
        return (
          <g key={i}>
            <text x={x} y={y} textAnchor={anc} fontFamily="Inter,sans-serif" fontSize={12.5} fill="#3D4A43">{l}</text>
            <text x={x} y={y + 18} textAnchor={anc} fontFamily="Manrope,Inter,sans-serif" fontWeight={800} fontSize={17} fill={PRI}>{values[i] ?? noData}</text>
          </g>
        );
      })}
      <text x={cx + 3} y={cy - R * 0.5 + 3} fontFamily="Inter,sans-serif" fontSize={7.5} fill="#7F8E85">50</text>
    </svg>
  );
}

function HalfGauge({ v, label, sub, aria }: { v: number | null; label: string; sub: string; aria: string }) {
  const r = 40, C = 2 * Math.PI * r, H = C / 2, f = Math.max(0, Math.min(100, v ?? 0)) / 100;
  return (
    <svg viewBox="0 0 100 62" role="img" aria-label={aria}>
      <circle cx="50" cy="52" r={r} fill="none" stroke="#DDE5DF" strokeWidth={10} strokeDasharray={`${H} ${C}`} transform="rotate(180 50 52)" />
      {f > 0 && <circle cx="50" cy="52" r={r} fill="none" stroke={PRI} strokeWidth={10} strokeDasharray={`${H * f} ${C}`} transform="rotate(180 50 52)" />}
      <text x="50" y="44" textAnchor="middle" fontFamily="Manrope,Inter,sans-serif" fontWeight={800} fontSize={17} fill={PRI}>{label}</text>
      {sub && <text x="50" y="58" textAnchor="middle" fontFamily="Inter,sans-serif" fontSize={9} fill="#526058">{sub}</text>}
    </svg>
  );
}

function Timeline({ m, monthLabel, window: win, today, aria }: { m: SheetModel; monthLabel: (month: number, year: number) => string; window: string; today: string; aria: string }) {
  const tl = m.timeline; const x = (f: number) => Math.round((12 + f * 276) * 10) / 10; const y = 34;
  return (
    <svg viewBox="0 0 300 64" role="img" aria-label={aria}>
      <rect x={x(tl.windowStart)} y={y - 16} width={Math.max(0, x(tl.today) - x(tl.windowStart))} height={32} rx={4} fill={MINT} />
      <text x={(x(tl.windowStart) + x(tl.today)) / 2} y={y - 19} textAnchor="middle" fontFamily="Inter,sans-serif" fontSize={8.5} fill={PRI} fontWeight={700}>{win}</text>
      <line x1={x(0)} y1={y} x2={x(1)} y2={y} stroke="#7F8E85" strokeWidth={1.4} />
      {tl.months.map(mo => (
        <g key={`${mo.year}-${mo.month}`}>
          <line x1={x(mo.x)} y1={y - 3} x2={x(mo.x)} y2={y + 3} stroke="#7F8E85" />
          {mo.x < 0.96 && <text x={x(mo.x) + 2} y={y + 16} fontFamily="Inter,sans-serif" fontSize={9} fill="#526058">{monthLabel(mo.month, mo.year)}</text>}
        </g>
      ))}
      {tl.points.map((p, i) => <circle key={i} cx={x(p)} cy={y} r={5} fill={PRI} stroke="#fff" strokeWidth={1.6} />)}
      <line x1={x(tl.today)} y1={y - 16} x2={x(tl.today)} y2={y + 16} stroke="#11382A" strokeWidth={2} />
      <text x={x(tl.today)} y={y + 28} textAnchor="middle" fontFamily="Inter,sans-serif" fontSize={9} fontWeight={700} fill="#11382A">{today}</text>
    </svg>
  );
}
