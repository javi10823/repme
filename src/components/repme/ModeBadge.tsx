"use client";
import { useState } from 'react';
import { Users } from 'lucide-react';
import { useT } from '@/i18n';

/** Always-visible indicator of the active mode (V1 = Networking). Tapping it explains what the mode does and that Business arrives later. */
export function ModeBadge({ className = '' }: { className?: string }) {
  const t = useT(); const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-[12px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-mint">
        <Users size={13} aria-hidden /> {t('shell.modeBadge')}
      </button>
      {open && <p role="note" className="mt-2 rounded-xl bg-white/10 p-3 text-[12px] leading-snug text-white">{t('shell.modeBadge.help')}</p>}
    </div>
  );
}
