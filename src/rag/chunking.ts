import type { DocumentChunk, PageContent } from '../types/documind.ts';

export interface SplitOptions {
  documentId: string;
  filename: string;
  chunkSize?: number;
  chunkOverlap?: number;
  separators?: string[];
}

const DEFAULT_SEPARATORS = ['\n\n', '\n', '. ', ' ', ''];

function splitTextRecursively(text: string, separators: string[], chunkSize: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= chunkSize) return [trimmed];

  let chosenSeparator = '';
  let nextSeparators: string[] = [];

  for (let i = 0; i < separators.length; i++) {
    const sep = separators[i];
    if (sep === '' || trimmed.includes(sep)) {
      chosenSeparator = sep;
      nextSeparators = separators.slice(i + 1);
      break;
    }
  }

  if (chosenSeparator === '') {
    // Hard character split fallback
    const slices: string[] = [];
    for (let i = 0; i < trimmed.length; i += chunkSize) {
      slices.push(trimmed.slice(i, i + chunkSize));
    }
    return slices;
  }

  const rawParts = trimmed.split(chosenSeparator);
  const results: string[] = [];
  let current = '';

  for (const part of rawParts) {
    const piece = part.trim();
    if (!piece) continue;

    if (piece.length > chunkSize) {
      if (current) {
        results.push(current);
        current = '';
      }
      results.push(...splitTextRecursively(piece, nextSeparators, chunkSize));
      continue;
    }

    const candidate = current ? `${current}${chosenSeparator}${piece}` : piece;
    if (candidate.length <= chunkSize) {
      current = candidate;
    } else {
      if (current) results.push(current);
      current = piece;
    }
  }

  if (current) {
    results.push(current);
  }

  return results;
}

function applyOverlap(segments: string[], chunkSize: number, chunkOverlap: number): string[] {
  if (segments.length <= 1 || chunkOverlap <= 0) {
    return segments;
  }

  const overlapped: string[] = [segments[0]];

  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1];
    const curr = segments[i];

    const tail = prev.slice(-Math.min(chunkOverlap, prev.length));
    // Snap overlap to a word boundary when possible so words are not cut mid-token
    const firstSpace = tail.indexOf(' ');
    const cleanTail = firstSpace > 0 && firstSpace < tail.length - 1
      ? tail.slice(firstSpace + 1).trim()
      : tail.trim();

    if (cleanTail && !curr.startsWith(cleanTail)) {
      const merged = `${cleanTail} ${curr}`.trim();
      if (merged.length <= chunkSize + chunkOverlap) {
        overlapped.push(merged);
      } else {
        const available = Math.max(0, chunkSize + Math.floor(chunkOverlap / 2) - curr.length - 1);
        const shortenedTail = cleanTail.slice(-available).trim();
        overlapped.push(shortenedTail ? `${shortenedTail} ${curr}`.trim() : curr);
      }
    } else {
      overlapped.push(curr);
    }
  }

  return overlapped;
}

/**
 * Splits extracted PDF pages using a recursive character text splitter while
 * strictly preserving source filename and 1-based page number metadata on every chunk.
 */
export function recursiveCharacterSplit(
  pages: PageContent[],
  options: SplitOptions,
): DocumentChunk[] {
  const chunkSize = Math.max(200, options.chunkSize ?? 1000);
  const chunkOverlap = Math.min(Math.floor(chunkSize / 2), Math.max(0, options.chunkOverlap ?? 200));
  const separators = options.separators ?? DEFAULT_SEPARATORS;

  const chunks: DocumentChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const normalized = page.text.replace(/\r\n/g, '\n').trim();
    if (!normalized) continue;

    const rawSegments = splitTextRecursively(normalized, separators, chunkSize);
    const segmentsWithOverlap = applyOverlap(rawSegments, chunkSize, chunkOverlap);

    for (const segment of segmentsWithOverlap) {
      const cleanSegment = segment.trim();
      if (!cleanSegment) continue;

      chunks.push({
        id: `${options.documentId}_p${page.pageNumber}_c${globalIndex}`,
        documentId: options.documentId,
        filename: options.filename,
        pageNumber: page.pageNumber,
        chunkIndex: globalIndex,
        text: cleanSegment,
        charCount: cleanSegment.length,
      });
      globalIndex += 1;
    }
  }

  return chunks;
}
