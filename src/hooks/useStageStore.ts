import { useCallback, useEffect, useRef, useState } from 'react';
import { CollectionKind, DisplaySettings, Setlist, Song } from '../types/song';
import { createInitialData } from '../data/sampleSongs';
import { cleanSongStructure } from '../utils/ugParser';
import {
  CloudSyncConfig,
  consumePairingHash,
  getSyncConfig,
  mergeStageData,
  pullFromGist,
  pushToGist,
} from '../utils/cloudSync';

const STORAGE_KEYS = {
  SONGS: 'stagechord_songs_v1',
  SETLISTS: 'stagechord_setlists_v1',
  DISPLAY: 'stagechord_display_v1',
  UG_SYNCED: 'stagechord_ug_synced_v9',
  DELETED_SONGS: 'stagechord_deleted_songs_v1',
  DELETED_SETLISTS: 'stagechord_deleted_setlists_v1',
};

const SETLIST_NAME_PATTERN = /akzente|palaver|setlist|nachtreffen|gig|auftritt|konzert/i;

function normalizeSetlistKind(sl: Setlist): Setlist {
  if (sl.kind === 'setlist' || sl.kind === 'playlist') return sl;
  return {
    ...sl,
    kind: SETLIST_NAME_PATTERN.test(sl.name) ? 'setlist' : 'playlist',
  };
}

const ENTITY_MAP: Record<string, string> = {
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
  nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bdquo: '„', hellip: '…', acute: '´',
  aring: 'å', eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', oacute: 'ó', uacute: 'ú',
};

function decodeEntities(str: string): string {
  if (!str || !str.includes('&')) return str;
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => ENTITY_MAP[name] ?? full);
}

function sanitizeSongEntities(song: Song): Song {
  const decodedSections = song.sections.map((sec) => ({
    ...sec,
    name: decodeEntities(sec.name),
    cue: sec.cue ? { ...sec.cue, text: decodeEntities(sec.cue.text) } : undefined,
    lines: sec.lines.map((ln) => {
      if (ln.type === 'chords-lyrics') {
        return {
          ...ln,
          lyrics: decodeEntities(ln.lyrics),
          cue: ln.cue ? { ...ln.cue, text: decodeEntities(ln.cue.text) } : undefined,
        };
      }
      if (ln.type === 'lyrics-only') {
        return {
          ...ln,
          lyrics: decodeEntities(ln.lyrics),
          cue: ln.cue ? { ...ln.cue, text: decodeEntities(ln.cue.text) } : undefined,
        };
      }
      return ln;
    }),
  }));

  const cleaned = cleanSongStructure(decodedSections, decodeEntities(song.notes));

  return {
    ...song,
    title: decodeEntities(song.title),
    artist: decodeEntities(song.artist),
    notes: cleaned.notes,
    sections: cleaned.sections,
  };
}

const DEFAULT_DISPLAY: DisplaySettings = {
  fontSize: typeof window !== 'undefined' && window.innerWidth < 560 ? 13 : 19,
  columns: 1,
  theme: 'dark',
  showReadingGuide: true,
  showChords: true,
  showChordDiagrams: true,
  compactMode: false,
  autoScrollCountdownSeconds: 0,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useStageStore() {
  const [songs, setSongs] = useState<Song[]>(() => {
    const saved = loadJson<Song[] | null>(STORAGE_KEYS.SONGS, null);
    if (saved && saved.length > 0) return saved.map(sanitizeSongEntities);
    return createInitialData().songs;
  });

  const [setlists, setSetlists] = useState<Setlist[]>(() => {
    const saved = loadJson<Setlist[] | null>(STORAGE_KEYS.SETLISTS, null);
    if (saved) return saved.map(normalizeSetlistKind);
    return createInitialData().setlists.map(normalizeSetlistKind);
  });

  const [display, setDisplay] = useState<DisplaySettings>(() => {
    const saved = loadJson<Partial<DisplaySettings>>(STORAGE_KEYS.DISPLAY, {});
    return { ...DEFAULT_DISPLAY, ...saved };
  });

  const [deletedSongIds, setDeletedSongIds] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.DELETED_SONGS, [])
  );
  const [deletedSetlistIds, setDeletedSetlistIds] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.DELETED_SETLISTS, [])
  );

  const [syncConfig, setSyncConfig] = useState<CloudSyncConfig | null>(() => {
    const paired = consumePairingHash();
    return paired ?? getSyncConfig();
  });
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error' | 'offline'>(
    () => (typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle')
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const latestRef = useRef({ songs, setlists, deletedSongIds, deletedSetlistIds });
  latestRef.current = { songs, setlists, deletedSongIds, deletedSetlistIds };
  const skipNextPushRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DELETED_SONGS, JSON.stringify(deletedSongIds));
    } catch {
      // ignore
    }
  }, [deletedSongIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DELETED_SETLISTS, JSON.stringify(deletedSetlistIds));
    } catch {
      // ignore
    }
  }, [deletedSetlistIds]);

  const syncNow = useCallback(
    async (overrideConfig?: CloudSyncConfig | null) => {
      const cfg = overrideConfig ?? syncConfig;
      if (!cfg) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const remote = await pullFromGist(cfg);
        const current = latestRef.current;

        if (remote) {
          const merged = mergeStageData(current, remote);
          const cleanedSongs = merged.songs.map(sanitizeSongEntities);
          const normalizedSetlists = merged.setlists.map(normalizeSetlistKind);
          skipNextPushRef.current = true;
          setSongs(cleanedSongs);
          setSetlists(normalizedSetlists);
          setDeletedSongIds(merged.deletedSongIds);
          setDeletedSetlistIds(merged.deletedSetlistIds);

          await pushToGist(cfg, {
            version: 1,
            updatedAt: Date.now(),
            songs: cleanedSongs,
            setlists: normalizedSetlists,
            deletedSongIds: merged.deletedSongIds,
            deletedSetlistIds: merged.deletedSetlistIds,
          });
        } else {
          const cleanedLocal = current.songs.map(sanitizeSongEntities);
          await pushToGist(cfg, {
            version: 1,
            updatedAt: Date.now(),
            songs: cleanedLocal,
            setlists: current.setlists,
            deletedSongIds: current.deletedSongIds,
            deletedSetlistIds: current.deletedSetlistIds,
          });
        }

        setLastSyncedAt(Date.now());
        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Sync fehlgeschlagen');
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [syncConfig]
  );

  // Pull on startup, tab focus, and coming back online
  useEffect(() => {
    if (!syncConfig) return;
    syncNow(syncConfig);

    const onFocusOrOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        syncNow(syncConfig);
      }
    };
    const onOffline = () => setSyncStatus('offline');

    document.addEventListener('visibilitychange', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncConfig, syncNow]);

  // Debounced auto-push on any local song/setlist edit
  useEffect(() => {
    if (!syncConfig) return;
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('offline');
      return;
    }

    if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      syncNow(syncConfig);
    }, 1500);

    return () => {
      if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
    };
  }, [songs, setlists, deletedSongIds, deletedSetlistIds, syncConfig, syncNow]);

  // Auto-load bundled Ultimate Guitar library once (replaces demo songs cleanly)
  useEffect(() => {
    let cancelled = false;
    try {
      if (localStorage.getItem(STORAGE_KEYS.UG_SYNCED) === '1') return;
    } catch {
      return;
    }

    fetch(`${import.meta.env.BASE_URL}ug-library.json?v=9`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.songs) || data.songs.length === 0) return;

        const incomingSongs: Song[] = data.songs;
        const incomingById = new Map(incomingSongs.map((s) => [s.id, s]));
        const incomingSetlists: Setlist[] = Array.isArray(data.setlists) ? data.setlists : [];
        const deletedSongsSet = new Set(latestRef.current.deletedSongIds);
        const deletedSetlistsSet = new Set(latestRef.current.deletedSetlistIds);

        // Targeted rehearsal fixes: Sex on Fire (Capo 4), Nur Ein Wort (Capo 4 + Refrain/Outro split),
        // Fallen Leaves (clean ending), Left Outside Alone (Capo 5 + Dm~~ chords), Schrei Nach Liebe (Capo 5)
        const PATCHED_IDS = new Set([
          'ug_723359',
          'ug_31194230',
          'ug_1448949',
          'ug_137632',
          'ug_1059104',
        ]);

        setSongs((prev) => {
          const nonDemo = prev
            .filter((s) => !s.id.startsWith('demo_'))
            .map((existing) => {
              if (PATCHED_IDS.has(existing.id)) {
                const patched = incomingById.get(existing.id);
                if (patched) {
                  // Preserve existing section calibrations by name where possible
                  const oldCalByName = new Map<string, number>();
                  for (const os of existing.sections) {
                    if (os.calibratedSeconds && os.calibratedSeconds > 0 && !oldCalByName.has(os.name)) {
                      oldCalByName.set(os.name, os.calibratedSeconds);
                    }
                  }
                  return {
                    ...patched,
                    scrollSpeedMultiplier: existing.scrollSpeedMultiplier,
                    sections: patched.sections.map((ns) => ({
                      ...ns,
                      // Don't carry over old broken Bridge calibration on Nur Ein Wort (was calibrated on 23 lines!)
                      calibratedSeconds:
                        existing.id === 'ug_31194230' && /^bridge$/i.test(ns.name)
                          ? undefined
                          : oldCalByName.get(ns.name),
                    })),
                    updatedAt: Date.now(),
                  };
                }
              }
              return existing;
            });
          const existingIds = new Set(nonDemo.map((s) => s.id));
          const fresh = incomingSongs
            .filter((s) => !existingIds.has(s.id) && !deletedSongsSet.has(s.id))
            .map(sanitizeSongEntities);
          return fresh.length > 0 ? [...nonDemo, ...fresh] : nonDemo;
        });

        setSetlists((prev) => {
          const nonDemo = prev.filter((sl) => sl.id !== 'setlist_proberaum');
          const existingIds = new Set(nonDemo.map((sl) => sl.id));
          const fresh = incomingSetlists
            .filter((sl) => !existingIds.has(sl.id) && !deletedSetlistsSet.has(sl.id))
            .map(normalizeSetlistKind);
          return fresh.length > 0 ? [...fresh, ...nonDemo] : nonDemo;
        });

        try {
          localStorage.setItem(STORAGE_KEYS.UG_SYNCED, '1');
        } catch {
          // ignore
        }
      })
      .catch(() => {
        // Offline or no bundled library
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SONGS, JSON.stringify(songs));
    } catch {
      // Ignore quota errors
    }
  }, [songs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETLISTS, JSON.stringify(setlists));
    } catch {
      // Ignore quota errors
    }
  }, [setlists]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DISPLAY, JSON.stringify(display));
    } catch {
      // Ignore quota errors
    }
  }, [display]);

  const addSong = useCallback((song: Song) => {
    setSongs((prev) => [song, ...prev]);
  }, []);

  const updateSong = useCallback((songId: string, updater: (song: Song) => Song) => {
    setSongs((prev) =>
      prev.map((s) => (s.id === songId ? { ...updater(s), updatedAt: Date.now() } : s))
    );
  }, []);

  const deleteSong = useCallback((songId: string) => {
    setSongs((prev) => prev.filter((s) => s.id !== songId));
    setDeletedSongIds((prev) => (prev.includes(songId) ? prev : [...prev, songId]));
    setSetlists((prev) =>
      prev.map((sl) => ({
        ...sl,
        songIds: sl.songIds.filter((id) => id !== songId),
      }))
    );
  }, []);

  const createSetlist = useCallback(
    (name: string, description = '', kind: CollectionKind = 'setlist'): Setlist => {
      const newSetlist: Setlist = {
        id: `${kind}_${Date.now().toString(36)}`,
        name: name.trim() || (kind === 'setlist' ? 'Neue Setlist' : 'Neue Playlist'),
        description: description.trim(),
        kind,
        songIds: [],
        updatedAt: Date.now(),
      };
      setSetlists((prev) => [newSetlist, ...prev]);
      return newSetlist;
    },
    []
  );

  const updateSetlist = useCallback((setlistId: string, updater: (sl: Setlist) => Setlist) => {
    setSetlists((prev) =>
      prev.map((sl) => (sl.id === setlistId ? { ...updater(sl), updatedAt: Date.now() } : sl))
    );
  }, []);

  const deleteSetlist = useCallback((setlistId: string) => {
    setSetlists((prev) => prev.filter((sl) => sl.id !== setlistId));
    setDeletedSetlistIds((prev) => (prev.includes(setlistId) ? prev : [...prev, setlistId]));
  }, []);

  const duplicateSetlist = useCallback(
    (setlistId: string, targetKind?: CollectionKind): Setlist | null => {
      let created: Setlist | null = null;
      setSetlists((prev) => {
        const source = prev.find((sl) => sl.id === setlistId);
        if (!source) return prev;
        const kind = targetKind ?? source.kind ?? 'setlist';
        created = {
          ...source,
          id: `${kind}_${Date.now().toString(36)}`,
          name: targetKind === 'setlist' && source.kind === 'playlist'
            ? `${source.name} (Setlist)`
            : `${source.name} (Kopie)`,
          kind,
          archived: false,
          songIds: [...source.songIds],
          updatedAt: Date.now(),
        };
        return [created, ...prev];
      });
      return created;
    },
    []
  );

  const exportBackupJson = useCallback(() => {
    const payload = {
      app: 'StageChord',
      version: 1,
      exportedAt: new Date().toISOString(),
      songs,
      setlists,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stagechord-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [songs, setlists]);

  const importBackupJson = useCallback((jsonText: string): { songsAdded: number; setlistsAdded: number } => {
    const data = JSON.parse(jsonText);
    const incomingSongs: Song[] = Array.isArray(data.songs) ? data.songs : [];
    const incomingSetlists: Setlist[] = Array.isArray(data.setlists) ? data.setlists : [];

    setSongs((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const fresh = incomingSongs.filter((s) => s && s.id && !existingIds.has(s.id));
      return [...fresh, ...prev];
    });

    setSetlists((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const fresh = incomingSetlists.filter((s) => s && s.id && !existingIds.has(s.id));
      return [...fresh, ...prev];
    });

    return { songsAdded: incomingSongs.length, setlistsAdded: incomingSetlists.length };
  }, []);

  return {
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
  };
}
