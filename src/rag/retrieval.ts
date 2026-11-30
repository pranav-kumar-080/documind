import type {
  DocumentChunk,
  RankedChunk,
  RetrievalStrategy,
  SourceCitation,
} from '../types/documind.ts';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'what', 'when', 'where', 'which', 'who', 'why', 'how', 'can',
  'does', 'do', 'did', 'this', 'these', 'those', 'their', 'they', 'them', 'you',
  'your', 'based', 'explain', 'describe', 'tell', 'about',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export interface RetrieveOptions {
  query: string;
  queryEmbedding?: number[];
  chunks: DocumentChunk[];
  documentIds?: string[];
  strategy?: RetrievalStrategy;
  k?: number;
  lambdaMult?: number;
}

function computeBm25Scores(queryTokens: string[], chunks: DocumentChunk[]): number[] {
  if (chunks.length === 0 || queryTokens.length === 0) {
    return chunks.map(() => 0);
  }

  const tokenizedDocs = chunks.map((chunk) => tokenize(chunk.text));
  const avgDocLen =
    tokenizedDocs.reduce((acc, doc) => acc + doc.length, 0) / Math.max(1, tokenizedDocs.length);

  const docFreq = new Map<string, number>();
  const uniqueQueryTerms = Array.from(new Set(queryTokens));

  for (const docTokens of tokenizedDocs) {
    const uniqueInDoc = new Set(docTokens);
    for (const term of uniqueQueryTerms) {
      if (uniqueInDoc.has(term)) {
        docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
      }
    }
  }

  const k1 = 1.5;
  const b = 0.75;
  const totalDocs = chunks.length;

  const rawScores = tokenizedDocs.map((docTokens) => {
    const len = docTokens.length || 1;
    const tfMap = new Map<string, number>();
    for (const token of docTokens) {
      tfMap.set(token, (tfMap.get(token) ?? 0) + 1);
    }

    let score = 0;
    for (const term of uniqueQueryTerms) {
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      const numer = tf * (k1 + 1);
      const denom = tf + k1 * (1 - b + b * (len / Math.max(1, avgDocLen)));
      score += idf * (numer / denom);
    }
    return score;
  });

  const maxScore = Math.max(...rawScores, 0);
  if (maxScore <= 0) return rawScores;
  return rawScores.map((s) => s / maxScore);
}

/**
 * Retrieves top-k chunks using Semantic Vector Search, Hybrid (Vector + BM25),
 * or Maximal Marginal Relevance (MMR) with optional document ID filtering.
 */
export function retrieveChunks(options: RetrieveOptions): RankedChunk[] {
  const {
    query,
    queryEmbedding,
    chunks,
    documentIds,
    strategy = 'hybrid',
    k = 6,
    lambdaMult = 0.65,
  } = options;

  const docFilter = documentIds && documentIds.length > 0 ? new Set(documentIds) : null;
  const candidates = docFilter
    ? chunks.filter((chunk) => docFilter.has(chunk.documentId))
    : chunks;

  if (candidates.length === 0) return [];

  const queryTokens = tokenize(query);
  const bm25Scores = computeBm25Scores(queryTokens, candidates);

  const scored: RankedChunk[] = candidates.map((chunk, idx) => {
    const semantic =
      queryEmbedding && chunk.embedding && chunk.embedding.length === queryEmbedding.length
        ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding))
        : 0;
    const bm25 = bm25Scores[idx] ?? 0;

    let combined = semantic;
    if (strategy === 'hybrid') {
      if (queryEmbedding && chunk.embedding && chunk.embedding.length > 0) {
        combined = 0.68 * semantic + 0.32 * bm25;
      } else {
        combined = bm25;
      }
    } else if (strategy === 'semantic') {
      combined = queryEmbedding && chunk.embedding ? semantic : bm25;
    } else if (strategy === 'mmr') {
      combined = queryEmbedding && chunk.embedding ? 0.8 * semantic + 0.2 * bm25 : bm25;
    }

    return {
      chunk,
      semanticScore: Number(semantic.toFixed(4)),
      bm25Score: Number(bm25.toFixed(4)),
      combinedScore: Number(combined.toFixed(4)),
    };
  });

  scored.sort((a, b) => b.combinedScore - a.combinedScore);

  if (strategy !== 'mmr') {
    return scored.slice(0, k);
  }

  // Maximal Marginal Relevance selection over top candidate pool
  const pool = scored.slice(0, Math.min(scored.length, Math.max(k * 3, 18)));
  const selected: RankedChunk[] = [];
  const remaining = [...pool];

  while (selected.length < k && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const relevance = candidate.combinedScore;

      let maxSimToSelected = 0;
      for (const chosen of selected) {
        let sim = 0;
        if (
          candidate.chunk.embedding &&
          chosen.chunk.embedding &&
          candidate.chunk.embedding.length === chosen.chunk.embedding.length
        ) {
          sim = Math.max(0, cosineSimilarity(candidate.chunk.embedding, chosen.chunk.embedding));
        } else {
          // Lexical Jaccard fallback if embeddings are absent
          const aTokens = new Set(tokenize(candidate.chunk.text));
          const bTokens = new Set(tokenize(chosen.chunk.text));
          const intersection = Array.from(aTokens).filter((t) => bTokens.has(t)).length;
          const union = new Set([...aTokens, ...bTokens]).size;
          sim = union > 0 ? intersection / union : 0;
        }
        if (sim > maxSimToSelected) {
          maxSimToSelected = sim;
        }
      }

      const mmrScore = lambdaMult * relevance - (1 - lambdaMult) * maxSimToSelected;
      if (mmrScore > bestMmr) {
        bestMmr = mmrScore;
        bestIdx = i;
      }
    }

    selected.push(remaining.splice(bestIdx, 1)[0]);
  }

  return selected;
}

/**
 * Merges and deduplicates ranked chunks retrieved from multiple rewritten queries.
 */
export function mergeMultiQueryResults(resultSets: RankedChunk[][], k = 6): RankedChunk[] {
  const bestByChunkId = new Map<string, RankedChunk>();

  for (const list of resultSets) {
    for (const item of list) {
      const existing = bestByChunkId.get(item.chunk.id);
      if (!existing || item.combinedScore > existing.combinedScore) {
        bestByChunkId.set(item.chunk.id, item);
      }
    }
  }

  return Array.from(bestByChunkId.values())
    .sort((a, b) => b.combinedScore - a.combinedScore)
    .slice(0, k);
}

/**
 * Validates model-returned chunk IDs strictly against retrieved chunks so the LLM
 * can never fabricate page numbers or document names. Deduplicates by document + page.
 */
export function validateAndBuildCitations(
  citedChunkIds: string[],
  retrievedChunks: RankedChunk[],
): SourceCitation[] {
  const byChunkId = new Map<string, RankedChunk>();
  for (const rc of retrievedChunks) {
    byChunkId.set(rc.chunk.id, rc);
  }

  const validRanked: RankedChunk[] = [];
  for (const id of citedChunkIds) {
    const found = byChunkId.get(id);
    if (found) {
      validRanked.push(found);
    }
  }

  const sourcePool = validRanked.length > 0 ? validRanked : retrievedChunks.slice(0, 3);
  const seenDocPages = new Set<string>();
  const citations: SourceCitation[] = [];

  for (const item of sourcePool) {
    const key = `${item.chunk.documentId}:${item.chunk.pageNumber}`;
    if (seenDocPages.has(key)) continue;
    seenDocPages.add(key);

    const trimmedExcerpt =
      item.chunk.text.length > 220
        ? `${item.chunk.text.slice(0, 217).trim()}...`
        : item.chunk.text;

    citations.push({
      documentId: item.chunk.documentId,
      documentName: item.chunk.filename,
      pageNumber: item.chunk.pageNumber,
      chunkId: item.chunk.id,
      excerpt: trimmedExcerpt,
      score: item.combinedScore,
    });
  }

  return citations;
}
