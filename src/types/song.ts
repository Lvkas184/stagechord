export type CueColor = 'amber' | 'red' | 'cyan' | 'purple' | 'emerald';

export interface Cue {
  id: string;
  text: string;
  color: CueColor;
}

export interface ChordPosition {
  chord: string;
  index: number;
}

export type SongLine =
  | {
      id: string;
      type: 'chords-lyrics';
      chords: ChordPosition[];
      lyrics: string;
      cue?: Cue;
    }
  | {
      id: string;
      type: 'chords-only';
      chords: ChordPosition[];
      raw: string;
      cue?: Cue;
    }
  | {
      id: string;
      type: 'lyrics-only';
      lyrics: string;
      cue?: Cue;
    }
  | {
      id: string;
      type: 'tab';
      text: string;
    }
  | {
      id: string;
      type: 'empty';
    };

export interface SongSection {
  id: string;
  name: string;
  lines: SongLine[];
  cue?: Cue;
  /** Optional relative scroll speed for this section (e.g. 0.8 = slower, 1.25 = faster) */
  speedMultiplier?: number;
  /** Real rehearsal-calibrated duration in seconds for this section */
  calibratedSeconds?: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  originalKey: string;
  /** Semitones to shift sounding key (-12 to +12) */
  transpose: number;
  /** Acoustic guitar capo fret currently active (0 to 11) */
  capo: number;
  /** Capo fret that the written chords in `sections` are already authored for (Ultimate Guitar convention) */
  originalCapo?: number;
  useFlats: boolean;
  bpm: number;
  /** Target song duration in seconds (used to derive natural auto-scroll base speed) */
  durationSeconds: number;
  /** User fine-tuning multiplier for auto-scroll (0.4 to 2.5) */
  scrollSpeedMultiplier: number;
  /** Count-in delay before auto-scroll begins (seconds) */
  startDelaySeconds: number;
  /** General performance notes (strumming, count-in, dynamics) */
  notes: string;
  sections: SongSection[];
  rawSource?: string;
  createdAt: number;
  updatedAt: number;
}

export type CollectionKind = 'setlist' | 'playlist';

export interface Setlist {
  id: string;
  name: string;
  description: string;
  kind?: CollectionKind;
  archived?: boolean;
  songIds: string[];
  updatedAt: number;
}

export type StageTheme = 'dark' | 'light';

export interface DisplaySettings {
  fontSize: number; // px, e.g. 16..28
  columns: 1 | 2;
  theme: StageTheme;
  showReadingGuide: boolean;
  showChords: boolean;
  showChordDiagrams: boolean;
  compactMode: boolean;
  /** Optional count-in countdown before Auto-Scroll starts (0 = off) */
  autoScrollCountdownSeconds: number;
}
