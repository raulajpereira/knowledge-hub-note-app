import type { CSSProperties } from 'react';

/**
 * A chip in a vivid colour you can see through: tinted fill, thin ring and
 * text of the same hue. The text mixes with the inherited one, so it reads
 * on the dark glass, on a selected (light) card and in the light theme.
 */
export function tintOf(color: string): CSSProperties {
  return {
    background: `color-mix(in srgb, ${color} 34%, transparent)`,
    color: `color-mix(in srgb, ${color} 30%, currentColor)`,
    borderColor: 'transparent',
    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 50%, transparent)`,
  };
}
