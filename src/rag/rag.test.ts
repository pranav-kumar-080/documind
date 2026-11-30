import test from 'node:test';
import assert from 'node:assert/strict';
import { recursiveCharacterSplit } from './chunking.ts';
import {
  cosineSimilarity,
  mergeMultiQueryResults,
  retrieveChunks,
  validateAndBuildCitations,
} from './retrieval.ts';

test('recursiveCharacterSplit preserves exact page numbers and overlap', () => {
  const pages = [
    {
      pageNumber: 1,
      text: 'Introduction to RAG. '.repeat(25) + '\n\n' + 'Retrieval pipelines connect external data. '.repeat(20),
    },
    {
      pageNumber: 2,
      text: 'Fine-tuning updates model weights through training.',
    },
  ];

  const chunks = recursiveCharacterSplit(pages, {
    documentId: 'doc_1',
    filename: 'RAG_Guide.pdf',
    chunkSize: 400,
    chunkOverlap: 80,
  });

  assert.ok(chunks.length >= 3, 'Expected multiple chunks across pages');
  const page1Chunks = chunks.filter((c) => c.pageNumber === 1);
  const page2Chunks = chunks.filter((c) => c.pageNumber === 2);
  assert.ok(page1Chunks.length >= 2, 'Page 1 should split into multiple chunks');
  assert.equal(page2Chunks.length, 1, 'Page 2 should remain one chunk');
  assert.equal(page2Chunks[0].filename, 'RAG_Guide.pdf');
  assert.equal(page2Chunks[0].documentId, 'doc_1');
});

test('cosineSimilarity computes exact unit vector alignment', () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
  assert.ok(Math.abs(cosineSimilarity([1, 1], [1, 0]) - Math.SQRT1_2) < 1e-6);
});

test('retrieveChunks supports document filtering and hybrid scoring', () => {
  const chunks = [
    {
      id: 'c1',
      documentId: 'doc_a',
      filename: 'A.pdf',
      pageNumber: 4,
      chunkIndex: 0,
      text: 'Retrieval-Augmented Generation retrieves external knowledge from ChromaDB.',
      charCount: 74,
      embedding: [0.9, 0.1, 0.0],
    },
    {
      id: 'c2',
      documentId: 'doc_b',
      filename: 'B.pdf',
      pageNumber: 9,
      chunkIndex: 0,
      text: 'Fine-tuning adjusts neural network weights on labeled datasets.',
      charCount: 64,
      embedding: [0.1, 0.9, 0.0],
    },
    {
      id: 'c3',
      documentId: 'doc_a',
      filename: 'A.pdf',
      pageNumber: 7,
      chunkIndex: 1,
      text: 'Maximal Marginal Relevance balances relevance and diversity in retrieval.',
      charCount: 73,
      embedding: [0.7, 0.2, 0.1],
    },
  ];

  const allResults = retrieveChunks({
    query: 'What is Retrieval-Augmented Generation?',
    queryEmbedding: [0.95, 0.05, 0.0],
    chunks,
    strategy: 'hybrid',
    k: 2,
  });
  assert.equal(allResults.length, 2);
  assert.equal(allResults[0].chunk.id, 'c1');

  const filteredResults = retrieveChunks({
    query: 'fine-tuning weights',
    queryEmbedding: [0.1, 0.9, 0.0],
    chunks,
    documentIds: ['doc_b'],
    strategy: 'hybrid',
    k: 3,
  });
  assert.equal(filteredResults.length, 1);
  assert.equal(filteredResults[0].chunk.documentId, 'doc_b');
});

test('retrieveChunks MMR reduces near-duplicate chunks', () => {
  const chunks = [
    {
      id: 'dup1',
      documentId: 'doc_a',
      filename: 'A.pdf',
      pageNumber: 1,
      chunkIndex: 0,
      text: 'RAG stands for Retrieval Augmented Generation.',
      charCount: 46,
      embedding: [0.99, 0.01, 0],
    },
    {
      id: 'dup2',
      documentId: 'doc_a',
      filename: 'A.pdf',
      pageNumber: 2,
      chunkIndex: 1,
      text: 'RAG stands for Retrieval Augmented Generation and retrieves chunks.',
      charCount: 67,
      embedding: [0.985, 0.015, 0],
    },
    {
      id: 'diverse',
      documentId: 'doc_a',
      filename: 'A.pdf',
      pageNumber: 5,
      chunkIndex: 2,
      text: 'Evaluation uses RAGAS metrics such as faithfulness and context precision.',
      charCount: 73,
      embedding: [0.75, 0.0, 0.66],
    },
  ];

  const mmr = retrieveChunks({
    query: 'Retrieval Augmented Generation',
    queryEmbedding: [0.99, 0.01, 0.0],
    chunks,
    strategy: 'mmr',
    k: 2,
    lambdaMult: 0.4,
  });

  assert.equal(mmr.length, 2);
  assert.equal(mmr[0].chunk.id, 'dup1');
  assert.equal(mmr[1].chunk.id, 'diverse');
});

test('validateAndBuildCitations prevents hallucinated chunk IDs and deduplicates pages', () => {
  const retrieved = [
    {
      chunk: {
        id: 'doc1_p12_c0',
        documentId: 'doc1',
        filename: 'Notes.pdf',
        pageNumber: 12,
        chunkIndex: 0,
        text: 'LangChain Runnables compose sequentially with LCEL.',
        charCount: 51,
      },
      semanticScore: 0.9,
      bm25Score: 0.8,
      combinedScore: 0.86,
    },
    {
      chunk: {
        id: 'doc1_p12_c1',
        documentId: 'doc1',
        filename: 'Notes.pdf',
        pageNumber: 12,
        chunkIndex: 1,
        text: 'RunnableParallel executes branches concurrently.',
        charCount: 48,
      },
      semanticScore: 0.85,
      bm25Score: 0.7,
      combinedScore: 0.8,
    },
  ];

  const citations = validateAndBuildCitations(
    ['doc1_p12_c0', 'doc1_p12_c1', 'hallucinated_p99_c9'],
    retrieved,
  );

  assert.equal(citations.length, 1);
  assert.equal(citations[0].documentName, 'Notes.pdf');
  assert.equal(citations[0].pageNumber, 12);
});

test('mergeMultiQueryResults keeps highest score per chunk', () => {
  const baseChunk = {
    id: 'c1',
    documentId: 'd1',
    filename: 'F.pdf',
    pageNumber: 3,
    chunkIndex: 0,
    text: 'Test chunk',
    charCount: 10,
  };
  const merged = mergeMultiQueryResults([
    [{ chunk: baseChunk, semanticScore: 0.4, bm25Score: 0.2, combinedScore: 0.34 }],
    [{ chunk: baseChunk, semanticScore: 0.9, bm25Score: 0.8, combinedScore: 0.87 }],
  ]);

  assert.equal(merged.length, 1);
  assert.equal(merged[0].combinedScore, 0.87);
});
