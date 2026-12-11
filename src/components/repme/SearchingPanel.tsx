'use client';
import { useEffect, useState } from 'react';
import { Check, MapPin, MessageSquareText, Search, ShieldCheck, Sparkles, Target, Users } from 'lucide-react';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n/dict';

/**
 * "Your representative is working" panel, shown while a search runs (40–90 s).
 * Scene: the RepMe bot ("You") at the centre of the three affinity rings, a radar sweep and
 * anonymous silhouettes (never real people or results) that react to the current stage.
 * Only stage changes are announced (role="status"); the scene is decorative (aria-hidden).
 */
const STAGES = ['research', 'evaluation', 'strategy'] as const;
const ICONS = [Search, Users, MessageSquareText] as const;
const R = [0, 70, 118, 166] as const; // ring radii in the 400×400 scene
const RING = [
  { c: '#10b981', d: '#047857' }, // 1 · emerald
  { c: '#06b6d4', d: '#0e7490' }, // 2 · cyan
  { c: '#f59e0b', d: '#b45309' }, // 3 · amber
] as const;
// Anonymous silhouettes: angle on the ring, home ring, scattered radius while researching,
// whether they survive evaluation and how much of the decorative score ring fills.
const DOTS = [
  { a: -50, ring: 1, sr: 128, keep: true, fill: 8 },
  { a: 140, ring: 1, sr: 152, keep: true, fill: 6 },
  { a: 215, ring: 1, sr: 96, keep: false, fill: 2 },
  { a: 22, ring: 2, sr: 162, keep: true, fill: 7 },
  { a: 100, ring: 2, sr: 90, keep: true, fill: 5 },
  { a: 255, ring: 2, sr: 142, keep: false, fill: 3 },
  { a: -105, ring: 3, sr: 112, keep: true, fill: 5 },
  { a: 168, ring: 3, sr: 176, keep: true, fill: 6 },
  { a: 58, ring: 3, sr: 128, keep: false, fill: 2 },
] as const;
const HI = 0; // the silhouette highlighted during "strategy"
const SWEEP_S = 4.5;
const rd = (v: number) => Math.round(v * 10) / 10; // stable SSR/CSR strings
const pol = (r: number, deg: number) => [rd(r * Math.cos((deg * Math.PI) / 180)), rd(r * Math.sin((deg * Math.PI) / 180))] as const;
const ARCS = Array.from({ length: 8 }, (_, i) => {
  const [x1, y1] = pol(19, i * 45 - 90 + 5), [x2, y2] = pol(19, i * 45 - 90 + 40);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A19 19 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
});
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Scene({ idx, youLabel, cheer }: { idx: number; youLabel: string; cheer: boolean }) {
  const hiPos = pol(R[DOTS[HI].ring], DOTS[HI].a);
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-[250px] sm:max-w-[340px] lg:max-w-[420px]">
      {/* radar sweep (HTML so it rotates around its own centre) */}
      <div className="sp-sweep-wrap absolute inset-[8.5%] rounded-full" style={{ opacity: idx === 0 ? 1 : idx === 1 ? 0.45 : 0 }}>
        <div className="sp-sweep absolute inset-0 rounded-full" />
      </div>
      <svg viewBox="0 0 400 400" className="absolute inset-0 h-full w-full overflow-visible">
        <g transform="translate(200 200)">
          {/* affinity rings */}
          <circle r={R[3]} fill="none" stroke={RING[2].c} strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="5 7" className="sp-spin-slow" />
          <circle r={R[2]} fill="none" stroke={RING[1].c} strokeOpacity=".5" strokeWidth="1.5" />
          <circle r={R[1]} fill={RING[0].c} fillOpacity=".07" stroke={RING[0].c} strokeOpacity=".6" strokeWidth="1.5" />
          {[1, 2, 3].map(n => (
            <circle key={n} r={R[n]} fill="none" stroke={RING[n - 1].c} strokeWidth="4" className="sp-state" style={{ opacity: idx === 1 ? 0.22 : 0 }} />
          ))}
          <circle r="44" fill="none" stroke="#34d399" strokeOpacity=".5" className="sp-halo" />

          {/* the bot reaches out to the chosen silhouette */}
          {idx === 2 && (
            <g>
              <line x1="0" y1="0" x2={hiPos[0]} y2={hiPos[1]} stroke="var(--color-primary)" strokeOpacity=".35" strokeWidth="1.5" strokeDasharray="3 5" className="sp-fade" />
              <circle r="3.5" fill="var(--color-primary)" className="sp-travel" style={{ ['--tx' as string]: `${hiPos[0]}px`, ['--ty' as string]: `${hiPos[1]}px` }} />
            </g>
          )}

          {/* anonymous silhouettes */}
          {DOTS.map((d, i) => {
            const [x, y] = idx === 0 ? pol(d.sr, d.a + 14) : pol(R[d.ring], d.a);
            const tone = RING[d.ring - 1];
            const isHi = i === HI && idx === 2;
            const op = idx === 0 ? 1 : !d.keep ? (idx === 1 ? 0.3 : 0.14) : idx === 2 && !isHi ? 0.45 : 1;
            const sc = isHi ? 1.3 : !d.keep && idx >= 1 ? 0.75 : 1;
            const colored = idx >= 1 && d.keep;
            // the ping fires when the sweep's leading edge (clockwise from 12 o'clock) passes the dot
            const detectDelay = (((d.a + 14 + 90 + 720) % 360) / 360) * SWEEP_S;
            return (
              <g key={i} className="sp-pos" style={{ transform: `translate(${x}px, ${y}px)` }}>
                <g className="sp-dot-in" style={{ animationDelay: `${0.25 + i * 0.35}s` }}>
                  <g className="sp-state" style={{ opacity: op, transform: `scale(${sc})`, transitionDelay: !d.keep && idx === 1 ? '1.6s' : '0s' }}>
                    {idx === 0 && <circle r="13" fill="none" stroke="#10b981" strokeWidth="2" className="sp-ping" style={{ animationDelay: `${detectDelay}s` }} />}
                    {isHi && <circle r="22" fill="#10b981" fillOpacity=".18" className="sp-hi" />}
                    <circle r="13" fill="var(--color-surface)" stroke="var(--color-input)" strokeWidth="1.5" />
                    <circle r="13" fill="var(--color-surface)" stroke={tone.c} strokeWidth="2" className="sp-state" style={{ opacity: colored ? 1 : 0 }} />
                    <circle cy="-3.2" r="4.3" fill={colored ? tone.d : 'var(--color-ink2)'} />
                    <path d="M-7.6 8.6a7.6 6.6 0 0 1 15.2 0z" fill={colored ? tone.d : 'var(--color-ink2)'} />
                    {(idx === 1 || isHi) && (
                      <g>{ARCS.slice(0, isHi ? 8 : d.fill).map((p, j) => (
                        <path key={j} d={p} fill="none" stroke={tone.c} strokeWidth="3" strokeLinecap="round" className="sp-seg" style={{ animationDelay: `${0.9 + i * 0.12 + j * 0.13}s` }} />
                      ))}</g>
                    )}
                  </g>
                </g>
              </g>
            );
          })}

          {/* a draft being written (lines only, no real content) */}
          {idx === 2 && (
            <g transform={`translate(${hiPos[0] + 26} ${hiPos[1] - 70})`}>
              <g className="sp-pop" style={{ animationDelay: '.5s' }}>
                <rect width="76" height="48" rx="10" fill="var(--color-surface)" stroke="var(--color-primary)" strokeOpacity=".35" strokeWidth="1.5" />
                <path d="M10 48l-4 10 14-10z" fill="var(--color-surface)" stroke="var(--color-primary)" strokeOpacity=".35" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M10.5 47.2h10" stroke="var(--color-surface)" strokeWidth="3" />
                <rect x="11" y="12" width="40" height="4" rx="2" fill="var(--color-primary)" opacity=".75" className="sp-write" />
                <rect x="11" y="22" width="54" height="4" rx="2" fill="var(--color-primary)" opacity=".45" className="sp-write" style={{ animationDelay: '.35s' }} />
                <rect x="11" y="32" width="30" height="4" rx="2" fill="var(--color-primary)" opacity=".45" className="sp-write" style={{ animationDelay: '.7s' }} />
                <circle cx="66" cy="14" r="5" fill="var(--color-mint)" />
              </g>
            </g>
          )}

          {/* RepMe bot ("You") */}
          <g transform="translate(-40 -52)">
            <g className="lp-bot">
              <svg width="80" height="88" viewBox="0 0 200 220" overflow="visible">
                <defs><linearGradient id="spbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6ee7b7" /><stop offset="1" stopColor="#67e8f9" /></linearGradient></defs>
                <g key={idx} className={cheer ? 'sp-cheer-shake' : undefined}>
                  <line x1="100" y1="22" x2="100" y2="42" stroke="#34d399" strokeWidth="6" strokeLinecap="round" /><circle cx="100" cy="16" r="9" fill="#fbbf24" className={idx === 0 ? 'sp-beacon' : undefined} />
                  <rect x="14" y="78" width="14" height="40" rx="7" fill="#34d399" /><rect x="172" y="78" width="14" height="40" rx="7" fill="#34d399" />
                  <rect x="26" y="40" width="148" height="112" rx="42" fill="url(#spbg)" /><rect x="42" y="58" width="116" height="76" rx="30" fill="#06150f" />
                  <g className={cheer ? 'sp-cheer-off' : undefined}>
                    <g className={`sp-eyes ${idx === 0 ? 'sp-look' : ''}`} style={{ transform: idx === 1 ? 'translate(-6px,-6px)' : idx === 2 ? 'translate(7px,-5px)' : undefined }}>
                      <g className="lp-blink">
                        <ellipse cx="78" cy="92" rx="10" ry="13" fill="#6ee7b7" /><ellipse cx="122" cy="92" rx="10" ry="13" fill="#6ee7b7" />
                        <circle cx="81" cy="87" r="3.4" fill="#fff" /><circle cx="125" cy="87" r="3.4" fill="#fff" />
                      </g>
                    </g>
                    <path d={idx === 1 ? 'M88 119h24' : 'M86 117q14 11 28 0'} fill="none" stroke="#6ee7b7" strokeWidth="5" strokeLinecap="round" />
                  </g>
                  {cheer && (
                    <g className="sp-cheer-on">
                      <path d="M66 98q12-18 24 0M110 98q12-18 24 0" fill="none" stroke="#6ee7b7" strokeWidth="5" strokeLinecap="round" />
                      <path d="M82 110q18 26 36 0z" fill="#06150f" stroke="#6ee7b7" strokeWidth="4" strokeLinejoin="round" />
                      <path d="M92 121q8-7 16 0q-8 6-16 0z" fill="#f9a8d4" />
                    </g>
                  )}
                  <circle cx="52" cy="122" r="5" fill="#f9a8d4" opacity=".7" /><circle cx="148" cy="122" r="5" fill="#f9a8d4" opacity=".7" />
                  <rect x="62" y="156" width="76" height="52" rx="22" fill="url(#spbg)" />
                  {cheer && <g className="sp-cheer-on"><path d="M178 26l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#fbbf24" /><path d="M24 20l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#34d399" /></g>}
                </g>
              </svg>
            </g>
          </g>
          <text y="58" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--color-primary)">{youLabel}</text>
        </g>
      </svg>
    </div>
  );
}

export function SearchingPanel({ goal, city, stage, mode }: { goal: string; city: string; stage: string | null | undefined; mode?: string }) {
  const t = useT();
  const found = STAGES.indexOf((stage ?? 'research') as (typeof STAGES)[number]);
  const idx = found < 0 ? 0 : found;
  const [startAt] = useState(() => Date.now());
  const [firstIdx] = useState(idx);
  const [now, setNow] = useState(startAt);
  const [stageAt, setStageAt] = useState(startAt);

  // One ticking clock drives the timer, the rotating tips and the estimated progress.
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, []);
  useEffect(() => { setStageAt(Date.now()); }, [idx]);

  const elapsed = now - startAt;
  const inStage = Math.max(0, now - stageAt);
  // Estimated, never 100 %: each stage owns a third and eases towards ~95 % of it.
  const progress = Math.min(0.97, 0.03 + (idx + 0.92 * (1 - Math.exp(-inStage / 16000))) / 3);
  const tipSet = idx === 0 && (mode === 'urls' || mode === 'provided') ? 'urls' : STAGES[idx];
  const tipN = (Math.floor(inStage / 3000) % 4) + 1;
  const tip = elapsed > 80000 ? t('searching.slow') : t(`searching.tip.${tipSet}.${tipN}` as TKey, { city: city.split(',')[0] || city });
  const stageLabel = (i: number) => t(`searching.stage.${STAGES[i]}` as TKey);

  return (
    <section className="rm-in mt-4 overflow-hidden rounded-3xl bg-surface shadow-soft">
      <p role="status" aria-live="polite" className="sr-only">{t('searching.announce', { n: idx + 1, stage: stageLabel(idx) })}</p>
      <div className="grid lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)]">
        <div className="relative flex flex-col justify-center overflow-hidden bg-tint px-4 py-4 sm:px-8 sm:py-6" style={{ backgroundImage: 'radial-gradient(circle at 50% 45%, var(--color-surface) 0%, transparent 62%), radial-gradient(var(--color-tintline) 1px, transparent 1px)', backgroundSize: '100% 100%, 18px 18px' }}>
          <Scene idx={idx} youLabel={t('searching.you')} cheer={idx !== firstIdx} />
          <ul aria-hidden="true" className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] font-semibold text-ink3">
            {RING.map((r, i) => <li key={i} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.c }} />{t(`ring.${i + 1}` as TKey)}</li>)}
          </ul>
        </div>

        <div className="min-w-0 p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-tintline bg-tint px-2.5 py-0.5 text-[12px] font-semibold text-primary">
              <span className="relative flex h-2 w-2"><span className="sp-live absolute inset-0 rounded-full bg-primary" /><span className="relative h-2 w-2 rounded-full bg-primary" /></span>
              {t('searching.live')}
            </span>
            <span className="font-mono text-[13px] font-semibold tabular-nums text-ink2" aria-label={`${t('searching.elapsed')} ${mmss(elapsed)}`}>{mmss(elapsed)}</span>
          </div>
          <h2 className="mt-2 text-[19px] font-bold leading-tight sm:text-[22px]">{t('searching.title')}</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {goal && <span className="inline-flex min-w-0 max-w-full items-start gap-1.5 rounded-2xl bg-neutral px-2.5 py-1 text-[12.5px] text-ink3"><Target size={14} className="mt-[2px] flex-none text-primary" /><span className="sr-only">{t('searching.goal')}: </span><span className="line-clamp-2 min-w-0 break-words">{goal}</span></span>}
            {city && <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral px-2.5 py-1 text-[12.5px] text-ink3"><MapPin size={14} className="flex-none text-primary" /><span className="sr-only">{t('searching.city')}: </span>{city}</span>}
          </div>

          <ol className="mt-5 space-y-2.5">
            {STAGES.map((k, i) => {
              const Icon = ICONS[i]; const done = i < idx; const active = i === idx;
              return (
                <li key={k} className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors duration-500 ${active ? 'border-tintline bg-tint' : 'border-transparent'}`}>
                  <span className={`relative flex h-9 w-9 flex-none items-center justify-center rounded-full ${done ? 'bg-primary text-onprimary' : active ? 'bg-surface text-primary ring-2 ring-primary/70' : 'bg-neutral text-ink2'}`}>
                    {active && <span className="sp-ping-badge absolute inset-0 rounded-full border-2 border-primary/50" />}
                    {done ? <Check key="c" size={17} strokeWidth={3} className="sp-pop" /> : <Icon size={16} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[14px] leading-snug ${active ? 'font-semibold text-ink' : done ? 'text-ink3' : 'text-ink2'}`}>{stageLabel(i)}</span>
                    <span className="block text-[12px] text-ink2">{t(done ? 'searching.state.done' : active ? 'searching.state.active' : 'searching.state.pending')}</span>
                  </span>
                </li>
              );
            })}
          </ol>

          <p className="mt-4 flex min-h-[22px] items-center gap-2 text-[14px] text-ink3">
            <Sparkles size={15} className="flex-none text-primary" />
            <span key={tip} className="sp-tip min-w-0">{tip}</span>
          </p>

          <div className="mt-3">
            <div className="flex items-center justify-between text-[12px] text-ink2"><span>{t('searching.step', { n: idx + 1 })}</span><span>{t('searching.estimate')}</span></div>
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-neutral" aria-hidden="true">
              <div className="sp-bar absolute inset-0 rounded-full bg-gradient-to-r from-focus to-primary" style={{ transform: `scaleX(${progress})` }} />
              <div className="sp-shine absolute inset-y-0 left-0 w-1/3" />
            </div>
          </div>

          <p className="mt-4 flex items-start gap-2 rounded-xl bg-neutral/70 p-3 text-[13px] text-ink3"><ShieldCheck size={16} className="mt-[1px] flex-none text-primary" />{t('searching.notice')}</p>
          <p className="mt-4 border-t border-line pt-3 text-[13px] italic text-ink2">{t('searching.quote')}</p>
        </div>
      </div>
    </section>
  );
}
