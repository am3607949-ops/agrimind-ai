/** AgriMind-AI mark: a wheat stalk whose grains are neural nodes rising from a data baseline. */
export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F2D58A" /><stop offset="1" stopColor="#A67C35" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#12372A" />
      <path d="M32 53V22" stroke="url(#lg-gold)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M32 29c-6.5 0-11-4.5-11-11 6.5 0 11 4.5 11 11zM32 29c6.5 0 11-4.5 11-11-6.5 0-11 4.5-11 11zM32 40c-6.5 0-11-4.5-11-11 6.5 0 11 4.5 11 11zM32 40c6.5 0 11-4.5 11-11-6.5 0-11 4.5-11 11z" fill="url(#lg-gold)" />
      <circle cx="32" cy="13" r="4" fill="#F2D58A" />
      <path d="M12 53h40" stroke="#2D6A4F" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="53" r="2.6" fill="#2D6A4F" /><circle cx="48" cy="53" r="2.6" fill="#2D6A4F" />
      <path d="M21 18l-5-5M43 18l5-5" stroke="#D6AD60" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
      <circle cx="15.5" cy="12.5" r="1.8" fill="#D6AD60" /><circle cx="48.5" cy="12.5" r="1.8" fill="#D6AD60" />
    </svg>
  );
}
export function Logo({ light = false, size = 34 }: { light?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5" dir="ltr">
      <LogoMark size={size} />
      <span className={`font-display text-xl font-bold leading-none ${light ? "text-cream" : "text-forest"}`}>
        AgriMind<span className="text-gold">-AI</span>
      </span>
    </span>
  );
}
