import type { SongSection } from '../types/song.ts';

export interface ScrollSpeedInput {
  maxScroll: number;
  songDurationSeconds: number;
  songSpeedMultiplier: number;
  currentSection: SongSection | null;
  currentSectionHeightPx: number;
  sectionGapPx?: number;
}

/**
 * Computes pixels-per-second for smooth Auto-Scroll.
 * - If the active section was calibrated during rehearsal (`calibratedSeconds`),
 *   scrolls that exact section height over its real measured duration (scaled by live multiplier).
 * - Otherwise derives base speed from total song height / songDurationSeconds
 *   and applies both global and per-section multipliers.
 */
export function computeScrollPxPerSecond({
  maxScroll,
  songDurationSeconds,
  songSpeedMultiplier,
  currentSection,
  currentSectionHeightPx,
  sectionGapPx = 36,
}: ScrollSpeedInput): number {
  const safeMult = Math.max(0.25, songSpeedMultiplier);

  if (
    currentSection?.calibratedSeconds &&
    currentSection.calibratedSeconds > 0 &&
    currentSectionHeightPx > 0
  ) {
    const calibratedPxPerSec =
      (currentSectionHeightPx + sectionGapPx) / currentSection.calibratedSeconds;
    const secMult = currentSection.speedMultiplier ?? 1.0;
    // Safety clamp (max 95 px/s) so a mis-calibrated or merged section can never shoot off-screen
    return Math.min(95, calibratedPxPerSec * safeMult * secMult);
  }

  const basePxPerSec = maxScroll / Math.max(30, songDurationSeconds);
  const secMult = currentSection?.speedMultiplier ?? 1.0;
  return basePxPerSec * safeMult * secMult;
}
