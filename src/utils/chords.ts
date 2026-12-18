const NOTES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const NOTES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const NOTE_TO_INDEX: Record<string, number> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
  H: 11, // German notation fallback
};

// Matches standard guitar chords including slash chords, extensions, optional parentheses
// Examples: G, Am7, F#m7b5, Cadd9, Dsus4, G/B, Bbmaj7, N.C., (Em)
const CHORD_CORE_REGEX =
  /^([A-GH])([#b]?)(maj|min|m|M|dim|aug|sus|add|°|\+|-)?(\d{0,2})((?:sus|add|maj|min|dim|aug|[#b+-])?\d{0,2})*(\/([A-GH])([#b]?))?$/;

const NON_CHORD_MARKERS = new Set([
  'N.C.',
  'NC',
  '|',
  '/',
  '//',
  '-',
  '–',
  '—',
  'x1',
  'x2',
  'x3',
  'x4',
  '1x',
  '2x',
  '3x',
  '4x',
  '(1x)',
  '(2x)',
  '(3x)',
  '(4x)',
  '(x1)',
  '(x2)',
  '(x3)',
  '(x4)',
  '*',
  '•',
]);

export function isChordToken(rawToken: string): boolean {
  const token = rawToken.trim();
  if (!token) return false;
  if (NON_CHORD_MARKERS.has(token)) return true;

  // Strip surrounding parentheses/brackets/stars/tildes often found in UG sheets like (G), G*, Dm~~
  const cleaned = token.replace(/^[([*]+/, '').replace(/[)\]*~.,:;!]+$/, '');
  if (!cleaned) return false;
  if (NON_CHORD_MARKERS.has(cleaned)) return true;

  // Prevent common lowercase words from matching
  if (!/^[A-GH]/.test(cleaned)) return false;

  // Reject single-letter German/English words only if needed? Wait: 'A' is both chord and word.
  // Line-level heuristic handles 'A' in context!
  return CHORD_CORE_REGEX.test(cleaned);
}

/**
 * Determines whether a line from Ultimate Guitar is a chord line rather than a lyric line.
 */
export function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  // Tab lines are not chord lines
  if (/^[eBGDAE]\|[-0-9hHpPb/\\~x*()|\s]+/.test(trimmed)) return false;

  // Section headers like [Chorus] are not chord lines
  if (/^\[.+\]$/.test(trimmed)) return false;

  const tokens = trimmed.split(/\s+/);
  if (tokens.length === 0) return false;

  let chordCount = 0;
  let realMusicalChordCount = 0;
  let nonChordCount = 0;

  for (const token of tokens) {
    if (NON_CHORD_MARKERS.has(token)) {
      chordCount++;
      continue;
    }
    if (isChordToken(token)) {
      chordCount++;
      // Count chords that aren't just the ambiguous single letter "A" or "I"
      const cleaned = token.replace(/^[([*]+/, '').replace(/[)\]*.,:;!]+$/, '');
      if (cleaned !== 'A' && cleaned !== 'I') {
        realMusicalChordCount++;
      } else if (cleaned === 'A') {
        // Still a chord if surrounded by other chords
        realMusicalChordCount += 0.5;
      }
    } else {
      nonChordCount++;
    }
  }

  // If there's only 1 token and it's "A" without extra spacing, could be ambiguous,
  // but in UG a standalone "A" on a line is almost always a chord.
  if (tokens.length === 1 && trimmed === 'A') return true;

  // All tokens must be chords/markers, or >= 85% chords with at least one real chord
  if (nonChordCount === 0 && realMusicalChordCount >= 0.5) {
    return true;
  }

  const ratio = chordCount / tokens.length;
  return ratio >= 0.85 && realMusicalChordCount >= 1;
}

export function transposeNote(note: string, semitones: number, useFlats: boolean): string {
  const idx = NOTE_TO_INDEX[note];
  if (idx === undefined) return note;
  const shifted = ((idx + semitones) % 12 + 12) % 12;
  return useFlats ? NOTES_FLAT[shifted] : NOTES_SHARP[shifted];
}

export function transposeChord(chord: string, semitones: number, useFlats: boolean): string {
  if (semitones === 0) return chord;

  const trimmed = chord.trim();
  if (!trimmed || NON_CHORD_MARKERS.has(trimmed)) return chord;

  // Preserve leading/trailing punctuation like (G), G*, or Dm~~
  const leadMatch = trimmed.match(/^([([*]*)/);
  const trailMatch = trimmed.match(/([)\]*~.,:;!]*)$/);
  const lead = leadMatch ? leadMatch[1] : '';
  const trail = trailMatch ? trailMatch[1] : '';
  const core = trimmed.slice(lead.length, trimmed.length - trail.length);

  if (!core || NON_CHORD_MARKERS.has(core)) return chord;

  const match = core.match(
    /^([A-GH])([#b]?)(.*?)(\/([A-GH])([#b]?))?$/
  );
  if (!match) return chord;

  const [, rootLetter, rootAcc, quality, , bassLetter, bassAcc] = match;
  const newRoot = transposeNote(`${rootLetter}${rootAcc || ''}`, semitones, useFlats);
  let result = `${newRoot}${quality || ''}`;

  if (bassLetter) {
    const newBass = transposeNote(`${bassLetter}${bassAcc || ''}`, semitones, useFlats);
    result += `/${newBass}`;
  }

  return `${lead}${result}${trail}`;
}

/**
 * For an acoustic guitarist:
 * - Written chords in Ultimate Guitar sheets are already written for `originalCapo`.
 * - Band sounding key = originalKey + transpose
 * - Played guitar chord shapes = originalChord + transpose - (capo - originalCapo)
 */
export function getPlayedChord(
  originalChord: string,
  transpose: number,
  capo: number,
  useFlats: boolean,
  originalCapo = 0
): string {
  return transposeChord(originalChord, transpose - (capo - originalCapo), useFlats);
}

export function getBandKey(originalKey: string, transpose: number, useFlats: boolean): string {
  if (!originalKey) return '—';
  return transposeChord(originalKey, transpose, useFlats);
}

export function getGuitarShapeKey(
  originalKey: string,
  transpose: number,
  capo: number,
  useFlats: boolean
): string {
  if (!originalKey) return '—';
  return transposeChord(originalKey, transpose - capo, useFlats);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
