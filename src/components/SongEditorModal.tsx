import React, { useMemo, useRef, useState } from 'react';
import { X, Save, Plus, Trash2 } from 'lucide-react';
import { Song } from '../types/song';
import { parseUltimateGuitarText, serializeSectionsToText } from '../utils/ugParser';

interface SongEditorModalProps {
  song: Song;
  onSave: (updated: Song) => void;
  onDelete?: (songId: string) => void;
  onClose: () => void;
}

export const SongEditorModal: React.FC<SongEditorModalProps> = ({
  song,
  onSave,
  onDelete,
  onClose,
}) => {
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [originalKey, setOriginalKey] = useState(song.originalKey);
  const [bpm, setBpm] = useState(song.bpm);
  const [durationMin, setDurationMin] = useState(Math.floor(song.durationSeconds / 60));
  const [durationSec, setDurationSec] = useState(song.durationSeconds % 60);
  const [notes, setNotes] = useState(song.notes);
  const [sheetText, setSheetText] = useState(() => serializeSectionsToText(song.sections));
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const reusableSections = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; block: string }[] = [];
    for (const sec of song.sections) {
      if (sec.lines.length === 0) continue;
      const key = sec.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        name: sec.name,
        block: serializeSectionsToText([sec]),
      });
    }
    return list;
  }, [song.sections]);

  const insertSectionBlock = (block: string) => {
    const ta = textareaRef.current;
    if (!ta) {
      setSheetText((prev) => `${prev.trimEnd()}\n\n${block}\n`);
      return;
    }
    const start = ta.selectionStart ?? sheetText.length;
    const end = ta.selectionEnd ?? sheetText.length;
    const before = sheetText.slice(0, start);
    const after = sheetText.slice(end);
    const prefix = before.length > 0 && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
    const suffix = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '\n';
    const next = `${before}${prefix}${block}${suffix}${after}`;
    setSheetText(next);
    window.requestAnimationFrame(() => {
      const pos = before.length + prefix.length + block.length;
      ta.focus();
      ta.setSelectionRange(pos, pos);
    });
  };

  const handleSave = () => {
    const parsed = parseUltimateGuitarText(sheetText, title || song.title);

    // Preserve section-level cues & speed multipliers by matching section index/name
    const mergedSections = parsed.sections.map((sec, idx) => {
      const oldMatch =
        song.sections[idx]?.name.toLowerCase() === sec.name.toLowerCase()
          ? song.sections[idx]
          : song.sections.find((s) => s.name.toLowerCase() === sec.name.toLowerCase());
      if (oldMatch) {
        return {
          ...sec,
          cue: oldMatch.cue,
          speedMultiplier: oldMatch.speedMultiplier,
        };
      }
      return sec;
    });

    const totalSec = Math.max(30, durationMin * 60 + durationSec);

    onSave({
      ...song,
      title: title.trim() || song.title,
      artist: artist.trim() || 'Unbekannt',
      originalKey: originalKey.trim() || song.originalKey,
      bpm: Math.max(40, Math.min(240, Number(bpm) || 100)),
      durationSeconds: totalSec,
      notes: notes.trim(),
      sections: mergedSections,
      rawSource: sheetText,
      updatedAt: Date.now(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-white/[0.1] bg-[#161412] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-base font-semibold text-[#f5f0e8]">Song bearbeiten</h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.07] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Titel</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Künstler / Band</label>
              <input
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Original-Tonart</label>
              <input
                value={originalKey}
                onChange={(e) => setOriginalKey(e.target.value)}
                placeholder="z. B. G, Am"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">BPM</label>
              <input
                type="number"
                min={40}
                max={240}
                value={bpm}
                onChange={(e) => setBpm(parseInt(e.target.value, 10) || 100)}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Song-Dauer (Auto-Scroll)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-400"
                />
                <span className="text-zinc-500 font-bold">:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={durationSec}
                  onChange={(e) =>
                    setDurationSec(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))
                  }
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Allgemeine Performance-Notiz (Strumming, Intro, Einzählen)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="z. B. Strumming: D DU UDU • Ich zähle 4 Takte ein"
              className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-zinc-400">
                Chord Sheet (Akkorde über Text oder ChordPro `[G]Text`)
              </label>
              {reusableSections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-500">Abschnitt einfügen:</span>
                  {reusableSections.map((sec) => (
                    <button
                      key={sec.name}
                      type="button"
                      onClick={() => insertSectionBlock(sec.block)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-[#f5a623]/20 text-[11px] font-medium text-[#e5ded3] hover:text-[#f5a623] transition"
                    >
                      <Plus className="w-3 h-3" />
                      {sec.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <textarea
              ref={textareaRef}
              value={sheetText}
              onChange={(e) => setSheetText(e.target.value)}
              rows={16}
              spellCheck={false}
              className="w-full rounded-xl bg-zinc-900 border border-zinc-800 p-4 font-sheet text-sm leading-relaxed text-zinc-100 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-zinc-800 bg-zinc-900/40">
          {onDelete ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`„${song.title}“ wirklich endgültig löschen?`)) {
                  onDelete(song.id);
                  onClose();
                }
              }}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-400 hover:bg-rose-500/15 transition"
            >
              <Trash2 className="w-4 h-4" />
              Song löschen
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-amber-400 text-zinc-950 hover:bg-amber-300 transition"
            >
              <Save className="w-4 h-4" />
              Änderungen speichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
