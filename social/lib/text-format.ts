// "Rich text" for social posts.
//
// Facebook, Instagram, LinkedIn and Pinterest only accept PLAIN text: there is
// no real bold, heading or HTML. What works everywhere is Unicode "styled
// letters" (e.g. 𝗯𝗼𝗹𝗱, 𝘪𝘵𝘢𝘭𝘪𝘤): normal text characters that look styled.
// So formatting here converts letters, and what you see is what gets posted.
//
// Hashtags, @mentions and links are never styled, because styled letters
// would stop them from working as hashtags/mentions/links.

export type TextStyle = "bold" | "italic" | "boldItalic" | "boldSerif" | "mono" | "underline" | "strike";

// First code point of A, a and 0 for each letter-based style (digits optional).
const ALPHABETS: Record<Exclude<TextStyle, "underline" | "strike">, { A: number; a: number; zero?: number }> = {
  bold: { A: 0x1d5d4, a: 0x1d5ee, zero: 0x1d7ec }, // sans-serif bold
  italic: { A: 0x1d608, a: 0x1d622 }, // sans-serif italic
  boldItalic: { A: 0x1d63c, a: 0x1d656 }, // sans-serif bold italic
  boldSerif: { A: 0x1d400, a: 0x1d41a, zero: 0x1d7ce }, // serif bold (headings)
  mono: { A: 0x1d670, a: 0x1d68a, zero: 0x1d7f6 }, // monospace
};
const COMBINING: Partial<Record<TextStyle, string>> = { underline: "̲", strike: "̶" };

// Reverse table: styled character → plain character (for "clear formatting").
const PLAIN = new Map<string, string>();
for (const t of Object.values(ALPHABETS)) {
  for (let i = 0; i < 26; i++) {
    PLAIN.set(String.fromCodePoint(t.A + i), String.fromCharCode(65 + i));
    PLAIN.set(String.fromCodePoint(t.a + i), String.fromCharCode(97 + i));
  }
  if (t.zero) for (let i = 0; i < 10; i++) PLAIN.set(String.fromCodePoint(t.zero + i), String(i));
}

/** Parts that must stay plain: #hashtags, @mentions, links. */
const PROTECTED = /(https?:\/\/[^\s]+|#[\p{L}\p{N}_]+|@[\w.]+)/u;

/** Converts styled letters back to normal letters and removes underline/strike marks. */
export function toPlain(text: string): string {
  return Array.from(text)
    .map((ch) => PLAIN.get(ch) ?? ch)
    .join("")
    .replace(/[̶̲]/g, "");
}

function styleChunk(text: string, style: TextStyle): string {
  const mark = COMBINING[style];
  if (mark) return Array.from(text).map((ch) => (/\s/.test(ch) ? ch : ch + mark)).join("");
  const t = ALPHABETS[style as keyof typeof ALPHABETS];
  return Array.from(text)
    .map((ch) => {
      const c = ch.charCodeAt(0);
      if (c >= 65 && c <= 90) return String.fromCodePoint(t.A + c - 65);
      if (c >= 97 && c <= 122) return String.fromCodePoint(t.a + c - 97);
      if (t.zero !== undefined && c >= 48 && c <= 57) return String.fromCodePoint(t.zero + c - 48);
      return ch;
    })
    .join("");
}

/** Applies a style to text (starting from plain), leaving hashtags, mentions and links untouched. */
export function applyStyle(text: string, style: TextStyle): string {
  return toPlain(text)
    .split(PROTECTED)
    .map((part, i) => (i % 2 === 1 ? part : styleChunk(part, style)))
    .join("");
}

/** True if the text already has exactly this style (so the button should remove it). */
export function hasStyle(text: string, style: TextStyle): boolean {
  if (!/[A-Za-z0-9]/.test(toPlain(text))) return false;
  return applyStyle(text, style) === text;
}

/** Bold-or-not toggle used by toolbar buttons. */
export function toggleStyle(text: string, style: TextStyle): string {
  return hasStyle(text, style) ? toPlain(text) : applyStyle(text, style);
}

export type ListKind = "bullet" | "number";
const BULLET = "• ";
const NUMBERED = /^\d+\.\s/;

/** Turns lines into a bulleted/numbered list, or back into plain lines if they already are. */
export function toggleList(text: string, kind: ListKind): string {
  const lines = text.split("\n");
  const filled = lines.filter((l) => l.trim());
  const already = filled.length > 0 && filled.every((l) => (kind === "bullet" ? l.startsWith(BULLET) : NUMBERED.test(l)));
  let n = 0;
  return lines
    .map((l) => {
      const bare = l.replace(/^• /, "").replace(NUMBERED, "");
      if (!l.trim()) return l;
      if (already) return bare;
      n += 1;
      return kind === "bullet" ? BULLET + bare : `${n}. ${bare}`;
    })
    .join("\n");
}

/** Heading: the whole line in a heading style. */
export function toggleHeading(line: string, level: 1 | 2): string {
  const style: TextStyle = level === 1 ? "bold" : "boldSerif";
  const plain = toPlain(line);
  const wanted = applyStyle(level === 1 ? plain.toUpperCase() : plain, style);
  return line === wanted ? plain : wanted;
}

/** True when the text contains any styled letters (to show a gentle hint). */
export function hasStyledText(text: string): boolean {
  return toPlain(text) !== text;
}
