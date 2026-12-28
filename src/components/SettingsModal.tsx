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
import {BOARD_THEMES, BoardThemeId, EngineBackend, EngineSettings, resolveBoardTheme} from '../chess/types';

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
      <div className="text-xs font-medium">{label}</div>
      {desc && <div className="text-[11px] app-muted">{desc}</div>}
    </div>
    <span
      className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
      style={{backgroundColor: checked ? 'var(--app-primary)' : 'rgba(128,136,132,0.35)'}}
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
          {/* Player Profile & Lichess Glicko-2 Rating */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold app-muted">Profile &amp; Lichess rating</h3>
            <div className="space-y-3">
              <div className="relative">
                <User className="w-3.5 h-3.5 app-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={24}
                  value={settings.playerName}
                  onChange={(e) => update('playerName', e.target.value)}
                  placeholder="Your name"
                  aria-label="Your player name"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg app-input"
                />
              </div>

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
                  onClick={onResetRating}
                  className="inline-flex items-center gap-1 app-muted hover:text-rose-500 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset rating
                </button>
              </div>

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

          <hr className="app-border-subtle" />

          {/* Appearance — Light / Dark & Board Theme */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold app-muted">Theme</h3>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl app-card">
              <button
                type="button"
                onClick={() => update('darkMode', false)}
                className="inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all"
                style={
                  !settings.darkMode
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => update('darkMode', true)}
                className="inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all"
                style={
                  settings.darkMode
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
            </div>

            <div className="pt-2 space-y-2">
              <div className="text-[11px] font-semibold app-muted">Board theme</div>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                  const t = resolveBoardTheme(id, settings.darkMode);
                  const active = settings.boardTheme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update('boardTheme', id)}
                      className="flex flex-col items-center gap-1.5 p-2 rounded-xl border text-center transition-all"
                      style={
                        active
                          ? {backgroundColor: 'var(--app-primary-soft)', borderColor: 'var(--app-primary-border)'}
                          : {backgroundColor: 'var(--app-surface-subtle)', borderColor: 'var(--app-border-subtle)'}
                      }
                    >
                      <span className="grid grid-cols-2 grid-rows-2 w-8 h-8 rounded-md overflow-hidden shrink-0 ring-1 ring-black/15">
                        <span style={{backgroundColor: t.light}} />
                        <span style={{backgroundColor: t.dark}} />
                        <span style={{backgroundColor: t.dark}} />
                        <span style={{backgroundColor: t.light}} />
                      </span>
                      <span className="w-full text-[11px] font-semibold truncate">
                        {id === 'match' ? 'Match App' : t.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <hr className="app-border-subtle" />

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
                  className="w-full app-range"
                />
              </label>
            )}

            <div className="space-y-1.5 pt-1">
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

          {/* Preferences Toggles */}
          <section className="space-y-1">
            <h3 className="text-xs font-semibold app-muted mb-1.5">Play &amp; analysis</h3>
            <p className="text-[11px] app-muted pb-1">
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
              label="Coach on board"
              desc="Runs locally with Stockfish (works offline) and compares your move against the best line from the same position"
              checked={Boolean(settings.coachEnabled)}
              onChange={(v) => update('coachEnabled', v)}
            />
            <ToggleRow
              label="Sound effects"
              checked={settings.soundEnabled}
              onChange={(v) => update('soundEnabled', v)}
            />
          </section>

          <hr className="app-border-subtle" />

          {/* Desktop Keyboard Shortcuts */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold app-muted">Keyboard shortcuts</h3>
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
        </div>
      </div>
    </div>
  );
};
