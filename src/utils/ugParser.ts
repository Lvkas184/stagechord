import type { ChordPosition, Song, SongLine, SongSection } from '../types/song.ts';
import { isChordLine, transposeChord } from './chords.ts';

let idCounter = 1;
function uid(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

// Common Ultimate Guitar page UI noise lines when someone copies a full page
const UG_NOISE_LINES = new Set([
  'chords',
  'strumming',
  'strumming pattern',
  'rate this tab',
  'transpose',
  'autoscroll',
  'simplify',
  'use a mixing console in pro version',
  'continue',
  'font size',
  'capo:',
  'tuning:',
  'difficulty:',
  'author:',
  'last edit:',
  'official',
  'pro',
  'listen',
  'play',
]);

function isTabLine(line: string): boolean {
  const trimmed = line.trim();
  return /^[eBGDAE]\|[-0-9hHpPb/\\~x*()|\s]+/.test(trimmed);
}

function extractChordsFromLine(line: string): ChordPosition[] {
  const chords: ChordPosition[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    chords.push({
      chord: match[0],
      index: match.index,
    });
  }
  return chords;
}

/**
 * Parses a ChordPro line like "[G]Almost heaven, [Em]West Virginia"
 * into ChordPosition[] and plain lyrics.
 */
function parseChordProLine(line: string): { chords: ChordPosition[]; lyrics: string } {
  const chords: ChordPosition[] = [];
  let lyrics = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '[') {
      const close = line.indexOf(']', i);
      if (close > i + 1) {
        const chord = line.slice(i + 1, close).trim();
        if (chord) {
          chords.push({ chord, index: lyrics.length });
        }
        i = close + 1;
        continue;
      }
    }
    lyrics += line[i];
    i++;
  }
  return { chords, lyrics };
}

/**
 * Matches genuine musical section names (English & German) so that
 * "[Verse 1] Abwechselnd L fängt an" becomes Section "Verse 1" + Cue "Abwechselnd L fängt an",
 * while pure playing instructions like "[Softly]" or "[Nur Gitarre]" do NOT create fake sections.
 */
const KNOWN_SECTION_RE =
  /^(?:intro(?:\s+melody)?|verse|vers|strophe|pre[\s-]*chorus|pre[\s-]*chors|pre[\s-]*refrain|chorus|refrain(?:\s*\/\s*outro)?|post[\s–-]*chorus|out[\s-]*chorus|bridge|brücke|solo|guitar\s*solo|bass[\s-]*solo|instrumental|interlude|zwischenspiel|break|breakdown|build|drop|hook|outro|spoken\s*outro|ending|coda|tag|part|end\s*verse|vamp|riff|turnaround)(?:\s*(?:\d+[a-z]?|i{1,3}|iv|[a-z]))?$/i;

export function parseSectionHeaderLine(trimmed: string): { name: string; cueText?: string } | null {
  // Pattern 0: Parenthesized combined header like "(Refrain / Outro)" or "(Chorus / Outro)"
  const parenSectionMatch = trimmed.match(/^\(\s*(refrain\s*\/\s*outro|chorus\s*\/\s*outro|outro|refrain|chorus|bridge|solo)\s*\)$/i);
  if (parenSectionMatch) {
    return { name: parenSectionMatch[1].trim() };
  }

  // Pattern 1: "[Verse 1]" or "[Verse 1] Abwechselnd L fängt an" or "[Intro] - 8 x 1 Takt" or "[Verse II] wie V1"
  const bracketMatch = trimmed.match(/^\[([^\]]+)\](?:\s*(?:[-–—:]\s*)?(.+))?$/);
  if (bracketMatch) {
    const inner = bracketMatch[1].trim();
    const trailing = bracketMatch[2]?.trim();
    if (KNOWN_SECTION_RE.test(inner)) {
      return { name: inner, cueText: trailing || undefined };
    }
    // Also accept "[Verse 1: Chelsea Cutler]", "[Verse: Ryan Hennessy]", "[Verse 1 - N]", "[Chorus (x2)]"
    const innerSplit = inner.match(
      /^((?:intro|verse|vers|strophe|pre[\s-]*chorus|pre[\s-]*chors|pre[\s-]*refrain|chorus|refrain|post[\s–-]*chorus|out[\s-]*chorus|bridge|brücke|solo|guitar\s*solo|bass[\s-]*solo|instrumental|interlude|zwischenspiel|break|breakdown|build|drop|hook|outro|spoken\s*outro|ending|coda|tag|part|end\s*verse|vamp|riff|turnaround)(?:\s*(?:\d+|i{1,3}|iv))?)\s*(?:[-–—:]\s*|\((.+)\)\s*$)(.*)$/i
    );
    if (innerSplit) {
      const name = innerSplit[1].trim();
      const note = (innerSplit[2] || innerSplit[3] || '').trim();
      const combinedCue = [note, trailing].filter(Boolean).join(' · ');
      return { name, cueText: combinedCue || undefined };
    }
    return null;
  }

  // Pattern 2: Plain header without brackets like "Verse 1:", "Chorus", "Refrain 2:"
  const plainMatch = trimmed.match(
    /^(Intro|Verse\s*(?:\d+|i{1,3}|iv)?|Vers\s*\d*|Strophe\s*\d*|Pre-?Chorus|Pre-?Refrain|Chorus\s*\d*|Refrain\s*\d*|Bridge|Brücke|Solo|Interlude|Instrumental|Outro|Ending|Hook|Tag)\s*:?$/i
  );
  if (plainMatch) {
    return { name: plainMatch[1].trim() };
  }

  return null;
}

const UG_PREAMBLE_NOISE_RE =
  /^(?:[-=_*~\s]{4,}|tabbed\s+by\b|from\s+album\s*:|album\s*:|written\s+by\b|artist\s*:|song\s*:|title\s*:|part\s+of\s+the\s+song\s*:|tutorial\s+video\s*:|https?:\/\/|capo\b|standard\s+tun|tuning\s*:|time\s+\d\/\d|key\s+of\b|hello\s+people|play\s*:\s*[A-GH]|.*\b[x0-9]{6}\b.*)$/i;

function isPurePreambleNoise(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  return UG_PREAMBLE_NOISE_RE.test(t);
}

/**
 * Cleans up an entire song's sections & notes:
 * 1. Splits out inline "[Verse 1] Abwechselnd L fängt an" / "[Verse II] ..." lines glued into another section
 * 2. Normalizes "[Verse 1: Artist]" headers into clean Section Name + Band Cue
 * 3. Removes redundant "[Chords]" voicing-legend sections (StageChord has built-in SVG chord diagrams)
 * 4. Removes fake "Intro / Teil 1" preamble sections (moves real band notes cleanly into song.notes, drops UG tab clutter)
 * 5. Merges non-musical bracket instructions ("[Softly]", "[Forte]") back into their section
 */
export function cleanSongStructure(
  sections: SongSection[],
  existingNotes = ''
): { sections: SongSection[]; notes: string } {
  const normalized = normalizeSongSections(sections);
  const extraNotes: string[] = [];
  const cleaned: SongSection[] = [];

  for (let i = 0; i < normalized.length; i++) {
    const sec = normalized[i];
    const secNameTrim = sec.name.trim();

    // 1. Normalize section names like "Verse 1: Chelsea Cutler" or "Verse: Ryan Hennessy"
    const colonNoteMatch = secNameTrim.match(
      /^((?:intro|verse|vers|strophe|pre[\s-]*chorus|chorus|refrain|bridge|solo|outro)(?:\s*(?:\d+|i{1,3}|iv))?)\s*[:–—-]\s*(.+)$/i
    );
    if (colonNoteMatch) {
      sec.name = colonNoteMatch[1].trim();
      const noteText = colonNoteMatch[2].trim();
      if (noteText && !sec.cue) {
        sec.cue = { id: uid('cue'), text: noteText, color: 'amber' };
      }
    }

    // 2. Drop redundant "[Chords]" / "[CHORDS]" legend sections when real song sections exist
    if (/^chords?$/i.test(sec.name.trim()) && normalized.length > 1) {
      continue;
    }

    // 3. Handle fake "Intro / Teil 1" preamble section when real sections follow it
    // Always remove non-musical preamble sections even if they were previously calibrated by accident
    if (
      i === 0 &&
      normalized.length > 1 &&
      /^intro \/ teil 1$/i.test(sec.name.trim())
    ) {
      const hasMusicalContent = sec.lines.some(
        (ln) => ln.type === 'chords-lyrics' || ln.type === 'chords-only' || ln.type === 'tab'
      );
      if (!hasMusicalContent) {
        const usefulLines = sec.lines
          .filter((ln): ln is Extract<SongLine, { type: 'lyrics-only' }> => ln.type === 'lyrics-only')
          .map((ln) => ln.lyrics.trim())
          .filter((txt) => txt.length > 0 && !isPurePreambleNoise(txt));
        // Keep short personal band notes (e.g. "Intro + Refrain 4x. Ende: HARD CUT.") in song.notes
        if (usefulLines.length > 0 && usefulLines.length <= 5) {
          const joined = usefulLines.join(' · ');
          if (joined.length <= 280 && !existingNotes.includes(joined)) {
            extraNotes.push(joined);
          }
        }
        continue;
      }
    }

    // Upgrade any previously misclassified "lyrics-only" chord lines (e.g. "A  Dm~~  Gm~~" or "Am C G6 1x")
    // into real transposable chords-lyrics / chords-only lines!
    const upgradedLines: SongLine[] = [];
    for (let li = 0; li < sec.lines.length; li++) {
      const ln = sec.lines[li];
      if (ln.type === 'lyrics-only' && isChordLine(ln.lyrics)) {
        const chords = extractChordsFromLine(ln.lyrics);
        const nextLn = li + 1 < sec.lines.length ? sec.lines[li + 1] : null;
        if (nextLn && nextLn.type === 'lyrics-only' && !isChordLine(nextLn.lyrics)) {
          upgradedLines.push({
            id: ln.id,
            type: 'chords-lyrics',
            chords,
            lyrics: nextLn.lyrics,
            cue: ln.cue ?? nextLn.cue,
          });
          li++; // consumed lyric line
        } else {
          upgradedLines.push({
            id: ln.id,
            type: 'chords-only',
            chords,
            raw: ln.lyrics,
            cue: ln.cue,
          });
        }
        continue;
      }
      upgradedLines.push(ln);
    }

    cleaned.push({ ...sec, lines: upgradedLines });
  }

  const finalNotes =
    extraNotes.length > 0
      ? [existingNotes.trim(), ...extraNotes].filter(Boolean).join('\n')
      : existingNotes;

  return {
    sections: cleaned.length > 0 ? cleaned : normalized,
    notes: finalNotes,
  };
}

/**
 * Cleans up sections on already-imported songs:
 * - Splits out inline "[Verse 1] Abwechselnd L fängt an" lines that were previously glued inside Intro/other sections
 * - Turns trailing notes into clean Band Cues
 * - Merges tiny fake instruction sections (e.g. "[Softly]", "[Forte]") back into the adjacent musical section
 */
export function normalizeSongSections(sections: SongSection[]): SongSection[] {
  const splitSections: SongSection[] = [];

  for (const sec of sections) {
    let current: SongSection = { ...sec, lines: [] };
    splitSections.push(current);

    for (const ln of sec.lines) {
      if (ln.type === 'lyrics-only') {
        const header = parseSectionHeaderLine(ln.lyrics.trim());
        if (header) {
          // If current section has no lines yet and has a generic name, replace it; otherwise start a new section
          if (current.lines.length === 0 && !current.calibratedSeconds) {
            current.name = header.name;
            if (header.cueText && !current.cue) {
              current.cue = { id: uid('cue'), text: header.cueText, color: 'amber' };
            }
          } else {
            // Trim trailing empty lines from previous section
            while (current.lines.length > 0 && current.lines[current.lines.length - 1].type === 'empty') {
              current.lines.pop();
            }
            current = {
              id: uid('sec'),
              name: header.name,
              cue: header.cueText
                ? { id: uid('cue'), text: header.cueText, color: 'amber' }
                : undefined,
              lines: [],
            };
            splitSections.push(current);
          }
          continue;
        }
      }
      current.lines.push(ln);
    }

    while (current.lines.length > 0 && current.lines[current.lines.length - 1].type === 'empty') {
      current.lines.pop();
    }
  }

  // Merge non-musical fake instruction sections (e.g. "Softly", "Forte", "Chords") into neighbor
  const merged: SongSection[] = [];
  for (const sec of splitSections) {
    const isReal =
      KNOWN_SECTION_RE.test(sec.name.trim()) ||
      /^(intro \/ teil 1|song)$/i.test(sec.name.trim());
    const looksLikeChordLegend = /^(chords?|tuning)$/i.test(sec.name.trim());
    if (!isReal && !looksLikeChordLegend && merged.length > 0 && !sec.calibratedSeconds) {
      const prev = merged[merged.length - 1];
      if (sec.name.trim().length > 0 && sec.name.trim().length < 60) {
        prev.lines.push({
          id: uid('ln'),
          type: 'lyrics-only',
          lyrics: `(${sec.name.trim()})`,
        });
      }
      prev.lines.push(...sec.lines);
      continue;
    }
    if (sec.lines.length > 0 || merged.length === 0) {
      merged.push(sec);
    }
  }

  return merged.length > 0 ? merged : sections;
}

function isChordProInlineLine(line: string): boolean {
  // e.g. "[G]When I find [D]myself" — has [Chord] mixed with text outside brackets
  const trimmed = line.trim();
  if (/^\[[^\]]+\]$/.test(trimmed)) return false; // Section header like [Chorus]
  if (parseSectionHeaderLine(trimmed)) return false; // Section header with trailing band note like "[Verse 1] L fängt an"
  return /\[[A-GH][#b]?[^\]]*\]/.test(trimmed);
}

export interface ParsedSongResult {
  title: string;
  artist: string;
  originalKey: string;
  capo: number;
  bpm: number;
  notes: string;
  sections: SongSection[];
  chordCount: number;
}

/**
 * Smart parser for Ultimate Guitar Copy/Paste, PDF-extracted text, and ChordPro files.
 */
export function parseUltimateGuitarText(rawText: string, fallbackTitle = 'Neuer Song'): ParsedSongResult {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');

  let title = '';
  let artist = '';
  let originalKey = '';
  let capo = 0;
  let bpm = 100;
  const noteParts: string[] = [];

  const bodyLines: string[] = [];
  let seenFirstSectionOrChord = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();

    // ChordPro directives: {title: ...}, {artist: ...}, {key: ...}, {capo: ...}, {tempo: ...}
    const directiveMatch = trimmed.match(/^\{(\w+)\s*:\s*(.+?)\}$/);
    if (directiveMatch) {
      const key = directiveMatch[1].toLowerCase();
      const val = directiveMatch[2].trim();
      if (key === 'title' || key === 't') title = val;
      else if (key === 'artist' || key === 'subtitle' || key === 'st') artist = val;
      else if (key === 'key') originalKey = val;
      else if (key === 'capo') capo = parseInt(val, 10) || 0;
      else if (key === 'tempo' || key === 'bpm') bpm = parseInt(val, 10) || 100;
      else if (key === 'comment' || key === 'c') {
        bodyLines.push(`[${val}]`);
      }
      continue;
    }

    // UG metadata lines before body starts
    if (!seenFirstSectionOrChord) {
      if (UG_NOISE_LINES.has(lower)) continue;

      const keyMatch = trimmed.match(/^Key\s*:\s*([A-GH][#b]?m?)/i);
      if (keyMatch) {
        originalKey = keyMatch[1];
        continue;
      }

      const capoMatch = trimmed.match(/^Capo\s*:\s*(\d+)/i);
      if (capoMatch) {
        capo = Math.min(11, Math.max(0, parseInt(capoMatch[1], 10) || 0));
        continue;
      }

      const bpmMatch = trimmed.match(/^(?:BPM|Tempo)\s*:\s*(\d+)/i);
      if (bpmMatch) {
        bpm = Math.min(240, Math.max(40, parseInt(bpmMatch[1], 10) || 100));
        continue;
      }

      const tuningMatch = trimmed.match(/^Tuning\s*:\s*(.+)$/i);
      if (tuningMatch) {
        if (!/e\s*a\s*d\s*g\s*b\s*e/i.test(tuningMatch[1])) {
          noteParts.push(`Tuning: ${tuningMatch[1].trim()}`);
        }
        continue;
      }

      const titleMetaMatch = trimmed.match(/^Title\s*:\s*(.+)$/i);
      if (titleMetaMatch) {
        title = titleMetaMatch[1].trim();
        continue;
      }

      const artistMetaMatch = trimmed.match(/^(?:Artist|By)\s*:\s*(.+)$/i);
      if (artistMetaMatch) {
        artist = artistMetaMatch[1].trim();
        continue;
      }

      // UG Header format: "Song Name Chords by Artist Name" or "Song Name - Artist"
      if (!title && trimmed && !/^\[.+\]$/.test(trimmed) && !isChordLine(trimmed) && !isTabLine(trimmed)) {
        const ugHeader = trimmed.match(/^(.+?)\s+(?:Chords|Tab|Tabs)\s+by\s+(.+)$/i);
        if (ugHeader) {
          title = ugHeader[1].trim();
          artist = ugHeader[2].trim();
          continue;
        }
        const dashHeader = trimmed.match(/^(.+?)\s+[–—-]\s+(.+)$/);
        if (dashHeader && i < 3) {
          title = dashHeader[1].trim();
          artist = dashHeader[2].trim();
          continue;
        }
        if (i === 0 && trimmed.length < 70 && !/[.,!?]$/.test(trimmed)) {
          title = trimmed;
          continue;
        }
      }
    }

    if (/^\[.+\]$/.test(trimmed) || isChordLine(trimmed) || isChordProInlineLine(trimmed)) {
      seenFirstSectionOrChord = true;
    }

    bodyLines.push(line);
  }

  // Build sections & lines
  const sections: SongSection[] = [];
  let currentSection: SongSection | null = null;
  let chordCount = 0;
  let firstDetectedChord = '';

  const ensureSection = (name = 'Song') => {
    if (!currentSection) {
      currentSection = {
        id: uid('sec'),
        name,
        lines: [],
      };
      sections.push(currentSection);
    }
    return currentSection;
  };

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      if (currentSection && currentSection.lines.length > 0) {
        const last = currentSection.lines[currentSection.lines.length - 1];
        if (last.type !== 'empty') {
          currentSection.lines.push({ id: uid('ln'), type: 'empty' });
        }
      }
      continue;
    }

    // Section header like [Verse 1], [Verse 1] Abwechselnd L fängt an, [Chorus], [Bridge], [Intro], [Solo], [Outro]
    // Non-musical bracket instructions like [Softly] or [Nur Gitarre] stay inside the current section instead of splitting it.
    const parsedHeader = parseSectionHeaderLine(trimmed);
    if (parsedHeader) {
      const nextSec: SongSection = {
        id: uid('sec'),
        name: parsedHeader.name,
        cue: parsedHeader.cueText
          ? { id: uid('cue'), text: parsedHeader.cueText, color: 'amber' }
          : undefined,
        lines: [],
      };
      currentSection = nextSec;
      sections.push(nextSec);
      continue;
    }

    const sec = ensureSection('Intro / Teil 1');

    // Bracketed playing instruction like [Softly] or [Nur Gitarre] stays inside the current section as a note
    const instructionOnly = trimmed.match(/^\[([^\]]+)\]$/);
    if (instructionOnly && !isChordLine(instructionOnly[1])) {
      sec.lines.push({
        id: uid('ln'),
        type: 'lyrics-only',
        lyrics: `(${instructionOnly[1].trim()})`,
      });
      continue;
    }

    // Tab line
    if (isTabLine(line)) {
      sec.lines.push({ id: uid('tab'), type: 'tab', text: line.trimEnd() });
      continue;
    }

    // Inline ChordPro line
    if (isChordProInlineLine(line)) {
      const { chords, lyrics } = parseChordProLine(line);
      chordCount += chords.length;
      if (!firstDetectedChord && chords.length > 0) firstDetectedChord = chords[0].chord;
      sec.lines.push({
        id: uid('ln'),
        type: 'chords-lyrics',
        chords,
        lyrics,
      });
      continue;
    }

    // Chord line above lyric line
    if (isChordLine(line)) {
      const chords = extractChordsFromLine(line);
      chordCount += chords.length;
      if (!firstDetectedChord && chords.length > 0) {
        const real = chords.find((c) => /^[A-GH]/.test(c.chord.replace(/^[([*]+/, '')));
        if (real) firstDetectedChord = real.chord.replace(/^[([*]+/, '').replace(/[)\]*.,:;!]+$/, '');
      }

      // Check if next line is a lyric line (not empty, not section header, not chord line, not tab)
      const nextLine = i + 1 < bodyLines.length ? bodyLines[i + 1] : '';
      const nextTrimmed = nextLine.trim();
      const nextIsLyric =
        nextTrimmed.length > 0 &&
        !/^\[.+\]$/.test(nextTrimmed) &&
        !parseSectionHeaderLine(nextTrimmed) &&
        !isChordLine(nextLine) &&
        !isTabLine(nextLine) &&
        !isChordProInlineLine(nextLine);

      if (nextIsLyric) {
        sec.lines.push({
          id: uid('ln'),
          type: 'chords-lyrics',
          chords,
          lyrics: nextLine.trimEnd(),
        });
        i++; // consume next line
      } else {
        sec.lines.push({
          id: uid('ln'),
          type: 'chords-only',
          chords,
          raw: line.trimEnd(),
        });
      }
      continue;
    }

    // Plain lyric line
    sec.lines.push({
      id: uid('ln'),
      type: 'lyrics-only',
      lyrics: line.trimEnd(),
    });
  }

  // Trim trailing empty lines in each section
  for (const sec of sections) {
    while (sec.lines.length > 0 && sec.lines[sec.lines.length - 1].type === 'empty') {
      sec.lines.pop();
    }
  }

  // Auto-expand empty repeated section references (e.g. standalone "Refrain" or "[Chorus]" with no lines)
  const cloneLinesWithNewIds = (lines: SongLine[]): SongLine[] =>
    lines.map((ln) => ({ ...ln, id: uid('ln') }));

  const baseSectionName = (name: string) =>
    name.toLowerCase().replace(/\s*\d+$/, '').trim();

  const firstFilledByBase = new Map<string, SongSection>();
  for (const sec of sections) {
    const base = baseSectionName(sec.name);
    if (sec.lines.length > 0) {
      if (!firstFilledByBase.has(base)) {
        firstFilledByBase.set(base, sec);
      }
    } else if (
      /^(chorus|refrain|pre-chorus|hook|bridge|intro|outro)$/.test(base) &&
      firstFilledByBase.has(base)
    ) {
      sec.lines = cloneLinesWithNewIds(firstFilledByBase.get(base)!.lines);
    }
  }

  const nonEmptySections = sections.filter((s) => s.lines.length > 0 || sections.length === 1);
  const cleaned = cleanSongStructure(nonEmptySections, noteParts.join(' • '));

  if (!originalKey && firstDetectedChord) {
    // Extract simple key from first chord (e.g. G, Em, Am)
    const km = firstDetectedChord.match(/^([A-GH][#b]?m?)/);
    if (km) originalKey = km[1];
  }

  return {
    title: title || fallbackTitle,
    artist: artist || 'Unbekannt',
    originalKey: originalKey || 'G',
    capo,
    bpm,
    notes: cleaned.notes,
    sections: cleaned.sections,
    chordCount,
  };
}

/**
 * Re-serializes a Song's sections back into editable Ultimate-Guitar-style text.
 */
export function serializeSectionsToText(sections: SongSection[]): string {
  const out: string[] = [];

  for (const sec of sections) {
    out.push(`[${sec.name}]`);
    for (const line of sec.lines) {
      if (line.type === 'empty') {
        out.push('');
      } else if (line.type === 'tab') {
        out.push(line.text);
      } else if (line.type === 'lyrics-only') {
        out.push(line.lyrics);
      } else if (line.type === 'chords-only') {
        out.push(buildAlignedChordString(line.chords));
      } else if (line.type === 'chords-lyrics') {
        out.push(buildAlignedChordString(line.chords));
        out.push(line.lyrics);
      }
    }
    out.push('');
  }

  return out.join('\n').trim();
}

export function buildAlignedChordString(chords: ChordPosition[]): string {
  let str = '';
  for (const c of chords) {
    const targetPos = Math.max(c.index, str.length === 0 ? 0 : str.length + 1);
    if (targetPos > str.length) {
      str += ' '.repeat(targetPos - str.length);
    }
    str += c.chord;
  }
  return str;
}

export function createSongFromParsed(
  parsed: ParsedSongResult,
  rawSource: string,
  overrides?: Partial<Song>
): Song {
  const now = Date.now();
  // Estimate duration roughly from line count (~3.5s per line, clamped 90..360s)
  const totalLines = parsed.sections.reduce(
    (acc, sec) => acc + sec.lines.filter((l) => l.type !== 'empty').length,
    0
  );
  const estimatedDuration = Math.min(360, Math.max(90, Math.round(totalLines * 3.8)));

  const capoVal = overrides?.capo ?? parsed.capo;
  const origCapo = overrides?.originalCapo ?? capoVal;

  return {
    id: uid('song'),
    title: parsed.title,
    artist: parsed.artist,
    originalKey: parsed.originalKey,
    transpose: 0,
    capo: capoVal,
    originalCapo: origCapo,
    useFlats: parsed.originalKey.includes('b'),
    bpm: parsed.bpm,
    durationSeconds: estimatedDuration,
    scrollSpeedMultiplier: 1.0,
    startDelaySeconds: 0,
    notes: parsed.notes,
    sections: parsed.sections,
    rawSource,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}
