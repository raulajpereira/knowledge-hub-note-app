import { describe, expect, it } from 'vitest';
import { AMBIENTS } from '@/components/ui';
import { toneOver, tonePop, toneSolid } from '@/components/ui/ambientTone';
import { parsePrefsPatch } from '@/lib/prefs';
import { appearanceCss, appearanceOf } from '@/components/shell/appearance';

const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PRESETS = ['Areia', 'Grafite', 'Crepúsculo', 'Azul'] as const;

describe('background tone', () => {
  it('changes nothing at 0 and is bounded', () => {
    for (const n of PRESETS) {
      const a = AMBIENTS[n];
      expect(toneOver(a, 0).dark).toBe('transparent');
      expect(tonePop(a, 0)).toBe(a.pop);
      expect(toneSolid(a.base, a, 0)).toBe(a.base);
      expect(tonePop(a, 500)).toBe(tonePop(a, 100));
    }
  });
  it('gets darker and lighter, with white text readable on the base and the popups at the lightest', () => {
    for (const n of PRESETS) {
      const a = AMBIENTS[n];
      const at = (t: number) => lum(hex(toneSolid(a.base, a, t)));
      expect(at(-100)).toBeLessThan(at(0));
      expect(at(100)).toBeGreaterThan(at(0));
      expect(1.05 / (at(100) + 0.05), `${n} base`).toBeGreaterThan(5.5);
      expect(1.05 / (lum(tonePop(a, 100).split(' ').map(Number)) + 0.05), `${n} pop`).toBeGreaterThan(5.5);
    }
  });
  it('is kept per preset, validated, and reaches the popups', () => {
    const bg = { mode: 'Azul', blur: 40, dim: 35, tones: { Azul: -60, Areia: 20 } };
    expect(parsePrefsPatch({ bg })).toEqual({ bg });
    expect(parsePrefsPatch({ bg: { mode: 'Areia', blur: 40, dim: 35 } })).toBeTruthy();
    for (const tones of [{ Azul: 101 }, { Azul: 1.5 }, { Outro: 10 }, { photo: 10 }])
      expect(() => parsePrefsPatch({ bg: { ...bg, tones } })).toThrow();
    expect(appearanceCss(appearanceOf({ bg: bg as never }))).toContain(
      `--pop:${tonePop(AMBIENTS.Azul, -60)}`,
    );
  });
});
