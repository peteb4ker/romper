/** Letters for the LED matrix, as lists of columns: bit 0 is the top LED */

/**
 * Each character twice: seven LEDs high, with two hex digits a column, then
 * three wide and five high, with a digit a row, its bits left to right
 */
const GLYPHS: Record<string, [tall: string, small: string]> = {
  " ": ["000000", "00000"],
  "-": ["08080808", "00000"],
  ".": ["6060", "00000"],
  "&": ["3649562050", "00000"],
  "0": ["3E5149453E", "75557"],
  "1": ["00427F4000", "26227"],
  "2": ["4261514946", "71747"],
  "3": ["2141454B31", "71717"],
  "4": ["1814127F10", "55711"],
  "5": ["2745454539", "74717"],
  "6": ["3C4A494930", "74757"],
  "7": ["0171090503", "71111"],
  "8": ["3649494936", "75757"],
  "9": ["064949291E", "75717"],
  A: ["7E1111117E", "25755"],
  B: ["7F49494936", "65656"],
  C: ["3E41414122", "34443"],
  D: ["7F4141221C", "65556"],
  E: ["7F49494941", "74747"],
  F: ["7F09090901", "74644"],
  G: ["3E4149497A", "34553"],
  H: ["7F0808087F", "55755"],
  I: ["00417F4100", "72227"],
  J: ["2040413F01", "11152"],
  K: ["7F08142241", "55655"],
  L: ["7F40404040", "44447"],
  M: ["7F020C027F", "57755"],
  N: ["7F0408107F", "65555"],
  O: ["3E4141413E", "25552"],
  P: ["7F09090906", "65644"],
  Q: ["3E4151215E", "25563"],
  R: ["7F09192946", "65655"],
  S: ["4649494931", "34216"],
  T: ["01017F0101", "72222"],
  U: ["3F4040403F", "55557"],
  V: ["1F2040201F", "55552"],
  W: ["3F4038403F", "55775"],
  X: ["6314081463", "55255"],
  Y: ["0708700807", "55222"],
  Z: ["6151494543", "71247"],
};

/** A kit's ID (A0 to Z99) in the 11 columns left of its beat */
export function kitIdColumns(id: string): number[] {
  return id.length > 2 ? columnsOf(id, smallGlyph) : textColumns(id);
}

/** Text as columns, a blank one between letters. Accents are dropped, and
 * characters the font lacks become spaces. */
export function textColumns(text: string): number[] {
  return columnsOf(text, tallGlyph);
}

function columnsOf(text: string, glyph: (char: string) => number[]): number[] {
  const plain = text.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  return Array.from(plain)
    .flatMap((char) => [...glyph(char), 0])
    .slice(0, -1);
}

function smallGlyph(char: string): number[] {
  const rows = Array.from((GLYPHS[char] ?? GLYPHS[" "])[1], Number);
  // Rows 1 to 5, so it's centered in the seven
  return [4, 2, 1].map((bit) =>
    rows.reduce(
      (column, row, y) => (row & bit ? column | (2 << y) : column),
      0,
    ),
  );
}

function tallGlyph(char: string): number[] {
  const hex = (GLYPHS[char] ?? GLYPHS[" "])[0];
  return Array.from({ length: hex.length / 2 }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}
