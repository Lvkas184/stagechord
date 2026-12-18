import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Play,
  ListMusic,
  Music2,
  Trash2,
  ChevronRight,
  ArrowUpDown,
  Download,
  Upload,
  Check,
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  Copy,
  GripVertical,
  X,
  FolderOpen,
  ArrowLeftRight,
  Archive,
  ArchiveRestore,
  Cloud,
  RefreshCw,
} from 'lucide-react';
import { CollectionKind, Setlist, Song } from '../types/song';
import { formatDuration, getBandKey, getGuitarShapeKey } from '../utils/chords';

interface HomeViewProps {
  songs: Song[];
  setlists: Setlist[];
  onOpenSong: (songId: string, setlistId?: string | null) => void;
  onStartSetlistStage: (setlistId: string) => void;
  onOpenImport: () => void;
  onDeleteSong: (songId: string) => void;
  onCreateSetlist: (name: string, description?: string, kind?: CollectionKind) => Setlist;
  onUpdateSetlist: (setlistId: string, updater: (sl: Setlist) => Setlist) => void;
  onDeleteSetlist: (setlistId: string) => void;
  onDuplicateSetlist: (setlistId: string, targetKind?: CollectionKind) => Setlist | null;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => { songsAdded: number; setlistsAdded: number };
  syncConnected: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error' | 'offline';
  onOpenSync: () => void;
}

type SortBy = 'updated' | 'title' | 'artist' | 'key';

export const HomeView: React.FC<HomeViewProps> = ({
  songs,
  setlists,
  onOpenSong,
  onStartSetlistStage,
  onOpenImport,
  onDeleteSong,
  onCreateSetlist,
  onUpdateSetlist,
  onDeleteSetlist,
  onDuplicateSetlist,
  onExportBackup,
  onImportBackup,
  syncConnected,
  syncStatus,
  onOpenSync,
}) => {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('updated');
  const [capoFilter, setCapoFilter] = useState<'all' | 'capo' | 'nocapo'>('all');
  const [selectedSetlistId, setSelectedSetlistId] = useState<string | null>(null);
  const [creatingKind, setCreatingKind] = useState<CollectionKind | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [addingToPlaylistSongId, setAddingToPlaylistSongId] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  // Fast Rehearsal Setlist Editor states
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerHideAdded, setPickerHideAdded] = useState(false);
  const [pickerSourcePlaylistId, setPickerSourcePlaylistId] = useState<string>('all');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  const [editSlName, setEditSlName] = useState('');
  const [editSlDesc, setEditSlDesc] = useState('');
  const [showArchive, setShowArchive] = useState(false);

  const gigSetlists = useMemo(
    () => setlists.filter((sl) => (sl.kind ?? 'setlist') === 'setlist' && !sl.archived),
    [setlists]
  );

  const archivedSetlists = useMemo(
    () => setlists.filter((sl) => (sl.kind ?? 'setlist') === 'setlist' && Boolean(sl.archived)),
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

  const selectedSetlist = useMemo(
    () => (selectedSetlistId ? setlists.find((sl) => sl.id === selectedSetlistId) ?? null : null),
    [setlists, selectedSetlistId]
  );

  const filteredSongs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = songs.filter((s) => {
      if (capoFilter === 'capo' && s.capo === 0) return false;
      if (capoFilter === 'nocapo' && s.capo > 0) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.originalKey.toLowerCase().includes(q) ||
        s.notes.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title, 'de');
      if (sortBy === 'artist') return a.artist.localeCompare(b.artist, 'de');
      if (sortBy === 'key') return a.originalKey.localeCompare(b.originalKey);
      return b.updatedAt - a.updatedAt;
    });
  }, [songs, query, sortBy, capoFilter]);

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim() || !creatingKind) return;
    const created = onCreateSetlist(newCollectionName.trim(), '', creatingKind);
    setNewCollectionName('');
    setCreatingKind(null);
    setSelectedSetlistId(created.id);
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

  const handleBackupUpload = async (file: File) => {
    try {
      const text = await file.text();
      const res = onImportBackup(text);
      setBackupNotice(`${res.songsAdded} Songs geladen`);
      setTimeout(() => setBackupNotice(null), 3000);
    } catch {
      setBackupNotice('Ungültige JSON-Datei');
      setTimeout(() => setBackupNotice(null), 3000);
    }
  };

  const countCues = (song: Song) =>
    song.sections.reduce(
      (acc, sec) =>
        acc +
        (sec.cue ? 1 : 0) +
        sec.lines.filter(
          (l) =>
            (l.type === 'chords-lyrics' || l.type === 'chords-only' || l.type === 'lyrics-only') &&
            Boolean(l.cue)
        ).length,
      0
    );

  // Collection Detail Subview (Rehearsal-Speed Setlist & Playlist Builder)
  if (selectedSetlist) {
    const isGigSetlist = (selectedSetlist.kind ?? 'setlist') === 'setlist';
    const playlistSongs = selectedSetlist.songIds
      .map((id) => songMap.get(id))
      .filter((s): s is Song => Boolean(s));
    const totalDuration = playlistSongs.reduce((acc, s) => acc + s.durationSeconds, 0);
    const sourceFilterSet =
      pickerSourcePlaylistId !== 'all'
        ? new Set(setlists.find((x) => x.id === pickerSourcePlaylistId)?.songIds ?? [])
        : null;
    const pq = pickerQuery.trim().toLowerCase();
    const pickerSongs = songs.filter((s) => {
      if (sourceFilterSet && !sourceFilterSet.has(s.id)) return false;
      if (pickerHideAdded && selectedSetlist.songIds.includes(s.id)) return false;
      if (!pq) return true;
      return (
        s.title.toLowerCase().includes(pq) ||
        s.artist.toLowerCase().includes(pq) ||
        s.originalKey.toLowerCase().includes(pq)
      );
    });

    const handleDropReorder = (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
      onUpdateSetlist(selectedSetlist.id, (sl) => {
        const next = [...sl.songIds];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return { ...sl, songIds: next };
      });
    };

    const openMetaEdit = () => {
      setEditSlName(selectedSetlist.name);
      setEditSlDesc(selectedSetlist.description || '');
      setEditingMeta(true);
    };

    const saveMetaEdit = (e: React.FormEvent) => {
      e.preventDefault();
      onUpdateSetlist(selectedSetlist.id, (sl) => ({
        ...sl,
        name: editSlName.trim() || sl.name,
        description: editSlDesc.trim(),
      }));
      setEditingMeta(false);
    };

    return (
      <div className="h-full w-full flex flex-col bg-[#0d0c0b] text-[#f5f0e8]">
        <header
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          className="shrink-0 border-b border-white/[0.07] bg-[#0d0c0b]/90 backdrop-blur-xl px-5 sm:px-10 py-4"
        >
          <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedSetlistId(null);
                  setEditingMeta(false);
                  setPickerQuery('');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 -ml-2 rounded-full text-sm text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.06] transition"
              >
                <ArrowLeft className="w-4 h-4" />
                Übersicht
              </button>
              <div className="h-4 w-px bg-white/[0.1]" />

              {editingMeta ? (
                <form onSubmit={saveMetaEdit} className="flex flex-wrap items-center gap-2">
                  <input
                    value={editSlName}
                    onChange={(e) => setEditSlName(e.target.value)}
                    placeholder="Auftritt / Setlist-Name"
                    autoFocus
                    className="rounded-lg bg-white/[0.06] border border-[#f5a623]/60 px-2.5 py-1 text-sm font-semibold text-[#f5f0e8] focus:outline-none"
                  />
                  <input
                    value={editSlDesc}
                    onChange={(e) => setEditSlDesc(e.target.value)}
                    placeholder="Datum / Ort / Notiz…"
                    className="rounded-lg bg-white/[0.06] border border-white/[0.12] px-2.5 py-1 text-xs text-[#c9c0b4] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-full bg-[#f5a623] text-[#0d0c0b] text-xs font-semibold"
                  >
                    Speichern
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMeta(false)}
                    className="text-xs text-[#8e8579] hover:text-[#f5f0e8]"
                  >
                    Abbrechen
                  </button>
                </form>
              ) : (
                <div
                  onClick={openMetaEdit}
                  title="Tippen zum Umbenennen / Gig-Info bearbeiten"
                  className="min-w-0 cursor-pointer group"
                >
                  <h1 className="text-lg sm:text-xl font-semibold truncate group-hover:text-[#f5a623] transition">
                    {selectedSetlist.name}
                  </h1>
                  <p className="text-xs text-[#8e8579] truncate">
                    {playlistSongs.length} Songs, {formatDuration(totalDuration)} Spielzeit
                    {selectedSetlist.description ? ` — ${selectedSetlist.description}` : ' · Tippen für Gig-Notiz'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isGigSetlist && (
                <button
                  type="button"
                  onClick={() => {
                    const willArchive = !selectedSetlist.archived;
                    onUpdateSetlist(selectedSetlist.id, (sl) => ({
                      ...sl,
                      archived: willArchive,
                    }));
                    if (willArchive) setSelectedSetlistId(null);
                  }}
                  title={
                    selectedSetlist.archived
                      ? 'Aus dem Archiv zurückholen'
                      : 'Vergangenen Auftritt ins Archiv verschieben'
                  }
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-white/[0.1] text-xs font-medium text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.06] transition"
                >
                  {selectedSetlist.archived ? (
                    <>
                      <ArchiveRestore className="w-3.5 h-3.5 text-[#f5a623]" />
                      <span className="hidden md:inline">Reaktivieren</span>
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">Archivieren</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  onUpdateSetlist(selectedSetlist.id, (sl) => ({
                    ...sl,
                    kind: isGigSetlist ? 'playlist' : 'setlist',
                    archived: false,
                  }))
                }
                title={
                  isGigSetlist
                    ? 'Als normale Playlist / Sammlung einordnen'
                    : 'Als Auftritts-Setlist einordnen'
                }
                className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-white/[0.1] text-xs font-medium text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.06] transition"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span className="hidden md:inline">
                  {isGigSetlist ? 'Zu Playlist' : 'Zu Setlist'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const copy = onDuplicateSetlist(
                    selectedSetlist.id,
                    isGigSetlist ? 'setlist' : 'setlist'
                  );
                  if (copy) {
                    setSelectedSetlistId(copy.id);
                    setEditSlName(copy.name);
                    setEditSlDesc(copy.description || '');
                    setEditingMeta(true);
                  }
                }}
                title={
                  isGigSetlist
                    ? 'Für neuen Auftritt duplizieren'
                    : 'Kopie als Auftritts-Setlist erstellen'
                }
                className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-white/[0.1] text-xs font-medium text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.06] transition"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {isGigSetlist ? 'Duplizieren' : 'Als Setlist'}
                </span>
              </button>

              {playlistSongs.length > 0 && (
                <button
                  type="button"
                  onClick={() => onStartSetlistStage(selectedSetlist.id)}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#f5a623] text-[#0d0c0b] font-semibold text-sm hover:brightness-105 transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Auftritt starten
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Setlist "${selectedSetlist.name}" löschen?`)) {
                    onDeleteSetlist(selectedSetlist.id);
                    setSelectedSetlistId(null);
                  }
                }}
                className="p-2 rounded-full text-[#8e8579] hover:text-rose-400 hover:bg-white/[0.06] transition"
                title="Setlist löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto sheet-scroll px-5 sm:px-10 py-7">
          <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left: Ordered Setlist Songs with Drag & Drop + Capo Change Indicators */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#8e8579]">
                  {isGigSetlist
                    ? 'Auftritts-Reihenfolge (ziehen oder ↑/↓)'
                    : 'Songs in dieser Playlist'}
                </h2>
                <span className="text-xs font-sheet text-[#787066]">
                  Gesamt: {formatDuration(totalDuration)}
                </span>
              </div>

              {playlistSongs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/[0.1] p-10 text-center text-sm text-[#8e8579]">
                  Noch keine Songs in dieser Setlist. Suche rechts nach Songs und tippe sie an, um sie hinzuzufügen.
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.07] bg-[#141210] divide-y divide-white/[0.06] overflow-hidden">
                  {playlistSongs.map((song, idx) => {
                    const bandKey = getBandKey(song.originalKey, song.transpose, song.useFlats);
                    const prevSong = idx > 0 ? playlistSongs[idx - 1] : null;
                    const capoChanged = isGigSetlist && prevSong && prevSong.capo !== song.capo;

                    return (
                      <div key={`${selectedSetlist.id}_${song.id}`}>
                        {capoChanged && (
                          <div className="px-4 py-1 bg-sky-500/[0.07] border-b border-white/[0.04] text-[11px] font-medium text-sky-300/90 flex items-center gap-2">
                            <span>
                              Capo-Wechsel: {prevSong.capo === 0 ? 'Ohne' : `Bund ${prevSong.capo}`} →{' '}
                              {song.capo === 0 ? 'Ohne' : `Bund ${song.capo}`}
                            </span>
                          </div>
                        )}
                        <div
                          draggable
                          onDragStart={() => setDragIndex(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIndex !== null) {
                              handleDropReorder(dragIndex, idx);
                              setDragIndex(null);
                            }
                          }}
                          onDragEnd={() => setDragIndex(null)}
                          onClick={() => onOpenSong(song.id, selectedSetlist.id)}
                          className={`flex items-center justify-between gap-2.5 py-3 px-3.5 hover:bg-white/[0.03] cursor-pointer transition ${
                            dragIndex === idx ? 'opacity-40 bg-[#f5a623]/10' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <GripVertical className="w-4 h-4 text-[#575049] shrink-0 cursor-grab" />
                            <span className="font-sheet text-xs text-[#6e665c] w-5 text-right shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#f5f0e8] truncate">
                                {song.title}
                              </div>
                              <div className="text-xs text-[#8e8579] truncate">
                                {song.artist}
                                {song.capo > 0 ? ` — Capo ${song.capo}` : ''}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="font-sheet text-xs font-semibold text-[#f5a623] mr-1">
                              {bandKey}
                            </span>
                            <span className="hidden sm:inline font-sheet text-xs text-[#787066] w-10 text-right mr-1">
                              {formatDuration(song.durationSeconds)}
                            </span>
                            {selectedSetlist.kind === 'playlist' && gigSetlists.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAddingToPlaylistSongId(
                                    addingToPlaylistSongId === song.id ? null : song.id
                                  )
                                }
                                title="Song zu einer Auftritts-Setlist hinzufügen"
                                className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition mr-1 ${
                                  addingToPlaylistSongId === song.id
                                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623]'
                                    : 'border-[#f5a623]/30 text-[#f5a623] hover:bg-[#f5a623]/15'
                                }`}
                              >
                                + Setlist
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSongInSetlist(selectedSetlist.id, idx, -1)}
                              className="p-1.5 rounded-lg text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.08] disabled:opacity-25"
                            >
                              <ChevronUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === playlistSongs.length - 1}
                              onClick={() => moveSongInSetlist(selectedSetlist.id, idx, 1)}
                              className="p-1.5 rounded-lg text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.08] disabled:opacity-25"
                            >
                              <ChevronDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Aus Setlist entfernen"
                              onClick={() => toggleSongInSetlist(selectedSetlist.id, song.id)}
                              className="p-1.5 rounded-lg text-[#6e665c] hover:text-rose-400 hover:bg-rose-500/10"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {selectedSetlist.kind === 'playlist' &&
                          addingToPlaylistSongId === song.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-1.5 rounded-xl px-3.5 py-2.5 bg-[#1a1714] border border-[#f5a623]/25 flex flex-wrap items-center gap-2"
                            >
                              <span className="text-xs text-[#8e8579] mr-1">
                                In Auftritts-Setlist:
                              </span>
                              {gigSetlists.map((sl) => {
                                const included = sl.songIds.includes(song.id);
                                return (
                                  <button
                                    key={sl.id}
                                    type="button"
                                    onClick={() => toggleSongInSetlist(sl.id, song.id)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition ${
                                      included
                                        ? 'bg-[#f5a623]/15 border-[#f5a623]/45 text-[#f5a623]'
                                        : 'border-white/[0.1] text-[#c9c0b4] hover:border-white/25'
                                    }`}
                                  >
                                    {included ? (
                                      <Check className="w-3 h-3" />
                                    ) : (
                                      <Plus className="w-3 h-3 opacity-70" />
                                    )}
                                    {sl.name}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => setAddingToPlaylistSongId(null)}
                                className="ml-auto text-xs text-[#8e8579] hover:text-[#f5f0e8]"
                              >
                                Fertig
                              </button>
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Instant-Search Song Picker across all 252+ songs */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#8e8579]">
                  Songs hinzufügen ({pickerSongs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setPickerHideAdded((v) => !v)}
                  className={`text-xs font-medium px-2.5 py-1 rounded-full border transition ${
                    pickerHideAdded
                      ? 'bg-[#f5a623]/15 border-[#f5a623]/40 text-[#f5a623]'
                      : 'border-white/[0.08] text-[#8e8579] hover:text-[#f5f0e8]'
                  }`}
                >
                  {pickerHideAdded ? 'Nur neue Songs' : 'Alle anzeigen'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#787066] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Schnell suchen (Titel, Künstler, Tonart)…"
                    className="w-full rounded-xl bg-white/[0.05] border border-white/[0.1] pl-10 pr-8 py-2.5 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-[#f5a623]"
                  />
                  {pickerQuery && (
                    <button
                      type="button"
                      onClick={() => setPickerQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8e8579] hover:text-[#f5f0e8]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {playlists.length > 0 && (
                  <select
                    value={pickerSourcePlaylistId}
                    onChange={(e) => setPickerSourcePlaylistId(e.target.value)}
                    title="Nach Playlist filtern"
                    className="rounded-xl bg-[#1a1714] border border-white/[0.1] px-3 py-2.5 text-xs text-[#e5ded3] focus:outline-none focus:border-[#f5a623] max-w-[155px]"
                  >
                    <option value="all">Alle Songs</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        Aus: {pl.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-[#141210] max-h-[62vh] overflow-y-auto sheet-scroll divide-y divide-white/[0.05]">
                {pickerSongs.slice(0, 80).map((song) => {
                  const included = selectedSetlist.songIds.includes(song.id);
                  const bandKey = getBandKey(song.originalKey, song.transpose, song.useFlats);
                  return (
                    <button
                      key={song.id}
                      type="button"
                      onClick={() => toggleSongInSetlist(selectedSetlist.id, song.id)}
                      className="w-full flex items-center justify-between gap-3 py-2.5 px-3.5 text-left hover:bg-white/[0.04] transition"
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium truncate ${
                            included ? 'text-[#f5a623]' : 'text-[#e5ded3]'
                          }`}
                        >
                          {song.title}
                        </div>
                        <div className="text-xs text-[#787066] truncate">
                          {song.artist} · {bandKey}
                          {song.capo > 0 ? ` · Capo ${song.capo}` : ''}
                        </div>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition ${
                          included
                            ? 'bg-[#f5a623] border-[#f5a623] text-[#0d0c0b]'
                            : 'border-white/[0.15] text-[#8e8579]'
                        }`}
                      >
                        {included ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </button>
                  );
                })}
                {pickerSongs.length > 80 && (
                  <div className="py-3 px-4 text-center text-xs text-[#787066]">
                    +{pickerSongs.length - 80} weitere Songs — tippe oben zum Filtern
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Main Home Overview (My Tabs & Playlists)
  return (
    <div className="h-full w-full flex flex-col bg-[#0d0c0b] text-[#f5f0e8]">
      {/* Top Bar */}
      <header
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        className="shrink-0 border-b border-white/[0.07] bg-[#0d0c0b]/90 backdrop-blur-xl px-4 sm:px-10 py-3.5 sm:py-4"
      >
        <div className="mx-auto max-w-6xl flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#f5a623] shadow-[0_0_12px_rgba(245,166,35,0.6)] shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-[#f5f0e8] leading-tight">
                StageChord
              </h1>
              <p className="text-[11px] sm:text-xs text-[#8e8579] truncate">
                {songs.length} Songs · {gigSetlists.length} Setlists · {playlists.length} Playlists
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenSync}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full border text-xs font-medium transition ${
                syncConnected
                  ? syncStatus === 'error'
                    ? 'border-rose-400/40 bg-rose-500/12 text-rose-300'
                    : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/18'
                  : 'border-white/[0.1] text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.06]'
              }`}
              title="Cloud-Sync zwischen Handy, iPad & Mac"
            >
              {syncStatus === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Cloud className="w-3.5 h-3.5" />
              )}
              <span className="hidden xs:inline sm:inline">
                {!syncConnected
                  ? 'Sync'
                  : syncStatus === 'syncing'
                  ? 'Synce…'
                  : syncStatus === 'offline'
                  ? 'Offline'
                  : 'Cloud'}
              </span>
            </button>

            <label className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-full border border-white/[0.08] text-xs font-medium text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.05] cursor-pointer transition">
              <Upload className="w-3.5 h-3.5" />
              <span>Backup laden</span>
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleBackupUpload(file);
                }}
              />
            </label>
            <button
              type="button"
              onClick={onExportBackup}
              className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-full border border-white/[0.08] text-xs font-medium text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.05] transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Sichern</span>
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              className="flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full bg-[#f5a623] text-[#0d0c0b] font-semibold text-xs sm:text-sm hover:brightness-105 transition"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Import</span>
              <span className="hidden sm:inline">ieren</span>
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Overview Content */}
      <div className="flex-1 overflow-y-auto sheet-scroll px-5 sm:px-10 py-7 pb-16">
        <div className="mx-auto max-w-6xl space-y-10">
          {backupNotice && (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/30 px-4 py-2.5 text-xs text-emerald-300 font-medium">
              {backupNotice}
            </div>
          )}

          {/* Section 1: Auftritts-Setlists (Gigs & Live) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-[#f5a623]" />
                <h2 className="text-base font-semibold tracking-tight text-[#f5f0e8]">
                  Auftritts-Setlists ({gigSetlists.length})
                </h2>
              </div>
              {creatingKind !== 'setlist' && (
                <button
                  type="button"
                  onClick={() => {
                    setCreatingKind('setlist');
                    setNewCollectionName('');
                  }}
                  className="text-xs font-semibold text-[#f5a623] hover:underline"
                >
                  + Neue Setlist
                </button>
              )}
            </div>

            {creatingKind === 'setlist' && (
              <form
                onSubmit={handleCreateCollection}
                className="flex items-center gap-2 max-w-md"
              >
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="Name des Auftritts (z. B. Gig Samstag 14.11.)…"
                  autoFocus
                  className="flex-1 rounded-xl bg-white/[0.05] border border-white/[0.12] px-3.5 py-2 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-[#f5a623]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#f5a623] text-[#0d0c0b] text-sm font-semibold"
                >
                  Anlegen
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingKind(null)}
                  className="px-3 py-2 rounded-xl text-sm text-[#8e8579] hover:text-[#f5f0e8]"
                >
                  Abbrechen
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {gigSetlists.map((sl) => {
                const count = sl.songIds.length;
                const totalSec = sl.songIds.reduce(
                  (acc, id) => acc + (songMap.get(id)?.durationSeconds ?? 0),
                  0
                );
                const previewTitles = sl.songIds
                  .slice(0, 3)
                  .map((id) => songMap.get(id)?.title)
                  .filter(Boolean);

                return (
                  <div
                    key={sl.id}
                    onClick={() => setSelectedSetlistId(sl.id)}
                    className="group rounded-2xl bg-[#141210] border border-white/[0.07] hover:border-[#f5a623]/40 p-5 cursor-pointer transition flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-[#f5f0e8] group-hover:text-[#f5a623] transition truncate">
                          {sl.name}
                        </h3>
                        <ChevronRight className="w-4 h-4 text-[#6e665c] group-hover:text-[#f5a623] shrink-0 mt-0.5 transition" />
                      </div>
                      <p className="text-xs text-[#8e8579] mt-1">
                        {count} {count === 1 ? 'Song' : 'Songs'}, {formatDuration(totalSec)}
                      </p>

                      {previewTitles.length > 0 && (
                        <div className="mt-3 space-y-1 text-xs text-[#a39a8e]">
                          {previewTitles.map((t, i) => (
                            <div key={i} className="truncate">
                              <span className="font-sheet text-[#6e665c] mr-2">{i + 1}</span>
                              {t}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        title="Ins Archiv verschieben"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateSetlist(sl.id, (s) => ({ ...s, archived: true }));
                        }}
                        className="flex items-center gap-1 text-[11px] text-[#787066] hover:text-[#f5f0e8] transition"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        Archiv
                      </button>
                      {count > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartSetlistStage(sl.id);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f5a623]/15 text-[#f5a623] hover:bg-[#f5a623] hover:text-[#0d0c0b] text-xs font-semibold transition"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Auftritt starten
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setCreatingKind('setlist');
                  setNewCollectionName('');
                }}
                className="rounded-2xl border border-dashed border-white/[0.1] hover:border-[#f5a623]/45 p-5 flex flex-col items-center justify-center gap-2 text-[#8e8579] hover:text-[#f5a623] min-h-[148px] transition"
              >
                <Plus className="w-6 h-6" />
                <span className="text-sm font-medium">Neue Auftritts-Setlist</span>
              </button>
            </div>

            {/* Collapsible Archive for Past Gig Setlists */}
            {archivedSetlists.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowArchive((v) => !v)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.07] text-xs font-medium text-[#8e8579] hover:text-[#f5f0e8] transition"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Vergangene Setlists im Archiv ({archivedSetlists.length})</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showArchive ? 'rotate-180' : ''}`}
                  />
                </button>

                {showArchive && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {archivedSetlists.map((sl) => (
                      <div
                        key={sl.id}
                        onClick={() => setSelectedSetlistId(sl.id)}
                        className="rounded-xl bg-[#12100e] border border-white/[0.06] hover:border-white/[0.14] px-4 py-3 cursor-pointer transition flex items-center justify-between gap-3 opacity-80 hover:opacity-100"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#d5cdc2] truncate">
                            {sl.name}
                          </div>
                          <div className="text-[11px] text-[#787066]">
                            {sl.songIds.length} Songs · Archiviert
                          </div>
                        </div>
                        <button
                          type="button"
                          title="Aus dem Archiv zurückholen"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateSetlist(sl.id, (s) => ({ ...s, archived: false }));
                          }}
                          className="p-1.5 rounded-full text-[#8e8579] hover:text-[#f5a623] hover:bg-white/[0.07] transition shrink-0"
                        >
                          <ArchiveRestore className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Section 2: Playlists & Sammlungen (Repertoire, Themen, Instrumente) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-sky-400" />
                <h2 className="text-base font-semibold tracking-tight text-[#f5f0e8]">
                  Playlists & Sammlungen ({playlists.length})
                </h2>
              </div>
              {creatingKind !== 'playlist' && (
                <button
                  type="button"
                  onClick={() => {
                    setCreatingKind('playlist');
                    setNewCollectionName('');
                  }}
                  className="text-xs font-semibold text-sky-400 hover:underline"
                >
                  + Neue Playlist
                </button>
              )}
            </div>

            {creatingKind === 'playlist' && (
              <form
                onSubmit={handleCreateCollection}
                className="flex items-center gap-2 max-w-md"
              >
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="Name der Playlist (z. B. Akustik-Favoriten)…"
                  autoFocus
                  className="flex-1 rounded-xl bg-white/[0.05] border border-white/[0.12] px-3.5 py-2 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-400 text-[#0d0c0b] text-sm font-semibold"
                >
                  Anlegen
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingKind(null)}
                  className="px-3 py-2 rounded-xl text-sm text-[#8e8579] hover:text-[#f5f0e8]"
                >
                  Abbrechen
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {playlists.map((pl) => {
                const count = pl.songIds.length;
                return (
                  <div
                    key={pl.id}
                    onClick={() => setSelectedSetlistId(pl.id)}
                    className="group rounded-2xl bg-[#141210]/80 border border-white/[0.07] hover:border-sky-400/40 px-4 py-3.5 cursor-pointer transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#f5f0e8] group-hover:text-sky-300 transition truncate">
                        {pl.name}
                      </h3>
                      <p className="text-xs text-[#8e8579] mt-0.5">
                        {count} {count === 1 ? 'Song' : 'Songs'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {count > 0 && (
                        <button
                          type="button"
                          title="Kopie als neue Auftritts-Setlist erstellen"
                          onClick={(e) => {
                            e.stopPropagation();
                            const created = onDuplicateSetlist(pl.id, 'setlist');
                            if (created) {
                              setSelectedSetlistId(created.id);
                              setEditSlName(created.name);
                              setEditSlDesc(created.description || '');
                              setEditingMeta(true);
                            }
                          }}
                          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-[#f5a623]/20 text-[11px] font-medium text-[#c9c0b4] hover:text-[#f5a623] transition"
                        >
                          → Setlist
                        </button>
                      )}
                      <ChevronRight className="w-4 h-4 text-[#6e665c] group-hover:text-sky-300 transition" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 2: All Songs Library (Ultimate Guitar "My Tabs" style) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Music2 className="w-4 h-4 text-[#f5a623]" />
                <h2 className="text-base font-semibold tracking-tight text-[#f5f0e8]">
                  Alle Songs ({filteredSongs.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {/* Search */}
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="w-3.5 h-3.5 text-[#787066] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Song, Künstler, Tonart…"
                    className="w-full sm:w-64 rounded-full bg-white/[0.04] border border-white/[0.08] pl-8 pr-3.5 py-2 sm:py-1.5 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-[#f5a623]/60"
                  />
                </div>

                {/* Capo Filter */}
                <div className="flex items-center rounded-full bg-white/[0.04] border border-white/[0.07] p-0.5 text-xs">
                  {(
                    [
                      { id: 'all', label: 'Alle' },
                      { id: 'capo', label: 'Mit Capo' },
                      { id: 'nocapo', label: 'Ohne Capo' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCapoFilter(f.id)}
                      className={`px-3 py-1 rounded-full font-medium transition ${
                        capoFilter === f.id
                          ? 'bg-[#25211d] text-[#f5f0e8]'
                          : 'text-[#8e8579] hover:text-[#d5cdc2]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Sort Selector */}
                <button
                  type="button"
                  onClick={() => {
                    const order: SortBy[] = ['updated', 'title', 'artist', 'key'];
                    setSortBy(order[(order.indexOf(sortBy) + 1) % order.length]);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] text-xs font-medium text-[#c9c0b4] hover:text-[#f5f0e8] transition"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  {sortBy === 'updated'
                    ? 'Zuletzt bearbeitet'
                    : sortBy === 'title'
                    ? 'Titel A–Z'
                    : sortBy === 'artist'
                    ? 'Künstler A–Z'
                    : 'Tonart'}
                </button>
              </div>
            </div>

            {/* Song Table */}
            {filteredSongs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.1] p-12 text-center space-y-3">
                <p className="text-sm text-[#8e8579]">Keine Songs gefunden.</p>
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#f5a623] text-[#0d0c0b] text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Ultimate Guitar Song importieren
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.07] bg-[#141210] overflow-hidden">
                <div className="hidden sm:grid grid-cols-12 gap-4 px-5 py-2.5 border-b border-white/[0.06] text-[11px] font-medium text-[#787066]">
                  <div className="col-span-5">Song & Künstler</div>
                  <div className="col-span-2">Tonart / Capo</div>
                  <div className="col-span-2">Tempo & Dauer</div>
                  <div className="col-span-1">Cues</div>
                  <div className="col-span-2 text-right">Aktionen</div>
                </div>

                <div className="divide-y divide-white/[0.05]">
                  {filteredSongs.map((song) => {
                    const bandKey = getBandKey(song.originalKey, song.transpose, song.useFlats);
                    const shapeKey = getGuitarShapeKey(
                      song.originalKey,
                      song.transpose,
                      song.capo,
                      song.useFlats
                    );
                    const cueCount = countCues(song);
                    const showingPlaylistPicker = addingToPlaylistSongId === song.id;

                    return (
                      <div key={song.id} className="relative">
                        <div
                          onClick={() => onOpenSong(song.id, null)}
                          className="grid grid-cols-12 gap-2.5 sm:gap-4 items-center px-4 sm:px-5 py-3 sm:py-3.5 hover:bg-white/[0.03] cursor-pointer transition"
                        >
                          <div className="col-span-7 sm:col-span-5 min-w-0">
                            <div className="text-[14px] sm:text-[15px] font-semibold text-[#f5f0e8] truncate">
                              {song.title}
                            </div>
                            <div className="text-xs text-[#8e8579] truncate mt-0.5 flex items-center gap-2">
                              <span className="truncate">{song.artist}</span>
                              <span className="sm:hidden font-sheet text-[11px] text-[#6e665c] shrink-0">
                                {song.bpm > 0 ? `${song.bpm} BPM · ` : ''}
                                {formatDuration(song.durationSeconds)}
                              </span>
                            </div>
                          </div>

                          <div className="col-span-3 sm:col-span-2 flex flex-col sm:flex-row items-end sm:items-center gap-0.5 sm:gap-2 justify-end sm:justify-start">
                            <span className="font-sheet text-sm font-semibold text-[#f5a623]">
                              {bandKey}
                            </span>
                            {song.capo > 0 && (
                              <span className="text-[11px] sm:text-xs text-sky-300/90 font-medium">
                                Capo {song.capo} ({shapeKey})
                              </span>
                            )}
                          </div>

                          <div className="hidden sm:flex col-span-2 items-center gap-3 text-xs text-[#8e8579] font-sheet">
                            <span className="min-w-[54px]">
                              {song.bpm > 0 ? `${song.bpm} BPM` : '—'}
                            </span>
                            <span>{formatDuration(song.durationSeconds)}</span>
                          </div>

                          <div className="hidden sm:block col-span-1 text-xs text-[#8e8579]">
                            {cueCount > 0 ? `${cueCount}` : '—'}
                          </div>

                          <div
                            className="col-span-2 flex items-center justify-end gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setAddingToPlaylistSongId(showingPlaylistPicker ? null : song.id)
                              }
                              title="Zu Setlist oder Playlist hinzufügen"
                              className={`px-2 sm:px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-medium border transition whitespace-nowrap ${
                                showingPlaylistPicker
                                  ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                                  : 'border-[#f5a623]/25 text-[#f5a623] hover:bg-[#f5a623]/15'
                              }`}
                            >
                              + Setlist
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`"${song.title}" wirklich löschen?`)) {
                                  onDeleteSong(song.id);
                                }
                              }}
                              className="hidden sm:inline-flex p-1.5 rounded-full text-[#6e665c] hover:text-rose-400 hover:bg-white/[0.06] transition"
                              title="Song löschen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Inline Setlist & Playlist Picker */}
                        {showingPlaylistPicker && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="px-4 sm:px-5 py-3 bg-[#1a1714] border-t border-white/[0.06] space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-[#f5a623] mr-1">
                                Auftritts-Setlists:
                              </span>
                              {gigSetlists.map((sl) => {
                                const included = sl.songIds.includes(song.id);
                                return (
                                  <button
                                    key={sl.id}
                                    type="button"
                                    onClick={() => toggleSongInSetlist(sl.id, song.id)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition ${
                                      included
                                        ? 'bg-[#f5a623]/15 border-[#f5a623]/45 text-[#f5a623]'
                                        : 'border-white/[0.1] text-[#c9c0b4] hover:border-white/25'
                                    }`}
                                  >
                                    {included ? (
                                      <Check className="w-3 h-3" />
                                    ) : (
                                      <Plus className="w-3 h-3 opacity-70" />
                                    )}
                                    {sl.name}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => setAddingToPlaylistSongId(null)}
                                className="ml-auto text-xs text-[#8e8579] hover:text-[#f5f0e8]"
                              >
                                Fertig
                              </button>
                            </div>
                            {playlists.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/[0.05]">
                                <span className="text-[11px] text-[#8e8579] mr-1">Playlists:</span>
                                {playlists.map((pl) => {
                                  const included = pl.songIds.includes(song.id);
                                  return (
                                    <button
                                      key={pl.id}
                                      type="button"
                                      onClick={() => toggleSongInSetlist(pl.id, song.id)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border transition ${
                                        included
                                          ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                                          : 'border-white/[0.08] text-[#a39a8e] hover:border-white/20'
                                      }`}
                                    >
                                      {included && <Check className="w-3 h-3" />}
                                      {pl.name}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
