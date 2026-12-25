/**
 * Colour themes. Each palette is a twilight sky (`bg` at the top, `mid` towards the horizon) plus two
 * accents; light mode, and the pale lower sections, derive a daylight version:
 * `accent` does almost all the work (script, numbers band, BUY key, screen highlights),
 * `accent2` is the rare second colour (SELL key, asks, hover details).
 * Everything that draws colour (CSS, the 3D materials, the screen programs, the trail)
 * reads from the active theme and listens for `themechange`.
 */
export interface Theme {
  id: string;
  name: string;
  bg: string;
  mid: string;
  raise: string;
  ink: string;
  dim: string;
  faint: string;
  line: string;
  accent: string;
  onAccent: string;
  accent2: string;
  light: boolean;
}

// order = order of the swatches; Ice is the default
export const themes: Theme[] = [
  {
    id: 'ice',
    name: 'Ice',
    bg: '#1c2b86',
    mid: '#3d45b8',
    raise: '#2a3a9c',
    ink: '#f4f8ff',
    dim: '#ccd6fb',
    faint: '#bcc8f6',
    line: 'rgba(244,248,255,0.22)',
    accent: '#3df6ff',
    onAccent: '#0b1240',
    accent2: '#ff5ab8',
    light: false,
  },
  {
    id: 'violet',
    name: 'Violet',
    bg: '#34208a',
    mid: '#5735ab',
    raise: '#43309c',
    ink: '#f8f4ff',
    dim: '#ddd2fb',
    faint: '#d2c6f8',
    line: 'rgba(248,244,255,0.22)',
    accent: '#d6bcff',
    onAccent: '#1c0f4a',
    accent2: '#7dffc8',
    light: false,
  },
  {
    id: 'acid',
    name: 'Acid',
    bg: '#0c4a45',
    mid: '#125f56',
    raise: '#145a53',
    ink: '#f6fbf4',
    dim: '#c9e2da',
    faint: '#c0ddd2',
    line: 'rgba(246,251,244,0.22)',
    accent: '#d4ff3a',
    onAccent: '#06231f',
    accent2: '#ff9fb0',
    light: false,
  },
  {
    id: 'ember',
    name: 'Ember',
    bg: '#6a1740',
    mid: '#8a2743',
    raise: '#7f2449',
    ink: '#fff6f0',
    dim: '#f7d3d3',
    faint: '#f5c9cf',
    line: 'rgba(255,246,240,0.22)',
    accent: '#ffb45e',
    onAccent: '#33081d',
    accent2: '#ffa6d2',
    light: false,
  },
];

const KEY = 'msr-theme';
const CUSTOM = 'msr-theme-custom';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/* ---------- random pairs that belong together ---------- */
// OKLCH -> sRGB hex, pulling chroma in until the colour fits the gamut
function oklch(L: number, C: number, h: number): string {
  for (let c = C; c >= 0; c -= 0.005) {
    const a = c * Math.cos((h * Math.PI) / 180);
    const b = c * Math.sin((h * Math.PI) / 180);
    const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const lin = [
      4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
      -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
      -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
    ];
    if (lin.every((v) => v >= -0.0005 && v <= 1.0005)) {
      return (
        '#' +
        lin
          .map((v) => {
            const x = Math.min(1, Math.max(0, v));
            const g = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
            return Math.round(g * 255)
              .toString(16)
              .padStart(2, '0');
          })
          .join('')
      );
    }
  }
  return '#808080';
}

function toOklch(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = lin;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

/**
 * The same palette on a light page: a warm-neutral paper tinted with the main hue, near-black
 * text, and both accents pulled down in lightness so they still read as text on paper.
 */
function toLight(t: Theme): Theme {
  const [, c1, h1] = toOklch(t.accent);
  const [, c2, h2] = toOklch(t.accent2);
  const ink = oklch(0.2, 0.012, h1);
  const n = parseInt(ink.slice(1), 16);
  return {
    ...t,
    bg: oklch(0.965, 0.014, h1),
    mid: oklch(0.9, 0.05, h2),
    raise: oklch(0.99, 0.006, h1),
    ink,
    dim: oklch(0.44, 0.014, h1),
    faint: oklch(0.47, 0.014, h1),
    line: `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0.14)`,
    accent: oklch(0.62, Math.max(0.13, Math.min(c1, 0.2)), h1),
    onAccent: ink,
    accent2: oklch(0.6, Math.max(0.12, Math.min(c2, 0.19)), h2),
    light: true,
  };
}

/**
 * A twilight theme from one random hue and a partner picked by a colour-wheel rule
 * (complementary, split-complementary, triadic or analogous). Both accents stay light enough
 * to read on the sky, whose hue sits a third of the way round towards the partner.
 */
export function randomTheme(): Theme {
  const h1 = Math.random() * 360;
  const rules = [180, 150, 210, 120, 240, 40, -40];
  const h2 = (h1 + rules[Math.floor(Math.random() * rules.length)] + (Math.random() * 16 - 8) + 360) % 360;
  const sky = h1 + 60; // far enough from the accent that the two never blur together
  const bg = oklch(0.33, 0.13, sky);
  const ink = oklch(0.97, 0.01, h1);
  const n = parseInt(ink.slice(1), 16);
  return {
    id: 'random',
    name: 'Shuffled',
    bg,
    mid: oklch(0.4, 0.14, sky),
    raise: oklch(0.38, 0.13, sky),
    ink,
    dim: oklch(0.88, 0.035, sky),
    faint: oklch(0.8, 0.05, sky),
    line: `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},0.22)`,
    accent: oklch(0.88, 0.19, h1),
    onAccent: oklch(0.2, 0.06, sky),
    accent2: oklch(0.8, 0.16, h2),
    light: false,
  };
}

function storedCustom(): Theme | null {
  try {
    const t = JSON.parse(stored(CUSTOM) ?? 'null');
    return t && t.id === 'random' && t.mid ? (t as Theme) : null;
  } catch {
    return null;
  }
}

const MODE = 'msr-mode';
const saved = stored(KEY);
let palette: Theme =
  (saved === 'random' && storedCustom()) || themes.find((t) => t.id === saved) || themes[0];
/** dark or light page; any palette works in either. The old Paper theme becomes Ice on light. */
export let mode: 'dark' | 'light' =
  stored(MODE) === 'light' || saved === 'paper' ? 'light' : 'dark';
/** the colours actually on screen (palette run through the mode) */
export let current: Theme = mode === 'light' ? toLight(palette) : palette;

/** the same hue at a lightness that reads as small text */
function textShade(hex: string, L: number) {
  const [, c, h] = toOklch(hex);
  return oklch(L, Math.min(c, 0.18), h);
}

export function applyTheme(which: string | Theme, nextMode: 'dark' | 'light' = mode) {
  if (typeof which !== 'string') palette = which;
  else palette = themes.find((t) => t.id === which) ?? ((which === 'random' && storedCustom()) || palette);
  mode = nextMode;
  current = mode === 'light' ? toLight(palette) : palette;
  const r = document.documentElement;
  const s = r.style;
  const day = toLight(palette);
  // `--d-*` is the daylight version, which the pale lower sections use in either mode (see .more in the css)
  for (const [t, pre] of [[current, '--'], [day, '--d-']] as const) {
    s.setProperty(`${pre}bg`, t.bg);
    s.setProperty(`${pre}bg-mid`, t.mid);
    s.setProperty(`${pre}bg-raise`, t.raise);
    s.setProperty(`${pre}ink`, t.ink);
    s.setProperty(`${pre}ink-dim`, t.dim);
    s.setProperty(`${pre}ink-faint`, t.faint);
    s.setProperty(`${pre}line`, t.line);
    s.setProperty(`${pre}lime`, t.accent);
    s.setProperty(`${pre}lime-ink`, t.onAccent);
    s.setProperty(`${pre}pink`, t.accent2);
    // small accent-coloured text: darker shades on paper, a paler second accent on the sky
    s.setProperty(`${pre}lime-text`, t.light ? textShade(t.accent, 0.47) : t.accent);
    s.setProperty(`${pre}pink-text`, textShade(t.accent2, t.light ? 0.47 : 0.87));
  }
  r.dataset.theme = current.id;
  r.classList.toggle('is-light', current.light);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', current.bg);
  try {
    localStorage.setItem(KEY, palette.id);
    localStorage.setItem(MODE, mode);
    if (palette.id === 'random') localStorage.setItem(CUSTOM, JSON.stringify(palette));
  } catch {
    /* private mode: the theme just won't persist */
  }
  window.dispatchEvent(new CustomEvent<Theme>('themechange', { detail: current }));
}

export function setMode(m: 'dark' | 'light') {
  applyTheme(palette, m);
}

/** "#rrggbb" + alpha -> "rgba(r,g,b,a)" */
export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
