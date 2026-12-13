import React, { useMemo, useState } from 'react';
import { useStageStore } from './hooks/useStageStore';
import { Sidebar } from './components/Sidebar';
import { StageView } from './components/StageView';
import { HomeView } from './components/HomeView';
import { ImportModal } from './components/ImportModal';
import { SyncModal } from './components/SyncModal';

export const App: React.FC = () => {
  const {
    songs,
    setlists,
    display,
    setDisplay,
    addSong,
    updateSong,
    deleteSong,
    createSetlist,
    updateSetlist,
    deleteSetlist,
    duplicateSetlist,
    exportBackupJson,
    importBackupJson,
    syncConfig,
    setSyncConfig,
    syncStatus,
    syncError,
    lastSyncedAt,
    syncNow,
    deletedSongIds,
    deletedSetlistIds,
  } = useStageStore();

  const [view, setView] = useState<'home' | 'song'>('home');
  const [activeSongId, setActiveSongId] = useState<string | null>(() => songs[0]?.id ?? null);
  const [activeSetlistId, setActiveSetlistId] = useState<string | null>(null);
  const [stageMode, setStageMode] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);

  const activeSong = useMemo(
    () => songs.find((s) => s.id === activeSongId) ?? songs[0] ?? null,
    [songs, activeSongId]
  );

  const activeSetlist = useMemo(
    () => (activeSetlistId ? setlists.find((sl) => sl.id === activeSetlistId) ?? null : null),
    [setlists, activeSetlistId]
  );

  const handleOpenSong = (songId: string, setlistId: string | null = null) => {
    setActiveSongId(songId);
    setActiveSetlistId(setlistId);
    setView('song');
  };

  const handleStartSetlistStage = (setlistId: string) => {
    const sl = setlists.find((s) => s.id === setlistId);
    if (!sl || sl.songIds.length === 0) return;
    setActiveSetlistId(sl.id);
    setActiveSongId(sl.songIds[0]);
    setView('song');
    setStageMode(true);
  };

  const handleGoHome = () => {
    setStageMode(false);
    setView('home');
  };

  const handleDeleteSong = (songId: string) => {
    deleteSong(songId);
    if (activeSongId === songId) {
      const remaining = songs.filter((s) => s.id !== songId);
      setActiveSongId(remaining[0]?.id ?? null);
      if (remaining.length === 0) {
        setView('home');
      }
    }
  };

  return (
    <div className="h-full w-full flex overflow-hidden bg-[#0d0c0b] text-[#f5f0e8]">
      {view === 'home' || !activeSong ? (
        <HomeView
          songs={songs}
          setlists={setlists}
          onOpenSong={handleOpenSong}
          onStartSetlistStage={handleStartSetlistStage}
          onOpenImport={() => setShowImportModal(true)}
          onDeleteSong={handleDeleteSong}
          onCreateSetlist={createSetlist}
          onUpdateSetlist={updateSetlist}
          onDeleteSetlist={deleteSetlist}
          onDuplicateSetlist={duplicateSetlist}
          onExportBackup={exportBackupJson}
          onImportBackup={importBackupJson}
          syncConnected={Boolean(syncConfig)}
          syncStatus={syncStatus}
          onOpenSync={() => setShowSyncModal(true)}
        />
      ) : (
        <>
          {/* Desktop / iPad Landscape Persistent Sidebar */}
          {!stageMode && (
            <div className="hidden lg:block w-72 xl:w-[300px] shrink-0 h-full">
              <Sidebar
                songs={songs}
                setlists={setlists}
                activeSongId={activeSong.id}
                activeSetlistId={activeSetlistId}
                onSelectSong={handleOpenSong}
                onGoHome={handleGoHome}
                onOpenImport={() => setShowImportModal(true)}
                onDeleteSong={handleDeleteSong}
                onCreateSetlist={createSetlist}
                onUpdateSetlist={updateSetlist}
                onDeleteSetlist={deleteSetlist}
                onStartSetlistStage={handleStartSetlistStage}
                onExportBackup={exportBackupJson}
                onImportBackup={importBackupJson}
              />
            </div>
          )}

          {/* Mobile / iPad Portrait Slide-Over Sidebar */}
          {!stageMode && mobileSidebarOpen && (
            <div className="fixed inset-0 z-40 lg:hidden flex">
              <div className="w-[310px] max-w-[85vw] h-full shadow-2xl">
                <Sidebar
                  songs={songs}
                  setlists={setlists}
                  activeSongId={activeSong.id}
                  activeSetlistId={activeSetlistId}
                  onSelectSong={handleOpenSong}
                  onGoHome={() => {
                    setMobileSidebarOpen(false);
                    handleGoHome();
                  }}
                  onOpenImport={() => {
                    setMobileSidebarOpen(false);
                    setShowImportModal(true);
                  }}
                  onDeleteSong={handleDeleteSong}
                  onCreateSetlist={createSetlist}
                  onUpdateSetlist={updateSetlist}
                  onDeleteSetlist={deleteSetlist}
                  onStartSetlistStage={handleStartSetlistStage}
                  onExportBackup={exportBackupJson}
                  onImportBackup={importBackupJson}
                  onCloseMobile={() => setMobileSidebarOpen(false)}
                />
              </div>
              <div
                className="flex-1 bg-black/60 backdrop-blur-xs"
                onClick={() => setMobileSidebarOpen(false)}
              />
            </div>
          )}

          {/* Main Stage Area */}
          <main className="flex-1 min-w-0 h-full">
            <StageView
              song={activeSong}
              activeSetlist={activeSetlist}
              allSongs={songs}
              allSetlists={setlists}
              display={display}
              stageMode={stageMode}
              onToggleStageMode={() => setStageMode((v) => !v)}
              onOpenSidebar={() => setMobileSidebarOpen(true)}
              onGoHome={handleGoHome}
              onUpdateDisplay={setDisplay}
              onUpdateSong={updateSong}
              onDeleteSong={handleDeleteSong}
              onCreateSetlist={createSetlist}
              onUpdateSetlist={updateSetlist}
              onSelectSong={handleOpenSong}
            />
          </main>
        </>
      )}

      {/* Import Modal */}
      {showImportModal && (
        <ImportModal
          onImport={(song) => {
            addSong(song);
            setActiveSongId(song.id);
            setActiveSetlistId(null);
            setView('song');
          }}
          onClose={() => setShowImportModal(false)}
        />
      )}

      {/* Cloud Sync Modal */}
      {showSyncModal && (
        <SyncModal
          syncConfig={syncConfig}
          syncStatus={syncStatus}
          syncError={syncError}
          lastSyncedAt={lastSyncedAt}
          songs={songs}
          setlists={setlists}
          deletedSongIds={deletedSongIds}
          deletedSetlistIds={deletedSetlistIds}
          onConnected={(cfg) => {
            setSyncConfig(cfg);
            syncNow(cfg);
          }}
          onDisconnected={() => setSyncConfig(null)}
          onSyncNow={() => syncNow()}
          onClose={() => setShowSyncModal(false)}
        />
      )}
    </div>
  );
};

export default App;
