'use client';
import { useEffect, useRef, useState } from 'react';
import { LangSwitch } from './LangSwitch';
import { useT } from '@/i18n';
import { ArrowRight, BadgeCheck, FileText, Search, ShieldCheck, Sparkles } from 'lucide-react';

const delay = (n: number) => ({ animationDelay: `${n * 120}ms` });
const BUBBLES = [[1, 38], [4, 32], [7, 40], [3, 34]] as const; // [avatar number, radius px]
const W = 480, H = 480, BOT = 60;

/** Friendly RepMe robot: blinks, and every 8 s laughs (happy eyes, open mouth, shake, "jeje"). */
function Bot() {
  const t = useT();
  return (
    <svg viewBox="0 0 200 220" width="134" height="147" role="img" aria-label={t('auth.landing.botLabel')} className="lp-bot absolute left-1/2 top-1/2" style={{ margin: '-74px 0 0 -67px', filter: 'drop-shadow(0 0 28px rgba(52,211,153,.4))' }}>
      <defs>
        <linearGradient id="lpbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6ee7b7" /><stop offset="1" stopColor="#67e8f9" /></linearGradient>
        <linearGradient id="lpvz" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b2a21" /><stop offset="1" stopColor="#06150f" /></linearGradient>
      </defs>
      <g className="lp-shake">
        <line x1="100" y1="22" x2="100" y2="42" stroke="#a7f3d0" strokeWidth="5" strokeLinecap="round" />
        <circle cx="100" cy="16" r="8" fill="#fde68a" />
        <rect x="14" y="78" width="14" height="40" rx="7" fill="#34d399" /><rect x="172" y="78" width="14" height="40" rx="7" fill="#34d399" />
        <rect x="26" y="40" width="148" height="112" rx="42" fill="url(#lpbg)" />
        <rect x="42" y="58" width="116" height="76" rx="30" fill="url(#lpvz)" />
        <g className="lp-eyes-off">
          <g className="lp-blink">
            <ellipse cx="78" cy="92" rx="10" ry="13" fill="#6ee7b7" /><ellipse cx="122" cy="92" rx="10" ry="13" fill="#6ee7b7" />
            <circle cx="81" cy="87" r="3.4" fill="#fff" /><circle cx="125" cy="87" r="3.4" fill="#fff" />
          </g>
          <path d="M86 117q14 11 28 0" fill="none" stroke="#6ee7b7" strokeWidth="4.5" strokeLinecap="round" />
        </g>
        <g className="lp-eyes-on">
          <path d="M66 98q12-18 24 0M110 98q12-18 24 0" fill="none" stroke="#6ee7b7" strokeWidth="5" strokeLinecap="round" />
          <path d="M82 110q18 26 36 0z" fill="#06150f" stroke="#6ee7b7" strokeWidth="4" strokeLinejoin="round" />
          <path d="M92 121q8-7 16 0q-8 6-16 0z" fill="#f9a8d4" />
        </g>
        <circle cx="52" cy="122" r="5" fill="#f9a8d4" opacity=".7" /><circle cx="148" cy="122" r="5" fill="#f9a8d4" opacity=".7" />
        <rect x="62" y="156" width="76" height="52" rx="22" fill="url(#lpbg)" />
        <rect x="82" y="170" width="36" height="22" rx="8" fill="#07130f" opacity=".85" />
        <path d="M92 181h16M100 175v12" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />
      </g>
      <text x="150" y="30" fontWeight="700" fontSize="22" fill="#fde68a" className="lp-jeje">{t('auth.landing.jeje')}</text>
    </svg>
  );
}

/** A few avatar bubbles that drift slowly and bounce off the walls, the robot and each other (momentum-conserving collisions). Positions are written straight to the DOM, no React re-renders. */
/** Fixed 480x480 stage scaled to fit narrow screens so the physics coordinates always match what is drawn. */
function Stage({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => { const k = Math.min(1, el.clientWidth / W); if (inner.current) inner.current.style.transform = `scale(${k})`; el.style.height = `${H * k}px`; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  return <div ref={box} className="mx-auto w-full min-w-0" style={{ maxWidth: W, height: H }}>
    <div ref={inner} className="relative origin-top-left overflow-hidden rounded-[40px]" style={{ width: W, height: H }}>{children}</div>
  </div>;
}

function Bubbles() {
  const els = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const bs = BUBBLES.map(([, r], i) => { const a = (i / BUBBLES.length) * Math.PI * 2 + 0.4, d = 150 + (i % 2) * 50; return { r, x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d, vx: Math.cos(a + 1.9) * 0.55, vy: Math.sin(a + 1.9) * 0.55 }; });
    const paint = () => bs.forEach((b, i) => { const e = els.current[i]; if (e) e.style.transform = `translate(${(b.x - b.r).toFixed(1)}px,${(b.y - b.r).toFixed(1)}px)`; });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { paint(); return; }
    let raf = 0;
    const step = () => {
      for (const b of bs) {
        b.x += b.vx; b.y += b.vy;
        if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
        if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
        if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
        if (b.y > H - b.r) { b.y = H - b.r; b.vy = -Math.abs(b.vy); }
        const dx = b.x - W / 2, dy = b.y - H / 2, dist = Math.hypot(dx, dy) || 1, min = b.r + BOT;
        if (dist < min) { const nx = dx / dist, ny = dy / dist, dot = b.vx * nx + b.vy * ny; b.x = W / 2 + nx * min; b.y = H / 2 + ny * min; if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; } }
      }
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], c = bs[j], dx = c.x - a.x, dy = c.y - a.y, dist = Math.hypot(dx, dy) || 1, min = a.r + c.r;
        if (dist < min) {
          const nx = dx / dist, ny = dy / dist, ma = a.r * a.r, mc = c.r * c.r, p = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
          if (p > 0) { const k = (2 * p) / (ma + mc); a.vx -= k * mc * nx; a.vy -= k * mc * ny; c.vx += k * ma * nx; c.vy += k * ma * ny; }
          const o = (min - dist) / 2; a.x -= nx * o; a.y -= ny * o; c.x += nx * o; c.y += ny * o;
        }
      }
      for (const b of bs) { const sp = Math.hypot(b.vx, b.vy) || 1, t = Math.min(0.8, Math.max(0.35, sp)); b.vx *= t / sp; b.vy *= t / sp; }
      paint(); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <>{BUBBLES.map(([n, r], i) => (
    <div key={n} ref={el => { els.current[i] = el; }} className="absolute left-0 top-0 overflow-hidden rounded-full border-2 border-emerald-300/75 bg-[#0d2a20] shadow-xl will-change-transform" style={{ width: r * 2, height: r * 2 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/avatars/avatar-${String(n).padStart(2, '0')}.webp`} alt="" draggable={false} className="h-full w-full max-w-none object-cover" />
    </div>
  ))}</>;
}

const STEPS = [
  { I: FileText, k: 'auth.landing.step1' },
  { I: Search, k: 'auth.landing.step2' },
  { I: BadgeCheck, k: 'auth.landing.step3' },
] as const;

type Hot = 1 | 2 | 3 | null;
const CIRCLES = [
  { n: 1, size: 39, cls: 'lp-o1', dot: 'bg-emerald-300', num: 'border-emerald-300 text-emerald-300', tag: 'bg-emerald-300/15 text-emerald-200', glow: '#6ee7b7', dotPx: 16, angles: [20, 140, 255] },
  { n: 2, size: 68.5, cls: 'lp-o2', dot: 'bg-cyan-300', num: 'border-cyan-300 text-cyan-300', tag: 'bg-cyan-300/15 text-cyan-200', glow: '#67e8f9', dotPx: 14, angles: [60, 150, 230, 320] },
  { n: 3, size: 96.3, cls: 'lp-o3', dot: 'bg-amber-200/90', num: 'border-amber-200 text-amber-200', tag: 'bg-amber-200/15 text-amber-200', glow: '#fde68a', dotPx: 12, angles: [10, 100, 175, 265, 330] },
] as const;

function Circles() {
  const t = useT();
  const [hot, setHot] = useState<Hot>(null);
  return (
    <section className="relative z-10 mx-auto max-w-6xl px-5 pb-20 pt-6">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <div className="min-w-0">
          <span className="lp-up inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-[12px] font-semibold text-emerald-200">{t('auth.circles.badge')}</span>
          <h2 className="lp-up mt-4 text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]" style={delay(1)}>{t('auth.circles.title.l1')} <span className="text-emerald-300">{t('auth.circles.title.grad')}</span></h2>
          <p className="lp-up mt-4 max-w-xl text-[16px] leading-relaxed text-white/70 sm:text-[17px]" style={delay(2)}>{t('auth.circles.lead')}</p>
          <div className="mt-7 flex flex-col gap-3">
            {CIRCLES.map((c, i) => (
              <div key={c.n} className="lp-row lp-up flex items-start gap-4 rounded-[22px] border border-white/10 bg-white/[.04] p-4" style={delay(3 + i)}
                onMouseEnter={() => setHot(c.n)} onMouseLeave={() => setHot(null)}>
                <div className={`flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 text-[16px] font-bold ${c.num}`}>{c.n}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h3 className="text-[18px] font-bold">{t(`auth.circles.r${c.n}.name` as const)}</h3><span className="text-[12px] font-semibold text-white/60">{t(`auth.circles.r${c.n}.range` as const)}</span></div>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-white/70">{t(`auth.circles.r${c.n}.desc` as const)}</p>
                  <span className={`mt-2 inline-block rounded-full px-3 py-0.5 text-[11.5px] font-bold ${c.tag}`}>{t(`auth.circles.r${c.n}.tag` as const)}</span>
                </div>
              </div>
            ))}
          </div>
          <p className="lp-up mt-4 text-[13px] text-white/60" style={delay(6)}>{t('auth.circles.foot')}</p>
        </div>

        <div className="lp-up mx-auto w-full min-w-0 max-w-[540px]" style={delay(2)}>
          <div role="img" aria-label={t('auth.circles.aria')} className="relative aspect-square w-full">
            {[...CIRCLES].reverse().map(c => (
              <div key={c.n} className={`lp-orb ${c.cls}`} style={{ left: `${(100 - c.size) / 2}%`, top: `${(100 - c.size) / 2}%`, width: `${c.size}%`, height: `${c.size}%`, ...(hot === c.n ? { borderColor: c.glow, boxShadow: `0 0 44px ${c.glow}55` } : null) }}>
                {c.angles.map((a, i) => (
                  <span key={a} className={`lp-dot ${c.dot}`} style={{ left: `${50 + 50 * Math.cos((a * Math.PI) / 180)}%`, top: `${50 + 50 * Math.sin((a * Math.PI) / 180)}%`, width: c.dotPx, height: c.dotPx, animationDelay: `${-i * 1.3}s` }} />
                ))}
              </div>
            ))}
            <span className="lp-halo absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-300/50" />
            <svg viewBox="0 0 200 220" width="64" height="70" aria-hidden="true" className="lp-bot absolute left-1/2 top-1/2 -ml-8 -mt-[35px]">
              <defs><linearGradient id="cbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6ee7b7" /><stop offset="1" stopColor="#67e8f9" /></linearGradient></defs>
              <line x1="100" y1="22" x2="100" y2="42" stroke="#a7f3d0" strokeWidth="6" strokeLinecap="round" /><circle cx="100" cy="16" r="9" fill="#fde68a" />
              <rect x="14" y="78" width="14" height="40" rx="7" fill="#34d399" /><rect x="172" y="78" width="14" height="40" rx="7" fill="#34d399" />
              <rect x="26" y="40" width="148" height="112" rx="42" fill="url(#cbg)" /><rect x="42" y="58" width="116" height="76" rx="30" fill="#06150f" />
              <g className="lp-blink"><ellipse cx="78" cy="92" rx="10" ry="13" fill="#6ee7b7" /><ellipse cx="122" cy="92" rx="10" ry="13" fill="#6ee7b7" /></g>
              <path d="M86 117q14 11 28 0" fill="none" stroke="#6ee7b7" strokeWidth="5" strokeLinecap="round" />
              <rect x="62" y="156" width="76" height="52" rx="22" fill="url(#cbg)" />
            </svg>
            <div className="absolute left-1/2 top-[calc(50%+48px)] -translate-x-1/2 text-[13px] font-bold text-emerald-200">{t('auth.circles.you')}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Landing({ onStart, onSignup }: { onStart: () => void; onSignup?: () => void }) {
  const t = useT();
  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#07130f] text-white">
      <div className="lp-blob pointer-events-none absolute -left-32 -top-32 h-[480px] w-[480px] rounded-full bg-emerald-500/25 blur-[120px]" />
      <div className="lp-blob pointer-events-none absolute -right-40 top-1/3 h-[520px] w-[520px] rounded-full bg-cyan-500/20 blur-[130px]" style={{ animationDelay: '-6s' }} />
      <div className="pointer-events-none absolute inset-0 opacity-[.07]" style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '44px 44px' }} />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2 text-[17px] font-bold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-300 text-[#07130f]">R</span> RepMe</div>
        <div className="flex items-center gap-3"><LangSwitch /><button onClick={onStart} className="min-h-11 rounded-full border border-white/20 px-5 text-[14px] font-semibold hover:bg-white/10">{t('auth.landing.signIn')}</button>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 lg:grid-cols-2 lg:pt-14">
        <div>
          <span className="lp-up inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-[12px] font-semibold text-emerald-200"><Sparkles size={13} /> {t('auth.landing.badge')}</span>
          <span className="lp-up ml-2 mt-2 inline-flex items-center rounded-full border border-amber-200/40 bg-amber-200/10 px-3 py-1 text-[12px] font-semibold text-amber-200" style={delay(1)}>{t('auth.landing.betaChip')}</span>
          <h1 className="lp-up mt-5 text-[40px] font-extrabold leading-[1.05] tracking-tight sm:text-[58px]" style={delay(1)}>
            {t('auth.landing.hero.l1')}<br />{t('auth.landing.hero.l2')} <span className="lp-grad">{t('auth.landing.hero.grad')}</span>
          </h1>
          <p className="lp-up mt-5 max-w-xl text-[16px] leading-relaxed text-white/70 sm:text-[18px]" style={delay(2)}>
            {t('auth.landing.lead')}
          </p>
          <div className="lp-up mt-8 flex flex-wrap items-center gap-4" style={delay(3)}>
            <button onClick={onStart} className="lp-cta inline-flex min-h-14 items-center gap-2 rounded-full px-8 text-[16px] font-bold text-[#07130f]">{t('auth.landing.cta')} <ArrowRight size={18} /></button>
            {onSignup && <button onClick={onSignup} className="min-h-14 rounded-full border border-white/25 px-7 text-[15px] font-semibold hover:bg-white/10">{t('auth.landing.signup')}</button>}
            <span className="inline-flex items-center gap-2 text-[13px] text-white/60"><ShieldCheck size={16} className="text-emerald-300" /> {t('auth.landing.neverSends')}</span>
          </div>
        </div>

        <div className="lp-up mx-auto w-full min-w-0" style={delay(2)} aria-hidden>
          <Stage>
            {[0, 1.7].map(d => <span key={d} className="lp-ring absolute left-1/2 top-1/2 rounded-full border border-emerald-300/50" style={{ width: 170, height: 170, margin: '-85px 0 0 -85px', animationDelay: `${d}s` }} />)}
            <Bot />
            <Bubbles />
          </Stage>
        </div>
      </main>

      <section className="relative z-10 mx-auto max-w-6xl px-5 pb-16">
        <div className="grid gap-4 md:grid-cols-3">
          {STEPS.map(({ I, k }, i) => (
            <div key={k} className="lp-card lp-up rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur" style={delay(4 + i)}>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-300/15 text-emerald-200"><I size={22} /></div>
              <div className="mt-1 text-[12px] font-bold text-emerald-300/80">0{i + 1}</div>
              <h3 className="mt-1 text-[18px] font-bold">{t(`${k}.title` as const)}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-white/65">{t(`${k}.desc` as const)}</p>
            </div>
          ))}
        </div>
      </section>

      <Circles />

      <section className="relative z-10 mx-auto max-w-6xl px-5 pb-20">
        <div className="text-center">
          <button onClick={onStart} className="lp-cta inline-flex min-h-14 items-center gap-2 rounded-full px-9 text-[16px] font-bold text-[#07130f]">{t('auth.landing.ctaBottom')} <ArrowRight size={18} /></button>
          <p className="mt-4 text-[12px] text-white/45">{t('auth.landing.footnote')}</p>
        </div>
      </section>
    </div>
  );
}
