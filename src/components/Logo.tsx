'use client';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00] text-[#0B0D10] shadow-[0_0_24px_rgba(200,255,0,0.3)]">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          {/* Original geometric lightning-diamond seam emblem */}
          <path
            d="M12 2L21 12L12 22L3 12L12 2Z"
            stroke="#0B0D10"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M13.5 6.5L8.5 12.8H12L10.5 17.5L15.5 11.2H12L13.5 6.5Z"
            fill="#0B0D10"
          />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-[17px] font-bold tracking-tight text-white">
            KRIKBUZZ <span className="text-[#C8FF00]">LIVE</span>
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-[#9AA4B2]">
            Match Centre
          </span>
        </div>
      )}
    </div>
  );
}
