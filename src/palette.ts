/**
 * Mid-century splash colors — one per project.
 *
 * `paper` is the odd one out and is not a colour so much as the absence of
 * one: the unprinted sheet. A splash that draws process inks has to sit on
 * it, because subtractive colour is a statement about what the ink takes out
 * of the light the paper sends back, and on a tinted ground it stops being
 * true.
 */
export const POST_PALETTE = {
  vermillion: '#E03A2B',
  orange: '#F15A24',
  yellow: '#F5C400',
  green: '#3D9970',
  teal: '#00A3A0',
  blue: '#2F6FED',
  violet: '#5B4BB7',
  magenta: '#E83A75',
  cobalt: '#0047AB',
  rust: '#B7410E',
  paper: '#FFFFFF',
} as const;

export type PostColor = (typeof POST_PALETTE)[keyof typeof POST_PALETTE];

/** A colour by name, as a standalone post's frontmatter gives it. */
export type PostColorName = keyof typeof POST_PALETTE;

/**
 * The ink a title is printed in on a field of this colour: black on the pale
 * ones, white on the rest. A cassette spine is the splash colour edge to edge
 * with the name set on it, and yellow and paper will not carry white type.
 */
export function inkOn(hex: string): '#000' | '#fff' {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Against white text and black text equally: the crossover sits near 0.18.
  return luminance > 0.18 ? '#000' : '#fff';
}
