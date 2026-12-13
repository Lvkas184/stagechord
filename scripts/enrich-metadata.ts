import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../src/types/song.ts';

interface LibraryFile {
  app: string;
  version: number;
  importedAt: string;
  songs: Song[];
  setlists: unknown[];
}

function cleanQueryTitle(title: string): string {
  return title
    .replace(/\[[^\]]*\]/g, ' ') // strip [Palaver 26], [Acoustic], etc.
    .replace(/\((?:ver\s*\d+|acoustic|live|chords?|version\s*\d+|easy|simple|capo[^)]*)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanQueryArtist(artist: string): string {
  return artist
    .replace(/Misc\s+Praise\s+Songs|Misc\s+Traditional|Unbekannt/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeWords(str: string): string[] {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function titlesMatch(expectedTitle: string, candidateTitle: string): boolean {
  const exp = normalizeWords(expectedTitle);
  const cand = new Set(normalizeWords(candidateTitle));
  if (exp.length === 0) return false;
  let hits = 0;
  for (const w of exp) {
    if (cand.has(w)) hits++;
  }
  return hits / exp.length >= 0.5;
}

async function lookupDeezer(title: string, artist: string): Promise<{ bpm: number; duration: number } | null> {
  const q = encodeURIComponent([title, artist].filter(Boolean).join(' '));
  try {
    const res = await fetch(`https://api.deezer.com/search?q=${q}&limit=3`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: { id: number; title: string; duration: number; artist?: { name?: string } }[];
    };
    const hit = (data.data || []).find((item) => titlesMatch(title, item.title));
    if (!hit) return null;

    let bpm = 0;
    let duration = hit.duration || 0;
    try {
      const tRes = await fetch(`https://api.deezer.com/track/${hit.id}`);
      if (tRes.ok) {
        const track = (await tRes.json()) as { bpm?: number; duration?: number };
        if (track.bpm && track.bpm >= 45 && track.bpm <= 220) {
          bpm = Math.round(track.bpm);
        }
        if (track.duration && track.duration >= 45 && track.duration <= 720) {
          duration = Math.round(track.duration);
        }
      }
    } catch {
      // keep search duration
    }
    if (duration < 45 || duration > 720) duration = 0;
    return { bpm, duration };
  } catch {
    return null;
  }
}

async function lookupItunes(title: string, artist: string): Promise<{ duration: number } | null> {
  const q = encodeURIComponent([title, artist].filter(Boolean).join(' '));
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${q}&entity=song&limit=3`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: { trackName?: string; trackTimeMillis?: number }[];
    };
    const hit = (data.results || []).find(
      (item) => item.trackName && titlesMatch(title, item.trackName)
    );
    if (!hit || !hit.trackTimeMillis) return null;
    const duration = Math.round(hit.trackTimeMillis / 1000);
    if (duration < 45 || duration > 720) return null;
    return { duration };
  } catch {
    return null;
  }
}

const libPath = path.resolve('public/ug-library.json');
const lib: LibraryFile = JSON.parse(fs.readFileSync(libPath, 'utf-8'));

// Deduplicate queries by cleaned (title + artist) so duplicate versions share one lookup
const cache = new Map<string, { bpm: number; duration: number }>();

let bpmFound = 0;
let durationFound = 0;
const BATCH = 5;

for (let i = 0; i < lib.songs.length; i += BATCH) {
  const slice = lib.songs.slice(i, i + BATCH);
  await Promise.all(
    slice.map(async (song) => {
      const cTitle = cleanQueryTitle(song.title);
      const cArtist = cleanQueryArtist(song.artist);
      const key = `${cTitle.toLowerCase()}::${cArtist.toLowerCase()}`;

      let result = cache.get(key);
      if (!result) {
        const dz = await lookupDeezer(cTitle, cArtist);
        if (dz && (dz.duration > 0 || dz.bpm > 0)) {
          result = dz;
        } else {
          const it = await lookupItunes(cTitle, cArtist);
          result = { bpm: 0, duration: it?.duration ?? 0 };
        }
        cache.set(key, result);
      }

      if (result.duration > 0) {
        song.durationSeconds = result.duration;
        durationFound++;
      }
      if (result.bpm > 0) {
        song.bpm = result.bpm;
        bpmFound++;
      } else if (song.bpm === 100) {
        // Mark unknown BPM as 0 instead of fake 100 placeholder
        song.bpm = 0;
      }
    })
  );
  await new Promise((r) => setTimeout(r, 180));
}

fs.writeFileSync(libPath, JSON.stringify(lib));
console.log(
  JSON.stringify({
    totalSongs: lib.songs.length,
    realDurationMatched: durationFound,
    realBpmMatched: bpmFound,
    sample: lib.songs.slice(0, 6).map((s) => ({
      title: s.title,
      artist: s.artist,
      bpm: s.bpm,
      durationSeconds: s.durationSeconds,
    })),
  }, null, 2)
);
