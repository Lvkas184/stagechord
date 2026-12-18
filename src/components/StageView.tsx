import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  Pencil,
  Tag,
  Sun,
  Moon,
  Columns2,
  Rows3,
  Menu,
  Minus,
  Plus,
  Timer,
  Eye,
  Music2,
  Activity,
  Check,
  X,
  ListMusic,
  ListPlus,
  ChevronUp,
  ChevronDown,
  MoveHorizontal,
} from 'lucide-react';
import {
  CollectionKind,
  Cue,
  CueColor,
  DisplaySettings,
  Setlist,
  Song,
  SongLine,
  SongSection,
} from '../types/song';
import {
  formatDuration,
  getBandKey,
  getGuitarShapeKey,
  getPlayedChord,
} from '../utils/chords';
import { computeScrollPxPerSecond } from '../utils/autoscroll';
import { extractOrderedUniqueChords } from '../utils/chordDiagrams';
import { useWakeLock } from '../hooks/useWakeLock';
import { CueEditorModal } from './CueEditorModal';
import { SongEditorModal } from './SongEditorModal';
import { ChordDiagram } from './ChordDiagram';

interface StageViewProps {
  song: Song;
  activeSetlist: Setlist | null;
  allSongs: Song[];
  allSetlists: Setlist[];
  display: DisplaySettings;
  stageMode: boolean;
  onToggleStageMode: () => void;
  onOpenSidebar: () => void;
  onGoHome: () => void;
  onUpdateDisplay: (updater: (prev: DisplaySettings) => DisplaySettings) => void;
  onUpdateSong: (songId: string, updater: (song: Song) => Song) => void;
  onDeleteSong: (songId: string) => void;
  onCreateSetlist: (name: string, description?: string, kind?: CollectionKind) => Setlist;
  onUpdateSetlist: (setlistId: string, updater: (sl: Setlist) => Setlist) => void;
  onSelectSong: (songId: string, setlistId?: string | null) => void;
}

const CUE_STYLES: Record<CueColor, { dot: string; dark: string; light: string }> = {
  amber: {
    dot: 'bg-[#f5a623]',
    dark: 'text-[#f5c878] bg-[#f5a623]/12 border-[#f5a623]/30',
    light: 'text-amber-900 bg-amber-100/90 border-amber-300',
  },
  red: {
    dot: 'bg-rose-400',
    dark: 'text-rose-200 bg-rose-500/14 border-rose-400/35',
    light: 'text-rose-900 bg-rose-100 border-rose-300',
  },
  cyan: {
    dot: 'bg-sky-400',
    dark: 'text-sky-200 bg-sky-500/12 border-sky-400/30',
    light: 'text-sky-900 bg-sky-100 border-sky-300',
  },
  purple: {
    dot: 'bg-violet-400',
    dark: 'text-violet-200 bg-violet-500/14 border-violet-400/30',
    light: 'text-violet-900 bg-violet-100 border-violet-300',
  },
  emerald: {
    dot: 'bg-emerald-400',
    dark: 'text-emerald-200 bg-emerald-500/12 border-emerald-400/30',
    light: 'text-emerald-900 bg-emerald-100 border-emerald-300',
  },
};

function renderAlignedChordLine(
  line: Extract<SongLine, { type: 'chords-lyrics' | 'chords-only' }>,
  transpose: number,
  capo: number,
  useFlats: boolean,
  originalCapo = 0
): string {
  let out = '';
  for (const pos of line.chords) {
    const displayed = getPlayedChord(pos.chord, transpose, capo, useFlats, originalCapo);
    const targetCol = Math.max(pos.index, out.length === 0 ? 0 : out.length + 1);
    if (targetCol > out.length) {
      out += ' '.repeat(targetCol - out.length);
    }
    out += displayed;
  }
  return out;
}

export const StageView: React.FC<StageViewProps> = ({
  song,
  activeSetlist,
  allSongs,
  allSetlists,
  display,
  stageMode,
  onToggleStageMode,
  onOpenSidebar,
  onGoHome,
  onUpdateDisplay,
  onUpdateSong,
  onDeleteSong,
  onCreateSetlist,
  onUpdateSetlist,
  onSelectSong,
}) => {
  const isDark = display.theme === 'dark';

  const [openPopover, setOpenPopover] = useState<'key' | 'display' | 'setlist' | null>(null);
  const [newQuickSetlistName, setNewQuickSetlistName] = useState('');
  const [showSetlistDrawer, setShowSetlistDrawer] = useState(false);
  const [showSongEditor, setShowSongEditor] = useState(false);
  const [cueEditMode, setCueEditMode] = useState(false);
  const [chordNudgeMode, setChordNudgeMode] = useState(false);
  const [selectedChordTarget, setSelectedChordTarget] = useState<{
    sectionId: string;
    lineId: string;
    chordIdx: number;
  } | null>(null);
  const [cueModalTarget, setCueModalTarget] = useState<
    | { kind: 'section'; sectionId: string; sectionName: string; cue?: Cue; speedMultiplier?: number }
    | { kind: 'line'; sectionId: string; lineId: string; cue?: Cue }
    | null
  >(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scrollFloatRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const lastProgrammaticScrollTopRef = useRef<number>(0);
  const userTouchingRef = useRef<boolean>(false);
  const manualCooldownUntilRef = useRef<number>(0);
  const pinchStateRef = useRef<{ initialDist: number; initialFontSize: number } | null>(null);
  const fontSizeRef = useRef<number>(display.fontSize);
  const lastPinchEndRef = useRef<number>(0);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  useEffect(() => {
    fontSizeRef.current = display.fontSize;
  }, [display.fontSize]);

  const [pinchFontPreview, setPinchFontPreview] = useState<number | null>(null);
  const [isScrolling, setIsScrolling] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(
    song.sections[0]?.id ?? null
  );
  const [activeSectionSpeed, setActiveSectionSpeed] = useState<number>(1.0);
  const activeSectionIdRef = useRef<string | null>(activeSectionId);
  const activeSectionSpeedRef = useRef<number>(activeSectionSpeed);

  useEffect(() => {
    activeSectionIdRef.current = activeSectionId;
  }, [activeSectionId]);

  useEffect(() => {
    activeSectionSpeedRef.current = activeSectionSpeed;
  }, [activeSectionSpeed]);

  // Rehearsal Section Calibration ("Proben-Kalibrierung" & Quick Section Tempo Tuner)
  const [showTempoTuner, setShowTempoTuner] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [calSectionIndex, setCalSectionIndex] = useState(0);
  const [calSectionStartMs, setCalSectionStartMs] = useState<number | null>(null);
  const [calElapsedSec, setCalElapsedSec] = useState(0);
  const [calTimings, setCalTimings] = useState<Record<string, number>>({});
  const [calSavedNotice, setCalSavedNotice] = useState<string | null>(null);

  const isSongCalibrated = useMemo(
    () => song.sections.some((s) => Boolean(s.calibratedSeconds && s.calibratedSeconds > 0)),
    [song.sections]
  );

  const wakeLocked = useWakeLock(stageMode || isScrolling || countdown !== null || calibrating);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0d0c0b' : '#f7f4ee');
    }
  }, [isDark]);

  const updateProgressBar = useCallback((el: HTMLDivElement) => {
    const bar = progressBarRef.current;
    if (!bar) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100));
    bar.style.width = `${pct.toFixed(1)}%`;
  }, []);

  useEffect(() => {
    setIsScrolling(false);
    setCountdown(null);
    setCalibrating(false);
    setCalSectionStartMs(null);
    setCalElapsedSec(0);
    setCalTimings({});
    setActiveSectionId(song.sections[0]?.id ?? null);
    setActiveSectionSpeed(song.sections[0]?.speedMultiplier ?? 1.0);
    scrollFloatRef.current = 0;
    lastProgrammaticScrollTopRef.current = 0;
    if (progressBarRef.current) progressBarRef.current.style.width = '0%';
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [song.id]);

  // Live stopwatch while calibrating during rehearsal
  useEffect(() => {
    if (!calibrating || calSectionStartMs === null) return;
    const interval = window.setInterval(() => {
      setCalElapsedSec((Date.now() - calSectionStartMs) / 1000);
    }, 100);
    return () => window.clearInterval(interval);
  }, [calibrating, calSectionStartMs]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      setIsScrolling(true);
      return;
    }
    const t = window.setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const detectCurrentSection = useCallback(
    (container: HTMLDivElement): SongSection | null => {
      const containerRect = container.getBoundingClientRect();
      // Anchor right near the top of the sheet viewport (52px) so scrolling past
      // Griffbilder & Notes to place Intro at the top NEVER skips Intro's calibrated time!
      const guideY = containerRect.top + 52;
      let current: SongSection | null = song.sections[0] ?? null;

      for (const sec of song.sections) {
        const el = sectionRefs.current[sec.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= guideY) {
          current = sec;
        } else {
          break;
        }
      }
      return current;
    },
    [song.sections]
  );

  // Yield Auto-Scroll immediately whenever the user touches, drags, or wheels the sheet
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const onUserTouchStart = () => {
      userTouchingRef.current = true;
      scrollFloatRef.current = el.scrollTop;
    };
    const onUserTouchEnd = () => {
      userTouchingRef.current = false;
      scrollFloatRef.current = el.scrollTop;
      // Let iOS/iPadOS momentum deceleration finish smoothly before Auto-Scroll resumes
      manualCooldownUntilRef.current = performance.now() + 650;
    };
    const onUserWheel = () => {
      scrollFloatRef.current = el.scrollTop;
      manualCooldownUntilRef.current = performance.now() + 450;
    };

    el.addEventListener('touchstart', onUserTouchStart, { passive: true });
    el.addEventListener('touchend', onUserTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onUserTouchEnd, { passive: true });
    el.addEventListener('wheel', onUserWheel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onUserTouchStart);
      el.removeEventListener('touchend', onUserTouchEnd);
      el.removeEventListener('touchcancel', onUserTouchEnd);
      el.removeEventListener('wheel', onUserWheel);
    };
  }, []);

  useEffect(() => {
    if (!isScrolling) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastFrameRef.current = null;
      return;
    }

    const container = scrollContainerRef.current;
    if (!container) return;

    scrollFloatRef.current = container.scrollTop;
    lastProgrammaticScrollTopRef.current = container.scrollTop;
    lastFrameRef.current = performance.now();

    const step = (now: number) => {
      const el = scrollContainerRef.current;
      if (!el) return;

      const dt = Math.min(0.1, (now - (lastFrameRef.current ?? now)) / 1000);
      lastFrameRef.current = now;

      // If user is manually scrolling or iOS momentum is still gliding, DO NOT fight scrollTop!
      // Just track the user's current position so Auto-Scroll resumes seamlessly right from there.
      if (userTouchingRef.current || now < manualCooldownUntilRef.current) {
        scrollFloatRef.current = el.scrollTop;
        lastProgrammaticScrollTopRef.current = el.scrollTop;
        updateProgressBar(el);
        rafRef.current = requestAnimationFrame(step);
        return;
      }

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll <= 0 || el.scrollTop >= maxScroll - 1) {
        setIsScrolling(false);
        updateProgressBar(el);
        return;
      }

      const currentSec = detectCurrentSection(el);
      const secMult = currentSec?.speedMultiplier ?? 1.0;
      if (currentSec && currentSec.id !== activeSectionIdRef.current) {
        activeSectionIdRef.current = currentSec.id;
        setActiveSectionId(currentSec.id);
      }
      if (Math.abs(secMult - activeSectionSpeedRef.current) >= 0.01) {
        activeSectionSpeedRef.current = secMult;
        setActiveSectionSpeed(secMult);
      }

      const secEl = currentSec ? sectionRefs.current[currentSec.id] : null;
      const effectivePxPerSec = computeScrollPxPerSecond({
        maxScroll,
        songDurationSeconds: song.durationSeconds,
        songSpeedMultiplier: song.scrollSpeedMultiplier,
        currentSection: currentSec,
        currentSectionHeightPx: secEl?.offsetHeight ?? 0,
        sectionGapPx: 36,
      });

      scrollFloatRef.current = Math.min(maxScroll, scrollFloatRef.current + effectivePxPerSec * dt);
      el.scrollTop = scrollFloatRef.current;
      lastProgrammaticScrollTopRef.current = el.scrollTop;
      updateProgressBar(el);

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [isScrolling, song.durationSeconds, song.scrollSpeedMultiplier, detectCurrentSection, updateProgressBar]);

  const handleManualScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;

    updateProgressBar(el);

    // Detect genuine manual/momentum scroll (differs from our last programmatic write)
    const diffFromAuto = Math.abs(el.scrollTop - lastProgrammaticScrollTopRef.current);
    if (userTouchingRef.current || diffFromAuto > 3) {
      scrollFloatRef.current = el.scrollTop;
      lastProgrammaticScrollTopRef.current = el.scrollTop;
      if (isScrolling) {
        // Keep yielding while native momentum is moving; seamlessly resume once settled
        manualCooldownUntilRef.current = performance.now() + 350;
      }
      const sec = detectCurrentSection(el);
      if (sec) {
        if (sec.id !== activeSectionIdRef.current) {
          activeSectionIdRef.current = sec.id;
          setActiveSectionId(sec.id);
        }
        const secMult = sec.speedMultiplier ?? 1.0;
        if (Math.abs(secMult - activeSectionSpeedRef.current) >= 0.01) {
          activeSectionSpeedRef.current = secMult;
          setActiveSectionSpeed(secMult);
        }
      }
    }
  };

  const toggleAutoScroll = useCallback(() => {
    setOpenPopover(null);
    if (countdown !== null) {
      setCountdown(null);
      return;
    }
    if (isScrolling) {
      setIsScrolling(false);
      return;
    }

    if (display.autoScrollCountdownSeconds > 0) {
      setCountdown(display.autoScrollCountdownSeconds);
    } else {
      setIsScrolling(true);
    }
  }, [countdown, isScrolling, display.autoScrollCountdownSeconds]);

  const saveSectionCalibration = useCallback(
    (sectionId: string, seconds: number) => {
      onUpdateSong(song.id, (s) => {
        const nextSections = s.sections.map((sec) =>
          sec.id === sectionId ? { ...sec, calibratedSeconds: seconds } : sec
        );
        const allCalibrated = nextSections.every(
          (sec) => sec.calibratedSeconds && sec.calibratedSeconds > 0
        );
        const totalCalibrated = Math.round(
          nextSections.reduce((acc, sec) => acc + (sec.calibratedSeconds ?? 0), 0)
        );
        return {
          ...s,
          durationSeconds: allCalibrated ? Math.max(30, totalCalibrated) : s.durationSeconds,
          scrollSpeedMultiplier: allCalibrated ? 1.0 : s.scrollSpeedMultiplier,
          sections: nextSections,
        };
      });
    },
    [onUpdateSong, song.id]
  );

  const startCalibration = (fromIndex?: number) => {
    if (song.sections.length === 0) return;
    const activeIdx = song.sections.findIndex((s) => s.id === activeSectionId);
    const startIdx =
      typeof fromIndex === 'number' && fromIndex >= 0 && fromIndex < song.sections.length
        ? fromIndex
        : activeIdx >= 0
        ? activeIdx
        : 0;
    setIsScrolling(false);
    setCountdown(null);
    setOpenPopover(null);
    setCalibrating(true);
    setCalSectionIndex(startIdx);
    setCalTimings({});
    setCalElapsedSec(0);
    setCalSectionStartMs(Date.now());
    jumpToSection(song.sections[startIdx].id);
  };

  const switchCalibrationSection = (index: number) => {
    if (index < 0 || index >= song.sections.length) return;
    setCalSectionIndex(index);
    setCalElapsedSec(0);
    setCalSectionStartMs(Date.now());
    jumpToSection(song.sections[index].id);
  };

  const restartCurrentCalibrationSection = () => {
    setCalElapsedSec(0);
    setCalSectionStartMs(Date.now());
  };

  const advanceCalibration = useCallback(() => {
    if (!calibrating || calSectionStartMs === null) return;
    const currentSec = song.sections[calSectionIndex];
    if (!currentSec) return;

    const elapsed = Math.max(2, Math.round((Date.now() - calSectionStartMs) / 100) / 10);
    // Save every finished section IMMEDIATELY so stopping mid-song never loses progress!
    saveSectionCalibration(currentSec.id, elapsed);

    const updatedTimings = { ...calTimings, [currentSec.id]: elapsed };
    const nextIdx = calSectionIndex + 1;

    if (nextIdx < song.sections.length) {
      setCalTimings(updatedTimings);
      setCalSectionIndex(nextIdx);
      setCalSectionStartMs(Date.now());
      setCalElapsedSec(0);
      jumpToSection(song.sections[nextIdx].id);
    } else {
      setCalibrating(false);
      setCalSectionStartMs(null);
      const count = Object.keys(updatedTimings).length;
      setCalSavedNotice(`${count} Sektion${count === 1 ? '' : 'en'} kalibriert`);
      window.setTimeout(() => setCalSavedNotice(null), 4000);
    }
  }, [calibrating, calSectionStartMs, song.sections, calSectionIndex, calTimings, saveSectionCalibration]);

  const cancelCalibration = () => {
    const savedCount = Object.keys(calTimings).length;
    setCalibrating(false);
    setCalSectionStartMs(null);
    setCalElapsedSec(0);
    if (savedCount > 0) {
      setCalSavedNotice(`${savedCount} fertige Sektion${savedCount === 1 ? '' : 'en'} gespeichert`);
      window.setTimeout(() => setCalSavedNotice(null), 4000);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSongEditor || cueModalTarget) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (calibrating && (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight')) {
        e.preventDefault();
        advanceCalibration();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        toggleAutoScroll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleAutoScroll, showSongEditor, cueModalTarget, calibrating, advanceCalibration]);

  const scrollToTop = () => {
    setIsScrolling(false);
    setCountdown(null);
    scrollFloatRef.current = 0;
    lastProgrammaticScrollTopRef.current = 0;
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (progressBarRef.current) progressBarRef.current.style.width = '0%';
  };

  const jumpToSection = (sectionId: string) => {
    const container = scrollContainerRef.current;
    const targetEl = sectionRefs.current[sectionId];
    if (!container || !targetEl) return;
    const offset = Math.max(0, targetEl.offsetTop - 20);
    scrollFloatRef.current = offset;
    lastProgrammaticScrollTopRef.current = offset;
    // Give smooth scroll animation time to land before Auto-Scroll resumes from the new section
    manualCooldownUntilRef.current = performance.now() + 550;
    container.scrollTo({ top: offset, behavior: 'smooth' });
    activeSectionIdRef.current = sectionId;
    setActiveSectionId(sectionId);
  };

  const setlistNav = useMemo(() => {
    if (!activeSetlist) return null;
    const idx = activeSetlist.songIds.indexOf(song.id);
    if (idx === -1) return null;
    const prevId = idx > 0 ? activeSetlist.songIds[idx - 1] : null;
    const nextId = idx < activeSetlist.songIds.length - 1 ? activeSetlist.songIds[idx + 1] : null;
    const nextSong = nextId ? allSongs.find((s) => s.id === nextId) ?? null : null;
    return {
      index: idx,
      total: activeSetlist.songIds.length,
      prevId,
      nextId,
      nextSong,
    };
  }, [activeSetlist, song.id, allSongs]);

  const bandKey = getBandKey(song.originalKey, song.transpose, song.useFlats);
  const guitarShapeKey = getGuitarShapeKey(song.originalKey, song.transpose, song.capo, song.useFlats);
  const orderedChords = useMemo(() => extractOrderedUniqueChords(song), [song]);

  // Compute ideal font size so the longest line fits cleanly without wrapping
  const fitFontToScreenWidth = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const origCapo = song.originalCapo ?? 0;
    let maxChars = 28;
    for (const sec of song.sections) {
      for (const line of sec.lines) {
        if (line.type === 'chords-lyrics') {
          const chordStr = renderAlignedChordLine(
            line,
            song.transpose,
            song.capo,
            song.useFlats,
            origCapo
          );
          maxChars = Math.max(maxChars, line.lyrics.length, chordStr.length);
        } else if (line.type === 'chords-only') {
          const chordStr = renderAlignedChordLine(
            line,
            song.transpose,
            song.capo,
            song.useFlats,
            origCapo
          );
          maxChars = Math.max(maxChars, chordStr.length);
        } else if (line.type === 'lyrics-only') {
          maxChars = Math.max(maxChars, line.lyrics.length);
        }
      }
    }
    const availableWidth = Math.max(240, container.clientWidth - 40) / (display.columns === 2 ? 2.15 : 1);
    // Monospace character width is roughly 0.61 * fontSize
    const idealPx = Math.floor(availableWidth / (Math.min(maxChars, 72) * 0.61));
    const clamped = Math.min(26, Math.max(9, idealPx));
    onUpdateDisplay((d) => ({ ...d, fontSize: clamped }));
  }, [song, display.columns, onUpdateDisplay]);

  // Native non-passive 2-Finger Pinch-to-Zoom on the sheet canvas (smoothly scales fontSize 9..32px)
  // Using { passive: false } prevents mobile browsers (iOS Safari / Android Chrome) from hijacking
  // the pinch gesture into browser zoom or tab-switcher overview.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    let previewTimeout: number | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStateRef.current = {
          initialDist: Math.hypot(dx, dy),
          initialFontSize: fontSizeRef.current,
        };
        lastTapRef.current = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStateRef.current) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (pinchStateRef.current.initialDist > 10) {
          const scale = dist / pinchStateRef.current.initialDist;
          const nextSize = Math.min(
            32,
            Math.max(9, Math.round(pinchStateRef.current.initialFontSize * scale))
          );
          setPinchFontPreview(nextSize);
          if (nextSize !== fontSizeRef.current) {
            fontSizeRef.current = nextSize;
            onUpdateDisplay((d) => (d.fontSize === nextSize ? d : { ...d, fontSize: nextSize }));
          }
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchStateRef.current) {
        pinchStateRef.current = null;
        lastPinchEndRef.current = performance.now();
        if (previewTimeout !== null) window.clearTimeout(previewTimeout);
        previewTimeout = window.setTimeout(() => setPinchFontPreview(null), 500);
      }
    };

    const preventSafariGesture = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('gesturestart', preventSafariGesture, { passive: false });
    el.addEventListener('gesturechange', preventSafariGesture, { passive: false });

    return () => {
      if (previewTimeout !== null) window.clearTimeout(previewTimeout);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('gesturestart', preventSafariGesture);
      el.removeEventListener('gesturechange', preventSafariGesture);
    };
  }, [onUpdateDisplay]);

  // Require intentional Double-Tap on the sheet to toggle Auto-Scroll (prevents accidental triggers)
  const handleSheetClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (openPopover) {
      setOpenPopover(null);
      lastTapRef.current = null;
      return;
    }
    if (window.getSelection()?.toString()) {
      lastTapRef.current = null;
      return;
    }
    if (cueEditMode || chordNudgeMode) {
      lastTapRef.current = null;
      return;
    }
    const now = performance.now();
    // Ignore taps immediately after a 2-finger pinch gesture
    if (now - lastPinchEndRef.current < 450) {
      lastTapRef.current = null;
      return;
    }
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time <= 320 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 44
    ) {
      lastTapRef.current = null;
      toggleAutoScroll();
    } else {
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    }
  };

  const adjustSpeed = (delta: number) => {
    onUpdateSong(song.id, (s) => ({
      ...s,
      scrollSpeedMultiplier: Number(
        Math.min(2.5, Math.max(0.4, s.scrollSpeedMultiplier + delta)).toFixed(2)
      ),
    }));
  };

  const nudgeSelectedChord = (delta: number) => {
    if (!selectedChordTarget) return;
    const { sectionId, lineId, chordIdx } = selectedChordTarget;
    onUpdateSong(song.id, (s) => ({
      ...s,
      sections: s.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          lines: sec.lines.map((ln) => {
            if (ln.id !== lineId || (ln.type !== 'chords-lyrics' && ln.type !== 'chords-only')) {
              return ln;
            }
            const nextChords = ln.chords.map((c, idx) =>
              idx === chordIdx ? { ...c, index: Math.max(0, c.index + delta) } : c
            );
            return { ...ln, chords: nextChords };
          }),
        };
      }),
    }));
  };

  const renderInteractiveChordLine = (
    sectionId: string,
    line: Extract<SongLine, { type: 'chords-lyrics' | 'chords-only' }>
  ) => {
    const origCapo = song.originalCapo ?? 0;
    const elements: React.ReactNode[] = [];
    let cursor = 0;

    line.chords.forEach((pos, idx) => {
      const displayed = getPlayedChord(
        pos.chord,
        song.transpose,
        song.capo,
        song.useFlats,
        origCapo
      );
      const targetCol = Math.max(pos.index, cursor === 0 ? 0 : cursor + 1);
      if (targetCol > cursor) {
        elements.push(<span key={`sp_${idx}`}>{' '.repeat(targetCol - cursor)}</span>);
      }
      const isSelected =
        selectedChordTarget?.sectionId === sectionId &&
        selectedChordTarget?.lineId === line.id &&
        selectedChordTarget?.chordIdx === idx;

      elements.push(
        <button
          key={`ch_${idx}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedChordTarget({ sectionId, lineId: line.id, chordIdx: idx });
          }}
          className={`inline font-sheet font-bold rounded px-0.5 -mx-0.5 transition ${
            isSelected
              ? 'bg-[#f5a623] text-[#0d0c0b] ring-2 ring-[#f5a623]/60'
              : 'hover:bg-[#f5a623]/25'
          }`}
        >
          {displayed}
        </button>
      );
      cursor = targetCol + displayed.length;
    });

    return (
      <pre
        className={`whitespace-pre font-bold ${isDark ? 'text-[#f5a623]' : 'text-amber-700'}`}
        style={{ lineHeight: 1.25, letterSpacing: 0 }}
      >
        {elements}
      </pre>
    );
  };

  const handleSaveCue = (cue: Cue | undefined, speedMultiplier?: number) => {
    if (!cueModalTarget) return;
    if (cueModalTarget.kind === 'section') {
      onUpdateSong(song.id, (s) => ({
        ...s,
        sections: s.sections.map((sec) =>
          sec.id === cueModalTarget.sectionId ? { ...sec, cue, speedMultiplier } : sec
        ),
      }));
    } else {
      onUpdateSong(song.id, (s) => ({
        ...s,
        sections: s.sections.map((sec) =>
          sec.id === cueModalTarget.sectionId
            ? {
                ...sec,
                lines: sec.lines.map((ln) =>
                  ln.id === cueModalTarget.lineId &&
                  (ln.type === 'chords-lyrics' ||
                    ln.type === 'chords-only' ||
                    ln.type === 'lyrics-only')
                    ? { ...ln, cue }
                    : ln
                ),
              }
            : sec
        ),
      }));
    }
  };

  const renderCuePill = (cue: Cue, onClick: () => void) => {
    const style = CUE_STYLES[cue.color];
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={`inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full border text-xs font-medium transition hover:brightness-110 ${
          isDark ? style.dark : style.light
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
        {cue.text}
      </button>
    );
  };

  const effectiveDuration = Math.round(song.durationSeconds / song.scrollSpeedMultiplier);

  return (
    <div
      className={`relative h-full w-full flex flex-col transition-colors duration-200 ${
        isDark ? 'bg-[#0d0c0b] text-[#f5f0e8]' : 'bg-[#f7f4ee] text-[#1c1916]'
      }`}
    >
      {/* Quiet, Instrument-Grade Stage Header */}
      <header
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        className={`shrink-0 z-20 border-b backdrop-blur-xl transition-colors ${
          isDark
            ? 'bg-[#0d0c0b]/88 border-white/[0.07]'
            : 'bg-[#f7f4ee]/90 border-black/[0.08]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 px-3 sm:px-6 py-2 sm:py-3">
          {/* Left: Back / Menu + Song Identity */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            {!stageMode && (
              <>
                <button
                  type="button"
                  onClick={onGoHome}
                  className={`flex items-center gap-1 p-1.5 xl:px-2.5 xl:py-1.5 -ml-1 rounded-full text-xs font-medium shrink-0 transition ${
                    isDark
                      ? 'text-[#a39a8e] hover:text-[#f5f0e8] hover:bg-white/[0.06]'
                      : 'text-stone-600 hover:text-stone-950 hover:bg-black/5'
                  }`}
                  title="Zurück zur Übersicht"
                >
                  <ChevronLeft className="w-5 h-5 xl:w-4 xl:h-4" />
                  <span className="hidden xl:inline">Übersicht</span>
                </button>
                <button
                  onClick={onOpenSidebar}
                  className={`hidden md:inline-flex lg:hidden p-1.5 rounded-full shrink-0 transition ${
                    isDark ? 'text-[#a39a8e] hover:text-[#f5f0e8] hover:bg-white/[0.06]' : 'text-stone-600 hover:bg-black/5'
                  }`}
                  title="Bibliothek öffnen"
                >
                  <Menu className="w-4 h-4" />
                </button>
              </>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-[15px] sm:text-[19px] font-semibold tracking-tight truncate">
                  {song.title}
                </h2>
                {setlistNav && activeSetlist && (
                  <button
                    type="button"
                    onClick={() => setShowSetlistDrawer(true)}
                    title="Aktuelle Gig-Setlist öffnen & in der Probe umordnen"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition ${
                      isDark
                        ? 'bg-[#f5a623]/15 text-[#f5a623] hover:bg-[#f5a623]/25'
                        : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                    }`}
                  >
                    <ListMusic className="w-3 h-3 shrink-0" />
                    <span>
                      {setlistNav.index + 1} / {setlistNav.total}
                    </span>
                  </button>
                )}
              </div>
              <div
                className={`text-xs flex items-center gap-2.5 mt-0.5 min-w-0 ${
                  isDark ? 'text-[#8e8579]' : 'text-stone-500'
                }`}
              >
                <span className="truncate">{song.artist}</span>
                {song.bpm > 0 && (
                  <span className="whitespace-nowrap shrink-0">{song.bpm} BPM</span>
                )}
                {wakeLocked && (
                  <span className="hidden sm:inline whitespace-nowrap shrink-0 text-emerald-400/90 font-medium">
                    Display wach
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Focused Stage Controls (clean row on Phone, icon pills on iPad, labels on wide desktop) */}
          <div className="flex items-center justify-between sm:justify-end gap-1 sm:gap-1.5 shrink-0 overflow-x-auto no-scrollbar">
            {setlistNav && (
              <div
                className={`flex items-center rounded-full border overflow-hidden ${
                  isDark ? 'border-white/[0.09] bg-white/[0.04]' : 'border-black/10 bg-black/[0.04]'
                }`}
              >
                <button
                  type="button"
                  disabled={!setlistNav.prevId}
                  onClick={() =>
                    setlistNav.prevId && onSelectSong(setlistNav.prevId, activeSetlist?.id)
                  }
                  className="p-1.5 sm:p-2 disabled:opacity-25 hover:bg-white/[0.06] transition"
                  title="Vorheriger Song"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!setlistNav.nextId}
                  onClick={() =>
                    setlistNav.nextId && onSelectSong(setlistNav.nextId, activeSetlist?.id)
                  }
                  className="p-1.5 sm:p-2 disabled:opacity-25 hover:bg-white/[0.06] transition"
                  title="Nächster Song"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Key & Capo Segmented Pill */}
            <button
              type="button"
              onClick={() => setOpenPopover(openPopover === 'key' ? null : 'key')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full border text-xs sm:text-[13px] font-semibold whitespace-nowrap transition ${
                openPopover === 'key'
                  ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623]'
                  : isDark
                  ? 'bg-white/[0.05] border-white/[0.1] text-[#f5f0e8] hover:border-[#f5a623]/50'
                  : 'bg-white border-black/10 text-stone-900 hover:border-amber-500'
              }`}
            >
              <span className={openPopover === 'key' ? 'text-[#0d0c0b]' : 'text-[#f5a623]'}>
                {bandKey}
              </span>
              {song.capo > 0 && (
                <span
                  className={`text-[11px] font-medium pl-1.5 border-l ${
                    openPopover === 'key'
                      ? 'border-black/20 text-[#0d0c0b]'
                      : isDark
                      ? 'border-white/15 text-sky-300'
                      : 'border-black/15 text-sky-700'
                  }`}
                >
                  <span className="sm:hidden">C{song.capo}</span>
                  <span className="hidden sm:inline xl:hidden">Capo {song.capo}</span>
                  <span className="hidden xl:inline">
                    Capo {song.capo} ({guitarShapeKey})
                  </span>
                </span>
              )}
            </button>

            {/* Quick Add to Setlist */}
            {!stageMode && (
              <button
                type="button"
                onClick={() => setOpenPopover(openPopover === 'setlist' ? null : 'setlist')}
                title="Zu Setlist / Playlist hinzufügen"
                className={`flex items-center gap-1.5 p-2 xl:px-3 rounded-full border text-xs font-medium transition ${
                  openPopover === 'setlist'
                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                    : isDark
                    ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4] hover:text-[#f5f0e8]'
                    : 'bg-white border-black/10 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <ListPlus className="w-4 h-4" />
                <span className="hidden xl:inline">Setlist</span>
              </button>
            )}

            {/* Cues Mode Toggle (hidden in distraction-free Gig Mode) */}
            {!stageMode && (
              <button
                type="button"
                onClick={() => {
                  setCueEditMode((v) => !v);
                  setChordNudgeMode(false);
                  setSelectedChordTarget(null);
                }}
                title="Band-Cues & Sektions-Tempo"
                className={`flex items-center gap-1.5 p-2 xl:px-3 rounded-full border text-xs font-medium transition ${
                  cueEditMode
                    ? 'bg-violet-500 text-white border-violet-400'
                    : isDark
                    ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4] hover:text-[#f5f0e8]'
                    : 'bg-white border-black/10 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Tag className="w-4 h-4" />
                <span className="hidden xl:inline">Cues</span>
              </button>
            )}

            {/* Independent Chord Nudge Mode */}
            {!stageMode && (
              <button
                type="button"
                onClick={() => {
                  setChordNudgeMode((v) => {
                    if (v) setSelectedChordTarget(null);
                    return !v;
                  });
                  setCueEditMode(false);
                }}
                title="Einzelne Akkorde zeichengenau schieben (ohne andere zu verschieben)"
                className={`hidden sm:flex items-center gap-1.5 p-2 xl:px-3 rounded-full border text-xs font-medium transition ${
                  chordNudgeMode
                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                    : isDark
                    ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4] hover:text-[#f5f0e8]'
                    : 'bg-white border-black/10 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <MoveHorizontal className="w-4 h-4" />
                <span className="hidden xl:inline">Schieben</span>
              </button>
            )}

            {/* Display Settings */}
            <button
              type="button"
              onClick={() => setOpenPopover(openPopover === 'display' ? null : 'display')}
              title="Ansicht & Schriftgröße"
              className={`p-2 rounded-full border transition ${
                openPopover === 'display'
                  ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623]'
                  : isDark
                  ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4] hover:text-[#f5f0e8]'
                  : 'bg-white border-black/10 text-stone-700 hover:bg-stone-100'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {!stageMode && (
              <button
                type="button"
                onClick={() => setShowSongEditor(true)}
                title="Songtext bearbeiten"
                className={`p-2 rounded-full border transition ${
                  isDark
                    ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4] hover:text-[#f5f0e8]'
                    : 'bg-white border-black/10 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}

            {/* Stage Mode */}
            <button
              type="button"
              onClick={onToggleStageMode}
              title={stageMode ? 'Bühnenmodus beenden' : 'Bühnenmodus'}
              className={`flex items-center gap-1.5 p-2 xl:px-3 rounded-full border text-xs font-semibold transition ${
                stageMode
                  ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623]'
                  : isDark
                  ? 'bg-white/[0.04] border-white/[0.08] text-[#f5f0e8] hover:border-white/20'
                  : 'bg-white border-black/10 text-stone-800 hover:bg-stone-100'
              }`}
            >
              {stageMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden xl:inline">{stageMode ? 'Fertig' : 'Bühne'}</span>
            </button>
          </div>
        </div>

        {/* Minimalist Section Jump Rail */}
        {song.sections.length > 1 && (
          <div className="flex items-center gap-5 px-4 sm:px-7 overflow-x-auto no-scrollbar">
            {song.sections.map((sec, idx) => {
              const active = calibrating ? idx === calSectionIndex : sec.id === activeSectionId;
              const isCalibrated = Boolean(sec.calibratedSeconds && sec.calibratedSeconds > 0);
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() =>
                    calibrating ? switchCalibrationSection(idx) : jumpToSection(sec.id)
                  }
                  className={`relative shrink-0 pb-2.5 pt-0.5 text-xs font-medium transition ${
                    active
                      ? calibrating
                        ? 'text-emerald-400'
                        : isDark
                        ? 'text-[#f5a623]'
                        : 'text-amber-700'
                      : isDark
                      ? 'text-[#787066] hover:text-[#d5cdc2]'
                      : 'text-stone-500 hover:text-stone-900'
                  }`}
                >
                  {sec.name}
                  {calibrating && isCalibrated && (
                    <span className="ml-1 text-emerald-400 font-bold text-[10px]">✓</span>
                  )}
                  {!calibrating && sec.speedMultiplier && (
                    <span className="ml-1 opacity-75 font-sheet text-[10px]">
                      {sec.speedMultiplier}x
                    </span>
                  )}
                  {active && (
                    <span
                      className={`absolute left-0 right-0 bottom-0 h-[2px] rounded-full ${
                        calibrating ? 'bg-emerald-400' : 'bg-[#f5a623]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Add to Setlist / Playlist Popover */}
        {openPopover === 'setlist' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`popover-enter absolute right-4 sm:right-7 top-[64px] z-30 w-[310px] max-w-[calc(100vw-32px)] rounded-2xl border p-4 shadow-2xl space-y-3.5 backdrop-blur-2xl max-h-[75vh] overflow-y-auto ${
              isDark
                ? 'bg-[#1a1714]/96 border-white/[0.12] text-[#f5f0e8]'
                : 'bg-white/96 border-black/10 text-stone-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#8e8579]">
                Zu Setlist hinzufügen
              </span>
              <button
                type="button"
                onClick={() => setOpenPopover(null)}
                className="p-1 rounded-full text-[#8e8579] hover:text-[#f5f0e8]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {(() => {
              const activeGigSetlists = allSetlists.filter(
                (sl) => sl.kind !== 'playlist' && !sl.archived
              );
              const playlists = allSetlists.filter((sl) => sl.kind === 'playlist');
              const toggleInList = (slId: string) => {
                onUpdateSetlist(slId, (sl) => {
                  const exists = sl.songIds.includes(song.id);
                  return {
                    ...sl,
                    songIds: exists
                      ? sl.songIds.filter((id) => id !== song.id)
                      : [...sl.songIds, song.id],
                    updatedAt: Date.now(),
                  };
                });
              };
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#f5a623]">
                      Auftritts-Setlists
                    </div>
                    {activeGigSetlists.length === 0 ? (
                      <div className="text-xs text-[#787066]">
                        Noch keine aktive Setlist – leg unten schnell eine an.
                      </div>
                    ) : (
                      activeGigSetlists.map((sl) => {
                        const included = sl.songIds.includes(song.id);
                        return (
                          <button
                            key={sl.id}
                            type="button"
                            onClick={() => toggleInList(sl.id)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs font-medium transition ${
                              included
                                ? 'bg-[#f5a623]/15 border-[#f5a623]/45 text-[#f5a623]'
                                : isDark
                                ? 'bg-white/[0.03] border-white/[0.08] text-[#e5ded3] hover:bg-white/[0.07]'
                                : 'bg-stone-50 border-stone-200 text-stone-800 hover:bg-stone-100'
                            }`}
                          >
                            <span className="truncate">{sl.name}</span>
                            <span className="flex items-center gap-1 shrink-0 font-sheet text-[11px]">
                              <span className="opacity-70">{sl.songIds.length}</span>
                              {included ? (
                                <Check className="w-3.5 h-3.5 text-[#f5a623]" />
                              ) : (
                                <Plus className="w-3.5 h-3.5 opacity-60" />
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Quick create new gig setlist & immediately add this song */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = newQuickSetlistName.trim();
                      if (!trimmed) return;
                      const created = onCreateSetlist(trimmed, '', 'setlist');
                      onUpdateSetlist(created.id, (sl) => ({
                        ...sl,
                        songIds: [song.id],
                        updatedAt: Date.now(),
                      }));
                      setNewQuickSetlistName('');
                    }}
                    className="flex items-center gap-1.5 pt-1"
                  >
                    <input
                      type="text"
                      value={newQuickSetlistName}
                      onChange={(e) => setNewQuickSetlistName(e.target.value)}
                      placeholder="Neue Setlist + Song…"
                      className={`flex-1 min-w-0 rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#f5a623] ${
                        isDark
                          ? 'bg-white/[0.04] border-white/[0.1] text-[#f5f0e8] placeholder-[#6e665c]'
                          : 'bg-stone-50 border-stone-200 text-stone-900 placeholder-stone-400'
                      }`}
                    />
                    <button
                      type="submit"
                      disabled={!newQuickSetlistName.trim()}
                      className="px-2.5 py-1.5 rounded-xl bg-[#f5a623] text-[#0d0c0b] text-xs font-semibold disabled:opacity-35 shrink-0"
                    >
                      + Neu
                    </button>
                  </form>

                  {playlists.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                      <div className="text-[11px] font-semibold text-[#8e8579]">Playlists</div>
                      <div className="flex flex-wrap gap-1.5">
                        {playlists.map((pl) => {
                          const included = pl.songIds.includes(song.id);
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => toggleInList(pl.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition ${
                                included
                                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                                  : isDark
                                  ? 'border-white/[0.1] text-[#c9c0b4] hover:border-white/25'
                                  : 'border-stone-200 text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              {included && <Check className="w-3 h-3" />}
                              <span>{pl.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Key & Capo Popover */}
        {openPopover === 'key' && (
          <div
            className={`popover-enter absolute right-4 sm:right-7 top-[64px] z-30 w-[330px] max-w-[calc(100vw-32px)] rounded-2xl border p-4 shadow-2xl space-y-4 backdrop-blur-2xl ${
              isDark
                ? 'bg-[#1a1714]/96 border-white/[0.12] text-[#f5f0e8]'
                : 'bg-white/96 border-black/10 text-stone-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#8e8579]">Tonart & Kapodaster</span>
              {(song.transpose !== 0 || song.capo !== (song.originalCapo ?? 0)) && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSong(song.id, (s) => ({
                      ...s,
                      transpose: 0,
                      capo: s.originalCapo ?? 0,
                    }))
                  }
                  className="text-xs text-[#f5a623] hover:underline"
                >
                  Zurücksetzen
                </button>
              )}
            </div>

            <div
              className={`rounded-xl p-3 flex items-center justify-between ${
                isDark ? 'bg-white/[0.04]' : 'bg-stone-100'
              }`}
            >
              <div>
                <div className="text-[11px] text-[#8e8579]">Band klingt in</div>
                <div className="text-xl font-bold font-sheet text-[#f5a623]">{bandKey}</div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#8e8579]">
                  {song.capo > 0 ? `Du greifst (Capo ${song.capo})` : 'Du greifst'}
                </div>
                <div className="text-xl font-bold font-sheet text-sky-400">{guitarShapeKey}</div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5 text-xs">
                <span className="text-[#8e8579]">Transponieren</span>
                <span className="font-sheet font-semibold text-[#f5a623]">
                  {song.transpose > 0 ? `+${song.transpose}` : song.transpose}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSong(song.id, (s) => ({
                      ...s,
                      transpose: Math.max(-11, s.transpose - 1),
                    }))
                  }
                  className={`py-2 rounded-xl font-semibold text-sm border transition ${
                    isDark
                      ? 'bg-white/[0.04] border-white/[0.08] hover:border-[#f5a623]/50'
                      : 'bg-stone-100 border-stone-200'
                  }`}
                >
                  − 1
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSong(song.id, (s) => ({ ...s, useFlats: !s.useFlats }))}
                  className={`py-2 rounded-xl font-medium text-xs border transition ${
                    isDark
                      ? 'bg-white/[0.04] border-white/[0.08] hover:border-[#f5a623]/50'
                      : 'bg-stone-100 border-stone-200'
                  }`}
                >
                  {song.useFlats ? '♭ (Bb)' : '♯ (F#)'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSong(song.id, (s) => ({
                      ...s,
                      transpose: Math.min(11, s.transpose + 1),
                    }))
                  }
                  className={`py-2 rounded-xl font-semibold text-sm border transition ${
                    isDark
                      ? 'bg-white/[0.04] border-white/[0.08] hover:border-[#f5a623]/50'
                      : 'bg-stone-100 border-stone-200'
                  }`}
                >
                  + 1
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5 text-xs">
                <span className="text-[#8e8579]">Kapodaster</span>
                <span className="font-sheet font-semibold text-sky-400">
                  {song.capo === 0 ? 'Ohne' : `Bund ${song.capo}`}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((fret) => (
                  <button
                    key={fret}
                    type="button"
                    onClick={() => onUpdateSong(song.id, (s) => ({ ...s, capo: fret }))}
                    className={`py-2 rounded-lg text-xs font-semibold transition ${
                      song.capo === fret
                        ? 'bg-sky-400 text-[#0d0c0b]'
                        : isDark
                        ? 'bg-white/[0.05] text-[#c9c0b4] hover:bg-white/[0.1]'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {fret}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Display Popover */}
        {openPopover === 'display' && (
          <div
            className={`popover-enter absolute right-4 sm:right-7 top-[64px] z-30 w-[290px] max-w-[calc(100vw-32px)] rounded-2xl border p-4 shadow-2xl space-y-4 backdrop-blur-2xl ${
              isDark
                ? 'bg-[#1a1714]/96 border-white/[0.12] text-[#f5f0e8]'
                : 'bg-white/96 border-black/10 text-stone-900'
            }`}
          >
            <div className="text-xs font-semibold text-[#8e8579]">Darstellung</div>

            <div>
              <div className="flex items-center justify-between mb-1.5 text-xs">
                <span className="text-[#8e8579]">Schriftgröße (auch 2-Finger-Zoom)</span>
                <span className="font-sheet font-semibold text-[#f5a623]">{display.fontSize}px</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDisplay((d) => ({ ...d, fontSize: Math.max(9, d.fontSize - 1) }))
                  }
                  className={`flex-1 py-2 rounded-xl border text-sm font-semibold ${
                    isDark ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-stone-100 border-stone-200'
                  }`}
                >
                  A−
                </button>
                <button
                  type="button"
                  onClick={fitFontToScreenWidth}
                  title="Automatisch an Display-Breite anpassen"
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isDark
                      ? 'bg-[#f5a623]/15 border-[#f5a623]/35 text-[#f5a623]'
                      : 'bg-amber-100 border-amber-300 text-amber-900'
                  }`}
                >
                  Anpassen
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDisplay((d) => ({ ...d, fontSize: Math.min(32, d.fontSize + 1) }))
                  }
                  className={`flex-1 py-2 rounded-xl border text-sm font-semibold ${
                    isDark ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-stone-100 border-stone-200'
                  }`}
                >
                  A+
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateDisplay((d) => ({ ...d, columns: 1 }))}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium ${
                  display.columns === 1
                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                    : isDark
                    ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4]'
                    : 'bg-stone-100 border-stone-200 text-stone-700'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" />1 Spalte
              </button>
              <button
                type="button"
                onClick={() => onUpdateDisplay((d) => ({ ...d, columns: 2 }))}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium ${
                  display.columns === 2
                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                    : isDark
                    ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4]'
                    : 'bg-stone-100 border-stone-200 text-stone-700'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />2 Spalten
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateDisplay((d) => ({ ...d, theme: 'dark' }))}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium ${
                  isDark
                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                    : 'bg-stone-100 border-stone-200 text-stone-700'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Bühne Dunkel
              </button>
              <button
                type="button"
                onClick={() => onUpdateDisplay((d) => ({ ...d, theme: 'light' }))}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium ${
                  !isDark
                    ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Outdoor Hell
              </button>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span className="flex items-center gap-2 text-[#8e8579]">
                  <Eye className="w-3.5 h-3.5" />
                  Leselinie beim Scrollen
                </span>
                <input
                  type="checkbox"
                  checked={display.showReadingGuide}
                  onChange={(e) =>
                    onUpdateDisplay((d) => ({ ...d, showReadingGuide: e.target.checked }))
                  }
                  className="accent-[#f5a623] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span className="flex items-center gap-2 text-[#8e8579]">
                  <Music2 className="w-3.5 h-3.5" />
                  Akkorde anzeigen
                </span>
                <input
                  type="checkbox"
                  checked={display.showChords}
                  onChange={(e) =>
                    onUpdateDisplay((d) => ({ ...d, showChords: e.target.checked }))
                  }
                  className="accent-[#f5a623] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span className="flex items-center gap-2 text-[#8e8579]">
                  <Music2 className="w-3.5 h-3.5" />
                  Griffbilder oben anzeigen
                </span>
                <input
                  type="checkbox"
                  checked={display.showChordDiagrams}
                  onChange={(e) =>
                    onUpdateDisplay((d) => ({ ...d, showChordDiagrams: e.target.checked }))
                  }
                  className="accent-[#f5a623] w-4 h-4"
                />
              </label>

              <div className="pt-2 border-t border-white/[0.08]">
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <span className="flex items-center gap-2 text-[#8e8579]">
                    <Timer className="w-3.5 h-3.5" />
                    Start-Countdown
                  </span>
                  <span className="font-sheet font-semibold text-[#f5a623]">
                    {display.autoScrollCountdownSeconds > 0
                      ? `${display.autoScrollCountdownSeconds}s`
                      : 'Aus'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[0, 3, 4, 6, 8].map((sec) => {
                    const active = display.autoScrollCountdownSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() =>
                          onUpdateDisplay((d) => ({ ...d, autoScrollCountdownSeconds: sec }))
                        }
                        className={`py-1.5 rounded-lg border text-[11px] font-medium transition ${
                          active
                            ? 'bg-[#f5a623] text-[#0d0c0b] border-[#f5a623] font-semibold'
                            : isDark
                            ? 'bg-white/[0.04] border-white/[0.08] text-[#c9c0b4]'
                            : 'bg-stone-100 border-stone-200 text-stone-700'
                        }`}
                      >
                        {sec === 0 ? 'Aus' : `${sec}s`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hands-Free Count-in Overlay */}
      {countdown !== null && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="pointer-events-auto flex flex-col items-center gap-2 px-11 py-8 rounded-3xl bg-[#161412]/92 border border-[#f5a623]/35 shadow-2xl backdrop-blur-2xl">
            <span className="text-xs font-medium text-[#f5a623]">Hände an die Gitarre</span>
            <div className="text-7xl font-bold font-sheet text-[#f5f0e8] leading-none">
              {countdown}
            </div>
            <button
              type="button"
              onClick={() => {
                setCountdown(null);
                setIsScrolling(true);
              }}
              className="mt-2 px-4 py-1.5 rounded-full bg-white/[0.08] text-[#f5f0e8] text-xs font-medium hover:bg-white/[0.14] transition"
            >
              Sofort starten
            </button>
          </div>
        </div>
      )}

      {/* Subtle Live Pinch-Zoom Pill */}
      {pinchFontPreview !== null && (
        <div className="pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-[#161412]/90 border border-[#f5a623]/40 text-xs font-sheet font-bold text-[#f5a623] shadow-xl backdrop-blur-md">
          Zoom: {pinchFontPreview}px
        </div>
      )}

      {/* Main Sheet Canvas + Top Reading Anchor Line */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {display.showReadingGuide && (isScrolling || countdown !== null) && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-10"
            style={{ top: '28px' }}
          >
            <div className="h-[1.5px] w-full bg-gradient-to-r from-[#f5a623]/75 via-[#f5a623]/20 to-transparent" />
            <div className="w-2 h-2 -mt-[5px] ml-2 rounded-full bg-[#f5a623] shadow-[0_0_10px_rgba(245,166,35,0.9)]" />
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleManualScroll}
          onClick={handleSheetClick}
          className="flex-1 overflow-y-auto sheet-scroll px-4 sm:px-10 lg:px-14 pt-5 pb-44"
        >
        <div className="mx-auto max-w-4xl">
          {/* Optional Guitar Chord Diagrams Strip (Ordered by First Appearance) */}
          {display.showChords && orderedChords.length > 0 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className={`mb-7 rounded-2xl border px-4 py-3 ${
                isDark
                  ? 'bg-[#12100e]/90 border-white/[0.07]'
                  : 'bg-white/80 border-black/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      isDark ? 'text-[#8e8579]' : 'text-stone-500'
                    }`}
                  >
                    Griffe ({orderedChords.length})
                  </span>
                  {!display.showChordDiagrams && (
                    <span className="font-sheet text-xs text-[#f5a623]/90 truncate">
                      {orderedChords.join('  ')}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDisplay((d) => ({ ...d, showChordDiagrams: !d.showChordDiagrams }))
                  }
                  className={`flex items-center gap-1 text-xs font-medium shrink-0 transition ${
                    isDark
                      ? 'text-[#8e8579] hover:text-[#f5f0e8]'
                      : 'text-stone-500 hover:text-stone-900'
                  }`}
                >
                  <span>{display.showChordDiagrams ? 'Ausblenden' : 'Griffbilder zeigen'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      display.showChordDiagrams ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {display.showChordDiagrams && (
                <div className="mt-3 flex items-start gap-2.5 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap">
                  {orderedChords.map((chord) => (
                    <ChordDiagram key={chord} chord={chord} isDark={isDark} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Editorial Studio Margin Note (No Box Clutter) */}
          {song.notes && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                setShowSongEditor(true);
              }}
              className={`mb-8 pl-4 py-1 border-l-2 border-[#f5a623] text-sm cursor-pointer transition ${
                isDark
                  ? 'text-[#cfc6b8] hover:text-[#f5f0e8]'
                  : 'text-stone-700 hover:text-stone-950'
              }`}
            >
              {song.notes}
            </div>
          )}

          {chordNudgeMode && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mb-6 rounded-xl bg-[#f5a623]/12 border border-[#f5a623]/35 px-4 py-2.5 text-xs text-[#f5e3c2] flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                Tippe direkt auf einen Akkord und schiebe nur diesen mit <strong>← / →</strong> — alle anderen Akkorde in der Zeile bleiben stehen.
              </span>
              <button
                type="button"
                onClick={() => {
                  setChordNudgeMode(false);
                  setSelectedChordTarget(null);
                }}
                className="px-3 py-1 rounded-full bg-[#f5a623] text-[#0d0c0b] font-semibold shrink-0"
              >
                Fertig
              </button>
            </div>
          )}

          {cueEditMode && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mb-6 rounded-xl bg-violet-500/12 border border-violet-400/30 px-4 py-2.5 text-xs text-violet-200 flex items-center justify-between gap-2"
            >
              <span>
                Tippe auf eine Sektion oder Zeile, um Cues (z. B. „Drum Fill“, „STOPP!“) oder Sektions-Tempo einzustellen.
              </span>
              <button
                type="button"
                onClick={() => setCueEditMode(false)}
                className="px-3 py-1 rounded-full bg-violet-500 text-white font-semibold shrink-0"
              >
                Fertig
              </button>
            </div>
          )}

          {/* Song Sections */}
          <div
            className={
              display.columns === 2
                ? 'grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-9 items-start'
                : 'space-y-9'
            }
          >
            {song.sections.map((section) => (
              <section
                key={section.id}
                ref={(el) => {
                  sectionRefs.current[section.id] = el as HTMLDivElement | null;
                }}
                className={`transition ${
                  cueEditMode
                    ? isDark
                      ? 'p-4 -mx-4 rounded-2xl bg-white/[0.025] border border-dashed border-violet-400/35'
                      : 'p-4 -mx-4 rounded-2xl bg-violet-50/60 border border-dashed border-violet-300'
                    : ''
                }`}
              >
                {/* Clean Editorial Section Header */}
                <div className="flex flex-wrap items-center gap-2.5 mb-3.5">
                  <span
                    className={`text-xs font-semibold tracking-wide ${
                      isDark ? 'text-[#8e8579]' : 'text-stone-500'
                    }`}
                  >
                    {section.name}
                  </span>

                  {section.calibratedSeconds && (
                    <span
                      title="Im Proberaum kalibrierte Sektionsdauer"
                      className={`text-[11px] font-sheet font-medium ${
                        isDark ? 'text-emerald-400/85' : 'text-emerald-700'
                      }`}
                    >
                      {Math.round(section.calibratedSeconds)}s
                    </span>
                  )}

                  {section.speedMultiplier && (
                    <span
                      className={`text-[11px] font-sheet font-medium ${
                        isDark ? 'text-[#f5a623]/80' : 'text-amber-700'
                      }`}
                    >
                      {section.speedMultiplier.toFixed(2)}x
                    </span>
                  )}

                  {section.cue &&
                    renderCuePill(section.cue, () =>
                      setCueModalTarget({
                        kind: 'section',
                        sectionId: section.id,
                        sectionName: section.name,
                        cue: section.cue,
                        speedMultiplier: section.speedMultiplier,
                      })
                    )}

                  {cueEditMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCueModalTarget({
                          kind: 'section',
                          sectionId: section.id,
                          sectionName: section.name,
                          cue: section.cue,
                          speedMultiplier: section.speedMultiplier,
                        });
                      }}
                      className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-500/20 text-violet-300 hover:bg-violet-500/30 transition"
                    >
                      {section.cue ? 'Ändern' : '+ Cue / Tempo'}
                    </button>
                  )}

                  <div
                    className={`flex-1 h-px min-w-[24px] ${
                      isDark ? 'bg-white/[0.06]' : 'bg-black/[0.07]'
                    }`}
                  />
                </div>

                {/* Aligned Chords & Lyrics */}
                <div
                  className="font-sheet space-y-2.5"
                  style={{ fontSize: `${display.fontSize}px`, lineHeight: 1.45 }}
                >
                  {section.lines.map((line) => {
                    if (line.type === 'empty') {
                      return <div key={line.id} className="h-3" />;
                    }

                    if (line.type === 'tab') {
                      return (
                        <pre
                          key={line.id}
                          className={`overflow-x-auto text-[0.76em] leading-snug ${
                            isDark ? 'text-[#8e8579]' : 'text-stone-500'
                          }`}
                        >
                          {line.text}
                        </pre>
                      );
                    }

                    const lineCue = line.cue;
                    const openLineCue = () =>
                      setCueModalTarget({
                        kind: 'line',
                        sectionId: section.id,
                        lineId: line.id,
                        cue: lineCue,
                      });

                    return (
                      <div
                        key={line.id}
                        onClick={(e) => {
                          if (cueEditMode) {
                            e.stopPropagation();
                            openLineCue();
                          }
                        }}
                        className={`rounded-lg transition ${
                          cueEditMode
                            ? 'cursor-pointer px-2 py-1 -mx-2 hover:bg-violet-500/12'
                            : ''
                        }`}
                      >
                        {lineCue && <div className="mb-1">{renderCuePill(lineCue, openLineCue)}</div>}

                        {line.type === 'chords-lyrics' && (
                          <div className="overflow-x-auto no-scrollbar">
                            {display.showChords &&
                              (chordNudgeMode ? (
                                renderInteractiveChordLine(section.id, line)
                              ) : (
                                <pre
                                  className={`whitespace-pre font-bold select-none ${
                                    isDark ? 'text-[#f5a623]' : 'text-amber-700'
                                  }`}
                                  style={{ lineHeight: 1.25, letterSpacing: 0 }}
                                >
                                  {renderAlignedChordLine(
                                    line,
                                    song.transpose,
                                    song.capo,
                                    song.useFlats,
                                    song.originalCapo ?? 0
                                  )}
                                </pre>
                              ))}
                            <pre
                              className={`whitespace-pre font-normal ${
                                isDark ? 'text-[#f5f0e8]' : 'text-[#1c1916]'
                              }`}
                              style={{ letterSpacing: 0 }}
                            >
                              {line.lyrics}
                            </pre>
                          </div>
                        )}

                        {line.type === 'chords-only' && display.showChords && (
                          <pre
                            className={`overflow-x-auto no-scrollbar whitespace-pre font-bold tracking-wide ${
                              isDark ? 'text-[#f5a623]' : 'text-amber-700'
                            }`}
                          >
                            {renderAlignedChordLine(
                              line,
                              song.transpose,
                              song.capo,
                              song.useFlats,
                              song.originalCapo ?? 0
                            )}
                          </pre>
                        )}

                        {line.type === 'lyrics-only' && (
                          <pre
                            className={`overflow-x-auto no-scrollbar whitespace-pre font-normal ${
                              isDark ? 'text-[#f5f0e8]' : 'text-[#1c1916]'
                            }`}
                          >
                            {line.lyrics}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          {/* Up Next in Setlist */}
          {setlistNav?.nextSong && (
            <div
              onClick={(e) => {
                e.stopPropagation();
                onSelectSong(setlistNav.nextSong!.id, activeSetlist?.id);
              }}
              className={`mt-16 pt-6 border-t flex items-center justify-between gap-4 cursor-pointer group ${
                isDark ? 'border-white/[0.08]' : 'border-black/10'
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                {activeSetlist?.id === 'ug_pl_cas_auftritt' && setlistNav.index === 8 && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold">
                    ☕ PAUSE — Danach Set 2
                  </div>
                )}
                {activeSetlist?.id === 'ug_pl_cas_auftritt' && setlistNav.index === 15 && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[11px] font-bold">
                    🔥 ZUGABE
                  </div>
                )}
                <div className="text-xs font-medium text-[#f5a623]">
                  Nächster Song ({setlistNav.index + 2} / {setlistNav.total})
                </div>
                <div className="text-lg font-semibold mt-0.5 group-hover:text-[#f5a623] transition truncate">
                  {setlistNav.nextSong.title}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#8e8579]">
                  <span>
                    {setlistNav.nextSong.artist}, Tonart{' '}
                    {getBandKey(
                      setlistNav.nextSong.originalKey,
                      setlistNav.nextSong.transpose,
                      setlistNav.nextSong.useFlats
                    )}
                  </span>
                  {setlistNav.nextSong.capo !== song.capo ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-300 font-semibold text-[11px]">
                      {setlistNav.nextSong.capo > 0
                        ? `⚡ Capo → Bund ${setlistNav.nextSong.capo}`
                        : '⚡ Capo abnehmen'}
                    </span>
                  ) : setlistNav.nextSong.capo > 0 ? (
                    <span className="text-sky-300/80 font-medium">
                      Capo {setlistNav.nextSong.capo} bleibt
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-1 px-4 py-2.5 rounded-full bg-[#f5a623] text-[#0d0c0b] font-semibold text-xs shrink-0">
                Weiter
                <ChevronRight className="w-4 h-4" />
              </div>
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Centered Inside Main Stage: Apple iPadOS Floating Transport / Calibration Capsule */}
      <div
        className="pointer-events-none absolute bottom-5 left-0 right-0 z-20 flex flex-col items-center gap-2 px-4"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {calSavedNotice && (
          <div className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold backdrop-blur-xl">
            <Check className="w-3.5 h-3.5" />
            {calSavedNotice} — jede Sektion scrollt jetzt in deinem echten Tempo!
          </div>
        )}

        {chordNudgeMode && selectedChordTarget ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`pointer-events-auto flex items-center gap-2 px-3 py-2 rounded-full border shadow-2xl backdrop-blur-2xl ${
              isDark
                ? 'bg-[#1a1714]/95 border-[#f5a623]/45 text-[#f5f0e8]'
                : 'bg-white/95 border-amber-400 text-stone-900'
            }`}
          >
            <button
              type="button"
              onClick={() => nudgeSelectedChord(-3)}
              className="px-2.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sheet font-bold"
            >
              « 3
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedChord(-1)}
              className="flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#f5a623] text-[#0d0c0b] text-xs font-bold"
            >
              <ChevronLeft className="w-4 h-4" />
              Links
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedChord(1)}
              className="flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#f5a623] text-[#0d0c0b] text-xs font-bold"
            >
              Rechts
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedChord(3)}
              className="px-2.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sheet font-bold"
            >
              3 »
            </button>
            <button
              type="button"
              onClick={() => setSelectedChordTarget(null)}
              className="p-1.5 rounded-full text-[#8e8579] hover:text-[#f5f0e8]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : calibrating ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`pointer-events-auto w-full max-w-xl rounded-full border shadow-[0_16px_48px_rgba(0,0,0,0.6)] backdrop-blur-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 ${
              isDark
                ? 'bg-[#1a1714]/94 border-emerald-400/40 ring-1 ring-inset ring-emerald-400/15'
                : 'bg-white/95 border-emerald-500/50'
            }`}
          >
            <div className="flex items-center gap-2.5 pl-1.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] text-[#8e8579] truncate">
                  Kalibriere ({calSectionIndex + 1}/{song.sections.length})
                </div>
                <div className="text-sm font-semibold truncate flex items-center gap-2">
                  <span>{song.sections[calSectionIndex]?.name}</span>
                  <span className="font-sheet text-emerald-400">
                    {calElapsedSec.toFixed(1)}s
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={restartCurrentCalibrationSection}
                title="Aktuelle Sektion neu starten (0.0s)"
                className="p-2 rounded-full text-[#a39a8e] hover:text-[#f5f0e8] hover:bg-white/[0.08] transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={advanceCalibration}
                className="flex items-center gap-1.5 px-3.5 sm:px-5 py-2.5 rounded-full bg-emerald-400 text-[#0d0c0b] font-semibold text-xs sm:text-sm hover:brightness-105 transition"
              >
                {calSectionIndex + 1 < song.sections.length ? (
                  <>
                    <span className="max-w-[130px] sm:max-w-none truncate">
                      Weiter: {song.sections[calSectionIndex + 1].name}
                    </span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Fertig</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={cancelCalibration}
                title="Beenden (fertige Sektionen bleiben gespeichert)"
                className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.08] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`pointer-events-auto relative w-full max-w-2xl rounded-full border shadow-[0_16px_48px_rgba(0,0,0,0.55)] backdrop-blur-2xl overflow-hidden ${
            isDark
              ? 'bg-[#1a1714]/88 border-white/[0.11] ring-1 ring-inset ring-white/[0.05]'
              : 'bg-white/92 border-black/10'
          }`}
        >
          {/* Subtle top hairline progress (updated directly via DOM ref for 0 React re-renders) */}
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-white/[0.06]">
            <div
              ref={progressBarRef}
              className="h-full bg-[#f5a623]"
              style={{ width: '0%' }}
            />
          </div>

          <div className="flex items-center justify-between gap-1.5 sm:gap-3 px-2 sm:px-3.5 py-2">
            {/* Circular Play/Pause Transport + Reset */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={toggleAutoScroll}
                className={`flex items-center gap-1.5 px-3 sm:pl-3.5 sm:pr-4 py-2 rounded-full font-semibold text-xs sm:text-sm transition ${
                  isScrolling || countdown !== null
                    ? 'bg-rose-500 text-white'
                    : 'bg-[#f5a623] text-[#0d0c0b] hover:brightness-105'
                }`}
              >
                {isScrolling || countdown !== null ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span className="hidden xs:inline sm:inline">Scroll</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={scrollToTop}
                title="Zum Anfang"
                className={`p-2 rounded-full transition ${
                  isDark
                    ? 'text-[#a39a8e] hover:text-[#f5f0e8] hover:bg-white/[0.07]'
                    : 'text-stone-600 hover:bg-black/5'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Live Speed Stepper & Slider (clean stepper on narrow phones, full slider on iPad/Desktop) */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 justify-center max-w-[230px]">
              <button
                type="button"
                onClick={() => adjustSpeed(-0.1)}
                title="Langsamer"
                className={`p-2 sm:p-1.5 rounded-full transition ${
                  isDark
                    ? 'bg-white/[0.05] sm:bg-transparent text-[#c9c0b4] hover:bg-white/[0.1]'
                    : 'bg-black/[0.05] sm:bg-transparent text-stone-700 hover:bg-black/10'
                }`}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>

              <div className="flex flex-col items-center sm:flex-1 min-w-[46px]">
                <div className="flex items-center gap-1 text-xs sm:text-[11px] font-sheet font-semibold sm:mb-1">
                  <span className="text-[#f5a623]">{song.scrollSpeedMultiplier.toFixed(2)}x</span>
                  {Math.abs(activeSectionSpeed - 1.0) >= 0.04 && (
                    <span className="hidden sm:inline text-[10px] text-sky-400">
                      ({activeSectionSpeed.toFixed(2)}x)
                    </span>
                  )}
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  value={song.scrollSpeedMultiplier}
                  onChange={(e) =>
                    onUpdateSong(song.id, (s) => ({
                      ...s,
                      scrollSpeedMultiplier: parseFloat(e.target.value),
                    }))
                  }
                  className="hidden sm:block stage-slider w-full"
                />
              </div>

              <button
                type="button"
                onClick={() => adjustSpeed(0.1)}
                title="Schneller"
                className={`p-2 sm:p-1.5 rounded-full transition ${
                  isDark
                    ? 'bg-white/[0.05] sm:bg-transparent text-[#c9c0b4] hover:bg-white/[0.1]'
                    : 'bg-black/[0.05] sm:bg-transparent text-stone-700 hover:bg-black/10'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Right Side of Transport: 1-Tap Next Song in Gig Mode, or Tempo Tuner in Rehearsal Mode */}
            <div className="flex items-center gap-1.5 pr-1">
              {stageMode && setlistNav?.nextId && setlistNav.nextSong ? (
                <button
                  type="button"
                  onClick={() => onSelectSong(setlistNav.nextId!, activeSetlist?.id)}
                  title={`Nächster Song: ${setlistNav.nextSong.title}`}
                  className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-[#f5f0e8] text-xs font-semibold transition"
                >
                  <span className="max-w-[90px] sm:max-w-[140px] truncate">
                    {setlistNav.nextSong.title}
                  </span>
                  {setlistNav.nextSong.capo !== song.capo && (
                    <span className="px-1.5 py-0.5 rounded-full bg-sky-500/25 text-sky-300 text-[10px] font-bold shrink-0">
                      {setlistNav.nextSong.capo > 0 ? `C${setlistNav.nextSong.capo}` : 'C0'}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#f5a623] shrink-0" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowTempoTuner(true)}
                    title="Sektions-Tempo & Kalibrierung anpassen"
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition ${
                      isSongCalibrated
                        ? isDark
                          ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-emerald-100 text-emerald-800'
                        : isDark
                        ? 'bg-white/[0.06] text-[#c9c0b4] hover:text-[#f5f0e8] hover:bg-white/[0.1]'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">
                      {isSongCalibrated ? 'Tempo ✓' : 'Tempo'}
                    </span>
                  </button>

                  <span className="hidden sm:inline text-xs font-sheet text-[#8e8579] min-w-[36px] text-right">
                    {formatDuration(effectiveDuration)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Effortless Tempo & Section Duration Tuner (Hands-Free friendly!) */}
      {showTempoTuner && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setShowTempoTuner(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
            className="w-[370px] max-w-[92vw] h-full bg-[#141210] border-l border-white/[0.1] shadow-2xl flex flex-col text-[#f5f0e8]"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-xs text-[#f5a623] font-semibold">Auto-Scroll Tempo</div>
                <div className="text-base font-semibold truncate">{song.title}</div>
              </div>
              <button
                type="button"
                onClick={() => setShowTempoTuner(false)}
                className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto sheet-scroll p-4 space-y-5">
              {/* Quick Total Duration + Optional Live Stopwatch */}
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#f5f0e8]">Gesamtdauer</div>
                    <div className="text-[11px] text-[#8e8579]">
                      Basis fürs Auto-Scroll-Grundtempo
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSong(song.id, (s) => ({
                          ...s,
                          durationSeconds: Math.max(30, s.durationSeconds - 10),
                        }))
                      }
                      className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sheet"
                    >
                      −10s
                    </button>
                    <span className="font-sheet text-sm font-bold text-[#f5a623] min-w-[44px] text-center">
                      {formatDuration(song.durationSeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSong(song.id, (s) => ({
                          ...s,
                          durationSeconds: Math.min(900, s.durationSeconds + 10),
                        }))
                      }
                      className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sheet"
                    >
                      +10s
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowTempoTuner(false);
                    startCalibration();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold transition"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Live mitstoppen (z. B. daheim beim Anhören)</span>
                </button>
              </div>

              {/* Per-Section Direct Seconds Tuner (Manual Input + +/-2s + Delete Calibrated Values) */}
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#f5f0e8]">
                      Abschnitte manuell anpassen (Sekunden)
                    </div>
                    <div className="text-[11px] text-[#8e8579]">
                      Wert direkt antippen & eingeben, oder mit −2s / +2s feinjustieren
                    </div>
                  </div>
                </div>

                {isSongCalibrated && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSong(song.id, (s) => ({
                        ...s,
                        sections: s.sections.map((sec) => ({
                          ...sec,
                          calibratedSeconds: undefined,
                        })),
                      }))
                    }
                    className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-500/10 border border-rose-400/30 text-rose-300 hover:bg-rose-500/20 text-xs font-semibold transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Alle kalibrierten Werte löschen</span>
                  </button>
                )}

                {(() => {
                  const totalWeight = Math.max(
                    1,
                    song.sections.reduce((acc, s) => acc + Math.max(2, s.lines.length), 0)
                  );
                  return (
                    <div className="space-y-1.5">
                      {song.sections.map((sec) => {
                        const estimatedSec = Math.max(
                          4,
                          Math.round(
                            (Math.max(2, sec.lines.length) / totalWeight) * song.durationSeconds
                          )
                        );
                        const hasCustom = Boolean(
                          sec.calibratedSeconds && sec.calibratedSeconds > 0
                        );
                        const shownSec = hasCustom
                          ? Math.round(sec.calibratedSeconds!)
                          : estimatedSec;

                        const adjustSec = (delta: number) => {
                          const next = Math.max(2, Math.min(300, shownSec + delta));
                          saveSectionCalibration(sec.id, next);
                        };

                        const clearSectionCalibration = () => {
                          onUpdateSong(song.id, (s) => ({
                            ...s,
                            sections: s.sections.map((it) =>
                              it.id === sec.id ? { ...it, calibratedSeconds: undefined } : it
                            ),
                          }));
                        };

                        return (
                          <div
                            key={sec.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                              hasCustom
                                ? 'bg-emerald-500/[0.07] border-emerald-400/25'
                                : 'bg-white/[0.025] border-white/[0.06]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                jumpToSection(sec.id);
                                setShowTempoTuner(false);
                              }}
                              className="min-w-0 text-left flex-1"
                            >
                              <div className="text-xs font-semibold text-[#f5f0e8] truncate">
                                {sec.name}
                              </div>
                              <div className="text-[10px] text-[#8e8579] truncate">
                                {hasCustom ? 'Kalibriert' : 'Auto-Schätzung'}
                                {sec.cue ? ` · ${sec.cue.text}` : ''}
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => adjustSec(-2)}
                                title="2s kürzer (schneller scrollen)"
                                className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sheet"
                              >
                                −2
                              </button>
                              <div className="relative flex items-center">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={2}
                                  max={300}
                                  key={`${sec.id}_${hasCustom ? shownSec : 'auto_' + estimatedSec}`}
                                  defaultValue={shownSec}
                                  onBlur={(e) => {
                                    const raw = e.target.value.trim();
                                    if (!raw) {
                                      if (hasCustom) clearSectionCalibration();
                                      return;
                                    }
                                    const parsed = Number(raw);
                                    if (!Number.isNaN(parsed) && parsed >= 2 && parsed <= 300) {
                                      if (parsed !== shownSec || hasCustom) {
                                        saveSectionCalibration(sec.id, Math.round(parsed));
                                      }
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      (e.target as HTMLInputElement).blur();
                                    }
                                  }}
                                  aria-label={`Sekunden für ${sec.name}`}
                                  className={`w-[50px] rounded-lg border px-1.5 py-1 pr-4 text-right font-sheet text-xs font-bold focus:outline-none focus:border-[#f5a623] ${
                                    hasCustom
                                      ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
                                      : 'bg-white/[0.04] border-white/[0.1] text-[#e5ded3]'
                                  }`}
                                />
                                <span className="pointer-events-none absolute right-1.5 text-[10px] text-[#8e8579] font-sheet">
                                  s
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => adjustSec(2)}
                                title="2s länger (langsamer scrollen)"
                                className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-sheet"
                              >
                                +2
                              </button>
                              {hasCustom && (
                                <button
                                  type="button"
                                  title="Kalibrierten Wert löschen (zurück auf Auto)"
                                  onClick={clearSectionCalibration}
                                  className="p-1.5 rounded-lg text-rose-300/80 hover:text-rose-200 hover:bg-rose-500/15 transition"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Rehearsal Setlist Drawer (Jump, Reorder, Remove mid-rehearsal) */}
      {showSetlistDrawer && activeSetlist && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setShowSetlistDrawer(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
            className="w-[340px] max-w-[90vw] h-full bg-[#141210] border-l border-white/[0.1] shadow-2xl flex flex-col text-[#f5f0e8]"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-xs text-[#f5a623] font-semibold">Aktuelle Setlist</div>
                <div className="text-base font-semibold truncate">{activeSetlist.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setShowSetlistDrawer(false)}
                className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto sheet-scroll divide-y divide-white/[0.06]">
              {activeSetlist.songIds.map((sid, idx) => {
                const s = allSongs.find((x) => x.id === sid);
                if (!s) return null;
                const isCurrent = s.id === song.id;
                const bk = getBandKey(s.originalKey, s.transpose, s.useFlats);
                return (
                  <div
                    key={sid}
                    onClick={() => {
                      onSelectSong(s.id, activeSetlist.id);
                      setShowSetlistDrawer(false);
                    }}
                    className={`flex items-center justify-between gap-2 px-4 py-3 cursor-pointer transition ${
                      isCurrent ? 'bg-[#f5a623]/12' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-sheet text-xs text-[#6e665c] w-4">{idx + 1}</span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isCurrent ? 'text-[#f5a623]' : 'text-[#f5f0e8]'
                          }`}
                        >
                          {s.title}
                        </div>
                        <div className="text-[11px] text-[#8e8579]">
                          {bk}
                          {s.capo > 0 ? ` · Capo ${s.capo}` : ''}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          onUpdateSetlist(activeSetlist.id, (sl) => {
                            const copy = [...sl.songIds];
                            [copy[idx], copy[idx - 1]] = [copy[idx - 1], copy[idx]];
                            return { ...sl, songIds: copy };
                          })
                        }
                        className="p-1.5 rounded text-[#8e8579] hover:text-[#f5f0e8] disabled:opacity-25"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeSetlist.songIds.length - 1}
                        onClick={() =>
                          onUpdateSetlist(activeSetlist.id, (sl) => {
                            const copy = [...sl.songIds];
                            [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                            return { ...sl, songIds: copy };
                          })
                        }
                        className="p-1.5 rounded text-[#8e8579] hover:text-[#f5f0e8] disabled:opacity-25"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showSongEditor && (
        <SongEditorModal
          song={song}
          onSave={(updated) => onUpdateSong(song.id, () => updated)}
          onDelete={(id) => {
            onDeleteSong(id);
            onGoHome();
          }}
          onClose={() => setShowSongEditor(false)}
        />
      )}

      {cueModalTarget && (
        <CueEditorModal
          title={
            cueModalTarget.kind === 'section'
              ? `Sektion „${cueModalTarget.sectionName}“`
              : 'Zeilen-Cue bearbeiten'
          }
          initialCue={cueModalTarget.cue}
          initialSpeedMultiplier={
            cueModalTarget.kind === 'section' ? cueModalTarget.speedMultiplier : undefined
          }
          allowSpeedMultiplier={cueModalTarget.kind === 'section'}
          onSave={handleSaveCue}
          onClose={() => setCueModalTarget(null)}
        />
      )}
    </div>
  );
};
