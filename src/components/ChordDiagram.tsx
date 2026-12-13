import React from 'react';
import { getChordVoicing } from '../utils/chordDiagrams';

interface ChordDiagramProps {
  chord: string;
  isDark: boolean;
}

export const ChordDiagram: React.FC<ChordDiagramProps> = ({ chord, isDark }) => {
  const voicing = getChordVoicing(chord);

  if (!voicing) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-xl border px-3 py-2 min-w-[74px] ${
          isDark
            ? 'bg-[#141210] border-white/[0.07] text-[#f5a623]'
            : 'bg-white border-black/10 text-amber-700'
        }`}
      >
        <span className="font-sheet text-xs font-bold">{chord}</span>
        <span className="text-[10px] text-[#8e8579] mt-1">—</span>
      </div>
    );
  }

  const playedFrets = voicing.frets.filter((f) => f > 0);
  const maxFret = playedFrets.length > 0 ? Math.max(...playedFrets) : 4;
  const minFret = playedFrets.length > 0 ? Math.min(...playedFrets) : 1;
  const baseFret = maxFret <= 4 ? 1 : minFret;

  // SVG layout coordinates (6 strings x 4 frets) — compact so 4-5 diagrams fit cleanly on phones
  const width = 66;
  const height = 66;
  const left = 12;
  const top = 14;
  const stringGap = 8.6; // 5 gaps = 43px
  const fretGap = 11.5; // 4 frets = 46px
  const gridWidth = stringGap * 5;
  const gridHeight = fretGap * 4;

  const lineColor = isDark ? 'rgba(245, 240, 232, 0.22)' : 'rgba(28, 25, 22, 0.22)';
  const nutColor = isDark ? '#f5f0e8' : '#1c1916';
  const dotColor = isDark ? '#f5a623' : '#b45309';
  const mutedColor = isDark ? '#787066' : '#78716c';

  return (
    <div
      className={`shrink-0 flex flex-col items-center rounded-xl border px-1.5 pt-1.5 pb-1 select-none ${
        isDark
          ? 'bg-[#141210] border-white/[0.08]'
          : 'bg-white border-black/10'
      }`}
    >
      <span
        className={`font-sheet text-[11px] sm:text-xs font-bold leading-none mb-0.5 ${
          isDark ? 'text-[#f5a623]' : 'text-amber-700'
        }`}
      >
        {chord}
      </span>

      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={`Griffbild für ${chord}`}
      >
        {/* Base fret label when > 1 */}
        {baseFret > 1 && (
          <text
            x={left - 4}
            y={top + fretGap * 0.72}
            textAnchor="end"
            fontSize="8.5"
            fontWeight="600"
            fill={mutedColor}
            fontFamily="ui-monospace, monospace"
          >
            {baseFret}
          </text>
        )}

        {/* Top nut or regular fret wire */}
        <line
          x1={left}
          y1={top}
          x2={left + gridWidth}
          y2={top}
          stroke={baseFret === 1 ? nutColor : lineColor}
          strokeWidth={baseFret === 1 ? 2.6 : 1}
          strokeLinecap="round"
        />

        {/* Horizontal frets 1..4 */}
        {[1, 2, 3, 4].map((f) => (
          <line
            key={`f_${f}`}
            x1={left}
            y1={top + f * fretGap}
            x2={left + gridWidth}
            y2={top + f * fretGap}
            stroke={lineColor}
            strokeWidth={1}
          />
        ))}

        {/* Vertical strings 0..5 */}
        {[0, 1, 2, 3, 4, 5].map((s) => (
          <line
            key={`s_${s}`}
            x1={left + s * stringGap}
            y1={top}
            x2={left + s * stringGap}
            y2={top + gridHeight}
            stroke={lineColor}
            strokeWidth={s < 2 ? 1.2 : 0.95}
          />
        ))}

        {/* Barre bar if applicable */}
        {voicing.barre && voicing.barre.fret >= baseFret && voicing.barre.fret < baseFret + 4 && (
          <rect
            x={left + voicing.barre.fromString * stringGap - 3.5}
            y={top + (voicing.barre.fret - baseFret + 0.5) * fretGap - 3.5}
            width={(voicing.barre.toString - voicing.barre.fromString) * stringGap + 7}
            height={7}
            rx={3.5}
            fill={dotColor}
          />
        )}

        {/* Open (o), Muted (x), and Finger Dots */}
        {voicing.frets.map((fret, stringIdx) => {
          const cx = left + stringIdx * stringGap;
          if (fret === -1) {
            return (
              <g key={`m_${stringIdx}`} stroke={mutedColor} strokeWidth={1.3} strokeLinecap="round">
                <line x1={cx - 2.5} y1={top - 9.5} x2={cx + 2.5} y2={top - 4.5} />
                <line x1={cx + 2.5} y1={top - 9.5} x2={cx - 2.5} y2={top - 4.5} />
              </g>
            );
          }
          if (fret === 0) {
            return (
              <circle
                key={`o_${stringIdx}`}
                cx={cx}
                cy={top - 7}
                r={2.8}
                fill="none"
                stroke={mutedColor}
                strokeWidth={1.3}
              />
            );
          }
          const relFret = fret - baseFret + 1;
          if (relFret < 1 || relFret > 4) return null;
          // Skip individual dot if already covered by barre on the exact same fret
          if (
            voicing.barre &&
            voicing.barre.fret === fret &&
            stringIdx >= voicing.barre.fromString &&
            stringIdx <= voicing.barre.toString
          ) {
            return null;
          }
          const cy = top + (relFret - 0.5) * fretGap;
          return <circle key={`d_${stringIdx}`} cx={cx} cy={cy} r={3.8} fill={dotColor} />;
        })}
      </svg>
    </div>
  );
};
