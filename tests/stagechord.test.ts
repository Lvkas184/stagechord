import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isChordLine,
  transposeChord,
  getPlayedChord,
  getBandKey,
  getGuitarShapeKey,
} from '../src/utils/chords.ts';
import {
  parseUltimateGuitarText,
  serializeSectionsToText,
} from '../src/utils/ugParser.ts';
import { computeScrollPxPerSecond } from '../src/utils/autoscroll.ts';
import { extractOrderedUniqueChords, getChordVoicing } from '../src/utils/chordDiagrams.ts';
import { mergeStageData } from '../src/utils/cloudSync.ts';

test('isChordLine accurately distinguishes chord lines from lyrics and tabs', () => {
  assert.equal(isChordLine('G   Em7   Cadd9   D/F#'), true);
  assert.equal(isChordLine('  Am    C        D          F  '), true);
  assert.equal(isChordLine('| G | Dsus4 | Em7 | C | (2x)'), true);
  assert.equal(isChordLine('N.C.   G   D'), true);

  assert.equal(isChordLine('There is a house in New Orleans'), false);
  assert.equal(isChordLine('Almost heaven, West Virginia'), false);
  assert.equal(isChordLine('[Chorus]'), false);
  assert.equal(isChordLine('e|---3---2---0---|'), false);
});

test('transposeChord handles extensions, slash chords, sharps, and flats', () => {
  assert.equal(transposeChord('G', 2, false), 'A');
  assert.equal(transposeChord('G/B', 2, false), 'A/C#');
  assert.equal(transposeChord('Am7', 1, true), 'Bbm7');
  assert.equal(transposeChord('F#m7b5', -2, false), 'Em7b5');
  assert.equal(transposeChord('(Dsus4)', 3, true), '(Fsus4)');
  assert.equal(transposeChord('N.C.', 5, false), 'N.C.');
});

test('capo math respects Ultimate Guitar originalCapo so written chords stay accurate', () => {
  // UG song "Who Am I": Band key B, written chords G C Em D for Capo 4 (originalCapo = 4)
  assert.equal(getBandKey('B', 0, false), 'B');
  assert.equal(getGuitarShapeKey('B', 0, 4, false), 'G');
  // At Capo 4 (same as originalCapo 4): written G stays G!
  assert.equal(getPlayedChord('G', 0, 4, false, 4), 'G');
  // Remove Capo (capo = 0) while Band stays in B: G shifts +4 => B!
  assert.equal(getPlayedChord('G', 0, 0, false, 4), 'B');
  // Move Capo from 4 to 2 while Band stays in B: G shifts +2 => A!
  assert.equal(getPlayedChord('G', 0, 2, false, 4), 'A');
  // Song authored without Capo (originalCapo = 0), put Capo 2 on: A shifts -2 => G!
  assert.equal(getPlayedChord('A', 0, 2, false, 0), 'G');
});

test('parseUltimateGuitarText parses UG metadata, noise, sections, and chord-lyric pairs', () => {
  const sample = `Wonderwall Chords by Oasis
Chords
Strumming
Key: F#m
Capo: 2nd fret
BPM: 87

[Verse 1]
Em7        G
Today is gonna be the day
             Dsus4                A7sus4
That they're gonna throw it back to you

[Chorus]
C        D          Em7
I said maybe`;

  const parsed = parseUltimateGuitarText(sample);
  assert.equal(parsed.title, 'Wonderwall');
  assert.equal(parsed.artist, 'Oasis');
  assert.equal(parsed.originalKey, 'F#m');
  assert.equal(parsed.capo, 2);
  assert.equal(parsed.bpm, 87);
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.sections[0].name, 'Verse 1');
  assert.equal(parsed.sections[0].lines[0].type, 'chords-lyrics');
  assert.equal(parsed.chordCount, 7);

  // Round-trip serialization preserves structure
  const serialized = serializeSectionsToText(parsed.sections);
  assert.ok(serialized.includes('[Verse 1]'));
  assert.ok(serialized.includes('Em7'));
  assert.ok(serialized.includes('Today is gonna be the day'));
});

test('parseUltimateGuitarText supports ChordPro inline directives and chords', () => {
  const chordPro = `{title: Country Roads}
{artist: John Denver}
{key: G}
{capo: 2}
{comment: Chorus}
[G]Country roads, [D]take me home
[Em]To the place [C]I belong`;

  const parsed = parseUltimateGuitarText(chordPro);
  assert.equal(parsed.title, 'Country Roads');
  assert.equal(parsed.artist, 'John Denver');
  assert.equal(parsed.originalKey, 'G');
  assert.equal(parsed.capo, 2);
  assert.equal(parsed.sections[0].name, 'Chorus');
  const firstLine = parsed.sections[0].lines[0];
  assert.equal(firstLine.type, 'chords-lyrics');
  if (firstLine.type === 'chords-lyrics') {
    assert.equal(firstLine.lyrics, 'Country roads, take me home');
    assert.equal(firstLine.chords[0].chord, 'G');
    assert.equal(firstLine.chords[0].index, 0);
    assert.equal(firstLine.chords[1].chord, 'D');
    assert.equal(firstLine.chords[1].index, 15);
  }
});

test('computeScrollPxPerSecond uses calibrated section duration when available', () => {
  const calibratedSec = {
    id: 'sec_1',
    name: 'Chorus',
    lines: [],
    calibratedSeconds: 20,
  };
  // (364px + 36px gap) / 20s = 20 px/s; scaled by 1.1x live speed => 22 px/s
  const pxPerSec = computeScrollPxPerSecond({
    maxScroll: 2000,
    songDurationSeconds: 200,
    songSpeedMultiplier: 1.1,
    currentSection: calibratedSec,
    currentSectionHeightPx: 364,
    sectionGapPx: 36,
  });
  assert.equal(Math.round(pxPerSec * 100) / 100, 22);

  // Uncalibrated fallback: 2000 / 200 * 1.0 * 0.75 = 7.5 px/s
  const fallback = computeScrollPxPerSecond({
    maxScroll: 2000,
    songDurationSeconds: 200,
    songSpeedMultiplier: 1.0,
    currentSection: { id: 'sec_2', name: 'Outro', lines: [], speedMultiplier: 0.75 },
    currentSectionHeightPx: 300,
  });
  assert.equal(fallback, 7.5);
});

test('extractOrderedUniqueChords preserves first-appearance order and resolves voicings', () => {
  const parsed = parseUltimateGuitarText(`[Intro]
D  Am  C  Cadd9  Em
D  Am  C  Em
[Verse 1]
D  G/B  Em`);
  const song = {
    id: 'test_1',
    title: 'Test',
    artist: 'Band',
    originalKey: 'D',
    transpose: 0,
    capo: 0,
    originalCapo: 0,
    useFlats: false,
    bpm: 100,
    durationSeconds: 180,
    scrollSpeedMultiplier: 1,
    startDelaySeconds: 4,
    notes: '',
    sections: parsed.sections,
    createdAt: 0,
    updatedAt: 0,
  };
  assert.deepEqual(extractOrderedUniqueChords(song), ['D', 'Am', 'C', 'Cadd9', 'Em', 'G/B']);
  assert.ok(getChordVoicing('Cadd9'));
  assert.ok(getChordVoicing('G/B'));
  assert.ok(getChordVoicing('F#m7')); // dynamic/open barre
  assert.ok(getChordVoicing('C#m')); // dynamic barre
});

test('mergeStageData merges songs from phone & iPad by latest updatedAt and respects deletions', () => {
  const baseSong = (id: string, title: string, updatedAt: number) => ({
    id,
    title,
    artist: 'Artist',
    originalKey: 'G',
    transpose: 0,
    capo: 0,
    originalCapo: 0,
    useFlats: false,
    bpm: 0,
    durationSeconds: 180,
    scrollSpeedMultiplier: 1,
    startDelaySeconds: 4,
    notes: '',
    sections: [],
    createdAt: 1,
    updatedAt,
  });

  const merged = mergeStageData(
    {
      songs: [baseSong('s1', 'Old Title', 100), baseSong('s_mac', 'Mac Song', 200)],
      setlists: [],
      deletedSongIds: ['s_deleted'],
      deletedSetlistIds: [],
    },
    {
      songs: [
        baseSong('s1', 'Newer Phone Title', 300),
        baseSong('s_phone', "Don't Cry For Me Argentina", 400),
        baseSong('s_deleted', 'Should Stay Deleted', 500),
      ],
      setlists: [],
      deletedSongIds: [],
      deletedSetlistIds: [],
    }
  );

  const ids = merged.songs.map((s) => s.id);
  assert.ok(ids.includes('s_phone'));
  assert.ok(ids.includes('s_mac'));
  assert.ok(!ids.includes('s_deleted'));
  assert.equal(merged.songs.find((s) => s.id === 's1')?.title, 'Newer Phone Title');
});

test('parseUltimateGuitarText auto-expands empty repeated Refrain/Chorus placeholders', () => {
  const sheet = `[Verse 1]
[C]It won't be easy

[Refrain]
[C]Don't cry for me [F]Argentina

[Verse 2]
[C]I have to let it happen

Refrain

[Bridge]
[Fmaj7]Have I said too much

Refrain`;

  const parsed = parseUltimateGuitarText(sheet);
  assert.equal(parsed.sections.length, 6);
  // Both repeated "Refrain" sections should be expanded with full chords & lyrics
  assert.equal(parsed.sections[3].name, 'Refrain');
  assert.equal(parsed.sections[3].lines.length, 1);
  assert.equal(parsed.sections[5].name, 'Refrain');
  assert.equal(parsed.sections[5].lines.length, 1);
});

test('parseUltimateGuitarText splits inline band-note headers like "[Verse 1] Abwechselnd L fängt an" and ignores non-section bracket cues', () => {
  const sheet = `[Intro]
G C F C G F

[Verse 1] Abwechselnd L fängt an
G                   C
Don't wanna be an American idiot

[Softly]
G                   C
Quiet guitar part

[Chorus]
C
Welcome to a new kind of tension`;

  const parsed = parseUltimateGuitarText(sheet);
  assert.deepEqual(
    parsed.sections.map((s) => s.name),
    ['Intro', 'Verse 1', 'Chorus']
  );
  assert.equal(parsed.sections[1].cue?.text, 'Abwechselnd L fängt an');
});
