import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Play,
  Trash2,
  ChevronUp,
  ChevronDown,
  Download,
  Upload,
  Check,
  X,
} from 'lucide-react';
import { CollectionKind, Setlist, Song } from '../types/song';
import { formatDuration, getBandKey } from '../utils/chords';

interface SidebarProps {
  songs: Song[];
  setlists: Setlist[];
  activeSongId: string | null;
  activeSetlistId: string | null;
  onSelectSong: (songId: string, setlistId?: string | null) => void;
  onGoHome: () => void;
  onOpenImport: () => void;
  onDeleteSong: (songId: string) => void;
  onCreateSetlist: (name: string, description?: string, kind?: CollectionKind) => Setlist;
  onUpdateSetlist: (setlistId: string, updater: (sl: Setlist) => Setlist) => void;
  onDeleteSetlist: (setlistId: string) => void;
  onStartSetlistStage: (setlistId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => { songsAdded: number; setlistsAdded: number };
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  songs,
  setlists,
  activeSongId,
  activeSetlistId,
  onSelectSong,
  onGoHome,
  onOpenImport,
  onDeleteSong,
  onCreateSetlist,
  onUpdateSetlist,
  onDeleteSetlist,
  onStartSetlistStage,
  onExportBackup,
  onImportBackup,
  onCloseMobile,
}) => {
  const [tab, setTab] = useState<'songs' | 'setlists' | 'playlists'>('songs');
  const [query, setQuery] = useState('');
  const [newSetlistName, setNewSetlistName] = useState('');
  const [editingSetlistId, setEditingSetlistId] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const gigSetlists = useMemo(
    () => setlists.filter((sl) => (sl.kind ?? 'setlist') === 'setlist' && !sl.archived),
    [setlists]
  );

  const playlists = useMemo(
    () => setlists.filter((sl) => sl.kind === 'playlist'),
    [setlists]
  );

  const songMap = useMemo(() => {
    const map = new Map<string, Song>();
    songs.forEach((s) => map.set(s.id, s));
    return map;
  }, [songs]);

  const filteredSongs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.originalKey.toLowerCase().includes(q)
    );
  }, [songs, query]);

  const handleCreateSetlist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetlistName.trim()) return;
    const kind: CollectionKind = tab === 'playlists' ? 'playlist' : 'setlist';
    const created = onCreateSetlist(newSetlistName.trim(), '', kind);
    setNewSetlistName('');
    setEditingSetlistId(created.id);
  };

  const toggleSongInSetlist = (setlistId: string, songId: string) => {
    onUpdateSetlist(setlistId, (sl) => {
      const exists = sl.songIds.includes(songId);
      return {
        ...sl,
        songIds: exists ? sl.songIds.filter((id) => id !== songId) : [...sl.songIds, songId],
      };
    });
  };

  const moveSongInSetlist = (setlistId: string, index: number, delta: -1 | 1) => {
    onUpdateSetlist(setlistId, (sl) => {
      const target = index + delta;
      if (target < 0 || target >= sl.songIds.length) return sl;
      const copy = [...sl.songIds];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return { ...sl, songIds: copy };
    });
  };

  const handleBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const res = onImportBackup(text);
      setBackupFeedback(`${res.songsAdded} Songs geladen`);
      setTimeout(() => setBackupFeedback(null), 3000);
    } catch {
      setBackupFeedback('Datei ungültig');
      setTimeout(() => setBackupFeedback(null), 3000);
    }
  };

  return (
    <aside
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      className="h-full w-full flex flex-col bg-[#13110f] border-r border-white/[0.07] select-none"
    >
      {/* Clean iPadOS Split-View Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <button
          type="button"
          onClick={onGoHome}
          title="Zur Startseite / Übersicht"
          className="flex items-center gap-2.5 hover:opacity-80 transition"
        >
          <div className="w-2.5 h-2.5 rounded-full bg-[#f5a623] shadow-[0_0_10px_rgba(245,166,35,0.6)]" />
          <h1 className="text-[17px] font-semibold tracking-tight text-[#f5f0e8]">
            StageChord
          </h1>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenImport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f5a623]/15 text-[#f5a623] hover:bg-[#f5a623]/25 text-xs font-semibold transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            Import
          </button>
          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 rounded-lg text-[#8e8579] hover:text-[#f5f0e8]"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* iPadOS 3-Way Segmented Control: Songs | Setlists | Playlists */}
      <div className="px-4 pb-3">
        <div className="grid grid-cols-3 p-0.5 rounded-[10px] bg-white/[0.05]">
          <button
            onClick={() => setTab('songs')}
            className={`py-1.5 rounded-[8px] text-[11px] font-medium transition ${
              tab === 'songs'
                ? 'bg-[#25211d] text-[#f5f0e8] shadow-sm'
                : 'text-[#8e8579] hover:text-[#d5cdc2]'
            }`}
          >
            Songs ({songs.length})
          </button>
          <button
            onClick={() => setTab('setlists')}
            className={`py-1.5 rounded-[8px] text-[11px] font-medium transition ${
              tab === 'setlists'
                ? 'bg-[#25211d] text-[#f5a623] shadow-sm'
                : 'text-[#8e8579] hover:text-[#d5cdc2]'
            }`}
          >
            Setlists ({gigSetlists.length})
          </button>
          <button
            onClick={() => setTab('playlists')}
            className={`py-1.5 rounded-[8px] text-[11px] font-medium transition ${
              tab === 'playlists'
                ? 'bg-[#25211d] text-sky-300 shadow-sm'
                : 'text-[#8e8579] hover:text-[#d5cdc2]'
            }`}
          >
            Playlists ({playlists.length})
          </button>
        </div>
      </div>

      {/* Content */}
      {tab === 'songs' ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 pb-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#787066] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Suchen…"
                className="w-full rounded-[10px] bg-white/[0.04] border border-white/[0.06] pl-8 pr-3 py-1.5 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-[#f5a623]/50"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto sheet-scroll divide-y divide-white/[0.05] border-t border-white/[0.05]">
            {filteredSongs.length === 0 ? (
              <div className="text-center py-12 px-4 text-xs text-[#787066]">
                Kein passender Song gefunden.
              </div>
            ) : (
              filteredSongs.map((song) => {
                const isActive = song.id === activeSongId && !activeSetlistId;
                const bandKey = getBandKey(song.originalKey, song.transpose, song.useFlats);
                return (
                  <div
                    key={song.id}
                    onClick={() => {
                      onSelectSong(song.id, null);
                      onCloseMobile?.();
                    }}
                    className={`group relative px-4 py-3 cursor-pointer transition-colors ${
                      isActive ? 'bg-[#f5a623]/[0.08]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    {isActive && (
                      <div className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[#f5a623]" />
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className={`text-[14px] font-semibold truncate ${
                            isActive ? 'text-[#f5a623]' : 'text-[#f5f0e8]'
                          }`}
                        >
                          {song.title}
                        </div>
                        <div className="text-xs text-[#8e8579] truncate mt-0.5">
                          {song.artist}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-sheet text-xs font-semibold text-[#f5a623]/90">
                          {bandKey}
                        </span>
                        <button
                          type="button"
                          title="Song löschen"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`"${song.title}" wirklich löschen?`)) {
                              onDeleteSong(song.id);
                            }
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#787066] hover:text-rose-400 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 mt-1.5 text-[11px] text-[#787066]">
                      {song.capo > 0 && (
                        <span className="text-sky-300/90 font-medium">Capo {song.capo}</span>
                      )}
                      {song.bpm > 0 && <span>{song.bpm} BPM</span>}
                      <span>{formatDuration(song.durationSeconds)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <form onSubmit={handleCreateSetlist} className="px-4 pb-3 flex gap-1.5">
            <input
              type="text"
              value={newSetlistName}
              onChange={(e) => setNewSetlistName(e.target.value)}
              placeholder={tab === 'playlists' ? 'Neue Playlist…' : 'Neue Setlist…'}
              className="flex-1 rounded-[10px] bg-white/[0.04] border border-white/[0.06] px-3 py-1.5 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-[#f5a623]/50"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-[10px] bg-white/[0.07] hover:bg-white/[0.12] text-[#f5a623] transition"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="flex-1 overflow-y-auto sheet-scroll divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {(tab === 'playlists' ? playlists : gigSetlists).map((sl) => {
              const isEditing = editingSetlistId === sl.id;
              const isActiveSl = activeSetlistId === sl.id;
              const totalSec = sl.songIds.reduce(
                (acc, id) => acc + (songMap.get(id)?.durationSeconds ?? 0),
                0
              );

              return (
                <div
                  key={sl.id}
                  className={`px-4 py-3.5 transition ${
                    isActiveSl ? 'bg-[#f5a623]/[0.06]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#f5f0e8] truncate">{sl.name}</div>
                      <div className="text-[11px] text-[#8e8579] mt-0.5">
                        {sl.songIds.length} Songs, {formatDuration(totalSec)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {sl.songIds.length > 0 && (
                        <button
                          onClick={() => {
                            onStartSetlistStage(sl.id);
                            onCloseMobile?.();
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f5a623] text-[#0d0c0b] text-xs font-semibold hover:brightness-110 transition"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Start
                        </button>
                      )}
                      <button
                        onClick={() => setEditingSetlistId(isEditing ? null : sl.id)}
                        className="px-2 py-1 rounded-lg text-[#a39a8e] hover:text-[#f5f0e8] hover:bg-white/[0.06] text-xs transition"
                      >
                        {isEditing ? 'Fertig' : 'Ordnen'}
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Setlist "${sl.name}" löschen?`)) {
                            onDeleteSetlist(sl.id);
                          }
                        }}
                        className="p-1 rounded text-[#787066] hover:text-rose-400 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {sl.songIds.length > 0 && (
                    <div className="mt-2.5 space-y-0.5">
                      {sl.songIds.map((songId, idx) => {
                        const s = songMap.get(songId);
                        if (!s) return null;
                        const activeItem = isActiveSl && activeSongId === songId;
                        return (
                          <div
                            key={`${sl.id}_${songId}`}
                            onClick={() => {
                              onSelectSong(songId, sl.id);
                              onCloseMobile?.();
                            }}
                            className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg cursor-pointer text-xs transition ${
                              activeItem
                                ? 'bg-[#f5a623]/15 text-[#f5a623] font-semibold'
                                : 'text-[#c9c0b4] hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-sheet text-[11px] text-[#6e665c] w-4">
                                {idx + 1}
                              </span>
                              <span className="truncate">{s.title}</span>
                            </div>
                            {isEditing && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveSongInSetlist(sl.id, idx, -1);
                                  }}
                                  className="p-1 rounded hover:bg-white/[0.08] text-[#8e8579]"
                                >
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveSongInSetlist(sl.id, idx, 1);
                                  }}
                                  className="p-1 rounded hover:bg-white/[0.08] text-[#8e8579]"
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isEditing && (
                    <div className="mt-3 pt-2.5 border-t border-white/[0.06] space-y-1">
                      <div className="text-[11px] text-[#8e8579] mb-1">Songs auswählen</div>
                      {songs.map((s) => {
                        const included = sl.songIds.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleSongInSetlist(sl.id, s.id)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition ${
                              included
                                ? 'bg-emerald-500/12 text-emerald-300'
                                : 'text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.04]'
                            }`}
                          >
                            <span className="truncate">{s.title}</span>
                            {included && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quiet Footer Backup Bar */}
      <div
        style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom, 0px))' }}
        className="px-4 pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[#787066]"
      >
        <input
          ref={backupInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleBackupFile(file);
          }}
        />
        <span className={backupFeedback ? 'text-emerald-400 font-medium' : ''}>
          {backupFeedback ?? 'Offline gespeichert'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center gap-1 hover:text-[#f5f0e8] transition"
            title="Backup als JSON sichern"
          >
            <Download className="w-3.5 h-3.5" />
            Backup
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="flex items-center gap-1 hover:text-[#f5f0e8] transition"
            title="Backup laden"
          >
            <Upload className="w-3.5 h-3.5" />
            Laden
          </button>
        </div>
      </div>
    </aside>
  );
};
