// A look is a flat list of settings. A theme file only holds what differs from these defaults, and Style Studio builds
// its controls from the sections below, so adding a setting here is all it takes to make it adjustable.
import { DESIGN_SIZE } from '../dock/layout';

export type Shape = 'round' | 'squircle' | 'cut';
export type Material = 'solid' | 'glass' | 'carbon' | 'metal';
export type Pattern = 'none' | 'grid' | 'hex' | 'lines' | 'dots' | 'screen';
/** What the two ends of the bar are made of. */
export type Ends = 'none' | 'armour' | 'steel' | 'blade' | 'casing' | 'corners' | 'terminal' | 'spear' | 'arrow' | 'lens' | 'core' | 'beat' | 'crown';
/** Ends that are a frame around the whole bar as well, with an outline of their own. The last five are those of the CurseX looks. */
const frames: readonly Ends[] = ['spear', 'arrow', 'lens', 'core', 'beat', 'crown'];
export const isFramed = (t: Theme) => frames.includes(t.ends);
/** A small drawing beside the icons. */
export type Mark = 'none' | 'slashes' | 'dots' | 'prompt' | 'meter';
/** What the gauges for processor, graphics and memory look like: on a plate like an icon, or as an instrument of their own that is wider. */
export type GaugeStyle = 'plate' | 'ring' | 'halo' | 'housing';
export type PlateStyle = 'classic' | 'glass' | 'outline' | 'metal' | 'socket' | 'bezel' | 'crystal' | 'screen' | 'none' | 'picture';
export type HoverLight = 'none' | 'glow' | 'ring' | 'rim' | 'beam' | 'shine' | 'sparks' | 'glitch';
/** What stands between two groups of icons. */
export type Divider = 'light' | 'groove' | 'dots' | 'slashes' | 'space';
/** The same in words. */
export const dividers: [Divider, string][] = [['light', 'Light'], ['groove', 'Groove'], ['dots', 'Dots'], ['slashes', 'Slashes'], ['space', 'Only a space']];
/** What lights up on the icon under the mouse, in words. */
export const hoverLights: [HoverLight, string][] = [
  ['none', 'None'], ['glow', 'Glow'], ['ring', 'Neon ring'], ['rim', 'Hot rim'], ['beam', 'Spotlight'], ['shine', 'Shine'], ['sparks', 'Sparks'], ['glitch', 'Glitch'],
];

export interface Theme {
  id: string;
  name: string;
  builtIn?: boolean;
  /** Looks that come with the dock and are listed in a section of their own. */
  group?: 'cursex' | 'special';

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

  ends: Ends;
  markLeft: Mark;
  markRight: Mark;
  /** A picture at the left end: one that comes with the dock ("@curse-x", "@cursex", "@shadegpt"), or a file of yours. */
  logo: string;
  /** More space at the left end than at the right, for a logo that is wider than the ends. */
  logoRoom: number;
  strips: number;

  brackets: number;
  tag: string;

  runner: number;
  scan: number;
  energy: number;
  embers: number;
  veils: number;
  electric: number;
  rain: number;
  speed: number;

  hoverLight: HoverLight;
  hoverStrength: number;
  guide: number;
  pulse: number;
  /** A ring of light that opens around an app when it is started. */
  portal: number;

  plate: PlateStyle;
  plateColor: string;
  plateRadius: number;
  plateShape: 'bar' | Shape;
  plateEdge: number;
  /** Each plate's edge has the colour the bar has at that place, instead of all having the accent. */
  plateFlow: boolean;
  gloss: number;
  iconSize: number;
  /** Icons in shades of the accent, like on a screen with one colour. */
  iconTint: number;
  /** Icons that are full squares themselves cover the whole plate, like on a phone. */
  fillTiles: boolean;
  plateBack: string;
  plateFront: string;
  gauge: GaugeStyle;
  divider: Divider;

  font: string;
  textColor: string;
  /** Names of icons in a card that points to its icon, instead of a plain one. */
  bubble: boolean;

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

  ends: 'none',
  markLeft: 'none',
  markRight: 'none',
  logo: '',
  logoRoom: 0,
  strips: 0,

  brackets: 0,
  tag: '',

  runner: 0,
  scan: 0,
  energy: 0,
  embers: 0,
  veils: 0,
  electric: 0,
  rain: 0,
  speed: 1,

  hoverLight: 'none',
  hoverStrength: 1,
  guide: 0,
  pulse: 0,
  portal: 0,

  plate: 'classic',
  plateColor: '#272727',
  plateRadius: 0,
  plateShape: 'bar',
  plateEdge: 0,
  plateFlow: false,
  gloss: 1,
  iconSize: 1,
  iconTint: 0,
  fillTiles: false,
  plateBack: '',
  plateFront: '',
  gauge: 'plate',
  divider: 'light',

  font: 'Segoe UI',
  textColor: '#ffffff',
  bubble: false,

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
  !t.skin && [t.cycle, t.breathe, t.runner, t.scan, t.energy, t.embers, t.veils, t.electric, t.rain].some((amount) => amount > 0);

/**
 * The same look with its animations turned down, from 1 (as it was made) to 0 (nothing moves by itself): lights that only
 * live from moving fade away, what fills the bar stays visible, and all of it slows down.
 */
export function calmed(t: Theme, intensity: number): Theme {
  if (intensity >= 1) return t;
  const soft = 0.45 + 0.55 * intensity;
  return {
    ...t, speed: t.speed * (0.35 + 0.65 * intensity), cycle: intensity > 0 ? t.cycle : 0,
    breathe: t.breathe * intensity, runner: t.runner * intensity, scan: t.scan * intensity, electric: t.electric * intensity,
    rain: t.rain * intensity, embers: t.embers * intensity, pulse: t.pulse * intensity, portal: t.portal * intensity,
    energy: t.energy * soft, veils: t.veils * soft, hoverStrength: t.hoverStrength * soft,
  };
}

/** The list of looks, in the order people get to see it: a family, the showpieces, the others, and the ones they made themselves. */
export const lookGroups = (looks: Theme[]) => ([
  { title: 'CurseX', special: true, looks: looks.filter((t) => t.group === 'cursex') },
  { title: 'Special styles', special: true, looks: looks.filter((t) => t.group === 'special') },
  { title: 'More looks', special: false, looks: looks.filter((t) => t.builtIn && !t.group) },
  { title: 'Yours', special: false, looks: looks.filter((t) => !t.builtIn) },
]).filter((group) => group.looks.length > 0);

/** A folder's panel wears the same look, without the things that only suit a long bar. */
export function panelLook(t: Theme): Theme {
  // A skin picture has the wrong proportions for a panel, so that one is drawn, in the skin's colours.
  if (t.skin) t = completeTheme({ id: t.id, accent: t.accent, accent2: t.accent2, accentFlow: t.accentFlow, focus: 0.5, innerEnds: 0, radius: 6 });
  return {
    ...t, tag: '', logo: '', logoRoom: 0, gauge: 'plate', ends: t.ends === 'corners' || t.ends === 'terminal' ? t.ends : 'none', markLeft: 'none', markRight: 'none',
    strips: 0, guide: 0, pulse: 0, portal: 0, embers: 0, scan: 0, sheen: 0, electric: 0, rain: 0, veils: t.veils * 0.35, energy: t.energy * 0.6,
    brackets: Math.min(t.brackets, 24), radius: Math.min(t.radius, 34),
    frame: Math.min(t.frame, 6), rivets: t.ends === 'none' ? t.rivets : 0,
    ...(t.ends === 'casing' && { frame: 6, frameTint: 0, bevel: 0.6 }), // or a screen would be just a green square
    ...(isFramed(t) && t.ends !== 'spear' && { frame: 2, frameTop: '#a9a9b0', frameBottom: '#4a474c' }), // a thin rim, like that of the plates
  };
}

/** How far a look reaches past the edge of the bar, in pixels: nothing may be drawn further out. */
export function reach(t: Theme, scale = 1) {
  if (t.skin) return { side: 0, top: 0, bottom: 0 };
  const glow = t.glowStrength > 0 ? t.glow : 0;
  const around = Math.max(
    glow,
    t.shadow > 0 ? 18 : 0,
    t.brackets > 0 ? 13 : 0,
    t.runner > 0 ? 14 : 0,
    t.scan > 0 ? 12 : 0,
    t.ends === 'corners' || t.ends === 'terminal' || isFramed(t) ? 16 : 0,
    1,
  );
  const side = Math.max(around, t.ends === 'beat' ? 28 : isFramed(t) ? 23 : 0); // its points are where its light and its shadow meet
  const top = Math.max(around, t.embers > 0 ? EMBER_RISE : 0, t.tag ? 12 : 0, t.strips > 0 ? LAMP : 0, pulseRise(t));
  const bottom = Math.max(around, t.shadow > 0 ? 28 : 0, t.strips > 0 || t.guide > 0 ? LAMP : 0, t.electric > 0 ? 14 : 0);
  return { side: Math.ceil(side * scale), top: Math.ceil(top * scale), bottom: Math.ceil(bottom * scale) };
}

const LAMP = 20;
export const EMBER_RISE = 46;
/** How far the bars beside a look with a pulse rise above it, their light included. */
export const pulseRise = (t: Theme) => (t.ends === 'beat' && !t.skin ? 42 * drawnScale(t) : 0);

/** The spear was drawn 109 pixels high, together with the emblem that belongs to it. How much larger it is here. */
export const spearScale = (t: Theme, scale = 1) => ((DESIGN_SIZE + 2 * t.padY) / 109) * scale;

/** The CurseX frames were drawn 88 pixels high, and so was their logo. How much larger they are here. */
export const drawnScale = (t: Theme, scale = 1) => ((DESIGN_SIZE + 2 * t.padY) / 88) * scale;

/**
 * A logo that is taller than the bar: where it is, measured from the bar's upper left corner. It has an area of its own, or
 * the desktop beside it could not be clicked all along the bar.
 */
export function crest(t: Theme, scale = 1) {
  if (t.skin || t.logo !== '@shadegpt' || t.logoRoom < EMBLEM_ROOM) return null;
  const k = spearScale(t, scale);
  return { x: Math.floor(34 * k), y: Math.floor(-44 * k), width: Math.ceil(182 * k), height: Math.ceil(187 * k) };
}

/** The ShadeGPT logo needs this much room for its emblem, and this much for its lettering as well. */
export const EMBLEM_ROOM = 150, LETTERING_ROOM = 400;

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

const hoverLight: Field = { key: 'hoverLight', label: 'Light on the icon', kind: 'choice', options: hoverLights };
const hoverStrength = amount('hoverStrength', 'How bright');
const marks: [string, string][] = [['none', 'None'], ['slashes', 'Slashes'], ['dots', 'Dots'], ['prompt', 'Prompt'], ['meter', 'Level meter']];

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
      amount('strips', 'Lamps in the edges'),
    ],
  },
  {
    title: 'Hover effects',
    side: 'right',
    when: live,
    fields: [
      hoverLight,
      hoverStrength,
      amount('sheen', 'Light follows the mouse'),
      amount('guide', 'Lamp follows the icons', 'It waits in the middle and glides to the icon under the mouse'),
      amount('pulse', 'Wave of light on a click'),
      amount('portal', 'Portal when an app starts', 'A ring of light opens around its icon'),
    ],
  },
  { title: 'Hover effects', side: 'right', when: (t) => !!t.skin, fields: [hoverLight, hoverStrength] },
  {
    title: 'Living effects',
    side: 'right',
    when: live,
    fields: [
      amount('runner', 'Running light', 'Races around the edge'),
      amount('scan', 'Scanning beam'),
      amount('electric', 'Electricity', 'Crackles along the lower edge'),
      amount('energy', 'Plasma'),
      amount('veils', 'Veils of light', 'Sway at both ends, like an aurora'),
      amount('rain', 'Falling code'),
      amount('embers', 'Embers'),
      { key: 'speed', label: 'Speed', kind: 'range', min: 0.2, max: 2, step: 0.05, unit: '%', hint: 'Of everything that moves by itself' },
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
      { key: 'pattern', label: 'Pattern', kind: 'choice', options: [['none', 'None'], ['grid', 'Grid'], ['hex', 'Hexagons'], ['lines', 'Lines'], ['dots', 'Dots'], ['screen', 'Old screen']] },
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
        options: [['classic', 'Classic'], ['glass', 'Glass'], ['outline', 'Outline'], ['metal', 'Metal'], ['socket', 'Socket'], ['bezel', 'Steel rim'], ['crystal', 'Crystal'], ['screen', 'Screen'],
          ['none', 'None'], ['picture', 'My own pictures']],
      },
      colour('plateColor', 'Colour'),
      { key: 'plateRadius', label: 'Corner size', kind: 'range', min: 0, max: 0.5, step: 0.01, unit: '%' },
      { key: 'plateShape', label: 'Corners', kind: 'choice', options: [['bar', 'Like the bar'], ['round', 'Round'], ['squircle', 'Smooth'], ['cut', 'Cut']] },
      amount('plateEdge', 'Accent edge'),
      { key: 'plateFlow', label: 'Edges follow the blend', kind: 'toggle', hint: 'With two accents: each plate in the colour of its place' },
      amount('gloss', 'Gloss'),
      { key: 'iconSize', label: 'Icon size', kind: 'range', min: 0.5, max: 1.2, step: 0.01, unit: '%' },
      amount('iconTint', 'Icons in the accent colour'),
      { key: 'fillTiles', label: 'Square icons fill the plate', kind: 'toggle' },
      { key: 'gauge', label: 'Gauges', kind: 'choice', hint: 'For the processor, the graphics card and the memory', options: [['plate', 'On a plate'], ['ring', 'Ring'], ['halo', 'Ring of light'], ['housing', 'In steel']] },
      { key: 'divider', label: 'Dividers between them', kind: 'choice', options: dividers },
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
      pixels('padX', 'Space at the ends', 8, 150),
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
    title: 'Ends',
    side: 'left',
    when: live,
    fields: [
      {
        key: 'ends', label: 'Made of', kind: 'choice', hint: 'They fill the space at the ends, so give them some',
        options: [['none', 'Nothing'], ['armour', 'Armour'], ['steel', 'Steel'], ['blade', 'Blade'], ['casing', 'Casing'], ['corners', 'Bright corners'], ['terminal', 'Terminal'], ['spear', 'Spear'],
          ['arrow', 'Arrow of light'], ['lens', 'Lens'], ['core', 'Bolted steel'], ['beat', 'Pulse bars'], ['crown', 'Silver points']],
      },
      { key: 'markLeft', label: 'Drawing on the left', kind: 'choice', options: marks },
      { key: 'markRight', label: 'Drawing on the right', kind: 'choice', options: marks },
    ],
  },
  {
    title: 'Logo',
    side: 'left',
    when: live,
    fields: [
      { key: 'logo', label: 'At the left end', kind: 'picture' },
      pixels('logoRoom', 'More room for it', 0, 480),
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
      { key: 'bubble', label: 'Names point to their icon', kind: 'toggle' },
    ],
  },
];
