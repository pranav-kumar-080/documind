import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { KnowledgeSidebar } from './components/KnowledgeSidebar';
import { PdfViewerPane } from './components/PdfViewerPane';
import { RetrievalLab } from './components/RetrievalLab';
import { StudyStudio } from './components/StudyStudio';
import { TopBar, type WorkspaceView } from './components/TopBar';
import {
  askQuestion,
  clearSessionHistory,
  createSession,
  deleteDocument,
  fetchDocuments,
  fetchSessions,
  removeSession,
  restoreSampleDocument,
  uploadDocuments,
} from './services/api';
import type {
  ChatSession,
  DocumentRecord,
  RetrievalStrategy,
  SourceCitation,
} from './types/documind';

interface ViewerTarget {
  documentId: string;
  pageNumber: number;
  highlightExcerpt?: string;
}

const EMPTY_SESSION: ChatSession = {
  id: 'session_default',
  title: 'Knowledge Workspace',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  messages: [],
};

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('assistant');
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([EMPTY_SESSION]);
  const [activeSessionId, setActiveSessionId] = useState<string>('session_default');
  const [strategy, setStrategy] = useState<RetrievalStrategy>('hybrid');
  const [useMultiQuery, setUseMultiQuery] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isBootLoading, setIsBootLoading] = useState(true);

  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const [docs, sess] = await Promise.all([fetchDocuments(), fetchSessions()]);
      setDocuments(docs);
      if (sess.length > 0) {
        setSessions(sess);
        setActiveSessionId((prev) =>
          sess.some((s) => s.id === prev) ? prev : sess[0].id,
        );
      }
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to connect to the DocuMind server.',
      );
    } finally {
      setIsBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? EMPTY_SESSION;

  const handleUploadFiles = async (files: File[]) => {
    setIsUploading(true);
    setUploadError(null);
    try {
      const res = await uploadDocuments(files);
      if (res.documents.length > 0) {
        const updatedDocs = await fetchDocuments();
        setDocuments(updatedDocs);
        setSelectedDocIds((prev) => {
          if (prev.length === 0) return [];
          return [...prev, ...res.documents.map((d) => d.id)];
        });
      }
      if (res.errors && res.errors.length > 0) {
        setUploadError(res.errors.map((e) => `${e.filename}: ${e.error}`).join(' '));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    try {
      await deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
      if (viewerTarget?.documentId === docId) {
        setViewerTarget(null);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  const handleRestoreSample = async () => {
    setIsUploading(true);
    setUploadError(null);
    try {
      await restoreSampleDocument();
      const updatedDocs = await fetchDocuments();
      setDocuments(updatedDocs);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not restore sample PDF.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleToggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) => {
      const currentActive = prev.length === 0 ? documents.map((d) => d.id) : prev;
      if (currentActive.includes(docId)) {
        const next = currentActive.filter((id) => id !== docId);
        // If user unchecks all, keep explicit empty? Wait: empty array means "all", so prevent unchecking last OR track explicit selection cleanly:
        return next.length === 0 ? [docId] : next;
      }
      const next = [...currentActive, docId];
      return next.length === documents.length ? [] : next;
    });
  };

  const handleSelectAllDocs = () => {
    setSelectedDocIds([]);
  };

  const handleSendQuestion = async (question: string) => {
    setIsAsking(true);
    setChatError(null);
    try {
      const scopedDocIds =
        selectedDocIds.length > 0 ? selectedDocIds : documents.map((d) => d.id);
      const res = await askQuestion({
        sessionId: activeSession.id,
        question,
        documentIds: scopedDocIds,
        strategy,
        useMultiQuery,
      });
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === res.session.id);
        if (!exists) return [res.session, ...prev];
        return prev.map((s) => (s.id === res.session.id ? res.session : s));
      });
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Failed to generate answer from documents.',
      );
    } finally {
      setIsAsking(false);
    }
  };

  const handleCreateSession = async () => {
    try {
      const created = await createSession();
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setActiveView('assistant');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not create new chat.');
    }
  };

  const handleClearSession = async () => {
    try {
      const cleared = await clearSessionHistory(activeSession.id);
      setSessions((prev) => prev.map((s) => (s.id === cleared.id ? cleared : s)));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not clear history.');
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      const remaining = await removeSession(sessionId);
      setSessions(remaining);
      if (activeSessionId === sessionId && remaining.length > 0) {
        setActiveSessionId(remaining[0].id);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not delete conversation.');
    }
  };

  const handleOpenCitation = (citation: SourceCitation) => {
    setViewerTarget({
      documentId: citation.documentId,
      pageNumber: citation.pageNumber,
      highlightExcerpt: citation.excerpt,
    });
  };

  const handleOpenDocPage = (docId: string, pageNumber = 1, excerpt?: string) => {
    setViewerTarget({
      documentId: docId,
      pageNumber,
      highlightExcerpt: excerpt,
    });
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onToggleSidebar={() => setIsMobileSidebarOpen((v) => !v)}
        isUploading={isUploading}
      />

      <main className="flex-1 min-h-0 flex overflow-hidden">
        <KnowledgeSidebar
          activeView={activeView}
          onSelectView={setActiveView}
          documents={documents}
          selectedDocIds={selectedDocIds}
          onToggleDocSelection={handleToggleDocSelection}
          onSelectAllDocs={handleSelectAllDocs}
          onUploadFiles={(files) => void handleUploadFiles(files)}
          onDeleteDocument={(id) => void handleDeleteDocument(id)}
          onOpenDocumentViewer={(id, page) => handleOpenDocPage(id, page ?? 1)}
          onRestoreSample={() => void handleRestoreSample()}
          sessions={sessions}
          activeSessionId={activeSession.id}
          onSelectSession={(id) => {
            setActiveSessionId(id);
            setActiveView('assistant');
          }}
          onCreateSession={() => void handleCreateSession()}
          onDeleteSession={(id) => void handleDeleteSession(id)}
          isUploading={isUploading}
          uploadError={uploadError}
          onDismissUploadError={() => setUploadError(null)}
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          fileInputRef={fileInputRef}
        />

        {isBootLoading ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Loading knowledge workspace...
          </div>
        ) : activeView === 'assistant' ? (
          <ChatWorkspace
            session={activeSession}
            documents={documents}
            selectedDocIds={selectedDocIds}
            strategy={strategy}
            onChangeStrategy={setStrategy}
            useMultiQuery={useMultiQuery}
            onToggleMultiQuery={() => setUseMultiQuery((v) => !v)}
            onSendQuestion={handleSendQuestion}
            onClearSession={() => void handleClearSession()}
            onOpenCitation={handleOpenCitation}
            isAsking={isAsking}
            chatError={chatError}
            onDismissError={() => setChatError(null)}
          />
        ) : activeView === 'study' ? (
          <StudyStudio
            documents={documents}
            onOpenPage={handleOpenDocPage}
            onTriggerUpload={() => fileInputRef.current?.click()}
          />
        ) : (
          <RetrievalLab
            documents={documents}
            selectedDocIds={selectedDocIds}
            onOpenCitation={handleOpenDocPage}
          />
        )}

        {viewerTarget && (
          <PdfViewerPane
            documentId={viewerTarget.documentId}
            pageNumber={viewerTarget.pageNumber}
            highlightExcerpt={viewerTarget.highlightExcerpt}
            onChangePage={(page) =>
              setViewerTarget((prev) =>
                prev ? { ...prev, pageNumber: page, highlightExcerpt: undefined } : null,
              )
            }
            onClose={() => setViewerTarget(null)}
          />
        )}
      </main>
    </div>
  );
}
