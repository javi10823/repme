/** RepMe mark "Puente": two people joined by an arc = the representative that makes the introduction (docs/PLAN-MARCA-TEMA-MODOS.md).
 *  tile 'side' = dark green tile with mint strokes (light backgrounds); 'mint' = mint tile with dark strokes (dark sidebar); 'mono' = no tile, follows the text colour. */
const SIDE = '#11382A', MINT = '#B8EFD0';
export function Logo({ size = 32, tile = 'side', className = '' }: { size?: number; tile?: 'side' | 'mint' | 'mono'; className?: string }) {
  const bg = tile === 'side' ? SIDE : tile === 'mint' ? MINT : null;
  const ink = tile === 'side' ? MINT : tile === 'mint' ? SIDE : 'currentColor';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width={size} height={size} role="img" aria-label="RepMe" className={`shrink-0 ${className}`}>
      {bg && <rect width="32" height="32" rx="8" fill={bg} />}
      <path d="M9 20C9 10.5 23 10.5 23 20" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      <circle cx="9" cy="21.5" r="3.5" fill={ink} />
      <circle cx="23" cy="21.5" r="3.5" fill={ink} />
    </svg>
  );
}
