// The country flags drawn as SVG: emoji flags are not shown on Windows (only
// the two letters), so the working days' chips draw their own.
export function Flag({ cc, h = 12 }: { cc: string; h?: number }) {
  const w = Math.round(h * 1.5);
  const box = { width: w, height: h, borderRadius: 2, flex: 'none', display: 'inline-block' } as const;
  if (cc === 'PT')
    return (
      <svg viewBox="0 0 30 20" style={box} aria-hidden="true">
        <rect width="12" height="20" fill="#046A38" />
        <rect x="12" width="18" height="20" fill="#DA291C" />
        <circle cx="12" cy="10" r="4.6" fill="#FFE900" />
        <path d="M10 7.5h4v4.2a2 2 0 0 1-4 0z" fill="#DA291C" stroke="#fff" strokeWidth=".6" />
      </svg>
    );
  if (cc === 'AO')
    return (
      <svg viewBox="0 0 30 20" style={box} aria-hidden="true">
        <rect width="30" height="10" fill="#CC092F" />
        <rect y="10" width="30" height="10" fill="#000" />
        <path d="M12.2 13.8a4.4 4.4 0 1 0-1.4-5.2" fill="none" stroke="#FFCB00" strokeWidth="1.3" />
        <path d="M11 13l5.6-5.4" stroke="#FFCB00" strokeWidth="1.3" />
        <path d="M17 6.4l.5 1.5 1.6.1-1.3.9.5 1.5-1.3-.9-1.3.9.5-1.5-1.3-.9 1.6-.1z" fill="#FFCB00" />
      </svg>
    );
  if (cc === 'MZ')
    return (
      <svg viewBox="0 0 30 20" style={box} aria-hidden="true">
        <rect width="30" height="20" fill="#FCE100" />
        <rect width="30" height="6.3" fill="#007168" />
        <rect y="6.3" width="30" height="7.4" fill="#fff" />
        <rect y="7.3" width="30" height="5.4" fill="#000" />
        <path d="M0 0l13 10L0 20z" fill="#D21034" />
        <path d="M5 6.6l.9 2.5h2.6l-2.1 1.6.8 2.5L5 11.6l-2.2 1.6.8-2.5-2.1-1.6h2.6z" fill="#FCE100" />
      </svg>
    );
  return (
    <span style={{ ...box, background: 'rgb(var(--w) / .2)', fontSize: h * 0.6, textAlign: 'center' }}>
      {cc}
    </span>
  );
}
