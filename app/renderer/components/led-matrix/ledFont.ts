/** Letters for the LED matrix, as lists of columns: bit 0 is the top LED */

/** Seven LEDs high; each pair of hex digits is a column */
const TALL: Record<string, string> = {
  " ": "000000",
  "-": "08080808",
  ".": "6060",
  "&": "3649562050",
  "0": "3E5149453E",
  "1": "00427F4000",
  "2": "4261514946",
  "3": "2141454B31",
  "4": "1814127F10",
  "5": "2745454539",
  "6": "3C4A494930",
  "7": "0171090503",
  "8": "3649494936",
  "9": "064949291E",
  A: "7E1111117E",
  B: "7F49494936",
  C: "3E41414122",
  D: "7F4141221C",
  E: "7F49494941",
  F: "7F09090901",
  G: "3E4149497A",
  H: "7F0808087F",
  I: "00417F4100",
  J: "2040413F01",
  K: "7F08142241",
  L: "7F40404040",
  M: "7F020C027F",
  N: "7F0408107F",
  O: "3E4141413E",
  P: "7F09090906",
  Q: "3E4151215E",
  R: "7F09192946",
  S: "4649494931",
  T: "01017F0101",
  U: "3F4040403F",
  V: "1F2040201F",
  W: "3F4038403F",
  X: "6314081463",
  Y: "0708700807",
  Z: "6151494543",
};

/** Three LEDs wide and five high; each digit is a row, its bits left to right */
const SMALL: Record<string, string> = {
  "0": "75557",
  "1": "26227",
  "2": "71747",
  "3": "71717",
  "4": "55711",
  "5": "74717",
  "6": "74757",
  "7": "71111",
  "8": "75757",
  "9": "75717",
  A: "25755",
  B: "65656",
  C: "34443",
  D: "65556",
  E: "74747",
  F: "74644",
  G: "34553",
  H: "55755",
  I: "72227",
  J: "11152",
  K: "55655",
  L: "44447",
  M: "57755",
  N: "65555",
  O: "25552",
  P: "65644",
  Q: "25563",
  R: "65655",
  S: "34216",
  T: "72222",
  U: "55557",
  V: "55552",
  W: "55775",
  X: "55255",
  Y: "55222",
  Z: "71247",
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
  const rows = Array.from(SMALL[char] ?? "00000", Number);
  // Rows 1 to 5, so it's centered in the seven
  return [4, 2, 1].map((bit) =>
    rows.reduce(
      (column, row, y) => (row & bit ? column | (2 << y) : column),
      0,
    ),
  );
}

function tallGlyph(char: string): number[] {
  const hex = TALL[char] ?? TALL[" "];
  return Array.from({ length: hex.length / 2 }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}
