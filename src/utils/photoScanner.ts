export const GEMINI_KEY_STORAGE = 'stagechord_gemini_api_key';

export function getSavedGeminiApiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

export interface PhotoScanInput {
  file: File;
  rotationDeg?: 0 | 90 | 180 | 270;
}

/**
 * Compresses (and optionally rotates upright) an iPad/iPhone camera photo to a crisp JPEG
 * (max 1800px edge) so multi-page scans upload quickly while keeping tiny chords sharp.
 */
async function compressImageToJpegBase64(
  file: File,
  rotationDeg: 0 | 90 | 180 | 270 = 0
): Promise<{ mimeType: string; data: string }> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 2400;
  let { width, height } = bitmap;

  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const swapAxes = rotationDeg === 90 || rotationDeg === 270;
  const canvas = document.createElement('canvas');
  canvas.width = swapAxes ? height : width;
  canvas.height = swapAxes ? width : height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Canvas konnte nicht initialisiert werden.');
  }

  ctx.translate(canvas.width / 2, canvas.height / 2);
  if (rotationDeg !== 0) {
    ctx.rotate((rotationDeg * Math.PI) / 180);
  }
  // Gentle contrast boost helps separate ink from phone shadows
  ctx.filter = 'contrast(1.18)';
  ctx.drawImage(bitmap, -width / 2, -height / 2, width, height);
  ctx.filter = 'none';
  bitmap.close();

  // Reset transform and draw subtle vertical plumb-line grid so Gemini can trace
  // exact vertical alignment from every printed chord down to the letter underneath!
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const stepX = Math.max(24, Math.round(canvas.width / 48));
  ctx.lineWidth = 1;
  for (let x = stepX; x < canvas.width; x += stepX) {
    const isMajor = Math.round(x / stepX) % 4 === 0;
    ctx.strokeStyle = isMajor ? 'rgba(0, 160, 255, 0.24)' : 'rgba(0, 160, 255, 0.12)';
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, canvas.height);
    ctx.stroke();
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = dataUrl.split(',')[1];
  if (!base64) {
    throw new Error('Bild konnte nicht konvertiert werden.');
  }
  return { mimeType: 'image/jpeg', data: base64 };
}

const TRANSCRIPTION_PROMPT = `Du bist ein präziser Musik-Transkriptions-Assistent für Akustikgitarre und Band-Songbooks.
Du erhältst ein oder mehrere Fotos desselben Songs in Papierform (in exakter Seitenreihenfolge: Seite 1, Seite 2, ...).

AUFGABE:
Kombiniere alle Seiten nahtlos zu EINEM einzigen, silbengenau formatierten Chord-Sheet im ChordPro-Format.

STRENGE REGELN:
1. Gib NUR das fertige Sheet als reinen Text zurück — KEINE Markdown-Codeblöcke (\`\`\`), KEINE Erklärungen davor oder danach.
2. Wenn auf dem Blatt erkennbar, schreibe ganz oben die Metadaten-Zeilen (nur wenn vorhanden):
   Title: <Songtitel>
   Artist: <Künstler / Band>
   Key: <Tonart, z. B. C, G, Am, F#m>
   Capo: <Zahl 0-11, nur wenn angegeben>
   BPM: <Zahl, nur wenn angegeben>
3. Nutze eckige Klammern auf einer eigenen Zeile für Abschnitte: [Intro], [Verse 1], [Verse 2], [Pre-Chorus], [Refrain], [Chorus], [Bridge], [Solo], [Outro] usw.
   - Nummerierte Strophen auf Papier (z. B. "1. It won't be easy...", "2. I have to let it happen...") IMMER in [Verse 1], [Verse 2], [Verse 3] umwandeln und die Ziffern "1. ", "2. ", "3. " am Zeilenanfang WEGLASSEN!
   - WICHTIG FÜR DEN SPIELVERLAUF (AUTO-SCROLL): Wenn auf dem Blatt später nur noch kurz "Refrain", "Chorus", "(Refrain)" oder "2x Refrain" ohne Text steht, SCHREIBE den kompletten Refrain/Chorus inkl. aller Akkorde und Textzeilen an genau dieser Stelle im Spielverlauf VOLLSTÄNDIG aus (bei 2x zweimal), damit der Song von oben bis unten durchgespielt werden kann!
4. ALLERWICHTIGSTE REGEL — VISUELLE, BUCHSTABENGENAUE AKKORD-POSITIONIERUNG (CHORDPRO):
   - RATE NIEMALS nach musikalischem Gefühl oder Betonung, wo ein Akkord stehen könnte!
   - Auf dem Bild sind feine senkrechte hellblaue Hilfslinien als Lot eingezeichnet. Nutze diese senkrechten Linien für JEDEN einzelnen gedruckten Akkord: Folge der senkrechten Linie vom ersten Buchstaben des Akkords gerade nach unten bis zur Textzeile und lies den EXAKTEN Buchstaben ab, der direkt darunter steht!
   - Setze [Akkord] unmittelbar VOR genau diesen Buchstaben!
   - Beispiel: Wenn "E" auf dem Papier direkt über dem "s" von "sonnige" steht (und NICHT über "Höhen"), schreibe unbedingt "[E]sonnige Höhen," — niemals "sonnige [E]Höhen,".
   - Wenn "E" über dem ersten "w" von "wir, ja wir." steht und "E7" über dem zweiten "w", schreibe unbedingt "sind [E]wir, ja [E7]wir.".
   - AUCH INNERHALB EINES WORTES gilt streng die senkrechte Linie: Wenn auf dem Papier z. B. "E" über dem "b" von "bestellt." steht und "E7" direkt über dem "t" oder "e" in "bestellt.", schreibe exakt "[E]bes[E7]tellt." — schiebe einen Akkord NIEMALS künstlich hinter das Wortende!
   - Setze einen Akkord NUR DANN hinter das letzte Wort einer Zeile, wenn er auf dem Foto wirklich sichtbar im freien Rand RECHTS neben dem letzten Buchstaben steht.
   - PRÜFE vor der Ausgabe jede einzelne Zeile und jeden einzelnen Akkord visuell gegen das Foto nach, ob links/rechts kein Versatz entstanden ist!
5. Reine Instrumental-/Intro-Zeilen ohne Text schreibe normal mit Leerzeichen getrennt (z. B. C   F   G7   C).
6. Nutze internationale Akkord-Schreibweise (z. B. C, Am, G/B, Dsus4, Cadd9, F#m7, Em7, Cmaj7, Fmaj7 — bei deutschem "H" schreibe "B").
7. Behalte alle deutschen Umlaute (ä, ö, ü, ß) exakt bei.
8. Entferne Seitenzahlen, Fußzeilen, Copyright-Blöcke, Notenzeilen oder doppelte Songtitel auf Seite 2/3, damit alle Seiten wie ein zusammenhängendes Sheet fließen.`;

async function discoverAvailableFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    };
    const candidates = (json.models || [])
      .filter((m) => {
        const name = (m.name || '').toLowerCase();
        const methods = m.supportedGenerationMethods || [];
        return (
          methods.includes('generateContent') &&
          name.includes('gemini') &&
          name.includes('flash') &&
          !name.includes('2.0') &&
          !name.includes('1.5') &&
          !name.includes('1.0') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('image')
        );
      })
      .map((m) => (m.name || '').replace(/^models\//, ''))
      .filter(Boolean);

    // Prefer newest version numbers first
    candidates.sort((a, b) => b.localeCompare(a));
    return candidates;
  } catch {
    return [];
  }
}

export async function scanChordSheetPhotos(
  inputs: PhotoScanInput[],
  apiKey: string
): Promise<string> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Bitte hinterlege zuerst deinen kostenlosen Gemini API-Key.');
  }
  if (inputs.length === 0) {
    throw new Error('Bitte füge mindestens ein Foto hinzu.');
  }

  const encodedImages = await Promise.all(
    inputs.map((item) => compressImageToJpegBase64(item.file, item.rotationDeg ?? 0))
  );

  const parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> = [
    { text: TRANSCRIPTION_PROMPT },
  ];

  encodedImages.forEach((img, idx) => {
    parts.push({ text: `--- Seite ${idx + 1} von ${encodedImages.length} ---` });
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.data,
      },
    });
  });

  const discovered = await discoverAvailableFlashModels(trimmedKey);
  const models = Array.from(
    new Set([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      ...discovered.filter((m) => !m.includes('omni')),
      'gemini-flash-latest',
      'gemini-2.5-flash',
    ])
  );
  let lastError = 'Unbekannter Fehler bei der Gemini-Erkennung.';

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const supportsThinking = /3\.8|2\.5|flash-latest/.test(model) && !model.includes('lite');

    const callModel = (withThinking: boolean) =>
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.0,
            maxOutputTokens: 8192,
            ...(withThinking ? { thinkingConfig: { thinkingBudget: 2048 } } : {}),
          },
        }),
      });

    let res = await callModel(supportsThinking);
    // If thinkingConfig isn't supported by this specific model variant, immediately retry without it
    if (!res.ok && supportsThinking && res.status === 400) {
      res = await callModel(false);
    }

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || detail;
      } catch {
        // ignore
      }
      lastError = `${model}: ${detail}`;
      // Retry next model if retired, not found, quota-limited on free tier, or overloaded
      if (
        res.status === 404 ||
        res.status === 429 ||
        res.status === 503 ||
        /no longer available|not found|not supported|deprecated|quota/i.test(detail)
      ) {
        continue;
      }
      throw new Error(`Gemini API Fehler: ${detail}`);
    }

    const json = await res.json();
    const rawText: string =
      json?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || '')
        .join('\n') || '';

    const cleaned = rawText
      .replace(/^```[a-zA-Z]*\n?/, '')
      .replace(/\n?```\s*$/, '')
      .trim();

    if (!cleaned) {
      throw new Error('Es konnte kein Text aus den Fotos erkannt werden. Bitte versuche es mit schärferen Fotos.');
    }

    return cleaned;
  }

  throw new Error(`Gemini API Fehler: ${lastError}`);
}
