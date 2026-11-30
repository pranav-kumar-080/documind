import type {
  ChatSession,
  DocumentQuiz,
  DocumentRecord,
  DocumentSummary,
  EvaluationResult,
  PageContent,
  RetrievalStrategy,
} from '../types/documind';

async function handleJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export async function fetchDocuments(): Promise<DocumentRecord[]> {
  const res = await fetch('/api/documents');
  const data = await handleJson<{ documents: DocumentRecord[] }>(res);
  return data.documents;
}

export async function uploadDocuments(files: File[]): Promise<{
  documents: DocumentRecord[];
  errors: Array<{ filename: string; error: string }>;
}> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }
  const res = await fetch('/api/documents/upload', {
    method: 'POST',
    body: formData,
  });
  return handleJson(res);
}

export async function restoreSampleDocument(): Promise<DocumentRecord> {
  const res = await fetch('/api/documents/sample', { method: 'POST' });
  const data = await handleJson<{ document: DocumentRecord }>(res);
  return data.document;
}

export async function deleteDocument(documentId: string): Promise<void> {
  const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  });
  await handleJson(res);
}

export async function fetchDocumentDetail(documentId: string): Promise<{
  document: DocumentRecord;
  pages: PageContent[];
}> {
  const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}`);
  return handleJson(res);
}

export async function generateSummary(
  documentId: string,
  force = false,
): Promise<DocumentSummary> {
  const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}/summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force }),
  });
  const data = await handleJson<{ summary: DocumentSummary }>(res);
  return data.summary;
}

export async function generateQuiz(
  documentId: string,
  force = false,
): Promise<DocumentQuiz> {
  const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}/quiz`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force }),
  });
  const data = await handleJson<{ quiz: DocumentQuiz }>(res);
  return data.quiz;
}

export async function fetchSessions(): Promise<ChatSession[]> {
  const res = await fetch('/api/chat/sessions');
  const data = await handleJson<{ sessions: ChatSession[] }>(res);
  return data.sessions;
}

export async function createSession(title?: string): Promise<ChatSession> {
  const res = await fetch('/api/chat/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const data = await handleJson<{ session: ChatSession }>(res);
  return data.session;
}

export async function clearSessionHistory(sessionId: string): Promise<ChatSession> {
  const res = await fetch(`/api/chat/history/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  const data = await handleJson<{ session: ChatSession }>(res);
  return data.session;
}

export async function removeSession(sessionId: string): Promise<ChatSession[]> {
  const res = await fetch(`/api/chat/history/${encodeURIComponent(sessionId)}?remove=true`, {
    method: 'DELETE',
  });
  const data = await handleJson<{ sessions: ChatSession[] }>(res);
  return data.sessions;
}

export async function askQuestion(params: {
  sessionId: string;
  question: string;
  documentIds?: string[];
  strategy: RetrievalStrategy;
  useMultiQuery: boolean;
}): Promise<{ session: ChatSession }> {
  const res = await fetch('/api/chat/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res);
}

export async function runEvaluation(params: {
  question: string;
  documentIds?: string[];
  strategy: RetrievalStrategy;
  useMultiQuery: boolean;
}): Promise<EvaluationResult> {
  const res = await fetch('/api/evaluation/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await handleJson<{ result: EvaluationResult }>(res);
  return data.result;
}
