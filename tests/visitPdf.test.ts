import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfByte, textWidth, visitPdfName, visitToPdf, wrapText } from '../src/lib/visitPdf';
import type { Visit } from '../src/lib/visitLog';

const visit = (over: Partial<Visit> = {}): Visit => ({
  id: 'a',
  date: '2026-03-02',
  facility: 'Sample Gardens',
  lesson_slug: 'week-01',
  lesson_title: 'Calling a friend',
  learners: 8,
  minutes: 150,
  went_well: 'Everyone found the green phone (even Room 2’s group).',
  to_change: '',
  next_step: 'Bring a longer cable.',
  created_at: '2026-03-02T15:00:00Z',
  ...over,
});

async function readPdf(bytes: Uint8Array) {
  const doc = await getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map((i) => ('str' in i ? i.str : '')).join(' '));
  }
  return pages;
}

describe('visit PDF', () => {
  it('maps letters to the PDF letter table', () => {
    expect(pdfByte('A')).toBe(65);
    expect(pdfByte('é')).toBe(0xe9);
    expect(pdfByte('’')).toBe(0x92);
    expect(pdfByte('—')).toBe(0x97);
    expect(pdfByte('😀')).toBe(63);
  });
  it('wraps long text and keeps line breaks', () => {
    const lines = wrapText('one two three four five six seven eight nine ten', 100, 12);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(textWidth(line, 12)).toBeLessThanOrEqual(100);
    expect(wrapText('a\nb', 500, 12)).toEqual(['a', 'b']);
    expect(wrapText('x'.repeat(200), 100, 12).every((l) => textWidth(l, 12) <= 100)).toBe(true);
  });
  it('makes a real PDF a reader can open', async () => {
    const pdf = visitToPdf(visit());
    expect(new TextDecoder().decode(pdf.slice(0, 8))).toBe('%PDF-1.4');
    const [page] = await readPdf(pdf);
    expect(page).toContain('Sample Gardens');
    expect(page).toContain('March 2, 2026');
    expect(page).toContain('Calling a friend');
    expect(page).toContain('2 hours 30 minutes');
    expect(page).toContain('(even Room 2’s group)');
    expect(page).toContain('Nothing written.');
    expect(page).toContain('Page 1 of 1');
  });
  it('spills long notes onto more pages', async () => {
    const long = 'We practiced calling. '.repeat(45);
    const pages = await readPdf(visitToPdf(visit({ went_well: long, to_change: long, next_step: long, learners: null, minutes: null })));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.at(-1)).toContain(`Page ${pages.length} of ${pages.length}`);
    expect(pages[0]).toContain('Not written down');
  });
  it('names the file by date and place', () => {
    expect(visitPdfName(visit())).toBe('visit-2026-03-02-sample-gardens.pdf');
    expect(visitPdfName(visit({ facility: 'Café Rosé / Wing B!' }))).toBe('visit-2026-03-02-cafe-rose-wing-b.pdf');
    expect(visitPdfName(visit({ facility: '' }))).toBe('visit-2026-03-02.pdf');
  });
});
