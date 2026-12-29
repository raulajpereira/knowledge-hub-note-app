import { toneOver, toneSolid } from './ambientTone';
import { StatusBarColor } from './useStatusBarColor';

// App background: a dark base with three soft colour glows,
// or a photo with a dim layer: the user's own, or a built-in one (Noite).
// Presets from the prototype `AMB`.
// The light theme lays a pale veil over either (.kh-ambient::after) and dims
// the photo towards white (--dim-rgb).
type Ambient = {
  /** the dark base colour */
  base: string;
  /** the glows over it */
  image: string;
  /** main glow (phone status bar) */
  b1: string;
  /** popup glass over it (--pop, r g b) */
  pop: string;
  /** built-in photo (in /public), shown like the user's photo, with blur and dim */
  photo?: string;
  /** small picture for the picker */
  thumb?: string;
};
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';

/** Three soft glows over a dark base: top left, bottom, right edge. */
const glow = (a: string, b: string, c: string) =>
  `radial-gradient(62% 58% at 6% 2%, ${a}, transparent 70%), radial-gradient(70% 52% at 62% 104%, ${b}, transparent 72%), radial-gradient(46% 46% at 102% 20%, ${c}, transparent 72%)`;

export const AMBIENTS = {
  Areia: {
    base: '#1b130f',
    image: glow('rgba(176,122,82,.6)', 'rgba(160,110,74,.46)', 'rgba(48,92,140,.34)'),
    b1: '#b07a52',
    pop: '48 37 30',
  },
  Grafite: {
    base: '#141517',
    image: glow('rgba(130,136,148,.6)', 'rgba(104,108,118,.5)', 'rgba(70,92,124,.32)'),
    b1: '#828894',
    pop: '37 39 43',
  },
  Crepúsculo: {
    base: '#130f24',
    image: glow('rgba(118,82,214,.72)', 'rgba(160,98,206,.52)', 'rgba(66,92,190,.45)'),
    b1: '#7652d6',
    pop: '35 28 62',
  },
  // a mid blue: lighter than the others, dark enough for the light text
  Azul: {
    base: '#143657',
    image: glow('rgba(78,148,222,.7)', 'rgba(62,128,200,.55)', 'rgba(96,170,228,.42)'),
    b1: '#4e94de',
    pop: '24 58 92',
  },
  // a dark-blue starry sky
  Noite: {
    base: '#071027',
    image: glow('rgba(38,62,150,.6)', 'rgba(74,48,150,.6)', 'rgba(40,120,190,.55)'),
    b1: '#263e96',
    pop: '18 28 62',
    photo: `${BASE}/bg/noite.jpg`,
    thumb: `${BASE}/bg/noite-thumb.jpg`,
  },
} satisfies Record<string, Ambient>;

export type AmbientName = keyof typeof AMBIENTS;

type Props = {
  ambient?: AmbientName;
  /** Darker (−100) … lighter (100); not for photos. */
  tone?: number;
  /** URL of the user's background photo (streamed by the app). */
  photoUrl?: string | null;
  /** Darkening over the photo, 0–100 %. */
  dim?: number;
  /** Blur of the photo in px (keeps the glass effect readable). */
  blur?: number;
};

export function AmbientBackground({ ambient = 'Areia', tone = 0, photoUrl, dim = 20, blur = 0 }: Props) {
  const a: Ambient = AMBIENTS[ambient] ?? AMBIENTS.Areia;
  // the user's photo, else the preset's own picture
  const src = photoUrl || a.photo || null;
  const t = toneOver(a, src ? 0 : tone);
  return (
    <div
      className="kh-ambient"
      style={
        {
          '--amb-base': a.base,
          '--amb-image': a.image,
          '--amb-tone': t.dark,
          '--amb-tone-light': t.light,
        } as React.CSSProperties
      }
      aria-hidden="true"
    >
      <StatusBarColor photoUrl={src} dim={dim} top={toneSolid(a.base, a, src ? 0 : tone)} blob={a.b1} />
      {src ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- signed, user-provided URL */}
          <img
            className="kh-ambient__photo"
            src={src}
            alt=""
            style={
              blur
                ? {
                    inset: -80,
                    width: 'calc(100% + 160px)',
                    height: 'calc(100% + 160px)',
                    filter: `blur(${blur}px) saturate(115%)`,
                  }
                : undefined
            }
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `rgb(var(--dim-rgb, 22 16 12) / ${dim / 100})`,
            }}
          />
        </>
      ) : null}
    </div>
  );
}
