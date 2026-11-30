import { useEffect, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { generateQuiz, generateSummary } from '../services/api';
import type { DocumentQuiz, DocumentRecord, DocumentSummary } from '../types/documind';

interface StudyStudioProps {
  documents: DocumentRecord[];
  onOpenPage: (docId: string, pageNumber: number, excerpt?: string) => void;
  onTriggerUpload: () => void;
}

export function StudyStudio({
  documents,
  onOpenPage,
  onTriggerUpload,
}: StudyStudioProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(documents[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<'summary' | 'quiz'>('summary');
  const [summaries, setSummaries] = useState<Record<string, DocumentSummary>>({});
  const [quizzes, setQuizzes] = useState<Record<string, DocumentQuiz>>({});
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (documents.length > 0 && !documents.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(documents[0].id);
    }
  }, [documents, selectedDocId]);

  const activeSummary = selectedDocId ? summaries[selectedDocId] : undefined;
  const activeQuiz = selectedDocId ? quizzes[selectedDocId] : undefined;

  const handleGenerateSummary = async (force = false) => {
    if (!selectedDocId) return;
    setIsLoading(true);
    setError(null);
    try {
      const summary = await generateSummary(selectedDocId, force);
      setSummaries((prev) => ({ ...prev, [selectedDocId]: summary }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate document summary.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateQuiz = async (force = false) => {
    if (!selectedDocId) return;
    setIsLoading(true);
    setError(null);
    try {
      const quiz = await generateQuiz(selectedDocId, force);
      setQuizzes((prev) => ({ ...prev, [selectedDocId]: quiz }));
      setSelectedAnswers({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate study quiz.');
    } finally {
      setIsLoading(false);
    }
  };

  if (documents.length === 0) {
    return (
      <section className="flex-1 h-full overflow-y-auto bg-slate-50 p-8 flex items-center justify-center">
        <div className="max-w-md text-center bg-white border border-slate-200 rounded-xl p-8">
          <BookOpenCheck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-900 font-display">Study Studio</h1>
          <p className="text-sm text-slate-600 mt-2 mb-5">
            Upload a PDF document first to generate structured page-referenced summaries and interactive practice quizzes.
          </p>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            Upload PDF
          </button>
        </div>
      </section>
    );
  }

  const answeredCount = activeQuiz
    ? activeQuiz.questions.filter((q) => selectedAnswers[`${selectedDocId}_${q.id}`] !== undefined).length
    : 0;
  const correctCount = activeQuiz
    ? activeQuiz.questions.filter(
        (q) => selectedAnswers[`${selectedDocId}_${q.id}`] === q.correctIndex,
      ).length
    : 0;

  return (
    <section
      aria-label="Document summary and quiz studio"
      className="flex-1 min-w-0 h-full overflow-y-auto workspace-scroll bg-slate-50 p-6 lg:p-8"
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Controls Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
          <div className="flex-1 min-w-[240px]">
            <label
              htmlFor="study-doc-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Target document
            </label>
            <select
              id="study-doc-select"
              value={selectedDocId}
              onChange={(e) => {
                setSelectedDocId(e.target.value);
                setError(null);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.filename} ({doc.totalPages} pages)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="tablist"
              aria-label="Study mode"
              className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'summary'}
                onClick={() => setActiveTab('summary')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeTab === 'summary'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Summary
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'quiz'}
                onClick={() => setActiveTab('quiz')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeTab === 'quiz'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Practice Quiz
              </button>
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={() =>
                activeTab === 'summary'
                  ? void handleGenerateSummary(Boolean(activeSummary))
                  : void handleGenerateQuiz(Boolean(activeQuiz))
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>
                {isLoading
                  ? 'Generating...'
                  : activeTab === 'summary'
                    ? activeSummary
                      ? 'Regenerate Summary'
                      : 'Generate Summary'
                    : activeQuiz
                      ? 'New Quiz'
                      : 'Generate Quiz'}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {/* Summary Tab */}
        {activeTab === 'summary' && (
          <>
            {!activeSummary && !isLoading && (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <BookOpenCheck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <h2 className="text-base font-semibold text-slate-900 font-display">
                  Structured Document Summary
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto">
                  Extract an executive overview, core topics, and page-referenced takeaways directly from the selected PDF.
                </p>
              </div>
            )}

            {activeSummary && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 font-display">
                    {activeSummary.filename}
                  </h2>
                  <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                    {activeSummary.overview}
                  </p>
                </div>

                {activeSummary.keyTopics.length > 0 && (
                  <div className="pt-4 border-t border-slate-200">
                    <h3 className="text-xs font-semibold text-slate-900 mb-2">
                      Key Topics Covered
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {activeSummary.keyTopics.join(' · ')}
                    </p>
                  </div>
                )}

                <div className="pt-4 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-900 mb-3">
                    Page-Referenced Takeaways
                  </h3>
                  <ul className="divide-y divide-slate-100">
                    {activeSummary.takeaways.map((item, idx) => (
                      <li
                        key={idx}
                        className="py-3 flex items-start justify-between gap-4"
                      >
                        <span className="text-sm text-slate-800 leading-relaxed">
                          {item.point}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPage(selectedDocId, item.pageNumber, item.point)
                          }
                          className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 mt-0.5 tabular-nums cursor-pointer"
                        >
                          Page {item.pageNumber}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </>
        )}

        {/* Quiz Tab */}
        {activeTab === 'quiz' && (
          <>
            {!activeQuiz && !isLoading && (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <HelpCircle className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <h2 className="text-base font-semibold text-slate-900 font-display">
                  Interactive Knowledge Check
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto">
                  Generate 5 multiple-choice questions grounded in the selected document, complete with explanations and source page links.
                </p>
              </div>
            )}

            {activeQuiz && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-900">
                    {activeQuiz.filename} — Practice Quiz
                  </span>
                  <span className="font-mono text-xs text-slate-700 tabular-nums">
                    Score: {correctCount} / {activeQuiz.questions.length} ({answeredCount} answered)
                  </span>
                </div>

                {activeQuiz.questions.map((q, qIdx) => {
                  const key = `${selectedDocId}_${q.id}`;
                  const chosen = selectedAnswers[key];
                  const isAnswered = chosen !== undefined;

                  return (
                    <div
                      key={q.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                          {qIdx + 1}. {q.question}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onOpenPage(selectedDocId, q.pageNumber)}
                          className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
                        >
                          Page {q.pageNumber}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        {q.options.map((opt, optIdx) => {
                          const isThisSelected = chosen === optIdx;
                          const isCorrectOption = q.correctIndex === optIdx;

                          let styleClass =
                            'border-slate-200 bg-white hover:bg-slate-50 text-slate-800';
                          if (isAnswered) {
                            if (isCorrectOption) {
                              styleClass =
                                'border-emerald-300 bg-emerald-50 text-emerald-950 font-medium';
                            } else if (isThisSelected) {
                              styleClass = 'border-red-300 bg-red-50 text-red-900';
                            } else {
                              styleClass = 'border-slate-200 bg-slate-50/50 text-slate-500';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() =>
                                setSelectedAnswers((prev) => ({
                                  ...prev,
                                  [key]: optIdx,
                                }))
                              }
                              className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors flex items-center justify-between gap-3 cursor-pointer ${styleClass}`}
                            >
                              <span>{opt}</span>
                              {isAnswered && isCorrectOption && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              )}
                              {isAnswered && isThisSelected && !isCorrectOption && (
                                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {isAnswered && (
                        <p className="text-xs text-slate-700 pt-2 border-t border-slate-100 leading-relaxed">
                          <strong className="text-slate-900">Explanation:</strong>{' '}
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
