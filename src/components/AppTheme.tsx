import React, {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {Check, Grid, Layers, Monitor, Moon, Palette, PanelBottom, PanelLeft, PanelRight, RotateCcw, Sun, X} from 'lucide-react';
import {BOARD_THEMES, BoardThemeId, resolveBoardTheme} from '../chess/types';

export type SurfaceMode = 'solid' | 'glass';
export type AppDockPosition = 'bottom' | 'left' | 'right';

export interface AppThemePreset {
  id: string;
  label: string;
  primary: string;
  secondary: string;
  note: string;
}

export const APP_THEME_PRESETS: AppThemePreset[] = [
  {
    id: 'saga-sage',
    label: 'Saga Sage',
    primary: '#4f7a65',
    secondary: '#9a8460',
    note: 'Botanical sage & warm mineral sand',
  },
  {
    id: 'eucalyptus',
    label: 'Eucalyptus',
    primary: '#3f7c78',
    secondary: '#7691a8',
    note: 'Cool coastal green & slate mist',
  },
  {
    id: 'walnut',
    label: 'Walnut Club',
    primary: '#8a6240',
    secondary: '#52705d',
    note: 'Classic wood & tournament felt',
  },
  {
    id: 'indigo-fog',
    label: 'Indigo Fog',
    primary: '#4d648d',
    secondary: '#8295a8',
    note: 'Quiet slate blue & silver fog',
  },
  {
    id: 'moss-rose',
    label: 'Botanical',
    primary: '#5a7355',
    secondary: '#9c6f6d',
    note: 'Deep moss & muted clay',
  },
];

export interface AppThemeConfig {
  presetId: string;
  primary: string;
  secondary: string;
  includeBackground: boolean;
  surfaceMode: SurfaceMode;
  dockPosition: AppDockPosition;
}

export const DEFAULT_APP_THEME: AppThemeConfig = {
  presetId: 'saga-sage',
  primary: '#4f7a65',
  secondary: '#9a8460',
  includeBackground: false,
  surfaceMode: 'solid',
  dockPosition: 'bottom',
};

const STORAGE_KEY = 'shatranj_v3_theme_v1';

// ---- Color math helpers (WCAG-aware, zero dependencies) ----
function normalizeHex(hex: string, fallback: string): string {
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex, '#4f7a65').slice(1);
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getReadableInk(bgHex: string): string {
  const lum = relativeLuminance(bgHex);
  return lum > 0.42 ? '#111815' : '#f8faf8';
}

function readStoredTheme(): AppThemeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_THEME;
    const parsed = JSON.parse(raw) as Partial<AppThemeConfig>;
    return {
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : DEFAULT_APP_THEME.presetId,
      primary: normalizeHex(parsed.primary ?? DEFAULT_APP_THEME.primary, DEFAULT_APP_THEME.primary),
      secondary: normalizeHex(parsed.secondary ?? DEFAULT_APP_THEME.secondary, DEFAULT_APP_THEME.secondary),
      includeBackground: Boolean(parsed.includeBackground),
      surfaceMode: parsed.surfaceMode === 'glass' ? 'glass' : 'solid',
      dockPosition:
        parsed.dockPosition === 'left' || parsed.dockPosition === 'right'
          ? parsed.dockPosition
          : 'bottom',
    };
  } catch {
    return DEFAULT_APP_THEME;
  }
}

interface AppThemeContextValue {
  theme: AppThemeConfig;
  darkMode: boolean;
  setTheme: (patch: Partial<AppThemeConfig>) => void;
  applyPreset: (preset: AppThemePreset) => void;
  resetTheme: () => void;
  onToggleDark: () => void;
  cssVars: React.CSSProperties;
}

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export const useAppTheme = (): AppThemeContextValue => {
  const ctx = useContext(AppThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used inside AppThemeProvider');
  }
  return ctx;
};

interface AppThemeProviderProps {
  darkMode: boolean;
  onToggleDark: () => void;
  children: React.ReactNode;
}

export const AppThemeProvider: React.FC<AppThemeProviderProps> = ({
  darkMode,
  onToggleDark,
  children,
}) => {
  const [theme, setThemeState] = useState<AppThemeConfig>(readStoredTheme);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const setTheme = (patch: Partial<AppThemeConfig>) => {
    setThemeState((prev) => ({
      ...prev,
      ...patch,
      primary: patch.primary ? normalizeHex(patch.primary, prev.primary) : prev.primary,
      secondary: patch.secondary ? normalizeHex(patch.secondary, prev.secondary) : prev.secondary,
    }));
  };

  const applyPreset = (preset: AppThemePreset) => {
    setThemeState((prev) => ({
      ...prev,
      presetId: preset.id,
      primary: preset.primary,
      secondary: preset.secondary,
    }));
  };

  const resetTheme = () => setThemeState(DEFAULT_APP_THEME);

  const cssVars = useMemo<React.CSSProperties>(() => {
    const isGlass = theme.surfaceMode === 'glass';
    const primary = theme.primary;
    const secondary = theme.secondary;

    // Gentle optical boost for dark mode readability
    const activePrimary = darkMode ? mixHex(primary, '#eef5f0', 0.16) : primary;
    const activeSecondary = darkMode ? mixHex(secondary, '#f4efe6', 0.16) : secondary;

    const baseBgDark = theme.includeBackground
      ? mixHex('#151c18', mixHex(primary, secondary, 0.28), 0.26)
      : mixHex('#161d19', mixHex(primary, secondary, 0.25), 0.12);
    const baseBgLight = theme.includeBackground
      ? mixHex('#f5f6f2', mixHex(primary, secondary, 0.3), 0.16)
      : mixHex('#f4f5f2', mixHex(primary, secondary, 0.25), 0.06);

    const bg = darkMode ? baseBgDark : baseBgLight;

    const solidSurfaceDark = theme.includeBackground
      ? mixHex(baseBgDark, '#ffffff', 0.085)
      : mixHex('#202924', primary, 0.11);
    const solidSurfaceLight = theme.includeBackground
      ? mixHex('#ffffff', primary, 0.045)
      : mixHex('#fcfcfa', primary, 0.025);

    const surface = isGlass
      ? darkMode
        ? hexToRgba(mixHex('#1c2520', primary, theme.includeBackground ? 0.22 : 0.12), 0.68)
        : hexToRgba(mixHex('#ffffff', primary, theme.includeBackground ? 0.08 : 0.03), 0.66)
      : darkMode
      ? solidSurfaceDark
      : solidSurfaceLight;

    const surfaceSubtle = isGlass
      ? darkMode
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(255, 255, 255, 0.56)'
      : darkMode
      ? mixHex(solidSurfaceDark, '#ffffff', 0.07)
      : mixHex(baseBgLight, '#000000', 0.045);

    const border = isGlass
      ? darkMode
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(20, 32, 26, 0.12)'
      : darkMode
      ? hexToRgba(mixHex('#e8f0ea', primary, 0.18), 0.14)
      : hexToRgba(mixHex('#16221c', primary, 0.25), 0.11);

    const borderSubtle = darkMode
      ? 'rgba(232, 240, 234, 0.085)'
      : 'rgba(22, 34, 28, 0.06)';

    const text = darkMode ? '#f0f5f1' : '#16201b';
    const muted = darkMode ? 'rgba(220, 232, 224, 0.68)' : 'rgba(22, 32, 27, 0.58)';

    const dockBg = isGlass
      ? darkMode
        ? hexToRgba(mixHex('#19211d', primary, 0.14), 0.72)
        : hexToRgba('#ffffff', 0.68)
      : darkMode
      ? hexToRgba(solidSurfaceDark, 0.96)
      : hexToRgba(solidSurfaceLight, 0.96);

    const dockBorder = isGlass
      ? darkMode
        ? 'rgba(255, 255, 255, 0.18)'
        : 'rgba(20, 32, 26, 0.13)'
      : darkMode
      ? 'rgba(232, 240, 234, 0.14)'
      : 'rgba(22, 34, 28, 0.1)';

    const cardShadow = isGlass
      ? darkMode
        ? '0 12px 34px -18px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.09)'
        : '0 12px 32px -18px rgba(18, 30, 24, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.78)'
      : darkMode
      ? '0 6px 20px -14px rgba(0, 0, 0, 0.45)'
      : '0 4px 16px -12px rgba(18, 30, 24, 0.1)';

    const dockShadow = isGlass
      ? darkMode
        ? '0 18px 46px -14px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
        : '0 18px 40px -16px rgba(18, 30, 24, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.88)'
      : darkMode
      ? '0 14px 36px -12px rgba(0, 0, 0, 0.58)'
      : '0 14px 32px -14px rgba(18, 30, 24, 0.18)';

    const inputBg = isGlass
      ? darkMode
        ? 'rgba(14, 20, 17, 0.45)'
        : 'rgba(255, 255, 255, 0.65)'
      : darkMode
      ? 'rgba(14, 20, 17, 0.38)'
      : '#ffffff';

    const drawerBg = isGlass
      ? darkMode
        ? hexToRgba(mixHex('#1a231e', primary, theme.includeBackground ? 0.22 : 0.1), 0.9)
        : hexToRgba(mixHex('#ffffff', primary, theme.includeBackground ? 0.08 : 0.02), 0.88)
      : darkMode
      ? solidSurfaceDark
      : solidSurfaceLight;

    // Dynamic chessboard palette synchronized with the active app theme in both light & dark modes
    const primaryLum = relativeLuminance(primary);
    const boardLight = darkMode
      ? mixHex('#b8c3bb', primary, 0.14)
      : mixHex('#f8f6ef', primary, 0.06);
    const boardDark = darkMode
      ? primaryLum < 0.06
        ? mixHex(primary, '#44554d', 0.45)
        : primaryLum > 0.52
        ? mixHex(primary, '#33423a', 0.58)
        : mixHex(primary, '#212c26', 0.28)
      : primaryLum < 0.06
      ? mixHex(primary, '#9db1a6', 0.44)
      : primaryLum > 0.52
      ? mixHex(primary, '#3d4c45', 0.38)
      : mixHex(primary, '#eef3ef', 0.24);
    const boardLastLight = mixHex(boardLight, secondary, darkMode ? 0.38 : 0.32);
    const boardLastDark = mixHex(boardDark, secondary, darkMode ? 0.4 : 0.34);
    const boardSelected = hexToRgba(activePrimary, 0.44);
    const boardCoordLight = darkMode ? mixHex(boardDark, '#141c18', 0.35) : mixHex(boardDark, '#141d18', 0.35);
    const boardCoordDark = darkMode
      ? mixHex(boardLight, '#eef4ef', 0.35)
      : relativeLuminance(boardDark) > 0.38
      ? '#16201b'
      : mixHex(boardLight, '#ffffff', 0.28);

    return {
      ['--app-primary' as string]: activePrimary,
      ['--app-primary-ink' as string]: getReadableInk(activePrimary),
      ['--app-primary-soft' as string]: hexToRgba(activePrimary, darkMode ? 0.2 : 0.14),
      ['--app-primary-border' as string]: hexToRgba(activePrimary, darkMode ? 0.42 : 0.34),
      ['--app-secondary' as string]: activeSecondary,
      ['--app-secondary-ink' as string]: getReadableInk(activeSecondary),
      ['--app-secondary-soft' as string]: hexToRgba(activeSecondary, darkMode ? 0.18 : 0.13),
      ['--app-secondary-soft-hover' as string]: hexToRgba(activeSecondary, darkMode ? 0.26 : 0.2),
      ['--app-secondary-border' as string]: hexToRgba(activeSecondary, darkMode ? 0.36 : 0.28),
      ['--app-bg' as string]: bg,
      ['--app-surface' as string]: surface,
      ['--app-drawer-bg' as string]: drawerBg,
      ['--app-surface-subtle' as string]: surfaceSubtle,
      ['--app-border' as string]: border,
      ['--app-border-subtle' as string]: borderSubtle,
      ['--app-text' as string]: text,
      ['--app-muted' as string]: muted,
      ['--app-input-bg' as string]: inputBg,
      ['--app-dock-bg' as string]: dockBg,
      ['--app-dock-border' as string]: dockBorder,
      ['--app-dock-shadow' as string]: dockShadow,
      ['--app-card-shadow' as string]: cardShadow,
      ['--app-blur' as string]: isGlass ? '20px' : '0px',
      ['--app-dock-blur' as string]: isGlass ? '24px' : '10px',
      ['--app-saturate' as string]: isGlass ? '160%' : '100%',
      ['--board-light' as string]: boardLight,
      ['--board-dark' as string]: boardDark,
      ['--board-last-light' as string]: boardLastLight,
      ['--board-last-dark' as string]: boardLastDark,
      ['--board-selected' as string]: boardSelected,
      ['--board-coord-light' as string]: boardCoordLight,
      ['--board-coord-dark' as string]: boardCoordDark,
    };
  }, [darkMode, theme]);

  // Sync browser/Android status bar color, root color-scheme, and body background/text
  useEffect(() => {
    const vars = cssVars as Record<string, string>;
    const bg = vars['--app-bg'] ?? (darkMode ? '#101512' : '#f4f5f2');
    const text = vars['--app-text'] ?? (darkMode ? '#edf2ee' : '#16201b');
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    document.body.style.backgroundColor = bg;
    document.body.style.color = text;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', bg);
    }
  }, [cssVars, darkMode]);

  return (
    <AppThemeContext.Provider
      value={{theme, darkMode, setTheme, applyPreset, resetTheme, onToggleDark, cssVars}}
    >
      {children}
    </AppThemeContext.Provider>
  );
};

interface ThemeStudioPopoverProps {
  open: boolean;
  onClose: () => void;
  boardTheme?: BoardThemeId;
  onChangeBoardTheme?: (id: BoardThemeId) => void;
  themeMode?: 'light' | 'dark' | 'system';
  onChangeThemeMode?: (mode: 'light' | 'dark' | 'system') => void;
}

const QUICK_PRIMARY_SWATCHES = ['#4f7a65', '#3f7c78', '#5a7355', '#4d648d', '#8a6240', '#7a5c7e'];
const QUICK_SECONDARY_SWATCHES = ['#9a8460', '#7691a8', '#9c6f6d', '#8c9c70', '#52705d', '#a38970'];

/**
 * Compact live Theme Studio allowing users to preview Saga Sage, custom primary &
 * secondary colors, board square theme, background tinting, and Solid vs Frosted Glass surfaces.
 */
export const ThemeStudioPopover: React.FC<ThemeStudioPopoverProps> = ({
  open,
  onClose,
  boardTheme = 'slate',
  onChangeBoardTheme,
  themeMode,
  onChangeThemeMode,
}) => {
  const {theme, darkMode, setTheme, applyPreset, resetTheme, onToggleDark, cssVars} = useAppTheme();
  const activeMode: 'light' | 'dark' | 'system' = themeMode ?? (darkMode ? 'dark' : 'light');
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Theme Studio"
      className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] right-3 sm:right-5 z-[70] w-[min(92vw,356px)] max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto thin-scroll rounded-3xl p-4 app-modal space-y-4"
      style={{boxShadow: 'var(--app-dock-shadow)'}}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
          <h2 className="font-display text-sm font-bold">Theme Studio</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={resetTheme}
            title="Reset to Saga Sage default"
            className="min-h-[30px] px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 hover:opacity-80"
            style={{color: 'var(--app-muted)'}}
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Theme Studio"
            className="min-h-[30px] min-w-[30px] rounded-lg inline-flex items-center justify-center hover:opacity-80"
            style={{color: 'var(--app-muted)'}}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Appearance: Light / Dark / System */}
      <div className="space-y-2">
        <div className="p-1 rounded-xl grid grid-cols-3 gap-1 app-surface-subtle" role="group" aria-label="Color appearance">
          {(
            [
              {id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" />},
              {id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" />},
              {id: 'system', label: 'System', icon: <Monitor className="w-3.5 h-3.5" />},
            ] as const
          ).map((opt) => {
            const active = activeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (onChangeThemeMode) {
                    onChangeThemeMode(opt.id);
                  } else if (opt.id === 'light' && darkMode) {
                    onToggleDark();
                  } else if (opt.id === 'dark' && !darkMode) {
                    onToggleDark();
                  }
                }}
                className="min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Surface style: Solid / Glass */}
        <div className="p-1 rounded-xl grid grid-cols-2 gap-1 app-surface-subtle" role="group" aria-label="Surface style">
          {(['solid', 'glass'] as const).map((mode) => {
            const active = theme.surfaceMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => setTheme({surfaceMode: mode})}
                className="min-h-[32px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                {mode === 'glass' && <Layers className="w-3 h-3" />}
                <span>{mode === 'solid' ? 'Solid' : 'Glass'}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chessboard Theme Picker — right at top for instant access */}
      {onChangeBoardTheme && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium flex items-center justify-between gap-1.5" style={{color: 'var(--app-muted)'}}>
            <span className="inline-flex items-center gap-1.5">
              <Grid className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
              <span>Board theme</span>
            </span>
            <span className="text-[10px] opacity-75">Synced &amp; curated</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const t = resolveBoardTheme(id, darkMode);
              const active = boardTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeBoardTheme(id)}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl text-center transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--app-primary-soft)',
                          border: '1px solid var(--app-primary-border)',
                        }
                      : {
                          backgroundColor: 'var(--app-surface-subtle)',
                          border: '1px solid var(--app-border-subtle)',
                        }
                  }
                >
                  <span className="grid grid-cols-2 grid-rows-2 w-8 h-8 rounded-md overflow-hidden shrink-0 ring-1 ring-black/15">
                    {(() => {
                      const vars = cssVars as Record<string, string>;
                      const lightHex = id === 'match' ? vars['--board-light'] || t.light : t.light;
                      const darkHex = id === 'match' ? vars['--board-dark'] || t.dark : t.dark;
                      return (
                        <>
                          <span style={{backgroundColor: lightHex}} />
                          <span style={{backgroundColor: darkHex}} />
                          <span style={{backgroundColor: darkHex}} />
                          <span style={{backgroundColor: lightHex}} />
                        </>
                      );
                    })()}
                  </span>
                  <span className="w-full text-[10.5px] font-semibold leading-tight truncate flex items-center justify-center gap-0.5">
                    <span className="truncate">{id === 'match' ? 'Match App' : t.name}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Desktop Dock Position */}
      <div className="hidden md:block space-y-1.5">
        <div className="text-[11px] font-medium" style={{color: 'var(--app-muted)'}}>
          Desktop dock position
        </div>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl app-surface-subtle">
          {(
            [
              {id: 'bottom', label: 'Bottom', icon: <PanelBottom className="w-3.5 h-3.5" />},
              {id: 'left', label: 'Left', icon: <PanelLeft className="w-3.5 h-3.5" />},
              {id: 'right', label: 'Right', icon: <PanelRight className="w-3.5 h-3.5" />},
            ] as const
          ).map((opt) => {
            const active = theme.dockPosition === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme({dockPosition: opt.id})}
                className="min-h-[32px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Curated Presets */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{color: 'var(--app-muted)'}}>
          Curated palettes
        </div>
        <div className="grid grid-cols-1 gap-1">
          {APP_THEME_PRESETS.map((preset) => {
            const active = theme.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="w-full min-h-[38px] px-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--app-primary-soft)',
                        border: '1px solid var(--app-primary-border)',
                      }
                    : {border: '1px solid transparent'}
                }
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="inline-flex items-center shrink-0">
                    <span
                      className="w-4 h-4 rounded-full border border-white/30"
                      style={{backgroundColor: preset.primary}}
                    />
                    <span
                      className="w-4 h-4 rounded-full -ml-1.5 border border-white/30"
                      style={{backgroundColor: preset.secondary}}
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{preset.label}</div>
                    <div className="text-[10.5px] truncate" style={{color: 'var(--app-muted)'}}>
                      {preset.note}
                    </div>
                  </div>
                </div>
                {active && <Check className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Primary & Secondary pickers */}
      <div className="grid grid-cols-2 gap-3 pt-1 border-t" style={{borderColor: 'var(--app-border-subtle)'}}>
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium block" style={{color: 'var(--app-muted)'}}>
            Primary color
          </label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={theme.primary}
              onChange={(e) => setTheme({presetId: 'custom', primary: e.target.value})}
              aria-label="Primary color picker"
              className="w-9 h-9 rounded-lg border-0 bg-transparent cursor-pointer p-0 shrink-0"
            />
            <span className="font-mono text-[11px] tabular-nums">{theme.primary.toUpperCase()}</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_PRIMARY_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Primary ${hex}`}
                onClick={() => setTheme({presetId: 'custom', primary: hex})}
                className="w-5 h-5 rounded-full border border-white/30 transition-transform hover:scale-110"
                style={{
                  backgroundColor: hex,
                  outline: theme.primary === hex ? '2px solid var(--app-text)' : 'none',
                  outlineOffset: 1,
                }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-medium block" style={{color: 'var(--app-muted)'}}>
            Secondary color
          </label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={theme.secondary}
              onChange={(e) => setTheme({presetId: 'custom', secondary: e.target.value})}
              aria-label="Secondary color picker"
              className="w-9 h-9 rounded-lg border-0 bg-transparent cursor-pointer p-0 shrink-0"
            />
            <span className="font-mono text-[11px] tabular-nums">{theme.secondary.toUpperCase()}</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_SECONDARY_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Secondary ${hex}`}
                onClick={() => setTheme({presetId: 'custom', secondary: hex})}
                className="w-5 h-5 rounded-full border border-white/30 transition-transform hover:scale-110"
                style={{
                  backgroundColor: hex,
                  outline: theme.secondary === hex ? '2px solid var(--app-text)' : 'none',
                  outlineOffset: 1,
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Include Background Toggle */}
      <button
        type="button"
        onClick={() => setTheme({includeBackground: !theme.includeBackground})}
        className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-3 app-surface-subtle text-left"
      >
        <div>
          <div className="text-xs font-semibold">Tint app background</div>
          <div className="text-[10.5px]" style={{color: 'var(--app-muted)'}}>
            Blend primary &amp; secondary into the canvas
          </div>
        </div>
        <span
          className="w-10 h-6 rounded-full relative transition-colors shrink-0"
          style={{
            backgroundColor: theme.includeBackground ? 'var(--app-primary)' : 'rgba(128,136,132,0.32)',
          }}
        >
          <span
            className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform"
            style={{
              transform: theme.includeBackground ? 'translateX(18px)' : 'translateX(2px)',
            }}
          />
        </span>
      </button>
    </div>
  );
};
