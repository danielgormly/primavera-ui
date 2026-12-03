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
 * board and pencil graphite). In light mode the event is a ~16% screen tint of the ink
 * on warm cream stock, its text is the same ink pushed dark, and selecting it prints
 * a heavier 35% tint. In dark mode the ink bleeds into black stock (30% heavier when
 * selected) and the text is lifted.
 *
 * Values are pre-computed in OKLCH (fixed lightness per role, ink hue kept) and all
 * pass WCAG AA: text on bg is 7:1 or better, and the same text on the selected bg is
 * 4.5:1 or better (dark yellow is the one exception, so it takes white when selected).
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
  | "teal"
  | "green"
  | "yellow"
  | "orange"
  | "red"
  | "pink"
  | "purple"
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
  { bg: new RGBA(220, 232, 239), text: new RGBA(0, 75, 130), selected: new RGBA(156, 193, 224) },
  { bg: new RGBA(25, 42, 58), text: new RGBA(162, 215, 255), selected: new RGBA(32, 69, 101) });
ink("cornflower", "Riso Cornflower #62A8E5, the MD notebook grid-line blue",
  { bg: new RGBA(230, 240, 245), text: new RGBA(0, 74, 129), selected: new RGBA(185, 215, 241) },
  { bg: new RGBA(38, 52, 65), text: new RGBA(164, 215, 255), selected: new RGBA(56, 84, 110) });
ink("teal", "Riso Teal #00838A",
  { bg: new RGBA(221, 233, 229), text: new RGBA(0, 84, 89), selected: new RGBA(158, 197, 196) },
  { bg: new RGBA(26, 44, 46), text: new RGBA(133, 227, 234), selected: new RGBA(34, 74, 77) });
ink("green", "Riso Green #00A95C",
  { bg: new RGBA(224, 240, 222), text: new RGBA(0, 89, 39), selected: new RGBA(165, 216, 176) },
  { bg: new RGBA(28, 53, 36), text: new RGBA(163, 227, 182), selected: new RGBA(32, 85, 52) });
ink("yellow", "Riso Yellow #FFE800 (30% tint: yellow vanishes at 16%)",
  { bg: new RGBA(254, 248, 199), text: new RGBA(82, 73, 0), selected: new RGBA(254, 243, 156) },
  { bg: new RGBA(61, 58, 31), text: new RGBA(220, 212, 142), selected: new RGBA(114, 106, 39), selectedText: new RGBA(255, 255, 255) });
ink("orange", "Riso Orange #FF6C2F",
  { bg: new RGBA(255, 231, 217), text: new RGBA(126, 38, 0), selected: new RGBA(255, 191, 162) },
  { bg: new RGBA(72, 41, 30), text: new RGBA(255, 190, 164), selected: new RGBA(123, 61, 38) });
ink("red", "Riso Bright Red #F15060, the bookmark-ribbon red",
  { bg: new RGBA(255, 227, 222), text: new RGBA(127, 31, 43), selected: new RGBA(255, 179, 177) },
  { bg: new RGBA(70, 36, 37), text: new RGBA(255, 186, 186), selected: new RGBA(118, 50, 54) });
ink("pink", "Riso Fluorescent Pink #FF48B0",
  { bg: new RGBA(255, 227, 236), text: new RGBA(119, 33, 81), selected: new RGBA(255, 179, 215) },
  { bg: new RGBA(72, 36, 54), text: new RGBA(255, 185, 217), selected: new RGBA(123, 49, 88) });
ink("purple", "Riso Purple #765BA7",
  { bg: new RGBA(232, 226, 235), text: new RGBA(81, 53, 126), selected: new RGBA(190, 178, 212) },
  { bg: new RGBA(41, 36, 52), text: new RGBA(216, 197, 255), selected: new RGBA(70, 59, 92) });
ink("kraft", "Kraft cover board #B8946A",
  { bg: new RGBA(244, 236, 224), text: new RGBA(96, 64, 22), selected: new RGBA(223, 205, 182) },
  { bg: new RGBA(56, 48, 39), text: new RGBA(240, 202, 158), selected: new RGBA(92, 76, 58) });
ink("graphite", "Pencil graphite #7C7F84",
  { bg: new RGBA(233, 232, 228), text: new RGBA(69, 72, 76), selected: new RGBA(193, 194, 193) },
  { bg: new RGBA(43, 43, 44), text: new RGBA(206, 209, 215), selected: new RGBA(68, 68, 71) });
}

export const eventColours = lightEntries.map(([key]) => key);
export const lightEventSchemes = Object.fromEntries(lightEntries) as EventSchemes;
export const darkEventSchemes = Object.fromEntries(darkEntries) as EventSchemes;
