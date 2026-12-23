// A look is a flat list of settings. A theme file only holds what differs from these defaults, and Style Studio builds
// its controls from the sections below, so adding a setting here is all it takes to make it adjustable.

export type Shape = 'round' | 'squircle' | 'cut';
export type Material = 'solid' | 'glass' | 'carbon' | 'metal';
export type Pattern = 'none' | 'grid' | 'hex' | 'lines' | 'dots';
export type PlateStyle = 'classic' | 'glass' | 'outline' | 'metal' | 'none' | 'picture';

export interface Theme {
  id: string;
  name: string;
  builtIn?: boolean;

  accent: string;
  accent2: string;
  accentFlow: 'across' | 'down';
  cycle: number;

  shape: Shape;
  radius: number;
  padX: number;
  padY: number;
  shadow: number;

  material: Material;
  fillTop: string;
  fillBottom: string;
  fillOpacity: number;
  fillTint: number;
  pattern: Pattern;
  patternStrength: number;

  blur: number;
  bend: number;
  fringe: number;

  frame: number;
  frameTop: string;
  frameBottom: string;
  frameTint: number;
  bevel: number;
  brushed: number;
  rivets: number;

  lightTop: number;
  lightBottom: number;
  lightSides: number;
  focus: number;
  heat: number;
  sheen: number;

  glow: number;
  glowStrength: number;
  innerGlow: number;
  innerEnds: number;
  breathe: number;

  brackets: number;
  tag: string;

  runner: number;
  scan: number;
  energy: number;
  embers: number;

  plate: PlateStyle;
  plateColor: string;
  plateRadius: number;
  plateEdge: number;
  gloss: number;
  iconSize: number;
  /** Icons that are full squares themselves cover the whole plate, like on a phone. */
  fillTiles: boolean;
  plateBack: string;
  plateFront: string;

  font: string;
  textColor: string;

  /** File name of a Photoshop skin. When set it replaces everything drawn live, apart from the plates. */
  skin: string;
}

/** Classic Red, measured from the original dock-skin.png. */
export const defaults: Theme = {
  id: '',
  name: '',

  accent: '#ff0000',
  accent2: '#ff0000',
  accentFlow: 'across',
  cycle: 0,

  shape: 'round',
  radius: 2,
  padX: 37,
  padY: 23,
  shadow: 0,

  material: 'solid',
  fillTop: '#191919',
  fillBottom: '#000000',
  fillOpacity: 1,
  fillTint: 0,
  pattern: 'none',
  patternStrength: 0.3,

  blur: 6,
  bend: 30,
  fringe: 0.15,

  frame: 6,
  frameTop: '#2b2b2b',
  frameBottom: '#141414',
  frameTint: 0.24,
  bevel: 0,
  brushed: 0,
  rivets: 0,

  lightTop: 1,
  lightBottom: 1,
  lightSides: 1,
  focus: 1,
  heat: 0.62,
  sheen: 0.35,

  glow: 8,
  glowStrength: 0.26,
  innerGlow: 0.22,
  innerEnds: 1,
  breathe: 0,

  brackets: 0,
  tag: '',

  runner: 0,
  scan: 0,
  energy: 0,
  embers: 0,

  plate: 'classic',
  plateColor: '#272727',
  plateRadius: 0,
  plateEdge: 0,
  gloss: 1,
  iconSize: 1,
  fillTiles: false,
  plateBack: '',
  plateFront: '',

  font: 'Segoe UI',
  textColor: '#ffffff',

  skin: '',
};

export const completeTheme = (theme: Partial<Theme> | undefined): Theme => ({
  ...defaults,
  // One colour is a complete choice; the second follows unless it is set as well.
  ...(theme?.accent && !theme.accent2 ? { accent2: theme.accent } : {}),
  ...theme,
});

/** What is worth writing to disk: only the settings that differ from the defaults. */
export function trimTheme(theme: Theme): Partial<Theme> {
  const differs = Object.entries(theme).filter(([key, value]) =>
    key === 'id' || key === 'name' || value !== (defaults as unknown as Record<string, unknown>)[key]);
  const trimmed = Object.fromEntries(differs) as Partial<Theme>;
  if (theme.accent2 === theme.accent) delete trimmed.accent2;
  else trimmed.accent2 = theme.accent2;
  return trimmed;
}

/** Something moves on its own, so the dock has to keep drawing. */
export const isAnimated = (t: Theme) =>
  !t.skin && (t.cycle > 0 || t.breathe > 0 || t.runner > 0 || t.scan > 0 || t.energy > 0 || t.embers > 0);

/** A folder's panel wears the same look, without the things that only suit a long bar. */
export function panelLook(t: Theme): Theme {
  // A skin picture has the wrong proportions for a panel, so that one is drawn, in the skin's colours.
  if (t.skin) t = completeTheme({ id: t.id, accent: t.accent, accent2: t.accent2, accentFlow: t.accentFlow, focus: 0.5, innerEnds: 0, radius: 6 });
  return { ...t, tag: '', embers: 0, scan: 0, sheen: 0, energy: t.energy * 0.6, brackets: Math.min(t.brackets, 24) };
}

/** How far a look reaches past the edge of the bar, in pixels: nothing may be drawn further out. */
export function reach(t: Theme) {
  if (t.skin) return { side: 0, top: 0, bottom: 0 };
  const glow = t.glowStrength > 0 ? t.glow : 0;
  const around = Math.ceil(Math.max(
    glow,
    t.shadow > 0 ? 18 : 0,
    t.brackets > 0 ? 13 : 0,
    t.runner > 0 ? 14 : 0,
    1,
  ));
  return {
    side: around,
    top: Math.max(around, t.embers > 0 ? EMBER_RISE : 0, t.tag ? 12 : 0),
    bottom: Math.max(around, t.shadow > 0 ? 28 : 0),
  };
}

export const EMBER_RISE = 46;

// ---- Style Studio ---------------------------------------------------------------------------------------------------

type Key = keyof Theme;

export type Field =
  | { key: Key; label: string; kind: 'colour' | 'text' | 'picture' | 'toggle'; hint?: string }
  | { key: Key; label: string; kind: 'range'; min: number; max: number; step: number; unit?: string; hint?: string }
  | { key: Key; label: string; kind: 'choice'; options: [value: string, label: string][]; hint?: string };

export interface Section {
  title: string;
  /** Which of the studio's two columns it goes in. */
  side: 'left' | 'right';
  fields: Field[];
  /** Whether the section makes sense for this look at all. */
  when?: (t: Theme) => boolean;
}

const amount = (key: Key, label: string, hint?: string): Field =>
  ({ key, label, kind: 'range', min: 0, max: 1, step: 0.01, unit: '%', hint });
const pixels = (key: Key, label: string, min: number, max: number, hint?: string): Field =>
  ({ key, label, kind: 'range', min, max, step: 1, unit: 'px', hint });
const colour = (key: Key, label: string): Field => ({ key, label, kind: 'colour' });

const live = (t: Theme) => !t.skin;

export const sections: Section[] = [
  {
    title: 'Colour',
    side: 'left',
    when: live,
    fields: [
      colour('accent', 'Accent'),
      colour('accent2', 'Second accent'),
      { key: 'accentFlow', label: 'Blend', kind: 'choice', options: [['across', 'Left to right'], ['down', 'Top to bottom']] },
      amount('cycle', 'Colour cycling', 'Slowly runs through the rainbow'),
      colour('textColor', 'Names'),
    ],
  },
  {
    title: 'Colours of menus and folders',
    side: 'left',
    when: (t) => !!t.skin,
    fields: [
      colour('accent', 'Accent'),
      colour('accent2', 'Second accent'),
      { key: 'accentFlow', label: 'Blend', kind: 'choice', options: [['across', 'Left to right'], ['down', 'Top to bottom']] },
      colour('textColor', 'Names'),
    ],
  },
  {
    title: 'Glow and light',
    side: 'right',
    when: live,
    fields: [
      pixels('glow', 'Glow size', 0, 48),
      amount('glowStrength', 'Glow strength'),
      amount('innerGlow', 'Inner glow'),
      amount('innerEnds', 'Only at the ends'),
      amount('breathe', 'Breathing', 'The glow swells and fades'),
      amount('lightTop', 'Top edge light'),
      amount('lightBottom', 'Bottom edge light'),
      amount('lightSides', 'Side lights'),
      amount('focus', 'Gather in the middle'),
      amount('heat', 'White-hot edges'),
      amount('sheen', 'Follow the mouse'),
    ],
  },
  {
    title: 'Living effects',
    side: 'right',
    when: live,
    fields: [
      amount('runner', 'Running light', 'Races around the edge'),
      amount('scan', 'Scanning beam'),
      amount('energy', 'Plasma'),
      amount('embers', 'Embers'),
    ],
  },
  {
    title: 'Body',
    side: 'left',
    when: live,
    fields: [
      { key: 'material', label: 'Material', kind: 'choice', options: [['solid', 'Solid'], ['glass', 'Glass'], ['carbon', 'Carbon'], ['metal', 'Metal']] },
      colour('fillTop', 'Top'),
      colour('fillBottom', 'Bottom'),
      amount('fillOpacity', 'Opacity', 'With glass, the strength of its tint'),
      amount('fillTint', 'Tint with accent'),
      { key: 'pattern', label: 'Pattern', kind: 'choice', options: [['none', 'None'], ['grid', 'Grid'], ['hex', 'Hexagons'], ['lines', 'Lines'], ['dots', 'Dots']] },
      amount('patternStrength', 'Pattern strength'),
    ],
  },
  {
    title: 'Glass',
    side: 'left',
    when: (t) => live(t) && t.material === 'glass',
    fields: [
      pixels('blur', 'Blur', 0, 40),
      pixels('bend', 'Bend at the edges', 0, 80),
      amount('fringe', 'Colour fringe'),
    ],
  },
  {
    title: 'Icon plates',
    side: 'right',
    fields: [
      {
        key: 'plate', label: 'Style', kind: 'choice',
        options: [['classic', 'Classic'], ['glass', 'Glass'], ['outline', 'Outline'], ['metal', 'Metal'], ['none', 'None'], ['picture', 'My own pictures']],
      },
      colour('plateColor', 'Colour'),
      { key: 'plateRadius', label: 'Corner size', kind: 'range', min: 0, max: 0.5, step: 0.01, unit: '%' },
      amount('plateEdge', 'Accent edge'),
      amount('gloss', 'Gloss'),
      { key: 'iconSize', label: 'Icon size', kind: 'range', min: 0.5, max: 1.2, step: 0.01, unit: '%' },
      { key: 'fillTiles', label: 'Square icons fill the plate', kind: 'toggle' },
    ],
  },
  {
    title: 'My plate pictures',
    side: 'right',
    when: (t) => t.plate === 'picture',
    fields: [
      { key: 'plateBack', label: 'Behind the icon', kind: 'picture' },
      { key: 'plateFront', label: 'Over the icon', kind: 'picture' },
    ],
  },
  {
    title: 'Shape and frame',
    side: 'left',
    when: live,
    fields: [
      { key: 'shape', label: 'Corners', kind: 'choice', options: [['round', 'Round'], ['squircle', 'Smooth'], ['cut', 'Cut']] },
      pixels('radius', 'Corner size', 0, 50),
      pixels('padX', 'Space at the ends', 8, 80),
      pixels('padY', 'Space above and below', 4, 40),
      pixels('frame', 'Frame width', 0, 20),
      colour('frameTop', 'Frame top'),
      colour('frameBottom', 'Frame bottom'),
      amount('frameTint', 'Tint with accent'),
      amount('bevel', 'Bevel'),
      amount('brushed', 'Brushed metal'),
      amount('rivets', 'Bolts'),
      amount('shadow', 'Shadow'),
    ],
  },
  {
    title: 'Details',
    side: 'right',
    when: live,
    fields: [
      pixels('brackets', 'Corner brackets', 0, 80),
      { key: 'tag', label: 'Name tag', kind: 'text', hint: 'A small label on the top edge' },
    ],
  },
  {
    title: 'Skin picture',
    side: 'left',
    fields: [{ key: 'skin', label: 'Photoshop skin', kind: 'picture', hint: 'Its corners keep their shape at any width' }],
  },
  {
    title: 'Text',
    side: 'right',
    fields: [
      { key: 'font', label: 'Font', kind: 'choice', options: [['Segoe UI', 'Segoe UI'], ['Bahnschrift', 'Bahnschrift'], ['Consolas', 'Consolas'], ['Georgia', 'Georgia']] },
    ],
  },
];
