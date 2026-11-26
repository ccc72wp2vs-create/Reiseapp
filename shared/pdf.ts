/**
 * Tiny dependency-free PDF writer for simple text reports (A4, Helvetica,
 * WinAnsi encoding: umlauts, €, „“ and – work; other characters are replaced).
 * Enough for the "Endabrechnung" – no images, no wrapping beyond what the
 * caller does.
 */

const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
const REPLACE: Record<string, string> = { '→': '->', '−': '-', ' ': ' ', ' ': ' ', '฿': 'THB ', '★': '*' };

/** PDF string literal (WinAnsi bytes, escaped). */
export function pdfString(text: string): string {
  let out = '';
  for (const ch of [...text].map((c) => REPLACE[c] ?? c).join('')) {
    const cp = ch.codePointAt(0)!;
    const b = cp < 0x80 || (cp >= 0xa0 && cp <= 0xff) ? cp : (CP1252[cp] ?? 0x3f);
    const c = String.fromCharCode(b);
    out += c === '(' || c === ')' || c === '\\' ? `\\${c}` : b < 0x20 ? ' ' : c;
  }
  return `(${out})`;
}

// Helvetica advance widths (1/1000 em) for the characters used in amounts.
const W: Record<string, number> = { ' ': 278, ',': 278, '.': 278, '-': 333, '+': 584, '€': 556, ' ': 278 };
export const textWidth = (s: string, size: number) => ([...s].reduce((a, c) => a + (W[c] ?? (/[0-9]/.test(c) ? 556 : 556)), 0) * size) / 1000;

export interface PdfText {
  x: number;
  y: number;
  text: string;
  size?: number;
  bold?: boolean;
  /** 0 = black … 1 = white */
  gray?: number;
  align?: 'left' | 'right';
}
export interface PdfLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  gray?: number;
}
export interface PdfPage {
  texts: PdfText[];
  lines: PdfLine[];
}

export const A4 = { width: 595.28, height: 841.89 };

/** Builds the PDF file as bytes. Coordinates: points, origin top-left. */
export function buildPdf(pages: PdfPage[], title = 'Dokument'): Uint8Array<ArrayBuffer> {
  const objs: string[] = [];
  const add = (s: string) => {
    objs.push(s);
    return objs.length;
  };
  const catalog = add('');
  const pagesObj = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontB = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const p of pages) {
    const ops: string[] = [];
    for (const l of p.lines) ops.push(`${(l.gray ?? 0.85).toFixed(2)} G 0.7 w ${l.x1.toFixed(2)} ${(A4.height - l.y1).toFixed(2)} m ${l.x2.toFixed(2)} ${(A4.height - l.y2).toFixed(2)} l S`);
    for (const tx of p.texts) {
      const size = tx.size ?? 10;
      const x = tx.align === 'right' ? tx.x - textWidth(tx.text, size) : tx.x;
      ops.push(`BT /${tx.bold ? 'F2' : 'F1'} ${size} Tf ${(tx.gray ?? 0).toFixed(2)} g ${x.toFixed(2)} ${(A4.height - tx.y).toFixed(2)} Td ${pdfString(tx.text)} Tj ET`);
    }
    const content = ops.join('\n');
    const stream = add(`<< /Length ${latin1Length(content)} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] /Resources << /Font << /F1 ${font} 0 R /F2 ${fontB} 0 R >> >> /Contents ${stream} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfString(title)} /Producer (TRAVIO) >>`);

  let out = '%PDF-1.4\n%âãÏÓ\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(latin1Length(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = latin1Length(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

// All content is already reduced to single-byte characters.
const latin1Length = (s: string) => s.length;

/** Simple flowing layout helper: keeps a cursor and starts new pages. */
export class PdfWriter {
  pages: PdfPage[] = [{ texts: [], lines: [] }];
  y = 56;
  readonly left = 48;
  readonly right = A4.width - 48;
  private get page() {
    return this.pages[this.pages.length - 1];
  }
  ensure(space: number) {
    if (this.y + space > A4.height - 48) {
      this.pages.push({ texts: [], lines: [] });
      this.y = 56;
    }
  }
  text(t: Omit<PdfText, 'y'> & { y?: number }) {
    this.page.texts.push({ ...t, y: t.y ?? this.y });
  }
  row(left: string, right: string, opts: { size?: number; bold?: boolean; gray?: number; indent?: number } = {}) {
    const size = opts.size ?? 10;
    this.ensure(size + 6);
    this.text({ x: this.left + (opts.indent ?? 0), text: left, size, bold: opts.bold, gray: opts.gray });
    if (right) this.text({ x: this.right, text: right, size, bold: opts.bold, gray: opts.gray, align: 'right' });
    this.y += size + 6;
  }
  /** Thin line between two rows (y is the next baseline, so draw above it). */
  rule(gap = 8) {
    this.ensure(gap * 2 + 12);
    const lineY = this.y - 4;
    this.page.lines.push({ x1: this.left, y1: lineY, x2: this.right, y2: lineY });
    this.y += gap + 6;
  }
  heading(text: string) {
    this.ensure(40);
    this.y += 14;
    this.text({ x: this.left, text: text.toUpperCase(), size: 9, bold: true, gray: 0.45 });
    this.y += 16;
  }
  space(n: number) {
    this.y += n;
  }
}
