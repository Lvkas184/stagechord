# StageChord — Project Rules

## Purpose
Offline-first iPad PWA songbook tailored for a single singer + acoustic guitar player performing in a band (no foot pedals, hands-free smart auto-scroll, Ultimate Guitar Copy/Paste & PDF import, Transpose/Capo, Setlists, Stage Mode, Band Cues).

## Architecture & Conventions
- **Stack**: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, `vite-plugin-pwa`, `pdfjs-dist` (bundled offline worker), `lucide-react`.
- **Storage**: 100% client-side (`localStorage`) + JSON backup export/import. Never require an account or backend server.
- **UI / iPad Design**:
  - High-contrast warm dark stage theme (`#0b0d11` + amber `#fbbf24` chords + crisp off-white lyrics) and outdoor daylight theme.
  - Generous touch targets (`>= 40px`) for iPad fingers on stage.
  - Zero layout shift during auto-scroll, transposition, or capo switching.
  - Monospace chord-over-lyrics alignment (`font-sheet`) so chords never drift.
- **Verification before completion**:
  - Run `npm test` (unit tests for `chords.ts` and `ugParser.ts`).
  - Run `npm run build` (`tsc -b && vite build` including PWA service worker generation).
  - Verify visually in a browser at iPad viewport dimensions.
