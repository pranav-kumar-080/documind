import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AssistantMessageData,
  ChatSession,
  DocumentChunk,
  DocumentQuiz,
  DocumentRecord,
  DocumentSummary,
  PageContent,
} from '../types/documind.ts';
import { recursiveCharacterSplit } from '../rag/chunking.ts';
import { extractPdfPages } from './pdfExtractor.ts';
import { embedTexts } from './gemini.ts';

interface StoredDocumentEntry {
  record: DocumentRecord;
  storageFilename: string;
  pages: PageContent[];
}

interface KnowledgeBaseState {
  documents: Record<string, StoredDocumentEntry>;
  chunks: DocumentChunk[];
  sessions: Record<string, ChatSession>;
  summaries: Record<string, DocumentSummary>;
  quizzes: Record<string, DocumentQuiz>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'knowledge_base.json');
const SAMPLE_PDF_SOURCE = path.resolve(
  process.cwd(),
  'public/assets/aistudio/LangChain_Complete_Notes__CampusX_Playlist__63d5a30c.pdf',
);

const DEFAULT_SESSION_ID = 'session_default';

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function emptyState(): KnowledgeBaseState {
  const now = new Date().toISOString();
  return {
    documents: {},
    chunks: [],
    sessions: {
      [DEFAULT_SESSION_ID]: {
        id: DEFAULT_SESSION_ID,
        title: 'Knowledge Workspace',
        createdAt: now,
        updatedAt: now,
        messages: [],
      },
    },
    summaries: {},
    quizzes: {},
  };
}

let state: KnowledgeBaseState = emptyState();
let initialized = false;

function persistState(): void {
  ensureDirs();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resolveUploadPath(storageFilename: string): string {
  const safeName = path.basename(storageFilename);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid file path reference');
  }
  return resolved;
}

export async function initializeStore(): Promise<void> {
  if (initialized) return;
  ensureDirs();

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as KnowledgeBaseState;
      state = {
        documents: parsed.documents ?? {},
        chunks: parsed.chunks ?? [],
        sessions: parsed.sessions ?? emptyState().sessions,
        summaries: parsed.summaries ?? {},
        quizzes: parsed.quizzes ?? {},
      };
    } catch {
      state = emptyState();
    }
  }

  // Seed with attached sample PDF on first boot if store is empty
  if (Object.keys(state.documents).length === 0 && fs.existsSync(SAMPLE_PDF_SOURCE)) {
    try {
      await ingestPdfBuffer({
        buffer: fs.readFileSync(SAMPLE_PDF_SOURCE),
        originalFilename: 'LangChain_Complete_Notes_CampusX.pdf',
        documentId: 'doc_sample_langchain',
        isSample: true,
        skipEmbeddingOnBoot: !process.env.GEMINI_API_KEY,
      });
    } catch (err) {
      console.error('Failed to seed sample PDF:', err);
    }
  }

  if (Object.keys(state.sessions).length === 0) {
    state.sessions = emptyState().sessions;
    persistState();
  }

  initialized = true;
}

export async function ingestPdfBuffer(params: {
  buffer: Buffer;
  originalFilename: string;
  documentId?: string;
  isSample?: boolean;
  skipEmbeddingOnBoot?: boolean;
}): Promise<DocumentRecord> {
  ensureDirs();

  const { buffer, originalFilename, isSample = false, skipEmbeddingOnBoot = false } = params;
  const docId = params.documentId ?? `doc_${crypto.randomBytes(5).toString('hex')}`;
  const cleanName = path.basename(originalFilename).replace(/[^\w.\- ()]/g, '_');
  const storageFilename = `${docId}_${cleanName}`;
  const targetPath = resolveUploadPath(storageFilename);

  fs.writeFileSync(targetPath, buffer);

  const { totalPages, pages } = await extractPdfPages(buffer);
  const nonEmptyPages = pages.filter((p) => p.text.trim().length > 0);
  if (nonEmptyPages.length === 0) {
    fs.rmSync(targetPath, { force: true });
    throw new Error(
      `No extractable text found in "${cleanName}". Scanned image-only PDFs require OCR before indexing.`,
    );
  }

  const chunks = recursiveCharacterSplit(pages, {
    documentId: docId,
    filename: cleanName,
    chunkSize: 1000,
    chunkOverlap: 200,
  });

  if (!skipEmbeddingOnBoot && process.env.GEMINI_API_KEY) {
    const vectors = await embedTexts(chunks.map((c) => c.text));
    for (let i = 0; i < chunks.length; i++) {
      if (vectors[i] && vectors[i].length > 0) {
        chunks[i].embedding = vectors[i];
      }
    }
  }

  const record: DocumentRecord = {
    id: docId,
    filename: cleanName,
    fileSize: buffer.length,
    totalPages,
    chunkCount: chunks.length,
    status: 'indexed',
    uploadedAt: new Date().toISOString(),
    isSample,
  };

  state.documents[docId] = {
    record,
    storageFilename,
    pages,
  };
  state.chunks = state.chunks.filter((c) => c.documentId !== docId).concat(chunks);
  persistState();

  return record;
}

/**
 * Computes and caches embeddings for any chunks missing vectors (e.g. seeded before key was ready).
 */
export async function ensureEmbeddingsForDocuments(documentIds?: string[]): Promise<void> {
  const filterSet = documentIds && documentIds.length > 0 ? new Set(documentIds) : null;
  const missing = state.chunks.filter(
    (c) => (!filterSet || filterSet.has(c.documentId)) && (!c.embedding || c.embedding.length === 0),
  );

  if (missing.length === 0) return;

  const vectors = await embedTexts(missing.map((c) => c.text));
  for (let i = 0; i < missing.length; i++) {
    if (vectors[i] && vectors[i].length > 0) {
      missing[i].embedding = vectors[i];
    }
  }
  persistState();
}

export function listDocuments(): DocumentRecord[] {
  return Object.values(state.documents)
    .map((entry) => entry.record)
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
}

export function getDocumentEntry(documentId: string): StoredDocumentEntry | null {
  return state.documents[documentId] ?? null;
}

export function getAllChunks(): DocumentChunk[] {
  return state.chunks;
}

export function deleteDocument(documentId: string): boolean {
  const entry = state.documents[documentId];
  if (!entry) return false;

  try {
    const filePath = resolveUploadPath(entry.storageFilename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.error('Error removing PDF file:', err);
  }

  delete state.documents[documentId];
  delete state.summaries[documentId];
  delete state.quizzes[documentId];
  state.chunks = state.chunks.filter((c) => c.documentId !== documentId);
  persistState();
  return true;
}

export function getCachedSummary(documentId: string): DocumentSummary | null {
  return state.summaries[documentId] ?? null;
}

export function saveSummary(documentId: string, summary: DocumentSummary): void {
  state.summaries[documentId] = summary;
  persistState();
}

export function getCachedQuiz(documentId: string): DocumentQuiz | null {
  return state.quizzes[documentId] ?? null;
}

export function saveQuiz(documentId: string, quiz: DocumentQuiz): void {
  state.quizzes[documentId] = quiz;
  persistState();
}

export function listSessions(): ChatSession[] {
  return Object.values(state.sessions).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export function getOrCreateSession(sessionId?: string): ChatSession {
  const id = sessionId?.trim() || DEFAULT_SESSION_ID;
  if (state.sessions[id]) {
    return state.sessions[id];
  }
  const now = new Date().toISOString();
  const created: ChatSession = {
    id,
    title: 'New Conversation',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  state.sessions[id] = created;
  persistState();
  return created;
}

export function createNewSession(title?: string): ChatSession {
  const id = `session_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const session: ChatSession = {
    id,
    title: title?.trim() || 'New Conversation',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  state.sessions[id] = session;
  persistState();
  return session;
}

export function appendSessionMessages(
  sessionId: string,
  userMessage: AssistantMessageData,
  assistantMessage: AssistantMessageData,
): ChatSession {
  const session = getOrCreateSession(sessionId);
  if (session.messages.length === 0 && session.title === 'New Conversation') {
    const cleanTitle = userMessage.content.trim().slice(0, 48);
    session.title = cleanTitle.length < userMessage.content.trim().length ? `${cleanTitle}...` : cleanTitle;
  }
  session.messages.push(userMessage, assistantMessage);
  session.updatedAt = new Date().toISOString();
  persistState();
  return session;
}

export function clearSessionHistory(sessionId: string): ChatSession | null {
  const session = state.sessions[sessionId];
  if (!session) return null;
  session.messages = [];
  session.updatedAt = new Date().toISOString();
  persistState();
  return session;
}

export function deleteSession(sessionId: string): boolean {
  if (!state.sessions[sessionId]) return false;
  delete state.sessions[sessionId];
  if (Object.keys(state.sessions).length === 0) {
    state.sessions = emptyState().sessions;
  }
  persistState();
  return true;
}

export async function restoreSampleDocument(): Promise<DocumentRecord> {
  if (!fs.existsSync(SAMPLE_PDF_SOURCE)) {
    throw new Error('Built-in sample PDF is not available.');
  }
  return ingestPdfBuffer({
    buffer: fs.readFileSync(SAMPLE_PDF_SOURCE),
    originalFilename: 'LangChain_Complete_Notes_CampusX.pdf',
    documentId: 'doc_sample_langchain',
    isSample: true,
    skipEmbeddingOnBoot: !process.env.GEMINI_API_KEY,
  });
}
