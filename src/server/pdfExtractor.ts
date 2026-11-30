import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PageContent } from '../types/documind.ts';

interface TextItemLike {
  str: string;
  transform?: number[];
  hasEOL?: boolean;
}

/**
 * Extracts text page-by-page from a PDF buffer using pdfjs-dist, preserving
 * line breaks and 1-based page numbers for accurate citations.
 */
export async function extractPdfPages(buffer: Buffer): Promise<{
  totalPages: number;
  pages: PageContent[];
}> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    verbosity: 0,
  });

  const pdfDocument = await loadingTask.promise;
  const totalPages = pdfDocument.numPages;
  const pages: PageContent[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdfDocument.getPage(pageNum);
    const textContent = await page.getTextContent();

    let lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const rawItem of textContent.items) {
      const item = rawItem as TextItemLike;
      if (typeof item.str !== 'string') continue;

      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        // Larger vertical gap suggests paragraph boundary
        if (Math.abs(y - lastY) > 16 && lines.length > 0 && lines[lines.length - 1] !== '') {
          lines.push('');
        }
        currentLine = item.str;
      } else {
        if (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
          currentLine += ' ';
        }
        currentLine += item.str;
      }

      if (item.hasEOL) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = '';
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    const pageText = lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    pages.push({
      pageNumber: pageNum,
      text: pageText,
    });
  }

  await pdfDocument.cleanup();
  await loadingTask.destroy();

  return { totalPages, pages };
}
