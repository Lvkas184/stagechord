import * as pdfjsLib from 'pdfjs-dist';
// Bundle worker via Vite URL import so PDF import works 100% offline on iPad!
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

/**
 * Extracts text from an Ultimate Guitar PDF while preserving horizontal chord spacing
 * above lyrics using PDF text coordinates (x, y).
 */
export async function extractTextFromPdf(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    const items: PositionedTextItem[] = [];
    for (const rawItem of textContent.items) {
      if ('str' in rawItem && rawItem.str) {
        const tx = rawItem.transform;
        const x = tx[4];
        const y = tx[5];
        const fontSize = Math.hypot(tx[0], tx[1]) || 10;
        items.push({
          str: rawItem.str,
          x,
          y,
          width: rawItem.width || rawItem.str.length * (fontSize * 0.55),
          fontSize,
        });
      }
    }

    // Group items into lines by Y coordinate (PDF Y goes bottom-to-top)
    items.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
      return a.x - b.x;
    });

    const rows: PositionedTextItem[][] = [];
    for (const item of items) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow[0].y - item.y) <= Math.max(3.5, item.fontSize * 0.35)) {
        lastRow.push(item);
      } else {
        rows.push([item]);
      }
    }

    // Find left margin of the page to normalize horizontal indentation
    const minX = items.length > 0 ? Math.min(...items.map((i) => i.x)) : 0;

    const lines: string[] = [];
    let prevY: number | null = null;

    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);

      const rowY = row[0].y;
      const avgFont = row.reduce((acc, it) => acc + it.fontSize, 0) / row.length;
      const charWidth = Math.max(4.5, avgFont * 0.56);

      // Insert blank line if vertical gap is large
      if (prevY !== null && prevY - rowY > avgFont * 2.0) {
        lines.push('');
      }
      prevY = rowY;

      let lineStr = '';
      for (const item of row) {
        const targetCol = Math.max(0, Math.round((item.x - minX) / charWidth));
        if (targetCol > lineStr.length) {
          lineStr += ' '.repeat(targetCol - lineStr.length);
        } else if (lineStr.length > 0 && !lineStr.endsWith(' ') && !item.str.startsWith(' ')) {
          lineStr += ' ';
        }
        lineStr += item.str;
      }

      // Filter out common PDF page footer noise (e.g., "Page 1/2", "ultimate-guitar.com")
      const trimmed = lineStr.trim();
      if (/^page\s+\d+\s*\/\s*\d+$/i.test(trimmed)) continue;
      if (/ultimate-guitar\.com/i.test(trimmed)) continue;

      lines.push(lineStr.trimEnd());
    }

    pageTexts.push(lines.join('\n'));
  }

  return pageTexts.join('\n\n');
}
