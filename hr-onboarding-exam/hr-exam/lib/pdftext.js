import { getDocumentProxy } from 'unpdf';

/**
 * Text of a PDF, rebuilt line by line from the position of each text piece
 * (more reliable for Thai than the order the PDF stores them in).
 */
export async function pdfText(bytes) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str || !it.transform) continue;
      const [a, b, , , x, y] = it.transform;
      const size = Math.hypot(a, b) || 10;
      let row = rows.find((r) => Math.abs(r.y - y) <= size * 0.45);
      if (!row) rows.push((row = { y, size, parts: [] }));
      row.parts.push({ x, w: it.width || 0, s: it.str, size });
    }
    rows.sort((r1, r2) => r2.y - r1.y);
    const lines = rows.map((r) => {
      r.parts.sort((p1, p2) => p1.x - p2.x);
      let out = '';
      let end = null;
      for (const part of r.parts) {
        if (end !== null && part.x - end > part.size * 0.18 && !out.endsWith(' ') && !part.s.startsWith(' ')) out += ' ';
        out += part.s;
        end = part.x + part.w;
      }
      return out.trim();
    });
    pages.push(lines.filter(Boolean).join('\n'));
  }
  return { pages: pdf.numPages, text: pages.join('\n') };
}
