import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { Notebook, Tag, NoteListItem, Note } from '../types';
import { TopBar } from '../components/layout/TopBar';
import { LeftNav } from '../components/layout/LeftNav';
import { NoteListPane } from '../components/workspace/NoteListPane';
import { NoteEditorPane } from '../components/workspace/NoteEditorPane';
import { EnexImportModal } from '../components/workspace/EnexImportModal';
import { TrashModal } from '../components/workspace/TrashModal';
import { SearchModal } from '../components/workspace/SearchModal';
import { SettingsModal } from '../components/workspace/SettingsModal';
import { CommandPalette } from '../components/workspace/CommandPalette';
import { TemplateModal } from '../components/workspace/TemplateModal';
import { AdminConsoleModal } from '../components/workspace/AdminConsoleModal';
import { WebClipperModal } from '../components/workspace/WebClipperModal';
import { AdvancedFilterState } from '../components/workspace/AdvancedFilterDrawer';
import { Compass, List, BookOpen } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { cn } from '../lib/utils';

type MobileTab = 'nav' | 'list' | 'note';

export const WorkspacePage: React.FC = () => {
  const { toggleTheme } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialNoteId = searchParams.get('noteId');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>(() => (initialNoteId ? 'note' : 'list'));
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [notes, setNotes] = useState<NoteListItem[]>([]);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [currentWorkspace, setCurrentWorkspace] = useState<any>(null);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [isSharedActive, setIsSharedActive] = useState(false);
  const [isFavoritesActive, setIsFavoritesActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(initialNoteId);
  const [activeNote, setActiveNote] = useState<Note | null>(null);
  const [activeNoteError, setActiveNoteError] = useState<number | null>(null);

  useEffect(() => {
    if (selectedNoteId) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (next.get('noteId') !== selectedNoteId) {
            next.set('noteId', selectedNoteId);
            return next;
          }
          return prev;
        },
        { replace: true }
      );
    }
  }, [selectedNoteId, setSearchParams]);

  useEffect(() => {
    const qNoteId = searchParams.get('noteId');
    if (qNoteId && qNoteId !== selectedNoteId) {
      setSelectedNoteId(qNoteId);
      if (isMobile) {
        setMobileTab('note');
      }
    }
  }, [searchParams, isMobile]);

  const [advancedFilters, setAdvancedFilters] = useState<AdvancedFilterState>({
    datePreset: 'all',
    attachmentFilter: 'all',
    selectedTagNames: [],
  });

  const [loadingNotes, setLoadingNotes] = useState(false);
  const [loadingActiveNote, setLoadingActiveNote] = useState(false);

  // Modals
  const [showImportModal, setShowImportModal] = useState(false);
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showAdminConsoleModal, setShowAdminConsoleModal] = useState(false);
  const [showClipperModal, setShowClipperModal] = useState(false);

  // Global Command+K / Ctrl+K shortcut
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  // 1. Initial Load: Notebooks and Tags
  useEffect(() => {
    loadNotebooksAndTags();
  }, []);

  const loadNotebooksAndTags = async (wsId?: string) => {
    try {
      const [nbs, tgs, wsList] = await Promise.all([
        api.notebooks.list(wsId),
        api.tags.list(),
        api.workspaces.list(),
      ]);
      setNotebooks(nbs || []);
      setTags(tgs || []);
      if (wsList && wsList.length > 0) {
        setWorkspaces(wsList);
        if (!currentWorkspace) {
          setCurrentWorkspace(wsList[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load navigation items:', err);
    }
  };

  const handleCreateWorkspace = async () => {
    const name = window.prompt('请输入新工作区名称：');
    if (!name || !name.trim()) return;
    try {
      const ws = await api.workspaces.create({ name: name.trim() });
      setWorkspaces((prev) => [...prev, ws]);
      setCurrentWorkspace(ws);
      loadNotebooksAndTags(ws.id);
    } catch (err: any) {
      alert('创建工作区失败：' + err.message);
    }
  };

  // 2. Load Notes based on filters (notebook, tag, query, shared, favorites, advancedFilters)
  useEffect(() => {
    loadNotes();
  }, [selectedNotebookId, selectedTagId, searchQuery, isSharedActive, isFavoritesActive, advancedFilters]);

  const loadNotes = async () => {
    setLoadingNotes(true);
    try {
      let res: any;
      if (isSharedActive) {
        res = await api.notes.listShared(50, 0);
      } else {
        const hasAtt =
          advancedFilters.attachmentFilter === 'has'
            ? true
            : advancedFilters.attachmentFilter === 'none'
            ? false
            : undefined;

        res = await api.notes.list({
          notebookId: selectedNotebookId || undefined,
          tag: selectedTagId
            ? tags.find((t) => t.id === selectedTagId)?.name
            : advancedFilters.selectedTagNames.length > 0
            ? advancedFilters.selectedTagNames[0]
            : undefined,
          q: searchQuery.trim() || undefined,
          isFavorite: isFavoritesActive ? true : undefined,
          startDate: advancedFilters.startDate,
          endDate: advancedFilters.endDate,
          hasAttachment: hasAtt,
          sortBy: 'updatedAt',
          sortOrder: 'desc',
          limit: 50,
        });
      }

      const fetchedNotes: NoteListItem[] = res.items || [];
      setNotes(fetchedNotes);

      // Auto-select first note if nothing selected
      if (fetchedNotes.length > 0 && !selectedNoteId) {
        setSelectedNoteId(fetchedNotes[0].id);
      } else if (fetchedNotes.length === 0) {
        setSelectedNoteId(null);
        setActiveNote(null);
      }
    } catch (err) {
      console.error('Failed to load notes:', err);
    } finally {
      setLoadingNotes(false);
    }
  };

  // 3. Load Active Note Detail
  useEffect(() => {
    if (!selectedNoteId) {
      setActiveNote(null);
      setActiveNoteError(null);
      return;
    }

    setLoadingActiveNote(true);
    setActiveNoteError(null);
    api.notes
      .get(selectedNoteId)
      .then((data) => {
        setActiveNote(data);
        setActiveNoteError(null);
      })
      .catch((err: any) => {
        console.error('Failed to get note details:', err);
        const status =
          err.status ||
          (err.message?.includes('403') || err.message?.includes('Forbidden') || err.message?.includes('没有权限')
            ? 403
            : 500);
        setActiveNoteError(status);
        setActiveNote(null);
      })
      .finally(() => setLoadingActiveNote(false));
  }, [selectedNoteId]);

  // 4. Keyboard Shortcuts (/ for search, N for new note, Esc for close modals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      if (e.key === '/' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const searchInput = document.querySelector('header input') as HTMLInputElement;
        if (searchInput) searchInput.focus();
      }

      if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleCreateNote();
      }

      if (e.key === 'Escape') {
        setShowImportModal(false);
        setShowTrashModal(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notebooks, selectedNotebookId]);

  // 5. Actions
  const handleCreateNote = async () => {
    let targetNbId = selectedNotebookId;
    if (!targetNbId) {
      if (notebooks.length === 0) {
        alert('请先创建一个笔记本');
        return;
      }
      targetNbId = notebooks[0].id;
    }

    try {
      const newNote = await api.notes.create({
        notebookId: targetNbId,
        title: '新想法笔记',
        content: '# 新想法\n\n在此开始撰写...',
        contentFormat: 'markdown',
      });

      // Reload notes and select new note
      await loadNotes();
      setSelectedNoteId(newNote.id);
    } catch (err: any) {
      alert(`创建笔记失败: ${err.message}`);
    }
  };

  const handleCreateNotebook = async (parentId?: string) => {
    const parent = parentId ? notebooks.find((n) => n.id === parentId) : null;
    const promptMsg = parent
      ? `在「${parent.name}」下创建子笔记本名称：`
      : '请输入新笔记本名称（例如：项目规划、研发笔记）：';
    const name = prompt(promptMsg);
    if (!name || !name.trim()) return;

    // Fetch user workspaces
    try {
      const userRes = await api.auth.me();
      const workspaceId =
        notebooks[0]?.workspaceId || (notebooks[0] as any)?.workspace_id || userRes.user?.orgId;
      if (!workspaceId) {
        alert('无法确定工作区');
        return;
      }

      const newNb = await api.notebooks.create({
        workspaceId,
        name: name.trim(),
        parentId,
      });

      setNotebooks((prev) => [...prev, newNb]);
      setSelectedNotebookId(newNb.id);
    } catch (err: any) {
      alert(`创建笔记本失败: ${err.message}`);
    }
  };

  const handleCreateTag = async () => {
    const name = prompt('请输入新标签名称（例如：architecture, roadmap）：');
    if (!name || !name.trim()) return;

    try {
      const newTag = await api.tags.create({ name: name.trim() });
      setTags((prev) => [...prev, newTag]);
    } catch (err: any) {
      alert(`创建标签失败: ${err.message}`);
    }
  };

  const handleTrashNote = async (id: string) => {
    try {
      await api.notes.trash(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (selectedNoteId === id) {
        setSelectedNoteId(null);
        setActiveNote(null);
      }
    } catch (err: any) {
      alert(`移入回收站失败: ${err.message}`);
    }
  };

  const handleUpdateActiveNote = (patch: Partial<Note>) => {
    if (activeNote) {
      setActiveNote({ ...activeNote, ...patch });
    }
    // Update preview in list
    if (patch.title !== undefined) {
      setNotes((prev) =>
        prev.map((n) => (n.id === selectedNoteId ? { ...n, title: patch.title! } : n))
      );
    }
  };

  const getListTitle = () => {
    if (searchQuery.trim()) return `搜索结果: "${searchQuery}"`;
    if (isFavoritesActive) return '快捷访问 (收藏)';
    if (isSharedActive) return '与我共享的笔记';
    if (selectedTagId) {
      const t = tags.find((item) => item.id === selectedTagId);
      return t ? `#${t.name}` : '标签笔记';
    }
    if (selectedNotebookId) {
      const nb = notebooks.find((item) => item.id === selectedNotebookId);
      return nb ? nb.name : '笔记本';
    }
    return '全部笔记';
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-zinc-50 dark:bg-zinc-950">
      {/* TopBar */}
      <TopBar
        onToggleSidebar={() => {
          if (isMobile) {
            setMobileTab((prev) => (prev === 'nav' ? 'list' : 'nav'));
          } else {
            setSidebarOpen(!sidebarOpen);
          }
        }}
        onNewNote={() => {
          handleCreateNote();
          if (isMobile) {
            setMobileTab('note');
          }
        }}
        onOpenImport={() => setShowImportModal(true)}
        onOpenClipper={() => setShowClipperModal(true)}
        onOpenSearch={() => setShowSearchModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenAdminConsole={() => setShowAdminConsoleModal(true)}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        workspaces={workspaces}
        currentWorkspace={currentWorkspace}
        onSelectWorkspace={(ws) => {
          setCurrentWorkspace(ws);
          setSelectedNotebookId(null);
          loadNotebooksAndTags(ws.id);
          if (isMobile) {
            setMobileTab('list');
          }
        }}
        onCreateWorkspace={handleCreateWorkspace}
        onSelectNote={(noteId) => {
          setSelectedNoteId(noteId);
          if (isMobile) {
            setMobileTab('note');
          }
        }}
      />

      {/* Main Workspace Layout */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Column: Navigation Sidebar */}
        <aside
          className={cn(
            'h-full bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 shrink-0 transition-all duration-200 ease-in-out no-print',
            mobileTab === 'nav' ? 'w-full block pb-16 overflow-y-auto' : 'hidden md:block',
            'md:static md:z-10 md:pb-0',
            sidebarOpen ? 'md:w-60' : 'md:w-0 md:overflow-hidden'
          )}
        >
          <LeftNav
            notebooks={notebooks}
            tags={tags}
            selectedNotebookId={selectedNotebookId}
            selectedTagId={selectedTagId}
            isTrashActive={false}
            isSharedActive={isSharedActive}
            isFavoritesActive={isFavoritesActive}
            onSelectAllNotes={() => {
              setIsSharedActive(false);
              setIsFavoritesActive(false);
              setSelectedNotebookId(null);
              setSelectedTagId(null);
              setSearchQuery('');
              setMobileTab('list');
            }}
            onSelectSharedWithMe={() => {
              setIsSharedActive(true);
              setIsFavoritesActive(false);
              setSelectedNotebookId(null);
              setSelectedTagId(null);
              setSearchQuery('');
              setMobileTab('list');
            }}
            onSelectFavorites={() => {
              setIsFavoritesActive(true);
              setIsSharedActive(false);
              setSelectedNotebookId(null);
              setSelectedTagId(null);
              setSearchQuery('');
              setMobileTab('list');
            }}
            onOpenTemplates={() => {
              setShowTemplateModal(true);
            }}
            onSelectNotebook={(id) => {
              setIsSharedActive(false);
              setIsFavoritesActive(false);
              setSelectedNotebookId(id);
              setSelectedTagId(null);
              setSearchQuery('');
              setMobileTab('list');
            }}
            onSelectTag={(id) => {
              setIsSharedActive(false);
              setIsFavoritesActive(false);
              setSelectedTagId(id);
              setSelectedNotebookId(null);
              setSearchQuery('');
              setMobileTab('list');
            }}
            onSelectTrash={() => {
              setShowTrashModal(true);
            }}
            onCreateNotebook={handleCreateNotebook}
            onCreateTag={handleCreateTag}
            onRefreshNotebooks={loadNotebooksAndTags}
          />
        </aside>

        {/* Middle Column: Note List Pane */}
        <section
          className={cn(
            'h-full no-print transition-all duration-200',
            mobileTab === 'list' ? 'w-full block pb-16' : 'hidden md:block',
            'md:w-80 md:shrink-0 md:pb-0'
          )}
        >
          <NoteListPane
            notes={notes}
            selectedNoteId={selectedNoteId}
            onSelectNote={(id) => {
              setSelectedNoteId(id);
              setMobileTab('note');
            }}
            onNewNote={() => {
              handleCreateNote();
              setMobileTab('note');
            }}
            isLoading={loadingNotes}
            title={getListTitle()}
            notebooks={notebooks}
            allTags={tags}
            onRefreshNotes={loadNotes}
            advancedFilters={advancedFilters}
            onApplyAdvancedFilters={(f) => setAdvancedFilters(f)}
            onResetAdvancedFilters={() =>
              setAdvancedFilters({ datePreset: 'all', attachmentFilter: 'all', selectedTagNames: [] })
            }
            onCreateNotebook={() => handleCreateNotebook()}
            onOpenSearch={() => setShowSearchModal(true)}
          />
        </section>

        {/* Right Column: Note Reading & Editing Main Stage */}
        <main
          className={cn(
            'h-full overflow-hidden transition-all duration-200',
            mobileTab === 'note' ? 'w-full block pb-16' : 'hidden md:block',
            'md:flex-1 md:pb-0'
          )}
        >
          <NoteEditorPane
            note={activeNote}
            onUpdateNote={handleUpdateActiveNote}
            onTrashNote={handleTrashNote}
            onSelectNote={(id) => {
              setSelectedNoteId(id);
              setMobileTab('note');
            }}
            allTags={tags}
            notebooks={notebooks}
            onRefreshTags={loadNotebooksAndTags}
            onRefreshNote={() => {
              if (selectedNoteId) {
                api.notes.get(selectedNoteId).then((n) => setActiveNote(n));
              }
              loadNotes();
            }}
            isLoading={loadingActiveNote}
            errorStatus={activeNoteError}
            onClearError={() => {
              setActiveNoteError(null);
              setSelectedNoteId(null);
              setActiveNote(null);
              setMobileTab('list');
            }}
            onBack={() => setMobileTab('list')}
          />
        </main>
      </div>

      {/* Command Palette (Cmd+K / Ctrl+K) */}
      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        onNewNote={handleCreateNote}
        onOpenTemplates={() => setShowTemplateModal(true)}
        onOpenSearch={() => setShowSearchModal(true)}
        onOpenTrash={() => setShowTrashModal(true)}
        onOpenShared={() => {
          setIsSharedActive(true);
          setIsFavoritesActive(false);
          setSelectedNotebookId(null);
          setSelectedTagId(null);
        }}
        onOpenEnex={() => setShowImportModal(true)}
        onOpenClipper={() => setShowClipperModal(true)}
        onToggleTheme={toggleTheme}
        onSelectNote={(id) => setSelectedNoteId(id)}
      />

      {/* Template Modal */}
      <TemplateModal
        isOpen={showTemplateModal}
        onClose={() => setShowTemplateModal(false)}
        notebooks={notebooks}
        currentNotebookId={selectedNotebookId || undefined}
        onNoteCreated={(newNote) => {
          loadNotes();
          setSelectedNoteId(newNote.id);
        }}
      />

      {/* ENEX Import Modal */}
      <EnexImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        notebooks={notebooks}
        onImportSuccess={() => {
          loadNotebooksAndTags();
          loadNotes();
        }}
      />

      {/* Trash Management Modal */}
      <TrashModal
        isOpen={showTrashModal}
        onClose={() => setShowTrashModal(false)}
        onRestoreSuccess={() => {
          loadNotes();
        }}
      />

      {/* Spotlight Global Full-Text Search Modal */}
      <SearchModal
        isOpen={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        onSelectNote={(id) => {
          setSelectedNoteId(id);
          if (isMobile) {
            setMobileTab('note');
          }
        }}
      />

      {/* System Settings & Preferences Modal */}
      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
      />

      {/* Enterprise Admin Console Modal */}
      <AdminConsoleModal
        isOpen={showAdminConsoleModal}
        onClose={() => setShowAdminConsoleModal(false)}
      />

      {/* Web Clipper Modal */}
      <WebClipperModal
        isOpen={showClipperModal}
        onClose={() => setShowClipperModal(false)}
        notebooks={notebooks}
        defaultNotebookId={selectedNotebookId || undefined}
        onSuccess={(note) => {
          setSelectedNoteId(note.id);
          loadNotes();
          if (isMobile) {
            setMobileTab('note');
          }
        }}
      />

      {/* Mobile Bottom Navigation Bar (< 768px, pb-safe for iOS Home Indicator) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 pb-safe">
        <div className="flex items-center justify-around h-14 px-2">
          <button
            type="button"
            onClick={() => setMobileTab('nav')}
            className={cn(
              'flex flex-col items-center justify-center flex-1 py-1 min-h-[44px] transition-colors',
              mobileTab === 'nav'
                ? 'text-brand-600 dark:text-brand-400 font-semibold'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
            title="导航"
          >
            <Compass className="w-5 h-5 mb-0.5" />
            <span className="text-[11px]">导航</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('list')}
            className={cn(
              'flex flex-col items-center justify-center flex-1 py-1 min-h-[44px] transition-colors relative',
              mobileTab === 'list'
                ? 'text-brand-600 dark:text-brand-400 font-semibold'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
            title="列表"
          >
            <List className="w-5 h-5 mb-0.5" />
            <span className="text-[11px]">列表</span>
            {notes.length > 0 && (
              <span className="absolute top-1 right-[22%] text-[9px] px-1 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-mono">
                {notes.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('note')}
            className={cn(
              'flex flex-col items-center justify-center flex-1 py-1 min-h-[44px] transition-colors',
              mobileTab === 'note'
                ? 'text-brand-600 dark:text-brand-400 font-semibold'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            )}
            title="笔记"
          >
            <BookOpen className="w-5 h-5 mb-0.5" />
            <span className="text-[11px]">笔记</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
