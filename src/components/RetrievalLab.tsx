import { useState } from 'react';
import { ExternalLink, FlaskConical, Play } from 'lucide-react';
import { runEvaluation } from '../services/api';
import type {
  DocumentRecord,
  EvaluationResult,
  RetrievalStrategy,
} from '../types/documind';

interface RetrievalLabProps {
  documents: DocumentRecord[];
  selectedDocIds: string[];
  onOpenCitation: (docId: string, pageNumber: number, excerpt?: string) => void;
}

const EVAL_PRESETS = [
  {
    label: 'Concept Definition',
    question: 'What are the four steps of RAG and why is RAG used over fine-tuning?',
  },
  {
    label: 'Technical Detail',
    question: 'What is the difference between with_structured_output and Output Parsers?',
  },
  {
    label: 'Retrieval Mechanics',
    question: 'How does MMR differ from Multi-Query retrieval?',
  },
  {
    label: 'Abstention Guardrail',
    question: 'What is the standard recipe for baking sourdough bread?',
  },
];

export function RetrievalLab({
  documents,
  selectedDocIds,
  onOpenCitation,
}: RetrievalLabProps) {
  const [question, setQuestion] = useState(EVAL_PRESETS[0].question);
  const [strategy, setStrategy] = useState<RetrievalStrategy>('hybrid');
  const [useMultiQuery, setUseMultiQuery] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (queryOverride?: string) => {
    const q = (queryOverride ?? question).trim();
    if (!q) {
      setError('Enter a test question to evaluate retrieval.');
      return;
    }
    setIsRunning(true);
    setError(null);
    try {
      const res = await runEvaluation({
        question: q,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        strategy,
        useMultiQuery,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <section
      aria-label="RAG Retrieval Evaluation Lab"
      className="flex-1 min-w-0 h-full overflow-y-auto workspace-scroll bg-slate-50 p-6 lg:p-8"
    >
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900 font-display flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-blue-700" />
                <span>Retrieval Evaluation Lab</span>
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Inspect semantic similarity scores, BM25 lexical matching, latency, and citation grounding across retrieval configurations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {EVAL_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setQuestion(preset.question);
                  void handleRun(preset.question);
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 min-w-0">
                <label htmlFor="eval-question-input" className="sr-only">
                  Evaluation test question
                </label>
                <input
                  id="eval-question-input"
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Enter a test query to inspect retrieved chunks and scores..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={isRunning || documents.length === 0}
                onClick={() => void handleRun()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>{isRunning ? 'Evaluating...' : 'Run Probe'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="eval-strategy-select" className="text-xs font-medium text-slate-600">
                  Strategy
                </label>
                <select
                  id="eval-strategy-select"
                  aria-label="Evaluation retrieval strategy"
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value as RetrievalStrategy)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                >
                  <option value="hybrid">Hybrid (Vector + BM25)</option>
                  <option value="semantic">Semantic Vector Only</option>
                  <option value="mmr">MMR (Diverse)</option>
                </select>
              </div>

              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useMultiQuery}
                  onChange={(e) => setUseMultiQuery(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>Multi-Query expansion</span>
              </label>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {error}
            </div>
          )}
        </div>

        {result && (
          <div className="space-y-6">
            {/* Summary Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Top Combined Score</div>
                <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                  {result.topScore.toFixed(3)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Chunks Retrieved</div>
                <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                  {result.retrievedCount}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Model Confidence</div>
                <div className="text-xl font-bold text-slate-900 mt-1 capitalize">
                  {result.confidence}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">End-to-End Latency</div>
                <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                  {result.latencyMs} ms
                </div>
              </div>
            </div>

            {/* Synthesized Answer */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-xs font-semibold text-slate-900 mb-2">
                Synthesized Response
              </h2>
              <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {result.answer}
              </p>
            </div>

            {/* Retrieved Chunk Ranking Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-xs font-semibold text-slate-900">
                  Retrieved Candidate Chunks
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-4 py-2.5 font-semibold">Document</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Page</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Semantic</th>
                      <th className="px-4 py-2.5 font-semibold text-right">BM25</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Combined</th>
                      <th className="px-4 py-2.5 font-semibold">Passage Excerpt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.retrievedPreview.map((row) => {
                      const doc = documents.find((d) => d.filename === row.documentName);
                      return (
                        <tr key={row.chunkId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                            {row.documentName}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {doc ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenCitation(doc.id, row.pageNumber, row.excerpt)
                                }
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline font-semibold cursor-pointer"
                              >
                                {row.pageNumber}
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : (
                              row.pageNumber
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {row.semanticScore.toFixed(3)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {row.bm25Score.toFixed(3)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {row.combinedScore.toFixed(3)}
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-md">
                            <p className="line-clamp-2">{row.excerpt}</p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
