import React, { useState } from 'react';
import {
  X,
  Cloud,
  RefreshCw,
  Check,
  Copy,
  ExternalLink,
  Unlink,
  AlertCircle,
  Smartphone,
} from 'lucide-react';
import {
  buildPairingUrl,
  CloudSyncConfig,
  createPrivateSyncGist,
  saveSyncConfig,
} from '../utils/cloudSync';
import { Setlist, Song } from '../types/song';

interface SyncModalProps {
  syncConfig: CloudSyncConfig | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error' | 'offline';
  syncError: string | null;
  lastSyncedAt: number | null;
  songs: Song[];
  setlists: Setlist[];
  deletedSongIds: string[];
  deletedSetlistIds: string[];
  onConnected: (config: CloudSyncConfig) => void;
  onDisconnected: () => void;
  onSyncNow: () => void;
  onClose: () => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  syncConfig,
  syncStatus,
  syncError,
  lastSyncedAt,
  songs,
  setlists,
  deletedSongIds,
  deletedSetlistIds,
  onConnected,
  onDisconnected,
  onSyncNow,
  onClose,
}) => {
  const [token, setToken] = useState(syncConfig?.token ?? '');
  const [gistId, setGistId] = useState(syncConfig?.gistId ?? '');
  const [connecting, setConnecting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedPair, setCopiedPair] = useState(false);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      setLocalError('Bitte gib deinen GitHub-Token mit „gist“-Berechtigung ein.');
      return;
    }

    setConnecting(true);
    try {
      let finalGistId = gistId.trim();
      if (!finalGistId) {
        finalGistId = await createPrivateSyncGist(trimmedToken, {
          version: 1,
          updatedAt: Date.now(),
          songs,
          setlists,
          deletedSongIds,
          deletedSetlistIds,
        });
      }
      const cfg: CloudSyncConfig = { token: trimmedToken, gistId: finalGistId };
      saveSyncConfig(cfg);
      onConnected(cfg);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.');
    } finally {
      setConnecting(false);
    }
  };

  const handleCopyPairingLink = async () => {
    if (!syncConfig) return;
    const url = buildPairingUrl(syncConfig);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPair(true);
      setTimeout(() => setCopiedPair(false), 3000);
    } catch {
      window.prompt('Diesen privaten Kopplungs-Link kopieren und am iPad/Handy öffnen:', url);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#161412] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-[#f5a623]" />
            <div>
              <h2 className="text-base font-semibold text-[#f5f0e8]">Cloud-Sync (Handy ↔ iPad ↔ Mac)</h2>
              <p className="text-xs text-[#8e8579]">
                Privater GitHub Gist — kostenlos & 100 % offline-fähig
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-[#8e8579] hover:text-[#f5f0e8] hover:bg-white/[0.07] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {(localError || syncError) && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 border border-rose-500/30 px-4 py-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" />
              <span>{localError || syncError}</span>
            </div>
          )}

          {syncConfig ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-emerald-300">Cloud-Sync aktiv</div>
                  <div className="text-xs text-[#8e8579] mt-0.5">
                    {lastSyncedAt
                      ? `Zuletzt synchronisiert: ${new Date(lastSyncedAt).toLocaleTimeString('de-DE', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })} Uhr`
                      : 'Bereit zum Synchronisieren'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={onSyncNow}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-400 text-[#0d0c0b] text-xs font-semibold hover:brightness-105 disabled:opacity-50 transition"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  Jetzt syncen
                </button>
              </div>

              {/* 1-Tap Device Pairing */}
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#f5f0e8]">
                  <Smartphone className="w-4 h-4 text-[#f5a623]" />
                  iPad oder Handy in 1 Tipp koppeln
                </div>
                <p className="text-xs text-[#8e8579] leading-relaxed">
                  Kopiere diesen privaten Kopplungs-Link und schicke ihn dir per AirDrop / iMessage an dein anderes Gerät. Einmal öffnen → <strong>Cloud-Sync & dein Gemini-Key</strong> sind dort sofort aktiv!
                </p>
                <button
                  type="button"
                  onClick={handleCopyPairingLink}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#f5a623] text-[#0d0c0b] text-xs font-semibold hover:brightness-105 transition"
                >
                  {copiedPair ? (
                    <>
                      <Check className="w-4 h-4" />
                      Kopplungs-Link kopiert!
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Privaten Kopplungs-Link kopieren
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08] text-xs">
                <span className="text-[#787066] font-sheet">Gist: {syncConfig.gistId.slice(0, 10)}…</span>
                <button
                  type="button"
                  onClick={() => {
                    saveSyncConfig(null);
                    onDisconnected();
                  }}
                  className="flex items-center gap-1.5 text-rose-400 hover:underline"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Sync trennen
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConnect} className="space-y-4">
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 text-xs text-[#a39a8e] space-y-1.5">
                <p className="font-semibold text-[#f5f0e8]">Einmalige Einrichtung (30 Sekunden):</p>
                <p>
                  1. Öffne{' '}
                  <a
                    href="https://github.com/settings/tokens/new?scopes=gist&description=StageChord+Sync"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#f5a623] hover:underline inline-flex items-center gap-0.5"
                  >
                    GitHub Token erstellen (nur „gist“ angehakt)
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
                <p>2. Token kopieren & unten einfügen → StageChord legt automatisch deinen privaten Sync-Speicher an.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#8e8579] mb-1">
                  GitHub Personal Access Token (Scope: gist)
                </label>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="ghp_…"
                  autoFocus
                  className="w-full rounded-xl bg-[#0d0c0b] border border-white/[0.1] px-3.5 py-2.5 text-sm text-[#f5f0e8] placeholder-[#575049] focus:outline-none focus:border-[#f5a623]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#8e8579] mb-1">
                  Bestehende Gist-ID (optional — leer lassen beim ersten Gerät)
                </label>
                <input
                  type="text"
                  value={gistId}
                  onChange={(e) => setGistId(e.target.value)}
                  placeholder="Wird automatisch erstellt"
                  className="w-full rounded-xl bg-[#0d0c0b] border border-white/[0.1] px-3.5 py-2.5 text-sm text-[#f5f0e8] placeholder-[#575049] focus:outline-none focus:border-[#f5a623]"
                />
              </div>

              <button
                type="submit"
                disabled={connecting}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#f5a623] text-[#0d0c0b] font-semibold text-sm hover:brightness-105 disabled:opacity-50 transition"
              >
                <Cloud className="w-4 h-4" />
                {connecting ? 'Verbinde & lege privaten Gist an…' : 'Cloud-Sync aktivieren'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
