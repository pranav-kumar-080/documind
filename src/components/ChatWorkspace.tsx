import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  Download,
  Eraser,
  ExternalLink,
  FileSearch,
  Layers,
  Send,
} from 'lucide-react';
import type {
  AssistantMessageData,
  ChatSession,
  DocumentRecord,
  RetrievalStrategy,
  SourceCitation,
} from '../types/documind';
import {
  buildAnswerMarkdown,
  buildSessionMarkdown,
  triggerMarkdownDownload,
} from '../utils/exportReport';

interface ChatWorkspaceProps {
  session: ChatSession;
  documents: DocumentRecord[];
  selectedDocIds: string[];
  strategy: RetrievalStrategy;
  onChangeStrategy: (strategy: RetrievalStrategy) => void;
  useMultiQuery: boolean;
  onToggleMultiQuery: () => void;
  onSendQuestion: (question: string) => Promise<void>;
  onClearSession: () => void;
  onOpenCitation: (citation: SourceCitation) => void;
  isAsking: boolean;
  chatError: string | null;
  onDismissError: () => void;
}

const STARTER_QUESTIONS = [
  'What are the six core components of LangChain?',
  'Explain RAG vs fine-tuning and why RAG is preferred for private data.',
  'How does RecursiveCharacterTextSplitter preserve context across chunks?',
  'Explain MMR and Multi-Query retrieval strategies.',
];

export function ChatWorkspace({
  session,
  documents,
  selectedDocIds,
  strategy,
  onChangeStrategy,
  useMultiQuery,
  onToggleMultiQuery,
  onSendQuestion,
  onClearSession,
  onOpenCitation,
  isAsking,
  chatError,
  onDismissError,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.messages.length, isAsking]);

  const activeDocCount =
    selectedDocIds.length === 0 ? documents.length : selectedDocIds.length;
  const activePages = documents
    .filter((d) => selectedDocIds.length === 0 || selectedDocIds.includes(d.id))
    .reduce((sum, d) => sum + d.totalPages, 0);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      setValidationError('Enter a question about your uploaded PDFs.');
      return;
    }
    if (documents.length === 0) {
      setValidationError('Upload at least one PDF document before asking a question.');
      return;
    }
    setValidationError(null);
    setDraft('');
    await onSendQuestion(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isAsking) {
        void handleSubmit();
      }
    }
  };

  const handleExportAnswer = (idx: number, message: AssistantMessageData) => {
    const prevUser =
      idx > 0 && session.messages[idx - 1]?.role === 'user'
        ? session.messages[idx - 1].content
        : undefined;
    const md = buildAnswerMarkdown(prevUser, message);
    triggerMarkdownDownload(`documind-answer-${message.id}.md`, md);
  };

  const handleExportSession = () => {
    const md = buildSessionMarkdown(session);
    triggerMarkdownDownload(`documind-session-${session.id}.md`, md);
  };

  const strategies: Array<{ id: RetrievalStrategy; label: string }> = [
    { id: 'hybrid', label: 'Hybrid' },
    { id: 'semantic', label: 'Semantic' },
    { id: 'mmr', label: 'MMR' },
  ];

  return (
    <section
      aria-label="Document question answering workspace"
      className="flex-1 min-w-0 flex flex-col h-full bg-slate-50"
    >
      {/* Workspace Controls Strip */}
      <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="text-xs text-slate-600 tabular-nums">
          {documents.length === 0 ? (
            <span>No documents indexed</span>
          ) : (
            <span>
              Scope:{' '}
              <strong className="font-semibold text-slate-900">
                {activeDocCount} {activeDocCount === 1 ? 'document' : 'documents'}
              </strong>{' '}
              ({activePages} {activePages === 1 ? 'page' : 'pages'})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Retrieval Strategy Selector */}
          <div
            role="group"
            aria-label="Retrieval strategy"
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200"
          >
            {strategies.map((s) => {
              const active = strategy === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChangeStrategy(s.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleMultiQuery}
            aria-pressed={useMultiQuery}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              useMultiQuery
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Multi-Query</span>
          </button>

          {session.messages.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportSession}
                aria-label="Export conversation as Markdown"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
              <button
                type="button"
                onClick={onClearSession}
                aria-label="Clear conversation history"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-red-700 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto workspace-scroll px-4 lg:px-8 py-6">
        <div className="max-w-3xl mx-auto">
          {session.messages.length === 0 ? (
            <div className="py-10">
              <div className="max-w-xl">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-display text-balance">
                  Ask questions across your PDFs with page-level proof
                </h1>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  DocuMind indexes your uploaded PDFs page by page, retrieves the most relevant passages via semantic and keyword search, and links every claim back to the exact source page.
                </p>
              </div>

              <div className="mt-8">
                <h2 className="text-xs font-semibold text-slate-700 mb-3">
                  Suggested questions to try
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isAsking || documents.length === 0}
                      onClick={() => {
                        setValidationError(null);
                        void onSendQuestion(q);
                      }}
                      className="text-left p-3.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition-colors flex items-start justify-between gap-3 group disabled:opacity-50 cursor-pointer"
                    >
                      <span className="text-sm text-slate-800 leading-snug">{q}</span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 shrink-0 mt-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {session.messages.map((msg, idx) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] bg-slate-900 text-white rounded-xl px-4 py-3 text-sm leading-relaxed">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const confidenceLabel =
                  msg.confidence === 'high'
                    ? 'High confidence'
                    : msg.confidence === 'low'
                      ? 'Low confidence'
                      : 'Medium confidence';
                const confidenceClass =
                  msg.confidence === 'high'
                    ? 'text-emerald-700'
                    : msg.confidence === 'low'
                      ? 'text-red-700'
                      : 'text-amber-700';

                return (
                  <article
                    key={msg.id}
                    className="bg-white border border-slate-200 rounded-xl p-5"
                  >
                    {msg.rewrittenQuery && (
                      <p className="text-xs text-slate-500 mb-2.5 pb-2 border-b border-slate-100">
                        Follow-up resolved to:{' '}
                        <span className="text-slate-700 font-medium">
                          "{msg.rewrittenQuery}"
                        </span>
                      </p>
                    )}

                    <div className="prose prose-slate prose-sm max-w-none prose-headings:font-display prose-headings:text-slate-900 prose-p:text-slate-700 prose-p:leading-relaxed prose-table:border-collapse prose-th:border prose-th:border-slate-200 prose-th:bg-slate-50 prose-th:px-3 prose-th:py-2 prose-th:text-left prose-td:border prose-td:border-slate-200 prose-td:px-3 prose-td:py-2 prose-code:font-mono prose-code:text-xs prose-code:bg-slate-100 prose-code:px-1 prose-code:py-0.5 prose-code:rounded">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>

                    {/* Sources Used */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-5 pt-4 border-t border-slate-200">
                        <div className="flex items-center justify-between mb-2.5">
                          <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                            <FileSearch className="w-3.5 h-3.5 text-blue-700" />
                            <span>Sources used</span>
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {msg.sources.map((src) => (
                            <button
                              key={`${msg.id}_${src.chunkId}`}
                              type="button"
                              onClick={() => onOpenCitation(src)}
                              className="text-left p-3 rounded-lg bg-slate-50 hover:bg-blue-50/60 border border-slate-200 hover:border-blue-300 transition-colors group cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {src.documentName}
                                </span>
                                <span className="text-xs font-mono font-semibold text-blue-700 whitespace-nowrap shrink-0 inline-flex items-center gap-1 tabular-nums">
                                  Page {src.pageNumber}
                                  <ExternalLink className="w-3 h-3 opacity-70 group-hover:opacity-100" />
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                                {src.excerpt}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Clean unboxed footer metadata + export */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className={`font-medium ${confidenceClass}`}>
                          {confidenceLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {msg.retrievalStrategy === 'mmr'
                            ? 'MMR retrieval'
                            : msg.retrievalStrategy === 'semantic'
                              ? 'Semantic retrieval'
                              : 'Hybrid retrieval'}
                        </span>
                        {typeof msg.latencyMs === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {(msg.latencyMs / 1000).toFixed(1)}s
                            </span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleExportAnswer(idx, msg)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download .md</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              {isAsking && (
                <div
                  aria-live="polite"
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="text-xs font-medium text-slate-600">
                    Retrieving document passages and synthesizing answer...
                  </div>
                  <div className="space-y-2 animate-pulse">
                    <div className="h-3.5 bg-slate-200 rounded w-3/4" />
                    <div className="h-3.5 bg-slate-200 rounded w-full" />
                    <div className="h-3.5 bg-slate-200 rounded w-5/6" />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Error & Validation Banners + Composer */}
      <div className="bg-white border-t border-slate-200 px-4 lg:px-8 py-4 shrink-0">
        <div className="max-w-3xl mx-auto">
          {(chatError || validationError) && (
            <div
              role="alert"
              className="mb-3 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3"
            >
              <span>{validationError || chatError}</span>
              <button
                type="button"
                onClick={() => {
                  setValidationError(null);
                  onDismissError();
                }}
                className="font-medium underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-3">
            <div className="flex-1">
              <label htmlFor="chat-question-input" className="sr-only">
                Ask a question about your uploaded PDFs
              </label>
              <textarea
                id="chat-question-input"
                rows={2}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  documents.length > 0
                    ? 'Ask a question about your uploaded PDFs...'
                    : 'Upload a PDF document in the sidebar to begin...'
                }
                className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <button
              type="submit"
              disabled={isAsking}
              aria-label="Send question"
              className="inline-flex items-center gap-2 px-4 py-2.5 h-[42px] text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Ask</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
