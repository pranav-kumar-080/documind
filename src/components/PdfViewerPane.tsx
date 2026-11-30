import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { fetchDocumentDetail } from '../services/api';
import type { DocumentRecord, PageContent } from '../types/documind';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

interface PdfViewerPaneProps {
  documentId: string;
  pageNumber: number;
  highlightExcerpt?: string;
  onChangePage: (page: number) => void;
  onClose: () => void;
}

export function PdfViewerPane({
  documentId,
  pageNumber,
  highlightExcerpt,
  onChangePage,
  onClose,
}: PdfViewerPaneProps) {
  const [docInfo, setDocInfo] = useState<DocumentRecord | null>(null);
  const [pages, setPages] = useState<PageContent[]>([]);
  const [viewMode, setViewMode] = useState<'canvas' | 'text'>('canvas');
  const [zoom, setZoom] = useState(1.0);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pageInput, setPageInput] = useState(String(pageNumber));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  useEffect(() => {
    setPageInput(String(pageNumber));
  }, [pageNumber]);

  useEffect(() => {
    let cancelled = false;
    let loadedPdf: pdfjsLib.PDFDocumentProxy | null = null;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function load() {
      setIsLoading(true);
      setRenderError(null);

      try {
        const detail = await fetchDocumentDetail(documentId);
        if (cancelled) return;
        setDocInfo(detail.document);
        setPages(detail.pages);

        activeTask = pdfjsLib.getDocument({
          url: `/api/documents/${encodeURIComponent(documentId)}/file`,
        });
        loadedPdf = await activeTask.promise;
        if (cancelled) {
          await loadedPdf.cleanup();
          await activeTask.destroy();
          return;
        }
        setPdfDoc(loadedPdf);
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Unable to render PDF binary. Showing extracted text.',
          );
          setViewMode('text');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (loadedPdf) {
        void loadedPdf.cleanup();
      }
      if (activeTask) {
        void activeTask.destroy();
      }
      setPdfDoc(null);
    };
  }, [documentId]);

  useEffect(() => {
    if (viewMode !== 'canvas' || !pdfDoc || !canvasRef.current) return;

    let cancelled = false;
    const clampedPage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }
        const page = await pdfDoc.getPage(clampedPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 440 * zoom;
        const scale = targetWidth / baseViewport.width;
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('Rendering cancelled')) {
          setRenderError('Could not render PDF page. Switched to extracted text view.');
          setViewMode('text');
        }
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [pdfDoc, pageNumber, zoom, viewMode]);

  const totalPages = pdfDoc?.numPages ?? docInfo?.totalPages ?? Math.max(1, pages.length);
  const currentPageContent = pages.find((p) => p.pageNumber === pageNumber)?.text ?? '';

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.min(Math.max(1, parsed), totalPages);
      onChangePage(clamped);
    }
  };

  return (
    <aside
      aria-label="PDF page viewer"
      className="w-full xl:w-[490px] lg:w-[420px] h-full bg-white border-l border-slate-200 flex flex-col shrink-0 fixed lg:static inset-0 z-30"
    >
      {/* Viewer Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-slate-900 truncate">
            {docInfo?.filename ?? 'Document Viewer'}
          </h2>
          <p className="text-xs text-slate-500 tabular-nums">
            Viewing page {pageNumber} of {totalPages}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('canvas')}
              className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                viewMode === 'canvas'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              PDF Page
            </button>
            <button
              type="button"
              onClick={() => setViewMode('text')}
              className={`px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                viewMode === 'text'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Text
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close PDF viewer"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pagination & Zoom Toolbar */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangePage(Math.max(1, pageNumber - 1))}
            disabled={pageNumber <= 1}
            aria-label="Previous PDF page"
            className="p-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <form onSubmit={handlePageSubmit} className="flex items-center gap-1.5 text-xs">
            <label htmlFor="pdf-page-jump" className="sr-only">
              Jump to page number
            </label>
            <input
              id="pdf-page-jump"
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              className="w-11 px-1.5 py-1 text-center font-mono text-xs border border-slate-300 rounded bg-white text-slate-900 tabular-nums"
            />
            <span className="text-slate-500 tabular-nums">/ {totalPages}</span>
          </form>

          <button
            type="button"
            onClick={() => onChangePage(Math.min(totalPages, pageNumber + 1))}
            disabled={pageNumber >= totalPages}
            aria-label="Next PDF page"
            className="p-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {viewMode === 'canvas' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out"
              className="p-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono text-slate-600 w-11 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.75, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in"
              className="p-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Highlighted Cited Passage Context */}
      {highlightExcerpt && (
        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 shrink-0">
          <span className="font-semibold">Cited passage on Page {pageNumber}: </span>
          <span className="text-amber-900">{highlightExcerpt}</span>
        </div>
      )}

      {/* Main Viewer Canvas / Text */}
      <div className="flex-1 overflow-auto workspace-scroll bg-slate-100 p-4">
        {isLoading ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-500">
            Loading PDF page {pageNumber}...
          </div>
        ) : viewMode === 'canvas' && !renderError ? (
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              data-testid="pdf-page-canvas"
              className="bg-white shadow-sm border border-slate-200 rounded"
            />
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-3 pb-2 border-b border-slate-100">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              <span>Extracted text — Page {pageNumber}</span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
              {currentPageContent || 'No extractable text on this page.'}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
