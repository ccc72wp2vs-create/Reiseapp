import { describe, expect, it } from 'vitest';
import { buildPdf, pdfString, PdfWriter } from '../../shared/pdf';

describe('tiny pdf writer', () => {
  it('encodes German text and € in WinAnsi and escapes parentheses', () => {
    expect(pdfString('Übernachtung (Krabi) – 12,00 €')).toBe('(Übernachtung \\(Krabi\\) \u0096 12,00 \u0080)');
    expect(pdfString('John → Lilli')).toBe('(John -> Lilli)');
  });
  it('builds a valid-looking multi-page file with a correct xref offset', () => {
    const w = new PdfWriter();
    for (let i = 0; i < 80; i++) w.row(`Zeile ${i}`, `${i},00 €`);
    expect(w.pages.length).toBeGreaterThan(1);
    const bytes = buildPdf(w.pages, 'Test');
    const s = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe('xref');
    expect(s).toContain(`/Count ${w.pages.length}`);
  });
});
