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
   * Creates an RGB instance from an array
   * @param rgb RGB values as [r, g, b] or [r, g, b, a]
   * @returns A new RGB instance
   */
  static fromArray(
    rgb: [number, number, number] | [number, number, number, number],
  ): RGBA {
    return rgb.length === 3
      ? new RGBA(rgb[0], rgb[1], rgb[2])
      : new RGBA(rgb[0], rgb[1], rgb[2], rgb[3]);
  }

  /**
   * Linear interpolation between two colors
   * @param color1 The start color
   * @param color2 The end color
   * @param t The interpolation factor (0-1)
   * @returns A new interpolated RGB color
   */
  static tween(color1: RGBA, color2: RGBA, t: number): RGBA {
    // Ensure t is between 0 and 1
    t = Math.max(0, Math.min(1, t));

    return new RGBA(
      color1.r + (color2.r - color1.r) * t,
      color1.g + (color2.g - color1.g) * t,
      color1.b + (color2.b - color1.b) * t,
      color1.a + (color2.a - color1.a) * t,
    );
  }

  /**
   * Boosts the RGB components by the specified amount
   * @param amount The amount to boost each RGB component by (default = 5)
   * @returns A new RGBA with boosted components
   */
  highlight(amount: number = 15): RGBA {
    return new RGBA(this.r + amount, this.g + amount, this.b + amount, this.a);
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

  /**
   * Converts to array format
   * @returns RGBA values as [r, g, b, a]
   */
  toArray(): [number, number, number, number] {
    return [this.r, this.g, this.b, this.a];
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
 * Each colour starts from a real Riso drum ink (plus two stationery materials: kraft
 * board and pencil graphite). In light mode the event is a clean, bright pastel of the
 * ink (OKLCH lightness ~0.95), its text is near-black with a trace of the ink, and selecting it
 * prints a heavier tint. In dark mode the event is a soft, greyed wash of the ink (a heavier
 * wash when selected) and the text is near-white, carrying just a trace of the ink.
 *
 * Values are pre-computed in OKLCH (fixed lightness per role, ink hue kept) and all
 * pass WCAG AA: text on bg is 7:1 or better (light mode is 13:1+), and the same text on the selected bg is
 * 4.5:1 or better. `selectedText` is there for any scheme that needs to override it.
 */
export interface EventColorScheme {
  bg: RGBA;
  text: RGBA;
  selected?: RGBA; // Selected bg; derived from bg when omitted (see css.ts)
  selectedText?: RGBA; // Text on the selected bg; keeps `text` when omitted
}

export type EventColour =
  | "blue"
  | "cornflower"
  | "green"
  | "yellow"
  | "orange"
  | "red"
  // | "pink"
  // | "purple"
  | "kraft"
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
ink("blue", "Riso Blue #0078BF",
  { bg: new RGBA(218, 233, 255), text: new RGBA(20, 35, 50), selected: new RGBA(170, 206, 236) },
  { bg: new RGBA(41, 52, 61), text: new RGBA(219, 238, 255), selected: new RGBA(61, 82, 102) });
ink("cornflower", "Riso Cornflower #62A8E5, the MD notebook grid-line blue",
  { bg: new RGBA(229, 246, 255), text: new RGBA(20, 35, 50), selected: new RGBA(199, 223, 244) },
  { bg: new RGBA(53, 62, 70), text: new RGBA(220, 238, 255), selected: new RGBA(80, 97, 113) });
ink("green", "Riso Green #00A95C",
  { bg: new RGBA(221, 255, 216), text: new RGBA(21, 38, 25), selected: new RGBA(177, 226, 188) },
  { bg: new RGBA(46, 61, 50), text: new RGBA(221, 241, 226), selected: new RGBA(66, 94, 74) });
ink("yellow", "Riso Yellow #FFE800 (30% tint: yellow vanishes at 16%)",
  { bg: new RGBA(255, 249, 195), text: new RGBA(37, 34, 13), selected: new RGBA(255, 246, 163) },
  { bg: new RGBA(70, 68, 52), text: new RGBA(239, 236, 214), selected: new RGBA(104, 100, 64) });
ink("orange", "Riso Orange #FF6C2F",
  { bg: new RGBA(255, 232, 215), text: new RGBA(48, 28, 21), selected: new RGBA(255, 204, 181) },
  { bg: new RGBA(75, 55, 49), text: new RGBA(254, 229, 220), selected: new RGBA(123, 84, 70) });
ink("red", "Riso Bright Red #F15060, the bookmark-ribbon red",
  { bg: new RGBA(255, 229, 228), text: new RGBA(49, 27, 27), selected: new RGBA(255, 194, 192) },
  { bg: new RGBA(72, 51, 51), text: new RGBA(255, 228, 227), selected: new RGBA(117, 75, 76) });
// ink("pink", "Riso Fluorescent Pink #FF48B0",
//   { bg: new RGBA(255, 235, 247), text: new RGBA(119, 33, 81), selected: new RGBA(255, 179, 215) },
//   { bg: new RGBA(72, 36, 54), text: new RGBA(252, 227, 238), selected: new RGBA(123, 49, 88) });
// ink("purple", "Riso Purple #765BA7",
//   { bg: new RGBA(240, 232, 255), text: new RGBA(81, 53, 126), selected: new RGBA(190, 178, 212) },
//   { bg: new RGBA(41, 36, 52), text: new RGBA(237, 231, 253), selected: new RGBA(70, 59, 92) });
ink("kraft", "Kraft cover board #B8946A",
  { bg: new RGBA(255, 239, 216), text: new RGBA(44, 31, 14), selected: new RGBA(226, 216, 203) },
  { bg: new RGBA(64, 59, 53), text: new RGBA(249, 232, 214), selected: new RGBA(101, 91, 80) });
ink("graphite", "Pencil graphite #7C7F84",
  { bg: new RGBA(243, 243, 243), text: new RGBA(31, 34, 37), selected: new RGBA(205, 206, 205) },
  { bg: new RGBA(53, 53, 54), text: new RGBA(232, 235, 241), selected: new RGBA(82, 82, 83) });
}

export const eventColours = lightEntries.map(([key]) => key);
export const lightEventSchemes = Object.fromEntries(lightEntries) as EventSchemes;
export const darkEventSchemes = Object.fromEntries(darkEntries) as EventSchemes;
