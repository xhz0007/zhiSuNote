import React, { useState, useEffect } from 'react';
import { api } from '../lib/api';
import { Notebook, Tag, NoteListItem, Note } from '../types';
import { TopBar } from '../components/layout/TopBar';
import { LeftNav } from '../components/layout/LeftNav';
import { NoteListPane } from '../components/workspace/NoteListPane';
import { NoteEditorPane } from '../components/workspace/NoteEditorPane';
import { EnexImportModal } from '../components/workspace/EnexImportModal';
import { TrashModal } from '../components/workspace/TrashModal';

export const WorkspacePage: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [notes, setNotes] = useState<NoteListItem[]>([]);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [activeNote, setActiveNote] = useState<Note | null>(null);

  const [loadingNotes, setLoadingNotes] = useState(false);
  const [loadingActiveNote, setLoadingActiveNote] = useState(false);

  // Modals
  const [showImportModal, setShowImportModal] = useState(false);
  const [showTrashModal, setShowTrashModal] = useState(false);

  // 1. Initial Load: Notebooks and Tags
  useEffect(() => {
    loadNotebooksAndTags();
  }, []);

  const loadNotebooksAndTags = async () => {
    try {
      const [nbs, tgs] = await Promise.all([
        api.notebooks.list(),
        api.tags.list(),
      ]);
      setNotebooks(nbs || []);
      setTags(tgs || []);
    } catch (err) {
      console.error('Failed to load navigation items:', err);
    }
  };

  // 2. Load Notes based on filters (notebook, tag, query)
  useEffect(() => {
    loadNotes();
  }, [selectedNotebookId, selectedTagId, searchQuery]);

  const loadNotes = async () => {
    setLoadingNotes(true);
    try {
      const res = await api.notes.list({
        notebookId: selectedNotebookId || undefined,
        tag: selectedTagId ? tags.find((t) => t.id === selectedTagId)?.name : undefined,
        q: searchQuery.trim() || undefined,
        sortBy: 'updatedAt',
        sortOrder: 'desc',
        limit: 50,
      });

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
      return;
    }

    setLoadingActiveNote(true);
    api.notes
      .get(selectedNoteId)
      .then((data) => setActiveNote(data))
      .catch((err) => {
        console.error('Failed to get note details:', err);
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

  const handleCreateNotebook = async () => {
    const name = prompt('请输入新笔记本名称：');
    if (!name || !name.trim()) return;

    // Fetch user workspaces
    try {
      const userRes = await api.auth.me();
      const workspaceId = notebooks[0]?.workspaceId || userRes.user?.orgId;
      if (!workspaceId) {
        alert('无法确定工作区');
        return;
      }

      const newNb = await api.notebooks.create({
        workspaceId,
        name: name.trim(),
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
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        onNewNote={handleCreateNote}
        onOpenImport={() => setShowImportModal(true)}
        onOpenSearch={() => {}}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
      />

      {/* Main 3-Column Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: Navigation Sidebar */}
        <aside
          className={`h-full bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 shrink-0 transition-all duration-200 ease-in-out z-10 ${
            sidebarOpen ? 'w-60' : 'w-0 -ml-60 overflow-hidden'
          }`}
        >
          <LeftNav
            notebooks={notebooks}
            tags={tags}
            selectedNotebookId={selectedNotebookId}
            selectedTagId={selectedTagId}
            isTrashActive={false}
            onSelectAllNotes={() => {
              setSelectedNotebookId(null);
              setSelectedTagId(null);
              setSearchQuery('');
            }}
            onSelectNotebook={(id) => {
              setSelectedNotebookId(id);
              setSelectedTagId(null);
              setSearchQuery('');
            }}
            onSelectTag={(id) => {
              setSelectedTagId(id);
              setSelectedNotebookId(null);
              setSearchQuery('');
            }}
            onSelectTrash={() => setShowTrashModal(true)}
            onCreateNotebook={handleCreateNotebook}
            onCreateTag={handleCreateTag}
          />
        </aside>

        {/* Middle Column: Note List Pane */}
        <section className="w-80 shrink-0 h-full">
          <NoteListPane
            notes={notes}
            selectedNoteId={selectedNoteId}
            onSelectNote={(id) => setSelectedNoteId(id)}
            onNewNote={handleCreateNote}
            isLoading={loadingNotes}
            title={getListTitle()}
          />
        </section>

        {/* Right Column: Note Reading & Editing Main Stage */}
        <main className="flex-1 h-full overflow-hidden">
          <NoteEditorPane
            note={activeNote}
            onUpdateNote={handleUpdateActiveNote}
            onTrashNote={handleTrashNote}
            isLoading={loadingActiveNote}
          />
        </main>
      </div>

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
    </div>
  );
};
