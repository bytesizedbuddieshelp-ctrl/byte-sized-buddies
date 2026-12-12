// Turns one visit from the visit log into a PDF file, right in the owner's browser.
// No PDF package is needed: a text-only PDF is a short, plain file, so we write it by hand.
// It uses Helvetica, which every PDF reader has built in, so no font is packed into the file.
import { formatMinutes, type Visit } from './visitLog';
import { adminCopy } from '../content/adminCopy';

const words = adminCopy.visits.pdfFile;

// ---- Letters and their widths ----

// Widths of Helvetica and Helvetica-Bold for the letters from space (32) to ~ (126), in 1/1000 of the font size.
// These come from the standard font metrics every PDF reader uses, so line wrapping matches what is drawn.
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

// Curly quotes, dashes and a few other common marks have their own spots in the PDF's letter table.
const SPECIAL: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };

/** The byte for one letter in the PDF's letter table. Anything it cannot show (like emoji) becomes "?". */
export function pdfByte(ch: string): number {
  const code = ch.codePointAt(0) ?? 63;
  if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) return code;
  return SPECIAL[ch] ?? 63;
}

function letterWidth(byte: number, bold: boolean): number {
  if (byte >= 32 && byte <= 126) return (bold ? BOLD : REGULAR)[byte - 32];
  if (byte === 0x91 || byte === 0x92) return bold ? 278 : 222;
  if (byte === 0x97) return 1000;
  return 556;
}

export function textWidth(text: string, size: number, bold = false): number {
  let total = 0;
  for (const ch of text) total += letterWidth(pdfByte(ch), bold);
  return (total * size) / 1000;
}

/** Breaks text into lines that fit `width`. Keeps the writer's own line breaks. A word too long for a line is cut. */
export function wrapText(text: string, width: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (let word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (textWidth(tryLine, size, bold) <= width) {
        line = tryLine;
        continue;
      }
      if (line) lines.push(line);
      // A word wider than the whole line is cut into pieces that fit.
      while (textWidth(word, size, bold) > width) {
        let cut = 1;
        const letters = [...word];
        while (cut < letters.length && textWidth(letters.slice(0, cut + 1).join(''), size, bold) <= width) cut++;
        lines.push(letters.slice(0, cut).join(''));
        word = letters.slice(cut).join('');
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

/** Text inside a PDF string: ( ) and \ need a backslash, and letters past 126 are written as octal codes. */
function pdfString(text: string): string {
  let out = '';
  for (const ch of text) {
    const byte = pdfByte(ch);
    if (byte === 40 || byte === 41 || byte === 92) out += `\\${String.fromCharCode(byte)}`;
    else if (byte > 126) out += `\\${byte.toString(8).padStart(3, '0')}`;
    else out += String.fromCharCode(byte);
  }
  return out;
}

// ---- Page layout ----

const PAGE_W = 612; // US Letter, 8.5 x 11 inches, in points (72 to an inch)
const PAGE_H = 792;
const MARGIN = 60;
const TEXT_W = PAGE_W - MARGIN * 2;
const BOTTOM = MARGIN + 30; // leaves room for the footer
const FOREST = '0.184 0.365 0.314'; // #2F5D50, the brand green
const INK = '0.133 0.133 0.133'; // #222222
const GREY = '0.4 0.4 0.4';

interface Run {
  text: string;
  x: number;
  y: number;
  size: number;
  bold: boolean;
  color: string;
}

/** Lays out text on pages, top to bottom, starting a new page when one fills up. */
class Layout {
  pages: Run[][] = [[]];
  lines: { page: number; y: number; color: string; width: number }[] = [];
  y = PAGE_H - MARGIN;

  private room(height: number) {
    if (this.y - height < BOTTOM) {
      this.pages.push([]);
      this.y = PAGE_H - MARGIN;
    }
  }

  text(text: string, size: number, opts: { bold?: boolean; color?: string; gap?: number } = {}) {
    const bold = opts.bold ?? false;
    const leading = size * 1.35;
    for (const line of wrapText(text, TEXT_W, size, bold)) {
      this.room(leading);
      this.y -= leading;
      this.pages[this.pages.length - 1].push({ text: line, x: MARGIN, y: this.y + size * 0.3, size, bold, color: opts.color ?? INK });
    }
    this.y -= opts.gap ?? 0;
  }

  /** A label in bold and its value on the same line, like "Learners: 8". */
  pair(label: string, value: string, size: number) {
    const labelText = `${label}: `;
    const indent = textWidth(labelText, size, true);
    const leading = size * 1.35;
    const lines = wrapText(value, TEXT_W - indent, size);
    lines.forEach((line, i) => {
      this.room(leading);
      this.y -= leading;
      const page = this.pages[this.pages.length - 1];
      if (i === 0) page.push({ text: labelText, x: MARGIN, y: this.y + size * 0.3, size, bold: true, color: INK });
      page.push({ text: line, x: MARGIN + indent, y: this.y + size * 0.3, size, bold: false, color: INK });
    });
  }

  rule(color: string, width: number, gap: number) {
    this.room(gap * 2);
    this.y -= gap;
    this.lines.push({ page: this.pages.length - 1, y: this.y, color, width });
    this.y -= gap;
  }

  space(height: number) {
    this.y -= height;
  }
}

// ---- Writing the file ----

/** Puts the pages together as a PDF file (as bytes). Every letter here fits in one byte. */
function buildPdf(layout: Layout, footer: string): Uint8Array {
  const count = layout.pages.length;
  const objects: string[] = [];
  // 1 catalog, 2 page list, 3 regular font, 4 bold font, then a page and its drawing for each page.
  const pageIds = layout.pages.map((_, i) => 5 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${count} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  layout.pages.forEach((runs, i) => {
    const ops: string[] = [];
    for (const line of layout.lines.filter((l) => l.page === i)) {
      ops.push(`${line.color} RG ${line.width} w ${MARGIN} ${line.y.toFixed(2)} m ${PAGE_W - MARGIN} ${line.y.toFixed(2)} l S`);
    }
    const foot = [...runs];
    const pageLabel = words.page(i + 1, count);
    foot.push({ text: footer, x: MARGIN, y: MARGIN - 10, size: 9, bold: false, color: GREY });
    foot.push({ text: pageLabel, x: PAGE_W - MARGIN - textWidth(pageLabel, 9), y: MARGIN - 10, size: 9, bold: false, color: GREY });
    for (const r of foot) {
      ops.push(`BT /${r.bold ? 'F2' : 'F1'} ${r.size} Tf ${r.color} rg ${r.x.toFixed(2)} ${r.y.toFixed(2)} Td (${pdfString(r.text)}) Tj ET`);
    }
    const stream = ops.join('\n');
    objects[pageIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`;
    objects[pageIds[i] + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

// ---- The visit page ----

/** "2026-03-02" becomes "March 2, 2026". */
export function visitDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
}

/** One visit as a PDF file, ready to download. */
export function visitToPdf(visit: Visit): Uint8Array {
  const page = new Layout();
  const w = words;
  page.text(w.header, 11, { bold: true, color: FOREST, gap: 6 });
  page.text(visit.facility || adminCopy.visits.title, 24, { bold: true, color: FOREST });
  page.text(visitDate(visit.date), 14, { color: INK, gap: 4 });
  page.rule(FOREST, 2, 8);

  page.pair(w.lesson, visit.lesson_title || w.noLesson, 12);
  page.pair(w.learners, visit.learners === null ? w.notWritten : String(visit.learners), 12);
  page.pair(w.time, visit.minutes === null ? w.notWritten : formatMinutes(visit.minutes), 12);
  page.space(10);

  const notes: [string, string][] = [
    [w.wentWell, visit.went_well],
    [w.toChange, visit.to_change],
    [w.nextStep, visit.next_step],
  ];
  for (const [heading, body] of notes) {
    page.rule('0.85 0.85 0.85', 0.75, 6);
    page.text(heading, 14, { bold: true, color: FOREST, gap: 2 });
    page.text(body.trim() || w.empty, 12, { color: body.trim() ? INK : GREY, gap: 6 });
  }

  return buildPdf(page, w.footer);
}

/** A file name like "visit-2026-03-02-sample-gardens.pdf". */
export function visitPdfName(visit: Visit): string {
  const place = visit.facility
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `visit-${visit.date}${place ? `-${place}` : ''}.pdf`;
}
