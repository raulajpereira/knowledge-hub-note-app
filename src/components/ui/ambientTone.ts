// How much darker (−100) or lighter (100) a preset background is shown
// (Definições › Aparência › Fundo). Lighter goes towards the preset's own glow
// colour, never towards white, and stops where light text still reads well.

type Preset = { b1: string; pop: string };
type Rgb = [number, number, number];

const parse = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: Rgb, b: Rgb, k: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * k)) as Rgb;
const clamp = (t: number) => Math.max(-1, Math.min(1, t / 100));
const BLACK: Rgb = [0, 0, 0];

const DARKER = 0.62;
const LIGHTER = 0.42;
const over = (c: Rgb, a: number) => `rgb(${c.join(' ')} / ${Math.round(a * 1000) / 1000})`;

/** The colour laid over the background: in the dark theme, and over the pale base of the light one. */
export function toneOver(p: Preset, tone = 0): { dark: string; light: string } {
  const t = clamp(tone);
  if (!t) return { dark: 'transparent', light: 'transparent' };
  return t < 0
    ? { dark: over(BLACK, -t * DARKER), light: over(parse(p.b1), -t * 0.6) }
    : { dark: over(parse(p.b1), t * LIGHTER), light: over([255, 255, 255], t * 0.7) };
}

/** The popups' glass (--pop, "r g b") at that tone. */
export function tonePop(p: Preset, tone = 0): string {
  const t = clamp(tone);
  const pop = p.pop.split(' ').map(Number) as Rgb;
  return (t < 0 ? mix(pop, BLACK, -t * 0.5) : mix(pop, parse(p.b1), t * 0.3)).join(' ');
}

/** A solid colour of the background at that tone (the phone's status bar). */
export function toneSolid(hex: string, p: Preset, tone = 0): string {
  const t = clamp(tone);
  const c = t < 0 ? mix(parse(hex), BLACK, -t * DARKER) : mix(parse(hex), parse(p.b1), t * LIGHTER);
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
