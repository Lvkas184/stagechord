import { useCallback, useEffect, useState } from 'react';
import { CollectionKind, DisplaySettings, Setlist, Song } from '../types/song';
import { createInitialData } from '../data/sampleSongs';

const STORAGE_KEYS = {
  SONGS: 'stagechord_songs_v1',
  SETLISTS: 'stagechord_setlists_v1',
  DISPLAY: 'stagechord_display_v1',
  UG_SYNCED: 'stagechord_ug_synced_v6',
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
  return {
    ...song,
    title: decodeEntities(song.title),
    artist: decodeEntities(song.artist),
    notes: decodeEntities(song.notes),
    sections: song.sections.map((sec) => ({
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
    })),
  };
}

const DEFAULT_DISPLAY: DisplaySettings = {
  fontSize: 19,
  columns: 1,
  theme: 'dark',
  showReadingGuide: true,
  showChords: true,
  showChordDiagrams: true,
  compactMode: false,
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

  // Auto-load bundled Ultimate Guitar library once (replaces demo songs cleanly)
  useEffect(() => {
    let cancelled = false;
    try {
      if (localStorage.getItem(STORAGE_KEYS.UG_SYNCED) === '1') return;
    } catch {
      return;
    }

    fetch(`${import.meta.env.BASE_URL}ug-library.json?v=6`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.songs) || data.songs.length === 0) return;

        const incomingSongs: Song[] = data.songs;
        const incomingSetlists: Setlist[] = Array.isArray(data.setlists) ? data.setlists : [];

        setSongs((prev) => {
          const incomingById = new Map(incomingSongs.map((s) => [s.id, s]));
          const nonDemo = prev
            .filter((s) => !s.id.startsWith('demo_'))
            .map((existing) => {
              const updated = incomingById.get(existing.id);
              if (updated) {
                // Refresh decoded lyrics/titles/originalCapo while preserving user cues, calibrations & settings
                const mergedSections = updated.sections.map((newSec, idx) => {
                  const oldSec = existing.sections[idx];
                  if (oldSec && oldSec.name === newSec.name) {
                    return {
                      ...newSec,
                      cue: oldSec.cue,
                      speedMultiplier: oldSec.speedMultiplier,
                      calibratedSeconds: oldSec.calibratedSeconds,
                    };
                  }
                  return newSec;
                });
                const isCalibrated = existing.sections.some(
                  (s) => Boolean(s.calibratedSeconds && s.calibratedSeconds > 0)
                );
                return {
                  ...existing,
                  title: updated.title,
                  artist: updated.artist,
                  originalKey: updated.originalKey,
                  originalCapo: updated.originalCapo ?? updated.capo,
                  bpm: existing.bpm === 100 || existing.bpm === 0 ? updated.bpm : existing.bpm,
                  durationSeconds: isCalibrated ? existing.durationSeconds : updated.durationSeconds,
                  sections: mergedSections,
                };
              }
              return existing;
            });
          const existingIds = new Set(nonDemo.map((s) => s.id));
          const fresh = incomingSongs.filter((s) => !existingIds.has(s.id));
          return [...nonDemo, ...fresh];
        });

        setSetlists((prev) => {
          const nonDemo = prev.filter((sl) => sl.id !== 'setlist_proberaum');
          const existingIds = new Set(nonDemo.map((sl) => sl.id));
          const fresh = incomingSetlists.filter((sl) => !existingIds.has(sl.id));
          return [...nonDemo, ...fresh];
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
  };
}
