export type RetrievalStrategy = 'hybrid' | 'semantic' | 'mmr';

export type DocumentStatus = 'indexed' | 'indexing' | 'error';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface PageContent {
  pageNumber: number;
  text: string;
}

export interface DocumentRecord {
  id: string;
  filename: string;
  fileSize: number;
  totalPages: number;
  chunkCount: number;
  status: DocumentStatus;
  uploadedAt: string;
  errorMessage?: string;
  isSample?: boolean;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  filename: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  charCount: number;
  embedding?: number[];
}

export interface RankedChunk {
  chunk: DocumentChunk;
  semanticScore: number;
  bm25Score: number;
  combinedScore: number;
}

export interface SourceCitation {
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkId: string;
  excerpt: string;
  score: number;
}

export interface AssistantMessageData {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  sources?: SourceCitation[];
  confidence?: ConfidenceLevel;
  retrievalStrategy?: RetrievalStrategy;
  rewrittenQuery?: string;
  multiQueries?: string[];
  latencyMs?: number;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AssistantMessageData[];
}

export interface DocumentSummaryTakeaway {
  point: string;
  pageNumber: number;
}

export interface DocumentSummary {
  documentId: string;
  filename: string;
  overview: string;
  keyTopics: string[];
  takeaways: DocumentSummaryTakeaway[];
  generatedAt: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  pageNumber: number;
}

export interface DocumentQuiz {
  documentId: string;
  filename: string;
  questions: QuizQuestion[];
  generatedAt: string;
}

export interface EvaluationResult {
  question: string;
  strategy: RetrievalStrategy;
  useMultiQuery: boolean;
  latencyMs: number;
  retrievedCount: number;
  topScore: number;
  confidence: ConfidenceLevel;
  answer: string;
  sources: SourceCitation[];
  retrievedPreview: Array<{
    chunkId: string;
    documentName: string;
    pageNumber: number;
    semanticScore: number;
    bm25Score: number;
    combinedScore: number;
    excerpt: string;
  }>;
}
