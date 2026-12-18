export type Theme = "light" | "dark";

export class RGBA {
  private _str: string | null = null;
  /**
   * Create an RGB color
   * @param r Red component (0-255)
   * @param g Green component (0-255)
   * @param b Blue component (0-255)
   * @param a Alpha component (0-1)
   */
  constructor(
    public r: number,
    public g: number,
    public b: number,
    public a: number = 1,
  ) {
    this.r = Math.round(Math.max(0, Math.min(255, r)));
    this.g = Math.round(Math.max(0, Math.min(255, g)));
    this.b = Math.round(Math.max(0, Math.min(255, b)));
    this.a = Math.max(0, Math.min(1, a));
  }

  /**
   * Converts to CSS color string
   * @returns CSS color string in format 'rgba(r, g, b, a)'
   */
  toString(): string {
    if (this._str === null) {
      this._str = `rgba(${this.r}, ${this.g}, ${this.b}, ${this.a})`;
    }
    return this._str;
  }
}

export interface ColourScheme {
  bg: RGBA;
  hzLine: RGBA;
  vtLine: RGBA;
  color: RGBA;
  labels: RGBA;
  shade: RGBA | string; // Kept as string for alpha values
  now: RGBA;
}

export const lightScheme: ColourScheme = {
  bg: new RGBA(255, 255, 255), // white
  color: new RGBA(0, 0, 0), // #000000
  labels: new RGBA(119, 119, 119), // #777
  hzLine: new RGBA(238, 238, 238), // #eee
  vtLine: new RGBA(221, 221, 221), // #ddd
  shade: new RGBA(247, 247, 247), // #f7f7f7
  now: new RGBA(247, 32, 75, 1),
};

export const darkScheme: ColourScheme = {
  bg: new RGBA(0, 0, 0), // black
  color: new RGBA(255, 255, 255), // #fff
  labels: new RGBA(119, 119, 119), // #777
  hzLine: new RGBA(34, 34, 34), // #222
  vtLine: new RGBA(34, 34, 34), // #222
  shade: new RGBA(17, 17, 17, 0.67), // Converted from "#111111aa"
  now: new RGBA(247, 32, 75, 1),
};

/**
 * Event palette: risograph inks printed on notebook paper.
 *
 * Each colour starts from a real Riso drum ink, except purple (a chosen periwinkle) and
 * graphite (pencil lead). In light mode the event is a clean, bright pastel of the
 * ink (OKLCH lightness ~0.95) with black text. Each scheme's `selected` is a heavier tint
 * of it: the pill is a fuller version of the light scheme's tint, and a selected event is
 * flooded with that pill colour, in both themes (see css.ts). In dark mode the event is a
 * darker version of the tint with white text: its hue and 20% of its chroma at OKLCH
 * lightness 0.33. The dark schemes' `selected` (lightness 0.45) is only a fallback, for a
 * light scheme without one.
 *
 * Values are pre-computed in OKLCH (fixed lightness per role, ink hue kept). Unselected text
 * on its bg is 7:1 or better before the 30% text tint in css.ts. `selectedText` is there for
 * any scheme that needs to override the selected text.
 */
export interface EventColorScheme {
  bg: RGBA;
  text: RGBA;
  selected?: RGBA; // Tint the pill and selected fill are made from (the light scheme's is used in both themes); derived from bg when omitted (see css.ts)
  pill?: RGBA; // Pill and selected fill, given outright; the light scheme's is used in both themes
  selectedText?: RGBA; // Text on the selected fill; when omitted, `text` in light mode and black in dark
}

export type EventColour =
  | "purple"
  | "cornflower"
  | "green"
  | "yellow"
  | "orange"
  | "red"
  // | "pink"
  | "graphite";

export type EventSchemes = Record<EventColour, EventColorScheme>;

const lightEntries: [EventColour, EventColorScheme][] = [];
const darkEntries: [EventColour, EventColorScheme][] = [];
const ink = (
  key: EventColour,
  _source: string, // What the colour is drawn from; documentation only
  light: EventColorScheme,
  dark: EventColorScheme,
) => {
  lightEntries.push([key, light]);
  darkEntries.push([key, dark]);
};

// prettier-ignore
{
ink("purple", "Periwinkle #CCD1FB (the pill) on ghost white #F8F8FF",
  { bg: new RGBA(248, 248, 255), text: new RGBA(0, 0, 0), selected: new RGBA(204, 209, 251) },
  { bg: new RGBA(52, 53, 59), text: new RGBA(255, 255, 255), selected: new RGBA(84, 85, 92) });
ink("cornflower", "Riso Cornflower #62A8E5, the MD notebook grid-line blue",
  { bg: new RGBA(235, 248, 255), text: new RGBA(0, 0, 0), selected: new RGBA(209, 229, 247) },
  { bg: new RGBA(50, 54, 57), text: new RGBA(255, 255, 255), selected: new RGBA(82, 86, 89) });
ink("green", "Riso Green #00A95C",
  { bg: new RGBA(229, 255, 226), text: new RGBA(0, 0, 0), selected: new RGBA(189, 231, 198) },
  { bg: new RGBA(48, 56, 50), text: new RGBA(255, 255, 255), selected: new RGBA(80, 88, 81) });
ink("yellow", "Riso Yellow #FFE800 (30% tint: yellow vanishes at 16%)",
  { bg: new RGBA(255, 251, 213), text: new RGBA(0, 0, 0), selected: new RGBA(255, 248, 184), pill: new RGBA(255, 236, 79) },
  { bg: new RGBA(55, 54, 42), text: new RGBA(255, 255, 255), selected: new RGBA(87, 86, 73) });
ink("orange", "Riso Orange #FF6C2F",
  { bg: new RGBA(255, 235, 221), text: new RGBA(0, 0, 0), selected: new RGBA(254, 213, 195) },
  { bg: new RGBA(59, 51, 48), text: new RGBA(255, 255, 255), selected: new RGBA(92, 83, 79) });
ink("red", "Riso Bright Red #F15060, the bookmark-ribbon red",
  { bg: new RGBA(255, 233, 232), text: new RGBA(0, 0, 0), selected: new RGBA(255, 204, 202) },
  { bg: new RGBA(60, 51, 50), text: new RGBA(255, 255, 255), selected: new RGBA(93, 82, 82) });
// ink("pink", "Riso Fluorescent Pink #FF48B0",
//   { bg: new RGBA(255, 235, 247), text: new RGBA(0, 0, 0), selected: new RGBA(255, 179, 215) },
//   { bg: new RGBA(72, 36, 54), text: new RGBA(255, 255, 255), selected: new RGBA(123, 49, 88) });
ink("graphite", "Pencil graphite #7C7F84",
  { bg: new RGBA(246, 246, 246), text: new RGBA(0, 0, 0), selected: new RGBA(212, 212, 212) },
  { bg: new RGBA(53, 53, 53), text: new RGBA(255, 255, 255), selected: new RGBA(85, 85, 85) });
}

export const eventColours = lightEntries.map(([key]) => key);
export const lightEventSchemes = Object.fromEntries(lightEntries) as EventSchemes;
export const darkEventSchemes = Object.fromEntries(darkEntries) as EventSchemes;
