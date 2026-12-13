import { Setlist, Song } from '../types/song';
import { createSongFromParsed, parseUltimateGuitarText } from '../utils/ugParser';

const HOUSE_OF_THE_RISING_SUN_RAW = `House of the Rising Sun - Traditional (Acoustic Band)
Key: Am
Capo: 0
BPM: 118

[Intro]
Am   C   D   F
Am   E7  Am  E7

[Verse 1]
      Am    C        D          F
There is a house in New Orleans
     Am       C     E7
They call the Rising Sun
         Am       C       D           F
And it's been the ruin of many a poor boy
    Am     E7       Am
And God, I know I'm one

[Verse 2]
   Am     C      D       F
My mother was a tailor
    Am        C       E7
She sewed my new blue jeans
   Am     C      D        F
My father was a gamblin' man
Am      E7     Am
Down in New Orleans

[Bridge]
    Am       C         D         F
Now the only thing a gambler needs
     Am       C       E7
Is a suitcase and a trunk
        Am       C       D          F
And the only time he's satisfied
   Am      E7     Am
Is when he is all drunk

[Chorus]
   Am    C        D          F
Oh mother, tell your children
       Am       C         E7
Not to do what I have done
      Am          C        D            F
Spend your lives in sin and misery
       Am       E7     Am
In the House of the Rising Sun

[Outro]
Am   C   D   F
Am   E7  Am  E7
Am`;

const WHISKEY_IN_THE_JAR_RAW = `Whiskey in the Jar - Irish Folk (Band Arrangement)
Key: G
Capo: 2
BPM: 132

[Intro]
G   Em   C   G

[Verse 1]
   G                       Em
As I was going over the far famed Kerry mountains
  C                         G
I met with Captain Farrell and his money he was counting
  G                           Em
I first produced my pistol and I then produced my rapier
       C                          G
Saying stand and deliver for you are my bold deceiver

[Chorus]
      D
Musha ring dum a doo dum a da
G
Whack for my daddy-o
C
Whack for my daddy-o
        G          D     G
There's whiskey in the jar

[Verse 2]
  G                             Em
I counted out his money and it made a pretty penny
  C                           G
I put it in my pocket and I took it home to Jenny
    G                               Em
She sighed and she swore that she never would deceive me
        C                        G
But the devil take the women for they never can be easy

[Chorus]
      D
Musha ring dum a doo dum a da
G
Whack for my daddy-o
C
Whack for my daddy-o
        G          D     G
There's whiskey in the jar`;

const ACOUSTIC_CAMPFIRE_RAW = `Country Roads (Folk Jam Demo) - Acoustic Session
Key: G
Capo: 2
BPM: 84

[Intro]
G   Em   D   C   G

[Verse 1]
G              Em
Almost heaven, West Virginia
D                    C            G
Blue Ridge Mountains, Shenandoah River
G                   Em
Life is old there, older than the trees
D                        C                G
Younger than the mountains, growin' like a breeze

[Chorus]
        G            D
Country roads, take me home
       Em           C
To the place I belong
        G           D
West Virginia, mountain mama
        C            G
Take me home, country roads

[Bridge]
Em       D          G
I hear her voice in the mornin' hour she calls me
C          G                D
The radio reminds me of my home far away
Em            F              C             G
Drivin' down the road, I get a feelin' that I should have been home
D               D7
Yesterday, yesterday

[Chorus]
        G            D
Country roads, take me home
       Em           C
To the place I belong
        G           D
West Virginia, mountain mama
        C            G
Take me home, country roads`;

export function createInitialData(): { songs: Song[]; setlists: Setlist[] } {
  const s1Parsed = parseUltimateGuitarText(HOUSE_OF_THE_RISING_SUN_RAW);
  const song1 = createSongFromParsed(s1Parsed, HOUSE_OF_THE_RISING_SUN_RAW, {
    id: 'demo_rising_sun',
    durationSeconds: 215,
    notes: '6/8 Arpeggio-Intro allein auf der Westerngitarre • Band steigt ab Verse 2 ein',
  });
  if (song1.sections[0]) {
    song1.sections[0].cue = {
      id: 'cue_1',
      text: 'Nur Westerngitarre (Arpeggio)',
      color: 'cyan',
    };
  }
  if (song1.sections[2]) {
    song1.sections[2].cue = {
      id: 'cue_2',
      text: 'Drums & Bass steigen voll ein!',
      color: 'amber',
    };
  }
  if (song1.sections[4]) {
    song1.sections[4].cue = {
      id: 'cue_3',
      text: 'Laut + 2x wiederholen',
      color: 'purple',
    };
  }
  if (song1.sections[5]) {
    song1.sections[5].cue = {
      id: 'cue_4',
      text: 'Ritardando — gemeinsamer Schlussakkord auf Am',
      color: 'red',
    };
    song1.sections[5].speedMultiplier = 0.75;
  }

  const s2Parsed = parseUltimateGuitarText(WHISKEY_IN_THE_JAR_RAW);
  const song2 = createSongFromParsed(s2Parsed, WHISKEY_IN_THE_JAR_RAW, {
    id: 'demo_whiskey',
    durationSeconds: 190,
    notes: 'Strumming: D DU UDU (treibend) • Capo 2 = Band spielt in A-Dur',
  });
  if (song2.sections[2]) {
    song2.sections[2].cue = {
      id: 'cue_5',
      text: 'Drum Fill vor Chorus • Alle singen mit!',
      color: 'amber',
    };
  }

  const s3Parsed = parseUltimateGuitarText(ACOUSTIC_CAMPFIRE_RAW);
  const song3 = createSongFromParsed(s3Parsed, ACOUSTIC_CAMPFIRE_RAW, {
    id: 'demo_country',
    durationSeconds: 200,
    notes: 'Entspanntes Tempo • Bei Bridge nur halbe Lautstärke, dann aufbauen',
  });
  if (song3.sections[3]) {
    song3.sections[3].cue = {
      id: 'cue_6',
      text: 'STOPP auf "Yesterday" -> dann voll in den Chorus',
      color: 'red',
    };
  }

  const setlist: Setlist = {
    id: 'setlist_proberaum',
    name: 'Proberaum Session',
    description: 'Akustik-Set zum Testen von Auto-Scroll, Capo & Cues',
    songIds: [song1.id, song2.id, song3.id],
    updatedAt: Date.now(),
  };

  return {
    songs: [song1, song2, song3],
    setlists: [setlist],
  };
}
