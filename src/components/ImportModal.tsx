import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ClipboardPaste,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  Camera,
  ImagePlus,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  ExternalLink,
  Trash2,
  RotateCw,
} from 'lucide-react';
import { Song } from '../types/song';
import { createSongFromParsed, parseUltimateGuitarText } from '../utils/ugParser';
import { extractTextFromPdf } from '../utils/pdfParser';
import {
  getSavedGeminiApiKey,
  saveGeminiApiKey,
  scanChordSheetPhotos,
} from '../utils/photoScanner';

interface ImportModalProps {
  onImport: (song: Song) => void;
  onClose: () => void;
}

type ImportTab = 'paste' | 'photo' | 'file';

interface PhotoPage {
  id: string;
  file: File;
  previewUrl: string;
  rotationDeg: 0 | 90 | 180 | 270;
}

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

  // Multi-page Photo Scan state
  const [photoPages, setPhotoPages] = useState<PhotoPage[]>([]);
  const [apiKey, setApiKey] = useState<string>(() => getSavedGeminiApiKey());
  const [editingKey, setEditingKey] = useState<boolean>(() => !getSavedGeminiApiKey());
  const [scanningPhotos, setScanningPhotos] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up preview blob URLs on unmount
  useEffect(() => {
    return () => {
      photoPages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseUltimateGuitarText(
      rawText,
      loadedFileName?.replace(/\.[^.]+$/, '') || 'Neuer Song'
    );
  }, [rawText, loadedFileName]);

  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRawText(text);
        setFileError(null);
      }
    } catch {
      setFileError(
        'Zwischenablage konnte nicht direkt gelesen werden — füge den Text einfach per Tippen in das Feld ein.'
      );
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
          throw new Error(
            'In diesem PDF wurde kein lesbarer Text gefunden (evtl. ein reines Bild-PDF — nutze dafür den Foto-Scan!).'
          );
        }
        setRawText(extracted);
        setTab('paste');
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

  const addPhotoFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFileError(null);
    const added: PhotoPage[] = Array.from(fileList).map((file, idx) => ({
      id: `pg_${Date.now().toString(36)}_${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
      rotationDeg: 0,
    }));
    setPhotoPages((prev) => [...prev, ...added]);
  };

  const rotatePhotoPage = (id: string) => {
    setPhotoPages((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, rotationDeg: (((p.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270) }
          : p
      )
    );
  };

  const removePhotoPage = (id: string) => {
    setPhotoPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const movePhotoPage = (index: number, delta: -1 | 1) => {
    setPhotoPages((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const handleRunPhotoScan = async () => {
    setFileError(null);
    if (!apiKey.trim()) {
      setEditingKey(true);
      setFileError('Bitte gib zuerst deinen kostenlosen Google-AI-Studio (Gemini) API-Key ein.');
      return;
    }
    if (photoPages.length === 0) {
      setFileError('Bitte fotografiere oder wähle mindestens eine Seite aus.');
      return;
    }

    saveGeminiApiKey(apiKey);
    setEditingKey(false);
    setScanningPhotos(true);

    try {
      const transcribed = await scanChordSheetPhotos(
        photoPages.map((p) => ({ file: p.file, rotationDeg: p.rotationDeg })),
        apiKey
      );
      setLoadedFileName(`Foto-Scan (${photoPages.length} ${photoPages.length === 1 ? 'Seite' : 'Seiten'})`);
      setRawText(transcribed);
      setTab('paste'); // Switch to parsed preview so user can inspect & save!
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Foto-Scan fehlgeschlagen.');
    } finally {
      setScanningPhotos(false);
    }
  };

  const handleSave = () => {
    if (!parsed) return;
    const capoVal =
      customCapo !== ''
        ? Math.min(11, Math.max(0, parseInt(customCapo, 10) || 0))
        : parsed.capo;
    const song = createSongFromParsed(parsed, rawText, {
      title: customTitle.trim() || parsed.title,
      artist: customArtist.trim() || parsed.artist,
      originalKey: customKey.trim() || parsed.originalKey,
      capo: capoVal,
      originalCapo: capoVal,
      bpm:
        customBpm !== ''
          ? Math.min(240, Math.max(40, parseInt(customBpm, 10) || 0))
          : parsed.bpm === 100
          ? 0
          : parsed.bpm,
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
              Copy & Paste (UG), Papier-Foto-Scan (mehrere Seiten) oder PDF / ChordPro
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
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
          <button
            type="button"
            onClick={() => setTab('paste')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition ${
              tab === 'paste'
                ? 'bg-[#f5a623] text-[#0d0c0b] font-semibold'
                : 'bg-white/[0.05] text-[#a39a8e] hover:text-[#f5f0e8]'
            }`}
          >
            <ClipboardPaste className="w-4 h-4" />
            Copy & Paste
          </button>
          <button
            type="button"
            onClick={() => setTab('photo')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition ${
              tab === 'photo'
                ? 'bg-[#f5a623] text-[#0d0c0b] font-semibold'
                : 'bg-white/[0.05] text-[#a39a8e] hover:text-[#f5f0e8]'
            }`}
          >
            <Camera className="w-4 h-4" />
            Foto-Scan (Papier)
            {photoPages.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/20 text-[11px] font-bold">
                {photoPages.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('file')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition ${
              tab === 'file'
                ? 'bg-[#f5a623] text-[#0d0c0b] font-semibold'
                : 'bg-white/[0.05] text-[#a39a8e] hover:text-[#f5f0e8]'
            }`}
          >
            <FileUp className="w-4 h-4" />
            PDF / Datei
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 sheet-scroll">
          {fileError && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 px-4 py-3 text-sm text-rose-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" />
              <span>{fileError}</span>
            </div>
          )}

          {tab === 'photo' ? (
            <div className="space-y-5">
              {/* Hidden iPad Camera & Photo Library Inputs */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  addPhotoFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  addPhotoFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {/* Gemini API Key Box (compact once saved) */}
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5">
                {!editingKey && apiKey ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 text-emerald-400 font-medium">
                      <KeyRound className="w-3.5 h-3.5" />
                      Gemini API-Key lokal gespeichert
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingKey(true)}
                      className="text-[#8e8579] hover:text-[#f5f0e8] underline"
                    >
                      Ändern
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-[#e5ded3]">
                        <KeyRound className="w-3.5 h-3.5 text-[#f5a623]" />
                        Kostenloser Gemini API-Key (nur lokal auf deinem iPad gespeichert)
                      </label>
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#f5a623] hover:underline"
                      >
                        Key bei Google AI Studio holen
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="AIzaSy..."
                        className="flex-1 rounded-xl bg-[#0d0c0b] border border-white/[0.1] px-3.5 py-2 text-sm text-[#f5f0e8] placeholder-[#6e665c] focus:outline-none focus:border-[#f5a623]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          saveGeminiApiKey(apiKey);
                          if (apiKey.trim()) setEditingKey(false);
                        }}
                        className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-[#f5f0e8] transition"
                      >
                        Speichern
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Camera & Gallery Capture Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={scanningPhotos}
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex items-center justify-center gap-2.5 py-4 px-4 rounded-2xl border border-[#f5a623]/40 bg-[#f5a623]/10 hover:bg-[#f5a623]/18 text-[#f5a623] font-semibold text-sm transition"
                >
                  <Camera className="w-5 h-5" />
                  {photoPages.length === 0
                    ? 'Seite 1 fotografieren'
                    : `+ Seite ${photoPages.length + 1} fotografieren`}
                </button>
                <button
                  type="button"
                  disabled={scanningPhotos}
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex items-center justify-center gap-2.5 py-4 px-4 rounded-2xl border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-[#e5ded3] font-semibold text-sm transition"
                >
                  <ImagePlus className="w-5 h-5" />
                  Fotos aus Mediathek wählen
                </button>
              </div>

              {/* Captured Pages Strip (Multi-Page Reordering) */}
              {photoPages.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#8e8579]">
                    <span>
                      Erfasste Seiten ({photoPages.length}) — werden in dieser Reihenfolge zu einem Song kombiniert:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        photoPages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
                        setPhotoPages([]);
                      }}
                      className="text-rose-400 hover:underline"
                    >
                      Alle leeren
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {photoPages.map((page, idx) => (
                      <div
                        key={page.id}
                        className="rounded-xl border border-white/[0.1] bg-[#0d0c0b] overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[3/4] bg-black/50 overflow-hidden flex items-center justify-center">
                          <img
                            src={page.previewUrl}
                            alt={`Seite ${idx + 1}`}
                            style={{ transform: `rotate(${page.rotationDeg}deg)` }}
                            className="w-full h-full object-contain transition-transform duration-150"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 text-[#f5a623] text-[11px] font-bold backdrop-blur-sm">
                            Seite {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removePhotoPage(page.id)}
                            title="Seite entfernen"
                            className="absolute top-2 right-2 p-1 rounded-full bg-black/75 text-zinc-300 hover:text-rose-400 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between px-2 py-1.5 border-t border-white/[0.06]">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePhotoPage(idx, -1)}
                            className="p-1 rounded text-[#8e8579] hover:text-[#f5f0e8] disabled:opacity-25"
                            title="Nach links"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => rotatePhotoPage(page.id)}
                            title="Um 90° drehen (falls Foto quer liegt)"
                            className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[#c9c0b4] hover:text-[#f5a623] hover:bg-white/[0.06] transition"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            <span>90°</span>
                          </button>
                          <button
                            type="button"
                            disabled={idx === photoPages.length - 1}
                            onClick={() => movePhotoPage(idx, 1)}
                            className="p-1 rounded text-[#8e8579] hover:text-[#f5f0e8] disabled:opacity-25"
                            title="Nach rechts"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={scanningPhotos}
                    onClick={handleRunPhotoScan}
                    className="w-full flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-xl bg-[#f5a623] hover:brightness-105 text-[#0d0c0b] font-semibold text-sm disabled:opacity-60 transition"
                  >
                    {scanningPhotos ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {photoPages.length}{' '}
                        {photoPages.length === 1 ? 'Seite wird' : 'Seiten werden'} von Gemini erkannt…
                      </>
                    ) : (
                      <>
                        <Camera className="w-4 h-4" />
                        {photoPages.length}{' '}
                        {photoPages.length === 1 ? 'Seite' : 'Seiten'} jetzt zu einem Song erkennen
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] p-4 text-xs text-[#8e8579] space-y-1.5">
                  <p className="font-semibold text-[#e5ded3]">So funktioniert der Mehrseiten-Scan:</p>
                  <p>1. Fotografiere Seite 1 deines Papier-Sheets (am besten gut beleuchtet von oben).</p>
                  <p>2. Geht der Song über 2 oder 3 Seiten? Tippe einfach auf <strong>„+ Seite 2 fotografieren“</strong> usw.</p>
                  <p>3. Tippe auf <strong>„Jetzt zu einem Song erkennen“</strong> — alle Seiten werden zu einem sauber ausgerichteten Chord-Sheet zusammengefügt.</p>
                </div>
              )}
            </div>
          ) : tab === 'file' ? (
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
                className="w-full py-12 px-6 rounded-2xl border-2 border-dashed border-white/[0.12] hover:border-[#f5a623]/60 bg-white/[0.02] hover:bg-white/[0.04] transition flex flex-col items-center justify-center gap-3 text-center"
              >
                {fileLoading ? (
                  <>
                    <Loader2 className="w-10 h-10 text-[#f5a623] animate-spin" />
                    <div className="text-sm font-medium text-[#f5f0e8]">
                      PDF wird offline ausgelesen…
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-2xl bg-[#f5a623]/12 border border-[#f5a623]/25 flex items-center justify-center">
                      <FileText className="w-7 h-7 text-[#f5a623]" />
                    </div>
                    <div>
                      <p className="text-base font-semibold text-[#f5f0e8]">
                        PDF oder Textdatei auswählen
                      </p>
                      <p className="text-xs text-[#8e8579] mt-1">
                        Unterstützt Ultimate-Guitar PDFs, .txt, .cho und .chordpro (100 % offline)
                      </p>
                    </div>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#8e8579]">
                  Chord-Sheet Text (von Ultimate Guitar oder Foto-Scan)
                </label>
                <button
                  type="button"
                  onClick={handleClipboardPaste}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white/[0.06] text-[#f5a623] hover:bg-white/[0.1] transition"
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
                className="w-full rounded-xl bg-[#0d0c0b] border border-white/[0.08] p-4 font-sheet text-sm leading-relaxed text-[#f5f0e8] placeholder-[#575049] focus:outline-none focus:border-[#f5a623]"
              />

              {parsed && (
                <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      Erkannt: {parsed.sections.length} Sektionen · {parsed.chordCount} Akkorde
                    </div>
                    {loadedFileName && (
                      <span className="text-xs text-[#8e8579]">Quelle: {loadedFileName}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#8e8579] mb-1">Titel</label>
                      <input
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder={parsed.title}
                        className="w-full rounded-lg bg-[#0d0c0b] border border-white/[0.08] px-3 py-2 text-sm text-[#f5f0e8] placeholder-[#8e8579] focus:outline-none focus:border-[#f5a623]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#8e8579] mb-1">Künstler</label>
                      <input
                        value={customArtist}
                        onChange={(e) => setCustomArtist(e.target.value)}
                        placeholder={parsed.artist}
                        className="w-full rounded-lg bg-[#0d0c0b] border border-white/[0.08] px-3 py-2 text-sm text-[#f5f0e8] placeholder-[#8e8579] focus:outline-none focus:border-[#f5a623]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#8e8579] mb-1">Tonart</label>
                      <input
                        value={customKey}
                        onChange={(e) => setCustomKey(e.target.value)}
                        placeholder={parsed.originalKey}
                        className="w-full rounded-lg bg-[#0d0c0b] border border-white/[0.08] px-3 py-2 text-sm text-[#f5f0e8] placeholder-[#8e8579] focus:outline-none focus:border-[#f5a623]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#8e8579] mb-1">Capo (Bund)</label>
                      <input
                        type="number"
                        min={0}
                        max={11}
                        value={customCapo}
                        onChange={(e) => setCustomCapo(e.target.value)}
                        placeholder={String(parsed.capo)}
                        className="w-full rounded-lg bg-[#0d0c0b] border border-white/[0.08] px-3 py-2 text-sm text-[#f5f0e8] placeholder-[#8e8579] focus:outline-none focus:border-[#f5a623]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#8e8579] mb-1">BPM</label>
                      <input
                        type="number"
                        min={40}
                        max={240}
                        value={customBpm}
                        onChange={(e) => setCustomBpm(e.target.value)}
                        placeholder={parsed.bpm === 100 ? '—' : String(parsed.bpm)}
                        className="w-full rounded-lg bg-[#0d0c0b] border border-white/[0.08] px-3 py-2 text-sm text-[#f5f0e8] placeholder-[#8e8579] focus:outline-none focus:border-[#f5a623]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-white/[0.08] bg-[#12100e]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-sm font-medium text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.06] transition"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={!parsed}
            onClick={handleSave}
            className="px-5 py-2 rounded-full text-sm font-semibold bg-[#f5a623] text-[#0d0c0b] hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            Song importieren
          </button>
        </div>
      </div>
    </div>
  );
};
