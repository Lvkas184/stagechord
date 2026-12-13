import fs from 'node:fs';
import path from 'node:path';
import { createSongFromParsed, parseUltimateGuitarText } from '../src/utils/ugParser.ts';
import { transposeChord } from '../src/utils/chords.ts';
import type { Setlist, Song } from '../src/types/song.ts';

interface RawUgSong {
  id: number;
  title: string;
  artist: string;
  key: string;
  capo: number;
  bpm: number;
  access: string;
  url: string;
  content: string;
}

interface RawUgPlaylist {
  id: number;
  name: string;
  tabIds: number[];
}

interface RawExport {
  exportedAt: string;
  playlists: RawUgPlaylist[];
  songs: RawUgSong[];
}

const HTML_ENTITY_MAP: Record<string, string> = {
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  eacute: 'é',
  egrave: 'è',
  aacute: 'á',
  agrave: 'à',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  ccedil: 'ç',
  copy: '©',
  reg: '®',
  deg: '°',
  middot: '·',
  bull: '•',
  times: '×',
  acute: '´',
  aring: 'å',
  bdquo: '„',
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITY_MAP[name] ?? full);
}

function cleanUgWikiContent(content: string): string {
  return decodeHtmlEntities(content)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\[tab\]/gi, '')
    .replace(/\[\/tab\]/gi, '')
    .replace(/\[ch\]/gi, '')
    .replace(/\[\/ch\]/gi, '');
}

const rawPath = path.resolve('scripts/ug-raw-export.json');
const outPath = path.resolve('public/ug-library.json');

const raw: RawExport = JSON.parse(fs.readFileSync(rawPath, 'utf-8'));

const songs: Song[] = [];
const ugIdToSongId = new Map<number, string>();
const now = Date.now();

for (let i = 0; i < raw.songs.length; i++) {
  const item = raw.songs[i];
  const cleaned = cleanUgWikiContent(item.content || '');
  const parsed = parseUltimateGuitarText(cleaned, item.title || 'Neuer Song');

  const songId = `ug_${item.id}`;
  ugIdToSongId.set(item.id, songId);

  const origCapo = item.capo || parsed.capo || 0;
  // If UG didn't specify a sounding key (`item.key` empty), `parsed.originalKey` was derived from the
  // first written chord shape, so shift it up by `origCapo` to get the true Band sounding key.
  let bandOriginalKey = item.key || parsed.originalKey || 'G';
  if (!item.key && origCapo > 0 && parsed.originalKey) {
    bandOriginalKey = transposeChord(parsed.originalKey, origCapo, parsed.originalKey.includes('b'));
  }

  const song = createSongFromParsed(parsed, cleaned, {
    id: songId,
    title: decodeHtmlEntities(item.title || parsed.title),
    artist: decodeHtmlEntities(item.artist || parsed.artist || 'Unbekannt'),
    originalKey: bandOriginalKey,
    capo: origCapo,
    originalCapo: origCapo,
    bpm: item.bpm || parsed.bpm || 100,
    useFlats: bandOriginalKey.includes('b'),
    createdAt: now - i * 1000,
    updatedAt: now - i * 1000,
  });

  // Omit rawSource in bundled library JSON to keep offline bundle compact & fast
  delete song.rawSource;
  songs.push(song);
}

const SETLIST_NAME_PATTERN = /akzente|palaver|setlist|nachtreffen|gig|auftritt|konzert/i;

const setlists: Setlist[] = raw.playlists
  .map((pl, idx) => {
    const mappedIds = pl.tabIds
      .map((ugId) => ugIdToSongId.get(ugId))
      .filter((id): id is string => Boolean(id));
    // Deduplicate while preserving playlist order
    const uniqueIds = Array.from(new Set(mappedIds));
    const kind: 'setlist' | 'playlist' = SETLIST_NAME_PATTERN.test(pl.name) ? 'setlist' : 'playlist';
    return {
      id: `ug_pl_${pl.id}`,
      name: pl.name,
      description:
        kind === 'setlist'
          ? `Auftritts-Setlist (${uniqueIds.length} Songs)`
          : `Playlist (${uniqueIds.length} Songs)`,
      kind,
      songIds: uniqueIds,
      updatedAt: now - idx * 1000,
    };
  })
  .filter((pl) => pl.songIds.length > 0);

const output = {
  app: 'StageChord',
  version: 1,
  importedAt: raw.exportedAt,
  songs,
  setlists,
};

fs.writeFileSync(outPath, JSON.stringify(output));
console.log(`Converted ${songs.length} songs and ${setlists.length} playlists -> ${outPath}`);
console.log('Playlists:', setlists.map((s) => `${s.name} (${s.songIds.length})`).join(', '));
