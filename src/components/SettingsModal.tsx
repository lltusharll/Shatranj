import React, {useEffect, useRef, useState} from 'react';
import {Check, CloudDownload, Download, Loader2, Radio, RotateCcw, Trash2, Upload, WifiOff, X} from 'lucide-react';
import {formatLichessRating, getAdaptiveEngineElo, PlayerRating} from '../chess/rating';
import {
  deleteFullStockfishCache,
  downloadFullStockfish,
  formatBytesMb,
  FullStockfishCacheInfo,
  FullStockfishProgress,
  getFullStockfishCacheInfo,
} from '../chess/stockfishCache';
import {EngineBackend, EngineEvalSource, EngineSettings} from '../chess/types';

interface SettingsModalProps {
  open: boolean;
  settings: EngineSettings;
  playerRating: PlayerRating;
  isOnline: boolean;
  syncingData: boolean;
  lastSyncAt: string | null;
  cachedPuzzlesCount: number;
  signedInEmail?: string | null;
  onDeleteAccount?: () => Promise<{ok: boolean; message?: string}>;
  onSyncLatestData: () => void;
  onChange: (next: EngineSettings) => void;
  onResetRating: () => void;
  onExportProfile: () => void;
  onImportProfile: (file: File) => void;
  onClose: () => void;
}

const EVAL_SOURCES: Array<{id: EngineEvalSource; label: string; desc: string}> = [
  {id: 'local', label: 'Local only', desc: 'Offline-first · always uses your selected engine'},
  {id: 'cloud-first', label: 'Cloud + Local', desc: 'Tries Lichess Cloud Eval online, then local'},
];

const BACKENDS: Array<{id: EngineBackend; label: string; desc: string}> = [
  {id: 'auto', label: 'Auto Local Engine', desc: 'Bundled Lite Stockfish WASM with built-in fallback'},
  {id: 'local-stockfish', label: 'Lite Stockfish WASM (2.2 MB)', desc: 'Bundled, instant startup, fully offline in browser'},
  {id: 'full-stockfish', label: 'Full Stockfish 18 NNUE (~99 MB)', desc: 'Strongest local single-threaded engine (download on demand)'},
  {id: 'custom-uci', label: 'Custom UCI Engine URL', desc: 'Connect any single-threaded UCI worker script'},
  {id: 'builtin', label: 'Fast Built-in Engine', desc: 'Lightweight instant JS evaluator'},
];

interface ToggleRowProps {
  label: string;
  desc?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({label, desc, checked, disabled = false, onChange}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-disabled={disabled}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`w-full flex items-center justify-between gap-4 py-2 text-left group ${
      disabled ? 'opacity-45 cursor-not-allowed' : ''
    }`}
  >
    <div className="min-w-0">
      <div className="text-xs font-medium">{label}</div>
      {desc && <div className="text-[11px] app-muted">{desc}</div>}
    </div>
    <span
      className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
      style={{backgroundColor: checked && !disabled ? 'var(--app-primary)' : 'rgba(128,136,132,0.35)'}}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </span>
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  playerRating,
  isOnline,
  syncingData,
  lastSyncAt,
  cachedPuzzlesCount,
  signedInEmail = null,
  onDeleteAccount,
  onSyncLatestData,
  onChange,
  onResetRating,
  onExportProfile,
  onImportProfile,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [cacheInfo, setCacheInfo] = useState<FullStockfishCacheInfo>({
    supported: true,
    cached: false,
    sizeBytes: 0,
  });
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<FullStockfishProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [confirmResetRating, setConfirmResetRating] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmResetRating(false);
    setConfirmDeleteAccount(false);
    setDeleteAccountError(null);
    getFullStockfishCacheInfo().then(setCacheInfo);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = <K extends keyof EngineSettings>(key: K, val: EngineSettings[K]) => {
    onChange({...settings, [key]: val});
  };

  const handleDownloadFull = async () => {
    setDownloadError(null);
    setDownloading(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const info = await downloadFullStockfish(setDownloadProgress, ctrl.signal);
      setCacheInfo(info);
      update('backend', 'full-stockfish');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setDownloadError(err instanceof Error ? err.message : 'Download failed.');
      }
    } finally {
      setDownloading(false);
      setDownloadProgress(null);
      abortRef.current = null;
    }
  };

  const handleRemoveFull = async () => {
    await deleteFullStockfishCache();
    setCacheInfo({supported: cacheInfo.supported, cached: false, sizeBytes: 0});
    if (settings.backend === 'full-stockfish') {
      update('backend', 'auto');
    }
  };

  const targetAdaptive = getAdaptiveEngineElo(playerRating.rating);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 pt-[env(safe-area-inset-top)] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div
        className="w-full sm:max-w-[460px] max-h-[88dvh] flex flex-col app-modal rounded-t-2xl sm:rounded-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b app-border-subtle">
          <h2 className="font-display text-base font-semibold tracking-tight">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg app-muted app-hover transition-colors"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto thin-scroll px-5 py-5 space-y-6">
          {/* Engine & Strength */}
          <section className="space-y-4">
            <h3 className="text-xs font-semibold app-muted">Engine &amp; strength</h3>

            <ToggleRow
              label="Adaptive opponent rating"
              desc={`Matches Stockfish dynamically to your rating (~${targetAdaptive})`}
              checked={settings.adaptiveEngine}
              onChange={(v) => update('adaptiveEngine', v)}
            />

            {!settings.adaptiveEngine && (
              <label className="space-y-1.5 block pt-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">Fixed computer Elo</span>
                  <span className="font-mono tabular-nums app-accent-text">
                    {settings.engineElo}
                  </span>
                </div>
                <input
                  type="range"
                  min={700}
                  max={2800}
                  step={25}
                  value={settings.engineElo}
                  onChange={(e) => {
                    const elo = Number(e.target.value);
                    onChange({
                      ...settings,
                      limitByElo: true,
                      engineElo: elo,
                      engineSkill: Math.max(0, Math.min(20, Math.round(((elo - 700) / 2100) * 20))),
                    });
                  }}
                  className="w-full app-range"
                />
              </label>
            )}

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium app-muted">Analysis source</div>
              <div className="grid grid-cols-2 gap-1.5">
                {EVAL_SOURCES.map((src) => {
                  const active = (settings.evalSource ?? 'local') === src.id;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => update('evalSource', src.id)}
                      className="text-left px-3 py-2 rounded-xl border transition-colors"
                      style={
                        active
                          ? {backgroundColor: 'var(--app-primary-soft)', borderColor: 'var(--app-primary-border)'}
                          : {backgroundColor: 'var(--app-surface-subtle)', borderColor: 'var(--app-border-subtle)'}
                      }
                    >
                      <div className="text-xs font-semibold">{src.label}</div>
                      <div className="text-[10.5px] app-muted leading-snug">{src.desc}</div>
                    </button>
                  );
                })}
              </div>
              {settings.evalSource === 'cloud-first' && (
                <p className="text-[10.5px] app-muted">
                  Sends position FENs to Lichess when online. Switch to Local only to keep all analysis on this device.
                </p>
              )}
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium app-muted">Local engine</div>
              {BACKENDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => update('backend', b.id)}
                  className="w-full text-left px-3 py-2.5 rounded-xl border transition-colors"
                  style={
                    settings.backend === b.id
                      ? {backgroundColor: 'var(--app-primary-soft)', borderColor: 'var(--app-primary-border)'}
                      : {backgroundColor: 'var(--app-surface-subtle)', borderColor: 'var(--app-border-subtle)'}
                  }
                >
                  <div className="text-xs font-semibold flex items-center justify-between gap-2">
                    <span>{b.label}</span>
                    {b.id === 'full-stockfish' && cacheInfo.cached && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono app-accent-text">
                        <Check className="w-3 h-3" />
                        {formatBytesMb(cacheInfo.sizeBytes)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] app-muted">{b.desc}</div>
                </button>
              ))}
            </div>

            {/* On-demand Full Stockfish 18 NNUE Download & Browser Cache */}
            <div className="p-3 rounded-xl app-card space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold">Full Stockfish 18 (Offline Cache)</div>
                  <div className="text-[11px] app-muted">
                    {!cacheInfo.supported
                      ? 'Browser Cache Storage is unavailable here.'
                      : cacheInfo.cached
                      ? `Cached in browser (${formatBytesMb(cacheInfo.sizeBytes)}) · Single-threaded NNUE`
                      : 'Not downloaded yet · Keeps default app at 2.2 MB'}
                  </div>
                </div>
              </div>

              {downloading && downloadProgress && (
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full rounded-full overflow-hidden" style={{backgroundColor: 'var(--app-border)'}}>
                    <div
                      className="h-full transition-[width] duration-200"
                      style={{width: `${downloadProgress.percent ?? 15}%`, backgroundColor: 'var(--app-primary)'}}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono app-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      {downloadProgress.stage === 'saving'
                        ? 'Saving to cache…'
                        : `${formatBytesMb(downloadProgress.loadedBytes)}${
                            downloadProgress.percent !== null ? ` · ${downloadProgress.percent}%` : ''
                          }`}
                    </span>
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="font-sans text-rose-500 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {downloadError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">{downloadError}</p>
              )}

              {cacheInfo.supported && !downloading && (
                <div className="flex items-center gap-2">
                  {cacheInfo.cached ? (
                    <>
                      <button
                        type="button"
                        onClick={() => update('backend', 'full-stockfish')}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                          settings.backend === 'full-stockfish' ? 'app-primary-btn' : 'app-secondary-btn'
                        }`}
                      >
                        {settings.backend === 'full-stockfish' ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Active
                          </>
                        ) : (
                          'Use Full Stockfish'
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveFull}
                        aria-label="Remove cached Full Stockfish"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-lg border app-border text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDownloadFull}
                      className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg app-primary-btn text-xs font-semibold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Full Stockfish (~99 MB)
                    </button>
                  )}
                </div>
              )}
            </div>

            {settings.backend === 'custom-uci' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium app-muted block" htmlFor="custom-uci-url">
                  Custom UCI worker script URL
                </label>
                <input
                  id="custom-uci-url"
                  type="url"
                  value={settings.customUrl}
                  onChange={(e) => update('customUrl', e.target.value)}
                  placeholder="https://example.com/stockfish-17-single.js"
                  className="w-full px-3 py-2 text-xs rounded-lg app-input"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 pt-1">
              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium">Lines</span>
                  <span className="font-mono tabular-nums app-accent-text">{settings.multiPv}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={settings.multiPv}
                  onChange={(e) => update('multiPv', Number(e.target.value))}
                  className="w-full app-range"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium">Depth</span>
                  <span className="font-mono tabular-nums app-accent-text">{settings.analysisDepth}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={20}
                  value={settings.analysisDepth}
                  onChange={(e) => update('analysisDepth', Number(e.target.value))}
                  className="w-full app-range"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium">Review</span>
                  <span className="font-mono tabular-nums app-accent-text">{settings.reviewDepth}</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={14}
                  value={settings.reviewDepth}
                  onChange={(e) => update('reviewDepth', Number(e.target.value))}
                  className="w-full app-range"
                />
              </label>
            </div>
          </section>

          <hr className="app-border-subtle" />

          {/* Offline Cache & Optional Online Features */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold app-muted">Offline &amp; online sync</h3>
              <span
                className={`inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full ${
                  isOnline ? 'app-accent-soft' : 'app-card app-muted'
                }`}
                style={isOnline ? {color: 'var(--app-primary)'} : undefined}
              >
                {isOnline ? <Radio className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="p-3 rounded-xl app-card space-y-2.5">
              <div className="text-[11px] app-muted leading-relaxed">
                Shatranj works offline out of the box. Pull fresh daily &amp; tactical puzzles whenever connected to store them locally for offline use.
              </div>
              <div className="flex items-center justify-between text-[11px] app-muted">
                <span>Cached online puzzles: {cachedPuzzlesCount}</span>
                <span>
                  {lastSyncAt ? `Last sync: ${new Date(lastSyncAt).toLocaleDateString()}` : 'Not synced yet'}
                </span>
              </div>
              <button
                type="button"
                onClick={onSyncLatestData}
                disabled={syncingData || !isOnline}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg app-primary-btn disabled:opacity-50 text-xs font-semibold transition-colors"
              >
                {syncingData ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Pulling latest puzzles &amp; data…</span>
                  </>
                ) : (
                  <>
                    <CloudDownload className="w-3.5 h-3.5" />
                    <span>{isOnline ? 'Pull Latest Puzzles & Data' : 'Offline (Connect to Sync)'}</span>
                  </>
                )}
              </button>
            </div>

            <ToggleRow
              label="FIDE live broadcasts (optional)"
              desc="Show official FIDE tournament broadcasts in the Feed tab when online"
              checked={settings.showLiveTournaments}
              onChange={(v) => update('showLiveTournaments', v)}
            />
          </section>

          <hr className="app-border-subtle" />

          {/* Rating & Backup */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold app-muted">Rating &amp; backup</h3>
            <div className="space-y-3">

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl app-card">
                <div>
                  <div className="text-[11px] app-muted">Rating</div>
                  <div className="font-display text-lg font-bold tabular-nums">
                    {formatLichessRating(playerRating)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] app-muted">Peak</div>
                  <div className="font-display text-lg font-bold tabular-nums">{playerRating.peakRating}</div>
                </div>
                <div>
                  <div className="text-[11px] app-muted">W / D / L</div>
                  <div className="font-mono text-xs font-semibold tabular-nums pt-1">
                    {playerRating.wins} / {playerRating.draws} / {playerRating.losses}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] app-muted">
                <span className="tabular-nums">
                  Glicko-2 deviation: ±{Math.round(playerRating.rd)}
                  {playerRating.rd > 110 ? ' (provisional)' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmResetRating(true)}
                  className="inline-flex items-center gap-1 app-muted hover:text-rose-500 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset rating
                </button>
              </div>

              {confirmResetRating && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2">
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-snug">
                    Reset your Glicko-2 rating and W/D/L record back to provisional defaults? This cannot be undone.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmResetRating(false)}
                      className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold app-card"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onResetRating();
                        setConfirmResetRating(false);
                      }}
                      className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white"
                    >
                      Reset rating
                    </button>
                  </div>
                </div>
              )}

              {/* Complete Profile Backup / Restore */}
              <div className="pt-2 border-t app-border-subtle space-y-2">
                <div className="space-y-0.5 text-[11px] app-muted">
                  <div>Backup &amp; restore (saved on this device)</div>
                  <div className="text-[10.5px] opacity-80">
                    Includes settings, rating, games, puzzle/training/repertoire progress, blindfold stats, and followed players.
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onExportProfile}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg app-card text-xs font-medium hover:opacity-85 transition-opacity"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export profile
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg app-card text-xs font-medium hover:opacity-85 transition-opacity"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import profile
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onImportProfile(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Desktop Keyboard Shortcuts */}
          <section className="hidden sm:block space-y-2 pt-2 border-t app-border-subtle">
            <h3 className="text-xs font-semibold app-muted pt-3">Keyboard shortcuts</h3>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {[
                ['← / →', 'Step back / forward'],
                ['Home / End', 'Jump to start / latest'],
                ['F', 'Flip board'],
                ['Esc', 'Close open panel'],
              ].map(([keys, desc]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg app-card"
                >
                  <span className="app-muted truncate">{desc}</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded app-surface-subtle shrink-0">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>

          <hr className="app-border-subtle" />

          {/* About, Privacy & Account Deletion */}
          <section className="space-y-3 pb-1">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold app-muted">About &amp; privacy</h3>
              <span className="font-mono text-[11px] app-muted">Shatranj v1.0.0</span>
            </div>
            <p className="text-[11px] app-muted leading-relaxed">
              Your games, puzzles, and preferences stay local on this device by default. Cloud sync is optional and only active when signed in with Google.
            </p>

            {signedInEmail && onDeleteAccount && (
              <div className="p-3 rounded-xl border border-rose-500/25 bg-rose-500/5 space-y-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Delete account &amp; cloud data
                  </div>
                  <div className="text-[11px] app-muted leading-snug">
                    Connected as <span className="font-mono">{signedInEmail}</span>. Permanently deletes your cloud games, profile, and presence data.
                  </div>
                </div>

                {deleteAccountError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 leading-snug">
                    {deleteAccountError}
                  </p>
                )}

                {confirmDeleteAccount ? (
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deletingAccount}
                      onClick={() => {
                        setConfirmDeleteAccount(false);
                        setDeleteAccountError(null);
                      }}
                      className="min-h-[32px] px-3 rounded-lg text-[11px] font-semibold app-card disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deletingAccount}
                      onClick={async () => {
                        setDeletingAccount(true);
                        setDeleteAccountError(null);
                        try {
                          const res = await onDeleteAccount();
                          if (res.ok) {
                            setConfirmDeleteAccount(false);
                            onClose();
                          } else {
                            setDeleteAccountError(res.message || 'Could not delete account.');
                          }
                        } finally {
                          setDeletingAccount(false);
                        }
                      }}
                      className="min-h-[32px] px-3 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {deletingAccount && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>{deletingAccount ? 'Deleting…' : 'Permanently delete'}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="min-h-[34px] px-3 rounded-lg border border-rose-500/35 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete account</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
