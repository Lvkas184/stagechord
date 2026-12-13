import React, { useState } from 'react';
import { X, Trash2, Sparkles, Gauge } from 'lucide-react';
import { Cue, CueColor } from '../types/song';

interface CueEditorModalProps {
  title: string;
  initialCue?: Cue;
  initialSpeedMultiplier?: number;
  allowSpeedMultiplier?: boolean;
  onSave: (cue: Cue | undefined, speedMultiplier?: number) => void;
  onClose: () => void;
}

const CUE_PRESETS: { text: string; color: CueColor }[] = [
  { text: 'STOPP!', color: 'red' },
  { text: 'Drum Fill', color: 'amber' },
  { text: 'Nur Westerngitarre', color: 'cyan' },
  { text: '2x Chorus', color: 'purple' },
  { text: 'Band steigt ein!', color: 'emerald' },
  { text: 'Leiser / Dynamik runter', color: 'cyan' },
  { text: 'Achtung Übergang', color: 'amber' },
  { text: 'Ritardando / Schluss', color: 'red' },
];

const COLOR_OPTIONS: { id: CueColor; label: string; dot: string; activeBg: string }[] = [
  { id: 'amber', label: 'Band / Dynamik', dot: 'bg-amber-400', activeBg: 'bg-amber-500/20 border-amber-400 text-amber-200' },
  { id: 'red', label: 'Stopp / Achtung', dot: 'bg-rose-500', activeBg: 'bg-rose-500/20 border-rose-400 text-rose-200' },
  { id: 'cyan', label: 'Gitarre / Ruhig', dot: 'bg-cyan-400', activeBg: 'bg-cyan-500/20 border-cyan-400 text-cyan-200' },
  { id: 'purple', label: 'Gesang / Struktur', dot: 'bg-purple-400', activeBg: 'bg-purple-500/20 border-purple-400 text-purple-200' },
  { id: 'emerald', label: 'Einsatz / Go', dot: 'bg-emerald-400', activeBg: 'bg-emerald-500/20 border-emerald-400 text-emerald-200' },
];

export const CueEditorModal: React.FC<CueEditorModalProps> = ({
  title,
  initialCue,
  initialSpeedMultiplier,
  allowSpeedMultiplier = false,
  onSave,
  onClose,
}) => {
  const [text, setText] = useState(initialCue?.text ?? '');
  const [color, setColor] = useState<CueColor>(initialCue?.color ?? 'amber');
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(initialSpeedMultiplier ?? 1.0);

  const handleSave = () => {
    const trimmed = text.trim();
    const cue: Cue | undefined = trimmed
      ? { id: initialCue?.id ?? `cue_${Date.now().toString(36)}`, text: trimmed, color }
      : undefined;
    const normalizedSpeed =
      allowSpeedMultiplier && Math.abs(speedMultiplier - 1.0) >= 0.04 ? Number(speedMultiplier.toFixed(2)) : undefined;
    onSave(cue, normalizedSpeed);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#161412] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-base font-semibold text-[#f5f0e8]">{title}</h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.07] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">
              Cue / Hinweis für die Bühne
            </label>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder='z. B. "Drum Fill", "STOPP!", "2x Chorus"...'
              autoFocus
              className="w-full rounded-xl bg-zinc-900 border border-zinc-700/80 px-4 py-3 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <span className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">
              Schnellauswahl
            </span>
            <div className="flex flex-wrap gap-2">
              {CUE_PRESETS.map((preset) => (
                <button
                  key={preset.text}
                  type="button"
                  onClick={() => {
                    setText(preset.text);
                    setColor(preset.color);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-amber-400/60 hover:text-amber-200 transition"
                >
                  {preset.text}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">
              Farbe
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColor(opt.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition ${
                    color === opt.id
                      ? opt.activeBg
                      : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${opt.dot}`} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {allowSpeedMultiplier && (
            <div className="pt-2 border-t border-zinc-800/80">
              <div className="flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-400">
                  <Gauge className="w-3.5 h-3.5 text-amber-400" />
                  Sektions-Scroll-Tempo
                </span>
                <span className="text-sm font-mono font-semibold text-amber-300">
                  {speedMultiplier.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.6}
                step={0.05}
                value={speedMultiplier}
                onChange={(e) => setSpeedMultiplier(parseFloat(e.target.value))}
                className="w-full accent-amber-400"
              />
              <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                <span>0.5x (langsamer, z. B. Outro)</span>
                <button
                  type="button"
                  onClick={() => setSpeedMultiplier(1.0)}
                  className="text-zinc-400 hover:text-amber-300 underline"
                >
                  1.0x Normal
                </button>
                <span>1.6x (schneller)</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-zinc-800/80 bg-zinc-900/40">
          {initialCue ? (
            <button
              type="button"
              onClick={() => {
                onSave(undefined, undefined);
                onClose();
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium text-rose-400 hover:bg-rose-500/15 transition"
            >
              <Trash2 className="w-4 h-4" />
              Entfernen
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-amber-400 text-zinc-950 hover:bg-amber-300 transition"
            >
              Speichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
