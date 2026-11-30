import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import type {
  AssistantMessageData,
  EvaluationResult,
  RankedChunk,
  RetrievalStrategy,
} from './src/types/documind.ts';
import {
  mergeMultiQueryResults,
  retrieveChunks,
  validateAndBuildCitations,
} from './src/rag/retrieval.ts';
import {
  embedQuery,
  generateDocumentQuiz,
  generateDocumentSummary,
  generateMultiQueryVariants,
  generateStructuredRagAnswer,
  rewriteFollowUpQuery,
} from './src/server/gemini.ts';
import {
  appendSessionMessages,
  clearSessionHistory,
  createNewSession,
  deleteDocument,
  deleteSession,
  ensureEmbeddingsForDocuments,
  getAllChunks,
  getCachedQuiz,
  getCachedSummary,
  getDocumentEntry,
  getOrCreateSession,
  ingestPdfBuffer,
  initializeStore,
  listDocuments,
  listSessions,
  resolveUploadPath,
  restoreSampleDocument,
  saveQuiz,
  saveSummary,
} from './src/server/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 10,
  },
});

function isPdfBuffer(buffer: Buffer, filename: string): boolean {
  const hasPdfExt = path.extname(filename).toLowerCase() === '.pdf';
  const hasPdfMagic = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  return hasPdfExt && hasPdfMagic;
}

function getHttpStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    if ('statusCode' in err) {
      const code = Number((err as { statusCode?: number }).statusCode);
      if (code >= 400 && code < 600) return code;
    }
    if ('status' in err) {
      const code = Number((err as { status?: number }).status);
      if (code >= 400 && code < 600) return code;
    }
  }
  return 500;
}

function getErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'An unexpected server error occurred.';
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
      if (parsed.error?.message) return parsed.error.message;
      if (parsed.message) return parsed.message;
    } catch {
      // Fall back to raw message
    }
  }
  return raw;
}

async function runRagPipeline(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  documentIds?: string[];
  strategy: RetrievalStrategy;
  useMultiQuery: boolean;
  topK: number;
}): Promise<{
  answer: string;
  sources: ReturnType<typeof validateAndBuildCitations>;
  confidence: 'high' | 'medium' | 'low';
  rewrittenQuery: string;
  multiQueries: string[];
  rankedChunks: RankedChunk[];
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const { question, history, documentIds, strategy, useMultiQuery, topK } = params;

  await ensureEmbeddingsForDocuments(documentIds);
  const allChunks = getAllChunks();
  const hasDocsInScope =
    documentIds && documentIds.length > 0
      ? allChunks.some((c) => documentIds.includes(c.documentId))
      : allChunks.length > 0;

  if (!hasDocsInScope) {
    return {
      answer:
        'There are no indexed PDF documents selected in the knowledge base. Upload a PDF or select at least one document in the sidebar.',
      sources: [],
      confidence: 'low',
      rewrittenQuery: question,
      multiQueries: [question],
      rankedChunks: [],
      latencyMs: Date.now() - startedAt,
    };
  }

  const rewrittenQuery =
    history.length > 0 ? await rewriteFollowUpQuery(question, history) : question;

  const queries = useMultiQuery
    ? await generateMultiQueryVariants(rewrittenQuery)
    : [rewrittenQuery];

  const perQueryResults: RankedChunk[][] = [];
  for (const q of queries) {
    const queryEmbedding = await embedQuery(q);
    const hits = retrieveChunks({
      query: q,
      queryEmbedding,
      chunks: allChunks,
      documentIds,
      strategy,
      k: topK,
    });
    perQueryResults.push(hits);
  }

  const rankedChunks =
    perQueryResults.length === 1
      ? perQueryResults[0]
      : mergeMultiQueryResults(perQueryResults, topK);

  const generated = await generateStructuredRagAnswer(question, rankedChunks, history);
  const sources = validateAndBuildCitations(generated.citedChunkIds, rankedChunks);

  return {
    answer: generated.answer,
    sources,
    confidence: generated.confidence,
    rewrittenQuery,
    multiQueries: queries,
    rankedChunks,
    latencyMs: Date.now() - startedAt,
  };
}

async function startServer() {
  await initializeStore();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      documentsCount: listDocuments().length,
      chunksCount: getAllChunks().length,
    });
  });

  app.get('/api/documents', (_req, res) => {
    res.json({ documents: listDocuments() });
  });

  app.post('/api/documents/sample', async (_req, res) => {
    try {
      const doc = await restoreSampleDocument();
      res.json({ status: 'success', document: doc });
    } catch (err) {
      res.status(getHttpStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/documents/upload', (req, res) => {
    upload.array('files', 10)(req, res, async (uploadErr) => {
      if (uploadErr) {
        return res.status(400).json({ error: uploadErr.message });
      }

      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        return res.status(400).json({ error: 'Please select at least one PDF file to upload.' });
      }

      const ingested = [];
      const errors: Array<{ filename: string; error: string }> = [];

      for (const file of files) {
        if (!isPdfBuffer(file.buffer, file.originalname)) {
          errors.push({
            filename: file.originalname,
            error: 'Invalid file format. Only valid .pdf documents are supported.',
          });
          continue;
        }

        try {
          const doc = await ingestPdfBuffer({
            buffer: file.buffer,
            originalFilename: file.originalname,
          });
          ingested.push(doc);
        } catch (err) {
          errors.push({
            filename: file.originalname,
            error: getErrorMessage(err),
          });
        }
      }

      if (ingested.length === 0 && errors.length > 0) {
        return res.status(400).json({
          error: errors.map((e) => `${e.filename}: ${e.error}`).join(' '),
          errors,
        });
      }

      return res.json({
        status: 'success',
        documents: ingested,
        errors,
      });
    });
  });

  app.get('/api/documents/:id', (req, res) => {
    const entry = getDocumentEntry(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    return res.json({
      document: entry.record,
      pages: entry.pages,
    });
  });

  app.get('/api/documents/:id/file', (req, res) => {
    const entry = getDocumentEntry(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    try {
      const filePath = resolveUploadPath(entry.storageFilename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'PDF file binary is unavailable.' });
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${encodeURIComponent(entry.record.filename)}"`,
      );
      return fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      return res.status(400).json({ error: getErrorMessage(err) });
    }
  });

  app.delete('/api/documents/:id', (req, res) => {
    const deleted = deleteDocument(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    return res.json({ status: 'deleted', documentId: req.params.id });
  });

  app.post('/api/documents/:id/summary', async (req, res) => {
    const entry = getDocumentEntry(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const force = Boolean(req.body?.force);
    const cached = !force ? getCachedSummary(entry.record.id) : null;
    if (cached) {
      return res.json({ summary: cached });
    }

    try {
      const summary = await generateDocumentSummary(entry.record.filename, entry.pages);
      summary.documentId = entry.record.id;
      saveSummary(entry.record.id, summary);
      return res.json({ summary });
    } catch (err) {
      return res.status(getHttpStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/documents/:id/quiz', async (req, res) => {
    const entry = getDocumentEntry(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const force = Boolean(req.body?.force);
    const cached = !force ? getCachedQuiz(entry.record.id) : null;
    if (cached) {
      return res.json({ quiz: cached });
    }

    try {
      const quiz = await generateDocumentQuiz(entry.record.filename, entry.pages);
      quiz.documentId = entry.record.id;
      saveQuiz(entry.record.id, quiz);
      return res.json({ quiz });
    } catch (err) {
      return res.status(getHttpStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.get('/api/chat/sessions', (_req, res) => {
    res.json({ sessions: listSessions() });
  });

  app.post('/api/chat/sessions', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
    const session = createNewSession(title);
    res.json({ session });
  });

  app.get('/api/chat/history/:sessionId', (req, res) => {
    const session = getOrCreateSession(req.params.sessionId);
    res.json({ session });
  });

  app.delete('/api/chat/history/:sessionId', (req, res) => {
    const removeSession = req.query.remove === 'true';
    if (removeSession) {
      deleteSession(req.params.sessionId);
      return res.json({ status: 'deleted', sessions: listSessions() });
    }
    const cleared = clearSessionHistory(req.params.sessionId);
    if (!cleared) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    return res.json({ status: 'cleared', session: cleared });
  });

  app.post('/api/chat/ask', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      return res.status(400).json({ error: 'Question cannot be empty.' });
    }

    const sessionId =
      typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
        ? req.body.sessionId.trim()
        : 'session_default';

    const rawStrategy = req.body?.strategy;
    const strategy: RetrievalStrategy =
      rawStrategy === 'semantic' || rawStrategy === 'mmr' || rawStrategy === 'hybrid'
        ? rawStrategy
        : 'hybrid';

    const useMultiQuery = Boolean(req.body?.useMultiQuery);
    const documentIds = Array.isArray(req.body?.documentIds)
      ? req.body.documentIds.filter((id: unknown): id is string => typeof id === 'string')
      : undefined;

    try {
      const session = getOrCreateSession(sessionId);
      const history = session.messages.map((m) => ({ role: m.role, content: m.content }));

      const rag = await runRagPipeline({
        question,
        history,
        documentIds,
        strategy,
        useMultiQuery,
        topK: 6,
      });

      const userMessage: AssistantMessageData = {
        id: `msg_${crypto.randomBytes(4).toString('hex')}`,
        role: 'user',
        content: question,
        createdAt: new Date().toISOString(),
      };

      const assistantMessage: AssistantMessageData = {
        id: `msg_${crypto.randomBytes(4).toString('hex')}`,
        role: 'assistant',
        content: rag.answer,
        createdAt: new Date().toISOString(),
        sources: rag.sources,
        confidence: rag.confidence,
        retrievalStrategy: strategy,
        rewrittenQuery: rag.rewrittenQuery !== question ? rag.rewrittenQuery : undefined,
        multiQueries: rag.multiQueries.length > 1 ? rag.multiQueries : undefined,
        latencyMs: rag.latencyMs,
      };

      const updatedSession = appendSessionMessages(session.id, userMessage, assistantMessage);

      return res.json({
        session: updatedSession,
        userMessage,
        assistantMessage,
      });
    } catch (err) {
      return res.status(getHttpStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/evaluation/run', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      return res.status(400).json({ error: 'Evaluation question cannot be empty.' });
    }

    const rawStrategy = req.body?.strategy;
    const strategy: RetrievalStrategy =
      rawStrategy === 'semantic' || rawStrategy === 'mmr' || rawStrategy === 'hybrid'
        ? rawStrategy
        : 'hybrid';
    const useMultiQuery = Boolean(req.body?.useMultiQuery);
    const documentIds = Array.isArray(req.body?.documentIds)
      ? req.body.documentIds.filter((id: unknown): id is string => typeof id === 'string')
      : undefined;

    try {
      const rag = await runRagPipeline({
        question,
        history: [],
        documentIds,
        strategy,
        useMultiQuery,
        topK: 5,
      });

      const result: EvaluationResult = {
        question,
        strategy,
        useMultiQuery,
        latencyMs: rag.latencyMs,
        retrievedCount: rag.rankedChunks.length,
        topScore: rag.rankedChunks[0]?.combinedScore ?? 0,
        confidence: rag.confidence,
        answer: rag.answer,
        sources: rag.sources,
        retrievedPreview: rag.rankedChunks.map((rc) => ({
          chunkId: rc.chunk.id,
          documentName: rc.chunk.filename,
          pageNumber: rc.chunk.pageNumber,
          semanticScore: rc.semanticScore,
          bm25Score: rc.bm25Score,
          combinedScore: rc.combinedScore,
          excerpt:
            rc.chunk.text.length > 260
              ? `${rc.chunk.text.slice(0, 257).trim()}...`
              : rc.chunk.text,
        })),
      };

      return res.json({ result });
    } catch (err) {
      return res.status(getHttpStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DocuMind server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DocuMind server:', err);
  process.exit(1);
});
