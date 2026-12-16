// Sundial's mark: a dial plate in sun amber, the gnomon and its shadow marking the hour. Same drawing as app/icon.svg.
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
  <path d="M2.5 21 A13.5 13.5 0 0 1 29.5 21 Z" fill="#fbbf24"/>
  <path d="M2.5 21 A13.5 13.5 0 0 1 29.5 21" fill="none" stroke="#d97706" strokeWidth="1.6"/>
  <g stroke="#b45309" strokeWidth="1.3" strokeLinecap="round" opacity="0.8"><line x1="10.92" y1="18.90" x2="5.38" y2="16.60"/><line x1="12.11" y1="17.11" x2="7.87" y2="12.87"/><line x1="13.90" y1="15.92" x2="11.60" y2="10.38"/><line x1="18.10" y1="15.92" x2="20.40" y2="10.38"/><line x1="19.89" y1="17.11" x2="24.13" y2="12.87"/><line x1="21.08" y1="18.90" x2="26.62" y2="16.60"/></g>
  <line x1="16" y1="21" x2="7.37" y2="12.37" stroke="#1d1b18" strokeWidth="1.8" strokeLinecap="round" opacity="0.55"/>
  <path d="M16 21 L16 9 L22 21 Z" fill="#1d1b18"/>
  <path d="M3 25.5 H29" stroke="#1d1b18" strokeWidth="2" strokeLinecap="round"/>
    </svg>
  );
}
