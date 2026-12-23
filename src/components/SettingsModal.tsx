import React, {useEffect, useRef, useState} from 'react';
import {Check, CloudDownload, Download, Loader2, Moon, Radio, RotateCcw, Sun, Trash2, Upload, User, WifiOff, X} from 'lucide-react';
import {formatLichessRating, getAdaptiveEngineElo, PlayerRating} from '../chess/rating';
import {
  deleteFullStockfishCache,
  downloadFullStockfish,
  formatBytesMb,
  FullStockfishCacheInfo,
  FullStockfishProgress,
  getFullStockfishCacheInfo,
} from '../chess/stockfishCache';
import {EngineBackend, EngineSettings} from '../chess/types';

interface SettingsModalProps {
  open: boolean;
  settings: EngineSettings;
  playerRating: PlayerRating;
  isOnline: boolean;
  syncingData: boolean;
  lastSyncAt: string | null;
  cachedPuzzlesCount: number;
  onSyncLatestData: () => void;
  onChange: (next: EngineSettings) => void;
  onResetRating: () => void;
  onExportProfile: () => void;
  onImportProfile: (file: File) => void;
  onClose: () => void;
}

const BACKENDS: Array<{id: EngineBackend; label: string; desc: string}> = [
  {id: 'auto', label: 'Auto (Cloud + Local Stockfish)', desc: 'Deepest evaluation online with instant offline fallback'},
  {id: 'local-stockfish', label: 'Lite Stockfish WASM (2.2 MB)', desc: 'Bundled, instant startup, fully offline in browser'},
  {id: 'full-stockfish', label: 'Full Stockfish 18 NNUE (~99 MB)', desc: 'Strongest local single-threaded engine (download on demand)'},
  {id: 'custom-uci', label: 'Custom UCI Engine URL', desc: 'Connect any single-threaded UCI worker script'},
  {id: 'builtin', label: 'Fast Built-in Engine', desc: 'Lightweight instant JS evaluator'},
];

interface ToggleRowProps {
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({label, desc, checked, onChange}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-4 py-2 text-left group"
  >
    <div className="min-w-0">
      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{label}</div>
      {desc && <div className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</div>}
    </div>
    <span
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
      }`}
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

  useEffect(() => {
    if (!open) return;
    getFullStockfishCacheInfo().then(setCacheInfo);
  }, [open]);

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
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div
        className="w-full sm:max-w-[460px] max-h-[88dvh] flex flex-col bg-white dark:bg-[#111722] text-slate-900 dark:text-slate-100 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold tracking-tight">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto thin-scroll px-5 py-5 space-y-6">
          {/* Player Profile & Lichess Glicko-2 Rating */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Profile &amp; Lichess rating</h3>
            <div className="space-y-3">
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={24}
                  value={settings.playerName}
                  onChange={(e) => update('playerName', e.target.value)}
                  placeholder="Your name"
                  aria-label="Your player name"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Rating</div>
                  <div className="font-display text-lg font-bold tabular-nums">
                    {formatLichessRating(playerRating)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Peak</div>
                  <div className="font-display text-lg font-bold tabular-nums">{playerRating.peakRating}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">W / D / L</div>
                  <div className="font-mono text-xs font-semibold tabular-nums pt-1">
                    {playerRating.wins} / {playerRating.draws} / {playerRating.losses}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">
                  Glicko-2 deviation: ±{Math.round(playerRating.rd)}
                  {playerRating.rd > 110 ? ' (provisional)' : ''}
                </span>
                <button
                  type="button"
                  onClick={onResetRating}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-500 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset rating
                </button>
              </div>

              {/* Complete Profile Backup / Restore */}
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                <div className="space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <div>Backup &amp; restore (saved on this device)</div>
                  <div className="text-[10.5px] text-slate-400 dark:text-slate-500">
                    Includes settings, rating, games, puzzle &amp; blindfold stats, and followed players.
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onExportProfile}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export profile
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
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

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Appearance — Light / Dark only */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Theme</h3>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => update('darkMode', false)}
                className={`inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all ${
                  !settings.darkMode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => update('darkMode', true)}
                className={`inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all ${
                  settings.darkMode
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
            </div>
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Engine & Strength */}
          <section className="space-y-4">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Engine &amp; strength</h3>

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
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {settings.engineElo}
                  </span>
                </div>
                <input
                  type="range"
                  min={700}
                  max={2800}
                  step={50}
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
                  className="w-full accent-emerald-500"
                />
              </label>
            )}

            <div className="space-y-1.5 pt-1">
              {BACKENDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => update('backend', b.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors ${
                    settings.backend === b.id
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="text-xs font-semibold flex items-center justify-between gap-2">
                    <span>{b.label}</span>
                    {b.id === 'full-stockfish' && cacheInfo.cached && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                        <Check className="w-3 h-3" />
                        {formatBytesMb(cacheInfo.sizeBytes)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{b.desc}</div>
                </button>
              ))}
            </div>

            {/* On-demand Full Stockfish 18 NNUE Download & Browser Cache */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold">Full Stockfish 18 (Offline Cache)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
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
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-[width] duration-200"
                      style={{width: `${downloadProgress.percent ?? 15}%`}}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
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
                          settings.backend === 'full-stockfish'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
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
                        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDownloadFull}
                      className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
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
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block" htmlFor="custom-uci-url">
                  Custom UCI worker script URL
                </label>
                <input
                  id="custom-uci-url"
                  type="url"
                  value={settings.customUrl}
                  onChange={(e) => update('customUrl', e.target.value)}
                  placeholder="https://example.com/stockfish-17-single.js"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 pt-1">
              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium">Lines</span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{settings.multiPv}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={settings.multiPv}
                  onChange={(e) => update('multiPv', Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium">Depth</span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{settings.analysisDepth}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={20}
                  value={settings.analysisDepth}
                  onChange={(e) => update('analysisDepth', Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium">Review</span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{settings.reviewDepth}</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={14}
                  value={settings.reviewDepth}
                  onChange={(e) => update('reviewDepth', Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>
            </div>
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Preferences Toggles */}
          <section className="space-y-1">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">Play &amp; analysis</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pb-1">
              The evaluation bar automatically appears only in Analyze and Review mode so your board stays unobstructed while playing.
            </p>
            <ToggleRow
              label="Best-move arrows in analysis"
              checked={settings.showArrows}
              onChange={(v) => update('showArrows', v)}
            />
            <ToggleRow
              label="Move badges on board"
              checked={settings.showBadges}
              onChange={(v) => update('showBadges', v)}
            />
            <ToggleRow
              label="Auto-analyze in Analyze mode"
              checked={settings.autoAnalyze}
              onChange={(v) => update('autoAnalyze', v)}
            />
            <ToggleRow
              label="Sound effects"
              checked={settings.soundEnabled}
              onChange={(v) => update('soundEnabled', v)}
            />
          </section>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Offline Cache & Optional Online Features */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Offline &amp; online sync</h3>
              <span
                className={`inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full ${
                  isOnline
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {isOnline ? <Radio className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Shatranj works offline out of the box. Pull fresh daily &amp; tactical puzzles whenever connected to store them locally for offline use.
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Cached online puzzles: {cachedPuzzlesCount}</span>
                <span>
                  {lastSyncAt ? `Last sync: ${new Date(lastSyncAt).toLocaleDateString()}` : 'Not synced yet'}
                </span>
              </div>
              <button
                type="button"
                onClick={onSyncLatestData}
                disabled={syncingData || !isOnline}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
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
              label="Tournaments & live boards (optional)"
              desc="Show live GM TV boards, OTB broadcasts, and arenas in Games tab when online"
              checked={settings.showLiveTournaments}
              onChange={(v) => update('showLiveTournaments', v)}
            />
          </section>
        </div>
      </div>
    </div>
  );
};
