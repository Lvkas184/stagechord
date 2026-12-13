import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  ClipboardPaste,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  FileText,
} from 'lucide-react';
import { Song } from '../types/song';
import { createSongFromParsed, parseUltimateGuitarText } from '../utils/ugParser';
import { extractTextFromPdf } from '../utils/pdfParser';

interface ImportModalProps {
  onImport: (song: Song) => void;
  onClose: () => void;
}

type ImportTab = 'paste' | 'file';

export const ImportModal: React.FC<ImportModalProps> = ({ onImport, onClose }) => {
  const [tab, setTab] = useState<ImportTab>('paste');
  const [rawText, setRawText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customArtist, setCustomArtist] = useState('');
  const [customKey, setCustomKey] = useState('');
  const [customCapo, setCustomCapo] = useState<string>('');
  const [customBpm, setCustomBpm] = useState<string>('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseUltimateGuitarText(rawText, loadedFileName?.replace(/\.[^.]+$/, '') || 'Neuer Song');
  }, [rawText, loadedFileName]);

  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRawText(text);
        setFileError(null);
      }
    } catch {
      setFileError('Zwischenablage konnte nicht direkt gelesen werden — füge den Text einfach per Tippen in das Feld ein.');
    }
  };

  const handleFileChange = async (file: File) => {
    setFileError(null);
    setFileLoading(true);
    setLoadedFileName(file.name);

    try {
      const ext = file.name.toLowerCase();
      if (ext.endsWith('.pdf')) {
        const extracted = await extractTextFromPdf(file);
        if (!extracted.trim()) {
          throw new Error('In diesem PDF wurde kein lesbarer Text gefunden (evtl. ein reines Bild-PDF).');
        }
        setRawText(extracted);
        setTab('paste'); // Switch to text preview so user can inspect & tweak if needed
      } else {
        const text = await file.text();
        setRawText(text);
        setTab('paste');
      }
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Datei konnte nicht gelesen werden.');
    } finally {
      setFileLoading(false);
    }
  };

  const handleSave = () => {
    if (!parsed) return;
    const song = createSongFromParsed(parsed, rawText, {
      title: customTitle.trim() || parsed.title,
      artist: customArtist.trim() || parsed.artist,
      originalKey: customKey.trim() || parsed.originalKey,
      capo: customCapo !== '' ? Math.min(11, Math.max(0, parseInt(customCapo, 10) || 0)) : parsed.capo,
      bpm: customBpm !== '' ? Math.min(240, Math.max(40, parseInt(customBpm, 10) || 100)) : parsed.bpm,
    });
    onImport(song);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-white/[0.1] bg-[#161412] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-[#f5f0e8]">Song importieren</h2>
            <p className="text-xs text-[#8e8579] mt-0.5">
              Ultimate Guitar Copy & Paste, UG-PDF („Als PDF sichern“) oder ChordPro (.cho / .txt)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.07] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-5 pt-4">
          <button
            type="button"
            onClick={() => setTab('paste')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
              tab === 'paste'
                ? 'bg-amber-400 text-zinc-950 font-semibold'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ClipboardPaste className="w-4 h-4" />
            Copy & Paste (UG / Text)
          </button>
          <button
            type="button"
            onClick={() => setTab('file')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
              tab === 'file'
                ? 'bg-amber-400 text-zinc-950 font-semibold'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <FileUp className="w-4 h-4" />
            PDF / Datei hochladen
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {fileError && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" />
              <span>{fileError}</span>
            </div>
          )}

          {tab === 'file' ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.cho,.chordpro,.pro,.crd"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileChange(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={fileLoading}
                className="w-full py-12 px-6 rounded-2xl border-2 border-dashed border-zinc-700 hover:border-amber-400/70 bg-zinc-900/50 hover:bg-zinc-900 transition flex flex-col items-center justify-center gap-3 text-center"
              >
                {fileLoading ? (
                  <>
                    <Loader2 className="w-10 h-10 text-amber-400 animate-spin" />
                    <div className="text-sm font-medium text-zinc-200">
                      PDF wird offline auf dem iPad ausgelesen…
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-400/20 flex items-center justify-center">
                      <FileText className="w-7 h-7 text-amber-400" />
                    </div>
                    <div>
                      <p className="text-base font-semibold text-zinc-100">
                        PDF oder Textdatei auswählen
                      </p>
                      <p className="text-xs text-zinc-400 mt-1">
                        Unterstützt Ultimate-Guitar PDFs, .txt, .cho und .chordpro (100 % offline)
                      </p>
                    </div>
                  </>
                )}
              </button>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-4 text-xs text-zinc-400 space-y-1.5">
                <p className="font-semibold text-zinc-200">Tipp für Ultimate Guitar am iPad:</p>
                <p>
                  1. Öffne den Song auf Ultimate Guitar → tippe auf <strong>Teilen / Drucken</strong> → <strong>In Dateien sichern (PDF)</strong>.
                </p>
                <p>
                  2. Wähle die PDF hier aus — StageChord erkennt Akkorde, Ausrichtung, Capo und Sektionen automatisch.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Ultimate-Guitar Sheet einfügen
                </label>
                <button
                  type="button"
                  onClick={handleClipboardPaste}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 border border-zinc-700 text-amber-300 hover:bg-zinc-800 transition"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Aus Zwischenablage
                </button>
              </div>

              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={11}
                spellCheck={false}
                placeholder={`Beispiel (einfach von Ultimate Guitar kopieren & einfügen):\n\nWonderwall Chords by Oasis\nKey: F#m\nCapo: 2\n\n[Verse 1]\nEm7        G\nToday is gonna be the day\n             Dsus4                A7sus4\nThat they're gonna throw it back to you...`}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 p-4 font-sheet text-sm leading-relaxed text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-amber-400"
              />

              {parsed && (
                <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      Automatisch erkannt: {parsed.sections.length} Sektionen · {parsed.chordCount} Akkorde
                    </div>
                    {loadedFileName && (
                      <span className="text-xs text-zinc-400">Quelle: {loadedFileName}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Titel</label>
                      <input
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder={parsed.title}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Künstler</label>
                      <input
                        value={customArtist}
                        onChange={(e) => setCustomArtist(e.target.value)}
                        placeholder={parsed.artist}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Tonart</label>
                      <input
                        value={customKey}
                        onChange={(e) => setCustomKey(e.target.value)}
                        placeholder={parsed.originalKey}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Capo (Bund)</label>
                      <input
                        type="number"
                        min={0}
                        max={11}
                        value={customCapo}
                        onChange={(e) => setCustomCapo(e.target.value)}
                        placeholder={String(parsed.capo)}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">BPM</label>
                      <input
                        type="number"
                        min={40}
                        max={240}
                        value={customBpm}
                        onChange={(e) => setCustomBpm(e.target.value)}
                        placeholder={String(parsed.bpm)}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-zinc-800 bg-zinc-900/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={!parsed}
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-amber-400 text-zinc-950 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            Song importieren
          </button>
        </div>
      </div>
    </div>
  );
};
