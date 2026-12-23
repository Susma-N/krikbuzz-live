'use client';

export function BallPill({
  label,
  size = 'md',
}: {
  label: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const upper = label.toUpperCase();
  let style = 'bg-[#202733] text-[#CBD5E1] border-white/10';

  if (upper === 'W' || upper.endsWith('+W')) {
    style = 'bg-[#FF3B5C] text-white border-[#FF3B5C] shadow-[0_0_12px_rgba(255,59,92,0.35)]';
  } else if (upper === '6' || upper.includes('+6')) {
    style = 'bg-[#00E5FF] text-[#0B0D10] border-[#00E5FF] shadow-[0_0_12px_rgba(0,229,255,0.35)]';
  } else if (upper === '4' || upper.includes('+4')) {
    style = 'bg-[#C8FF00] text-[#0B0D10] border-[#C8FF00] shadow-[0_0_12px_rgba(200,255,0,0.35)]';
  } else if (upper.startsWith('WD') || upper.startsWith('NB') || upper.endsWith('B')) {
    style = 'bg-[#FFB020]/15 text-[#FFB020] border-[#FFB020]/40';
  } else if (upper === '0') {
    style = 'bg-[#181D25] text-[#687382] border-white/10';
  } else {
    style = 'bg-[#202733] text-white border-white/15';
  }

  const dims =
    size === 'sm'
      ? 'h-6 min-w-6 px-1.5 text-[10px]'
      : size === 'lg'
        ? 'h-10 min-w-10 px-2.5 text-sm'
        : 'h-7 min-w-7 px-2 text-xs';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-mono-num font-bold tracking-tight transition-transform ${dims} ${style}`}
    >
      {label === '0' ? '•' : label}
    </span>
  );
}
