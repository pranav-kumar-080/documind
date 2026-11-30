import { useRef, useState } from 'react';
import {
  CheckSquare,
  Eye,
  FileText,
  MessageSquarePlus,
  RotateCcw,
  Square,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ChatSession, DocumentRecord } from '../types/documind';
import type { WorkspaceView } from './TopBar';
import { formatBytes } from '../utils/exportReport';

interface KnowledgeSidebarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  documents: DocumentRecord[];
  selectedDocIds: string[];
  onToggleDocSelection: (docId: string) => void;
  onSelectAllDocs: () => void;
  onUploadFiles: (files: File[]) => void;
  onDeleteDocument: (docId: string, filename: string) => void;
  onOpenDocumentViewer: (docId: string, pageNumber?: number) => void;
  onRestoreSample: () => void;
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: () => void;
  onDeleteSession: (sessionId: string) => void;
  isUploading: boolean;
  uploadError: string | null;
  onDismissUploadError: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export function KnowledgeSidebar({
  activeView,
  onSelectView,
  documents,
  selectedDocIds,
  onToggleDocSelection,
  onSelectAllDocs,
  onUploadFiles,
  onDeleteDocument,
  onOpenDocumentViewer,
  onRestoreSample,
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  isUploading,
  uploadError,
  onDismissUploadError,
  isOpenMobile,
  onCloseMobile,
  fileInputRef,
}: KnowledgeSidebarProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dropDepth = useRef(0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onUploadFiles(files);
    }
    e.target.value = '';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dropDepth.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dropDepth.current -= 1;
    if (dropDepth.current <= 0) {
      dropDepth.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dropDepth.current = 0;
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  const allSelected =
    documents.length > 0 &&
    (selectedDocIds.length === 0 || selectedDocIds.length === documents.length);

  const sidebarContent = (
    <aside
      aria-label="Knowledge base and conversations"
      className="w-[280px] h-full bg-white border-r border-slate-200 flex flex-col shrink-0"
    >
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Select PDF files to upload"
      />

      {/* Mobile close header */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-200">
        <span className="text-sm font-semibold text-slate-900">Workspace</span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile workspace view links */}
      <div className="md:hidden px-3 py-2.5 border-b border-slate-200 flex items-center gap-1">
        {(
          [
            { id: 'assistant', label: 'Assistant' },
            { id: 'study', label: 'Study' },
            { id: 'evaluation', label: 'Lab' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectView(item.id);
              onCloseMobile();
            }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeView === item.id
                ? 'bg-blue-50 text-blue-700 font-semibold'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Dropzone */}
      <div className="p-4 border-b border-slate-200">
        <div
          onDragEnter={handleDragEnter}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-3.5 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <UploadCloud className="w-5 h-5 text-slate-500 mx-auto mb-1.5" />
          <p className="text-xs font-medium text-slate-700">
            Drop PDFs here or{' '}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="text-blue-700 hover:underline font-semibold cursor-pointer"
            >
              browse files
            </button>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Multiple PDFs supported · Up to 25 MB each
          </p>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mt-2.5 p-2.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start justify-between gap-2"
          >
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={onDismissUploadError}
              aria-label="Dismiss upload error"
              className="text-red-500 hover:text-red-800 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Documents List */}
      <div className="flex-1 overflow-y-auto workspace-scroll">
        <div className="px-4 pt-4 pb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900 tracking-tight">
            Knowledge Base <span className="text-slate-500 font-normal tabular-nums">({documents.length})</span>
          </h2>
          {documents.length > 1 && (
            <button
              type="button"
              onClick={onSelectAllDocs}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              {allSelected ? 'All active' : 'Select all'}
            </button>
          )}
        </div>

        {documents.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            <p className="text-xs text-slate-600 mb-3">
              No PDFs indexed yet. Upload your notes, papers, or manuals to start asking questions.
            </p>
            <button
              type="button"
              onClick={onRestoreSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Load Sample PDF
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label="Uploaded PDF documents">
            {documents.map((doc) => {
              const isSelected =
                selectedDocIds.length === 0 || selectedDocIds.includes(doc.id);
              return (
                <li
                  key={doc.id}
                  className="px-3.5 py-3 hover:bg-slate-50/90 transition-colors"
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleDocSelection(doc.id)}
                      aria-label={`Include ${doc.filename} in search`}
                      aria-pressed={isSelected}
                      className="mt-0.5 text-slate-500 hover:text-blue-700 shrink-0 cursor-pointer"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-blue-700" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenDocumentViewer(doc.id, 1)}
                          className="text-left text-sm font-medium text-slate-900 hover:text-blue-700 truncate flex-1 cursor-pointer"
                          title={doc.filename}
                        >
                          {doc.filename}
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenDocumentViewer(doc.id, 1)}
                            aria-label={`View ${doc.filename}`}
                            title="Open in PDF viewer"
                            className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDocument(doc.id, doc.filename)}
                            aria-label={`Delete ${doc.filename}`}
                            title="Delete document"
                            className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Zero-pill clean inline metadata */}
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums whitespace-nowrap">
                        {doc.totalPages} {doc.totalPages === 1 ? 'page' : 'pages'}
                        <span aria-hidden="true"> · </span>
                        {formatBytes(doc.fileSize)}
                        <span aria-hidden="true"> · </span>
                        <span className="text-emerald-700 font-medium">
                          {doc.status === 'indexed' ? 'Indexed' : doc.status}
                        </span>
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Chat Sessions */}
        <div className="mt-2 pt-3 border-t border-slate-200">
          <div className="px-4 pb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 tracking-tight">
              Conversations
            </h2>
            <button
              type="button"
              onClick={onCreateSession}
              aria-label="New conversation"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>New chat</span>
            </button>
          </div>

          <ul className="px-2 pb-4 space-y-0.5" aria-label="Chat sessions">
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <li key={session.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onCloseMobile();
                    }}
                    className={`flex-1 min-w-0 text-left px-2.5 py-2 rounded-md text-xs transition-colors truncate cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                    title={session.title}
                  >
                    {session.title}
                  </button>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      aria-label={`Delete conversation ${session.title}`}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block h-full">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
