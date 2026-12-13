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

/**
 * Compresses an iPad camera photo to a crisp JPEG (max 1800px edge) so multi-page
 * scans upload quickly while keeping tiny chord symbols razor-sharp.
 */
async function compressImageToJpegBase64(file: File): Promise<{ mimeType: string; data: string }> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1800;
  let { width, height } = bitmap;

  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Canvas konnte nicht initialisiert werden.');
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  const base64 = dataUrl.split(',')[1];
  if (!base64) {
    throw new Error('Bild konnte nicht konvertiert werden.');
  }
  return { mimeType: 'image/jpeg', data: base64 };
}

const TRANSCRIPTION_PROMPT = `Du bist ein präziser Musik-Transkriptions-Assistent für Akustikgitarre und Band-Songbooks.
Du erhältst ein oder mehrere Fotos desselben Songs in Papierform (in exakter Seitenreihenfolge: Seite 1, Seite 2, ...).

AUFGABE:
Kombiniere alle Seiten nahtlos zu EINEM einzigen, perfekt formatierten Chord-Sheet im Ultimate-Guitar-Textformat.

STRENGE REGELN:
1. Gib NUR das fertige Chord-Sheet als reinen Text zurück — KEINE Markdown-Codeblöcke (\`\`\`), KEINE Erklärungen davor oder danach.
2. Wenn auf dem Blatt erkennbar, schreibe ganz oben die Metadaten-Zeilen (nur wenn vorhanden):
   Title: <Songtitel>
   Artist: <Künstler / Band>
   Key: <Tonart, z. B. G, Am, F#m>
   Capo: <Zahl 0-11, nur wenn angegeben>
   BPM: <Zahl, nur wenn angegeben>
3. Nutze eckige Klammern für Abschnitte: [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Bridge], [Solo], [Outro] usw.
4. Setze JEDEN Akkord in der Zeile direkt ÜBER den Songtext exakt an die Zeichenposition (mit Leerzeichen ausgerichtet), an der er gespielt wird.
5. Nutze internationale Akkord-Schreibweise (z. B. C, Am, G/B, Dsus4, Cadd9, F#m7, Em7 — bei deutschem "H" schreibe "B" und bei deutschem "B" schreibe "Bb", wenn eindeutig erkennbar, sonst wie abgedruckt).
6. Behalte alle deutschen Umlaute (ä, ö, ü, ß) exakt bei.
7. Entferne Seitenzahlen, Fußzeilen, Copyright-Blöcke oder doppelte Songtitel auf Seite 2/3, damit alle Seiten wie ein zusammenhängendes Sheet fließen.`;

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
          !name.includes('image') &&
          !name.includes('lite')
        );
      })
      .map((m) => (m.name || '').replace(/^models\//, ''))
      .filter(Boolean);

    // Prefer newest version numbers first (reverse lexicographical works well for gemini-3 / gemini-2.5)
    candidates.sort((a, b) => b.localeCompare(a));
    return candidates;
  } catch {
    return [];
  }
}

export async function scanChordSheetPhotos(
  files: File[],
  apiKey: string
): Promise<string> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Bitte hinterlege zuerst deinen kostenlosen Gemini API-Key.');
  }
  if (files.length === 0) {
    throw new Error('Bitte füge mindestens ein Foto hinzu.');
  }

  const encodedImages = await Promise.all(files.map((f) => compressImageToJpegBase64(f)));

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
      ...discovered,
      'gemini-flash-latest',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
    ])
  );
  let lastError = 'Unbekannter Fehler bei der Gemini-Erkennung.';

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 8192,
        },
      }),
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || detail;
      } catch {
        // ignore
      }
      lastError = `${model}: ${detail}`;
      // Retry next model if this model is retired, not found, or temporarily overloaded
      if (
        res.status === 404 ||
        res.status === 503 ||
        /no longer available|not found|not supported|deprecated/i.test(detail)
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
