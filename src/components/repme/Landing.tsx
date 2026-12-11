'use client';
import { ArrowRight, BadgeCheck, FileText, Search, ShieldCheck, Sparkles } from 'lucide-react';

const delay = (n: number) => ({ animationDelay: `${n * 120}ms` });
const ORBIT = [[1, 150, 30, 0], [4, 150, 30, 120], [7, 150, 30, 240], [3, 235, 44, 60], [9, 235, 44, 180], [6, 235, 44, 300]] as const;

const STEPS = [
  { I: FileText, t: 'Tell it who you are', d: 'Import your CV or write your mission. RepMe learns your topic, your city and what you offer.' },
  { I: Search, t: 'It researches real people', d: 'Public sources only, in widening circles of affinity and around your radius. No invented contacts.' },
  { I: BadgeCheck, t: 'You review and approve', d: 'Every score shows its evidence. You edit the draft, approve it and copy it. RepMe never sends anything.' },
];

export function Landing({ onStart }: { onStart: () => void }) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#07130f] text-white">
      <div className="lp-blob pointer-events-none absolute -left-32 -top-32 h-[480px] w-[480px] rounded-full bg-emerald-500/25 blur-[120px]" />
      <div className="lp-blob pointer-events-none absolute -right-40 top-1/3 h-[520px] w-[520px] rounded-full bg-cyan-500/20 blur-[130px]" style={{ animationDelay: '-6s' }} />
      <div className="pointer-events-none absolute inset-0 opacity-[.07]" style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '44px 44px' }} />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2 text-[17px] font-bold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-300 text-[#07130f]">R</span> RepMe</div>
        <button onClick={onStart} className="min-h-11 rounded-full border border-white/20 px-5 text-[14px] font-semibold hover:bg-white/10">Sign in</button>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 lg:grid-cols-2 lg:pt-14">
        <div>
          <span className="lp-up inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-[12px] font-semibold text-emerald-200"><Sparkles size={13} /> Your personal networking representative</span>
          <h1 className="lp-up mt-5 text-[40px] font-extrabold leading-[1.05] tracking-tight sm:text-[58px]" style={delay(1)}>
            Meet the people<br />who matter to <span className="lp-grad">your work.</span>
          </h1>
          <p className="lp-up mt-5 max-w-xl text-[16px] leading-relaxed text-white/70 sm:text-[18px]" style={delay(2)}>
            RepMe researches real professionals near you, shows exactly why each one fits, and drafts the first message. You review it, approve it and send it yourself.
          </p>
          <div className="lp-up mt-8 flex flex-wrap items-center gap-4" style={delay(3)}>
            <button onClick={onStart} className="lp-cta inline-flex min-h-14 items-center gap-2 rounded-full px-8 text-[16px] font-bold text-[#07130f]">Get started <ArrowRight size={18} /></button>
            <span className="inline-flex items-center gap-2 text-[13px] text-white/60"><ShieldCheck size={16} className="text-emerald-300" /> Never sends anything for you</span>
          </div>
        </div>

        <div className="lp-up relative mx-auto aspect-square w-full max-w-[520px]" style={delay(2)} aria-hidden>
          {[0, 1.1, 2.2].map(d => <span key={d} className="lp-ring absolute inset-[34%] rounded-full border border-emerald-300/50" style={{ animationDelay: `${d}s` }} />)}
          <div className="absolute left-1/2 top-1/2 flex h-24 w-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-3xl bg-gradient-to-br from-emerald-300 to-cyan-300 text-[34px] font-black text-[#07130f] shadow-[0_0_60px_rgba(52,211,153,.5)]">R</div>
          {ORBIT.map(([n, r, size, start], i) => (
            <div key={i} className="absolute left-1/2 top-1/2" style={{ width: 0, height: 0, transform: `rotate(${start}deg)` }}>
              <div className="lp-orbit" style={{ ['--r' as string]: `${r}px`, ['--d' as string]: `${r > 200 ? 38 : 26}s`, animationDirection: r > 200 ? 'reverse' : 'normal' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/avatars/avatar-${String(n).padStart(2, '0')}.webp`} alt="" width={size * 2} height={size * 2} className="max-w-none -ml-[var(--h)] -mt-[var(--h)] rounded-full border-2 border-emerald-300/70 bg-[#0d2a20] object-cover shadow-lg" style={{ ['--h' as string]: `${size}px`, width: size * 2, height: size * 2 }} />
              </div>
            </div>
          ))}
        </div>
      </main>

      <section className="relative z-10 mx-auto max-w-6xl px-5 pb-20">
        <div className="grid gap-4 md:grid-cols-3">
          {STEPS.map(({ I, t, d }, i) => (
            <div key={t} className="lp-card lp-up rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur" style={delay(4 + i)}>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-300/15 text-emerald-200"><I size={22} /></div>
              <div className="mt-1 text-[12px] font-bold text-emerald-300/80">0{i + 1}</div>
              <h3 className="mt-1 text-[18px] font-bold">{t}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-white/65">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-12 text-center">
          <button onClick={onStart} className="lp-cta inline-flex min-h-14 items-center gap-2 rounded-full px-9 text-[16px] font-bold text-[#07130f]">Start finding people <ArrowRight size={18} /></button>
          <p className="mt-4 text-[12px] text-white/45">Illustrated avatars, not real photos. Places by GeoNames.</p>
        </div>
      </section>
    </div>
  );
}
