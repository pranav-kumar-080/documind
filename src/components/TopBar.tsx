import { BookOpen, Menu, Upload } from 'lucide-react';

export type WorkspaceView = 'assistant' | 'study' | 'evaluation';

interface TopBarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  onTriggerUpload: () => void;
  onToggleSidebar: () => void;
  isUploading: boolean;
}

export function TopBar({
  activeView,
  onSelectView,
  onTriggerUpload,
  onToggleSidebar,
  isUploading,
}: TopBarProps) {
  const navItems: Array<{ id: WorkspaceView; label: string }> = [
    { id: 'assistant', label: 'Assistant' },
    { id: 'study', label: 'Study Studio' },
    { id: 'evaluation', label: 'Retrieval Lab' },
  ];

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 md:gap-8 shrink-0">
      {/* Zone 1: Brand Title (single text element) */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle knowledge base sidebar"
          className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Menu className="w-5 h-5" />
        </button>
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('assistant');
          }}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
        >
          <span className="w-7 h-7 rounded-md bg-blue-700 text-white flex items-center justify-center">
            <BookOpen className="w-4 h-4" />
          </span>
          DocuMind
        </a>
      </div>

      {/* Zone 2: Concise single-line navigation tabs (desktop/tablet) */}
      <nav aria-label="Workspace views" className="hidden md:flex items-center gap-6">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 cursor-pointer ${
                isActive
                  ? 'text-blue-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-700" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          disabled={isUploading}
          className="inline-flex items-center gap-2 px-3.5 md:px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>{isUploading ? 'Indexing...' : 'Upload PDF'}</span>
        </button>
      </div>
    </header>
  );
}
