import type { Song } from '../types/song.ts';
import { getPlayedChord } from './chords.ts';

export interface ChordVoicing {
  /** 6 strings from low E (index 0) to high e (index 5): -1 = muted (x), 0 = open (o), >0 = fret */
  frets: [number, number, number, number, number, number];
  /** Optional barre info */
  barre?: { fret: number; fromString: number; toString: number };
}

const NOTE_INDEX: Record<string, number> = {
  C: 0, 'B#': 0,
  'C#': 1, Db: 1,
  D: 2,
  'D#': 3, Eb: 3,
  E: 4, Fb: 4,
  F: 5, 'E#': 5,
  'F#': 6, Gb: 6,
  G: 7,
  'G#': 8, Ab: 8,
  A: 9,
  'A#': 10, Bb: 10,
  B: 11, Cb: 11, H: 11,
};

// Curated acoustic guitar voicings (canonical sharp/flat aliases resolved automatically)
const OPEN_VOICINGS: Record<string, ChordVoicing> = {
  // C family
  C: { frets: [-1, 3, 2, 0, 1, 0] },
  Cm: { frets: [-1, 3, 5, 5, 4, 3], barre: { fret: 3, fromString: 1, toString: 5 } },
  C7: { frets: [-1, 3, 2, 3, 1, 0] },
  Cmaj7: { frets: [-1, 3, 2, 0, 0, 0] },
  Cm7: { frets: [-1, 3, 5, 3, 4, 3], barre: { fret: 3, fromString: 1, toString: 5 } },
  Cadd9: { frets: [-1, 3, 2, 0, 3, 3] },
  Csus2: { frets: [-1, 3, 0, 0, 1, 3] },
  Csus4: { frets: [-1, 3, 3, 0, 1, 1] },
  'C/G': { frets: [3, 3, 2, 0, 1, 0] },
  'C/B': { frets: [-1, 2, 0, 0, 1, 0] },

  // D family
  D: { frets: [-1, -1, 0, 2, 3, 2] },
  Dm: { frets: [-1, -1, 0, 2, 3, 1] },
  D7: { frets: [-1, -1, 0, 2, 1, 2] },
  Dmaj7: { frets: [-1, -1, 0, 2, 2, 2] },
  Dm7: { frets: [-1, -1, 0, 2, 1, 1] },
  Dsus2: { frets: [-1, -1, 0, 2, 3, 0] },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3] },
  Dadd9: { frets: [-1, -1, 0, 2, 3, 0] },
  'D/F#': { frets: [2, 0, 0, 2, 3, 2] },
  'D/A': { frets: [-1, 0, 0, 2, 3, 2] },
  'Dm/F': { frets: [1, -1, 0, 2, 3, 1] },

  // E family
  E: { frets: [0, 2, 2, 1, 0, 0] },
  Em: { frets: [0, 2, 2, 0, 0, 0] },
  E7: { frets: [0, 2, 0, 1, 0, 0] },
  Emaj7: { frets: [0, 2, 1, 1, 0, 0] },
  Em7: { frets: [0, 2, 2, 0, 3, 0] },
  Esus4: { frets: [0, 2, 2, 2, 0, 0] },
  Eadd9: { frets: [0, 2, 4, 1, 0, 0] },
  'E/G#': { frets: [4, 2, 2, 1, 0, 0] },
  'Em/G': { frets: [3, 2, 2, 0, 0, 0] },

  // F family
  F: { frets: [1, 3, 3, 2, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  Fm: { frets: [1, 3, 3, 1, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  F7: { frets: [1, 3, 1, 2, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0] },
  Fm7: { frets: [1, 3, 1, 1, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  Fadd9: { frets: [-1, -1, 3, 2, 1, 3] },
  'F/C': { frets: [-1, 3, 3, 2, 1, 1] },
  'F#m': { frets: [2, 4, 4, 2, 2, 2], barre: { fret: 2, fromString: 0, toString: 5 } },
  'F#m7': { frets: [2, 4, 2, 2, 2, 2], barre: { fret: 2, fromString: 0, toString: 5 } },
  'F#': { frets: [2, 4, 4, 3, 2, 2], barre: { fret: 2, fromString: 0, toString: 5 } },
  'F#7': { frets: [2, 4, 2, 3, 2, 2], barre: { fret: 2, fromString: 0, toString: 5 } },

  // G family
  G: { frets: [3, 2, 0, 0, 0, 3] },
  Gm: { frets: [3, 5, 5, 3, 3, 3], barre: { fret: 3, fromString: 0, toString: 5 } },
  G7: { frets: [3, 2, 0, 0, 0, 1] },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2] },
  Gm7: { frets: [3, 5, 3, 3, 3, 3], barre: { fret: 3, fromString: 0, toString: 5 } },
  Gsus4: { frets: [3, 3, 0, 0, 1, 3] },
  Gadd9: { frets: [3, 0, 0, 2, 0, 3] },
  G6: { frets: [3, 2, 0, 0, 0, 0] },
  'G/B': { frets: [-1, 2, 0, 0, 3, 3] },
  'G/F#': { frets: [2, 0, 0, 0, 3, 3] },

  // A family
  A: { frets: [-1, 0, 2, 2, 2, 0] },
  Am: { frets: [-1, 0, 2, 2, 1, 0] },
  A7: { frets: [-1, 0, 2, 0, 2, 0] },
  Amaj7: { frets: [-1, 0, 2, 1, 2, 0] },
  Am7: { frets: [-1, 0, 2, 0, 1, 0] },
  Asus2: { frets: [-1, 0, 2, 2, 0, 0] },
  Asus4: { frets: [-1, 0, 2, 2, 3, 0] },
  A7sus4: { frets: [-1, 0, 2, 0, 3, 0] },
  Aadd9: { frets: [-1, 0, 2, 4, 2, 0] },
  'A/C#': { frets: [-1, 4, 2, 2, 2, 0] },
  'Am/G': { frets: [3, 0, 2, 2, 1, 0] },
  'Am/E': { frets: [0, 0, 2, 2, 1, 0] },

  // B / Bb family
  B: { frets: [-1, 2, 4, 4, 4, 2], barre: { fret: 2, fromString: 1, toString: 5 } },
  Bm: { frets: [-1, 2, 4, 4, 3, 2], barre: { fret: 2, fromString: 1, toString: 5 } },
  B7: { frets: [-1, 2, 1, 2, 0, 2] },
  Bm7: { frets: [-1, 2, 4, 2, 3, 2], barre: { fret: 2, fromString: 1, toString: 5 } },
  Bmaj7: { frets: [-1, 2, 4, 3, 4, 2], barre: { fret: 2, fromString: 1, toString: 5 } },
  Bsus4: { frets: [-1, 2, 4, 4, 5, 2], barre: { fret: 2, fromString: 1, toString: 5 } },
  'Bm/A': { frets: [-1, 0, 4, 4, 3, 2] },
  Bb: { frets: [-1, 1, 3, 3, 3, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  Bbm: { frets: [-1, 1, 3, 3, 2, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  Bb7: { frets: [-1, 1, 3, 1, 3, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  Bbmaj7: { frets: [-1, 1, 3, 2, 3, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  Bbm7: { frets: [-1, 1, 3, 1, 2, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
};

// Moveable E-shape & A-shape barre templates (relative to fret 0)
const E_SHAPES: Record<string, [number, number, number, number, number, number]> = {
  '': [0, 2, 2, 1, 0, 0],
  m: [0, 2, 2, 0, 0, 0],
  '7': [0, 2, 0, 1, 0, 0],
  m7: [0, 2, 0, 0, 0, 0],
  maj7: [0, 2, 1, 1, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0],
  '7sus4': [0, 2, 0, 2, 0, 0],
  add9: [0, 2, 4, 1, 0, 0],
  '5': [0, 2, 2, -1, -1, -1],
};

const A_SHAPES: Record<string, [number, number, number, number, number, number]> = {
  '': [-1, 0, 2, 2, 2, 0],
  m: [-1, 0, 2, 2, 1, 0],
  '7': [-1, 0, 2, 0, 2, 0],
  m7: [-1, 0, 2, 0, 1, 0],
  maj7: [-1, 0, 2, 1, 2, 0],
  sus2: [-1, 0, 2, 2, 0, 0],
  sus4: [-1, 0, 2, 2, 3, 0],
  '7sus4': [-1, 0, 2, 0, 3, 0],
  '5': [-1, 0, 2, 2, -1, -1],
};

const ENHARMONIC_EQUIV: Record<string, string> = {
  Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', H: 'B',
};

function normalizeQuality(q: string): string {
  const clean = q.trim();
  if (!clean) return '';
  if (clean === 'M' || clean === 'maj') return '';
  if (clean === 'min' || clean === '-') return 'm';
  if (clean === 'min7' || clean === 'm9' || clean === 'm11') return 'm7';
  if (clean === 'M7' || clean === 'maj9') return 'maj7';
  if (clean === '9' || clean === '13') return '7';
  if (clean === '2') return 'sus2';
  if (clean === '4') return 'sus4';
  return clean;
}

/**
 * Resolves an acoustic guitar fingering for any chord symbol (open, slash, or barre).
 */
export function getChordVoicing(chordSymbol: string): ChordVoicing | null {
  const cleaned = chordSymbol.trim().replace(/^[([*]+/, '').replace(/[)\]*.,:;!]+$/, '');
  if (!cleaned) return null;

  // 1. Direct lookup
  if (OPEN_VOICINGS[cleaned]) return OPEN_VOICINGS[cleaned];

  // 2. Parse root + quality + optional bass note
  const match = cleaned.match(/^([A-GH])([#b]?)(.*?)(\/([A-GH])([#b]?))?$/);
  if (!match) return null;

  const [, rootLetter, rootAcc, rawQuality, , bassLetter, bassAcc] = match;
  const rawRoot = `${rootLetter}${rootAcc || ''}`;
  const quality = normalizeQuality(rawQuality || '');

  // Try enharmonic alias in OPEN_VOICINGS (e.g. Gb -> F#, Ab -> G#, Bb -> A#)
  const altRoot = ENHARMONIC_EQUIV[rawRoot] ?? rawRoot;
  if (bassLetter) {
    const slashKey = `${altRoot}${quality}/${bassLetter}${bassAcc || ''}`;
    if (OPEN_VOICINGS[slashKey]) return OPEN_VOICINGS[slashKey];
  }
  const simpleKey = `${altRoot}${quality}`;
  if (OPEN_VOICINGS[simpleKey]) return OPEN_VOICINGS[simpleKey];

  // Also try falling back to base chord without slash bass
  if (OPEN_VOICINGS[`${rawRoot}${quality}`]) return OPEN_VOICINGS[`${rawRoot}${quality}`];

  // 3. Dynamic moveable barre chord (choose lower fret between E-shape and A-shape)
  const rootIdx = NOTE_INDEX[rawRoot];
  if (rootIdx === undefined) return null;

  const eFret = (rootIdx - NOTE_INDEX.E + 12) % 12; // Low E = 4
  const aFret = (rootIdx - NOTE_INDEX.A + 12) % 12; // Open A = 9

  const eShape = E_SHAPES[quality] ?? E_SHAPES[quality.startsWith('m') ? 'm' : ''];
  const aShape = A_SHAPES[quality] ?? A_SHAPES[quality.startsWith('m') ? 'm' : ''];

  // Prefer A-shape if its barre fret is lower (and >= 1), otherwise E-shape
  const useA = aFret >= 1 && aFret <= 7 && (eFret === 0 || aFret < eFret);
  const fretShift = useA ? aFret : eFret;
  const template = useA ? aShape : eShape;

  const frets = template.map((f) => (f < 0 ? -1 : f + fretShift)) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  return {
    frets,
    barre:
      fretShift > 0 && quality !== '5'
        ? { fret: fretShift, fromString: useA ? 1 : 0, toString: 5 }
        : undefined,
  };
}

/**
 * Extracts all unique played chords of a song in the exact order they first appear.
 */
export function extractOrderedUniqueChords(song: Song): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const origCapo = song.originalCapo ?? 0;

  for (const section of song.sections) {
    for (const line of section.lines) {
      if (line.type !== 'chords-lyrics' && line.type !== 'chords-only') continue;
      for (const pos of line.chords) {
        const displayed = getPlayedChord(
          pos.chord,
          song.transpose,
          song.capo,
          song.useFlats,
          origCapo
        );
        const clean = displayed.trim().replace(/^[([*]+/, '').replace(/[)\]*.,:;!]+$/, '');
        if (!clean || !/^[A-GH]/.test(clean)) continue;
        if (clean === 'N.C.' || clean === 'NC') continue;
        if (!seen.has(clean)) {
          seen.add(clean);
          ordered.push(clean);
        }
      }
    }
  }

  return ordered;
}
