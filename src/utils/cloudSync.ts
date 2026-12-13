import type { Setlist, Song } from '../types/song.ts';
import { getSavedGeminiApiKey, saveGeminiApiKey } from './photoScanner.ts';

export const SYNC_CONFIG_STORAGE = 'stagechord_cloud_sync_v1';
const GIST_FILENAME = 'stagechord-sync.json';

export interface CloudSyncConfig {
  token: string;
  gistId: string;
}

export interface SyncPayload {
  version: 1;
  updatedAt: number;
  songs: Song[];
  setlists: Setlist[];
  deletedSongIds: string[];
  deletedSetlistIds: string[];
}

export function getSyncConfig(): CloudSyncConfig | null {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    if (!parsed.token || !parsed.gistId) return null;
    return { token: parsed.token, gistId: parsed.gistId };
  } catch {
    return null;
  }
}

export function saveSyncConfig(config: CloudSyncConfig | null): void {
  try {
    if (!config) {
      localStorage.removeItem(SYNC_CONFIG_STORAGE);
    } else {
      localStorage.setItem(SYNC_CONFIG_STORAGE, JSON.stringify(config));
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Builds a private pairing URL using URL fragment (#pair=...) which browsers
 * NEVER transmit to any server. Transfers both Cloud Sync and Gemini API key.
 */
export function buildPairingUrl(config: CloudSyncConfig): string {
  const bundle = {
    t: config.token,
    g: config.gistId,
    k: getSavedGeminiApiKey() || undefined,
  };
  const json = JSON.stringify(bundle);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#pair=${b64}`;
}

/**
 * Checks window.location.hash for #pair=... on startup, saves Sync + Gemini key
 * into localStorage, and immediately clears the hash from the address bar.
 */
export function consumePairingHash(): CloudSyncConfig | null {
  try {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#pair=')) return null;
    const b64 = hash.slice('#pair='.length).replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const decoded = JSON.parse(new TextDecoder().decode(bytes)) as {
      t?: string;
      g?: string;
      k?: string;
    };

    // Immediately strip sensitive pairing token from address bar
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);

    if (decoded.k) {
      saveGeminiApiKey(decoded.k);
    }
    if (decoded.t && decoded.g) {
      const cfg: CloudSyncConfig = { token: decoded.t, gistId: decoded.g };
      saveSyncConfig(cfg);
      return cfg;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Pure timestamp-based merge between local and remote StageChord libraries.
 * Newer `updatedAt` wins per song/setlist; explicit deletions are respected.
 */
export function mergeStageData(
  local: {
    songs: Song[];
    setlists: Setlist[];
    deletedSongIds: string[];
    deletedSetlistIds: string[];
  },
  remote: Partial<SyncPayload>
): {
  songs: Song[];
  setlists: Setlist[];
  deletedSongIds: string[];
  deletedSetlistIds: string[];
} {
  const deletedSongs = new Set<string>([
    ...(local.deletedSongIds || []),
    ...(remote.deletedSongIds || []),
  ]);
  const deletedSetlists = new Set<string>([
    ...(local.deletedSetlistIds || []),
    ...(remote.deletedSetlistIds || []),
  ]);

  const songMap = new Map<string, Song>();
  for (const s of local.songs) {
    if (!deletedSongs.has(s.id)) songMap.set(s.id, s);
  }
  for (const s of remote.songs || []) {
    if (!s?.id || deletedSongs.has(s.id)) continue;
    const existing = songMap.get(s.id);
    if (!existing || (s.updatedAt ?? 0) > (existing.updatedAt ?? 0)) {
      songMap.set(s.id, s);
    }
  }

  const setlistMap = new Map<string, Setlist>();
  for (const sl of local.setlists) {
    if (!deletedSetlists.has(sl.id)) setlistMap.set(sl.id, sl);
  }
  for (const sl of remote.setlists || []) {
    if (!sl?.id || deletedSetlists.has(sl.id)) continue;
    const existing = setlistMap.get(sl.id);
    if (!existing || (sl.updatedAt ?? 0) > (existing.updatedAt ?? 0)) {
      setlistMap.set(sl.id, sl);
    }
  }

  const mergedSongs = Array.from(songMap.values()).sort(
    (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  );
  const mergedSetlists = Array.from(setlistMap.values()).sort(
    (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  );

  return {
    songs: mergedSongs,
    setlists: mergedSetlists,
    deletedSongIds: Array.from(deletedSongs),
    deletedSetlistIds: Array.from(deletedSetlists),
  };
}

export async function createPrivateSyncGist(
  token: string,
  payload: SyncPayload
): Promise<string> {
  const res = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: 'StageChord Private Cloud Sync (Songs, Setlists, Cues & Calibrations)',
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(payload),
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(`GitHub Gist konnte nicht erstellt werden (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error('Ungültige Antwort von GitHub Gists.');
  return data.id;
}

export async function pullFromGist(config: CloudSyncConfig): Promise<SyncPayload | null> {
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(config.gistId)}`, {
    headers: {
      Authorization: `Bearer ${config.token.trim()}`,
      Accept: 'application/vnd.github+json',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Sync-Abruf fehlgeschlagen (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
  };

  const file = data.files?.[GIST_FILENAME];
  if (!file) return null;

  let content = file.content || '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, { cache: 'no-store' });
    if (rawRes.ok) content = await rawRes.text();
  }

  if (!content.trim()) return null;
  return JSON.parse(content) as SyncPayload;
}

export async function pushToGist(config: CloudSyncConfig, payload: SyncPayload): Promise<void> {
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(config.gistId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${config.token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(payload),
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Sync-Upload fehlgeschlagen (HTTP ${res.status}).`);
  }
}
