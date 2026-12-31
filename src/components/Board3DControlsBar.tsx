import React from 'react';
import {Box, Hand, Move3d, RotateCcw} from 'lucide-react';
import {
  BOARD_3D_PRESETS,
  Board3dViewState,
  DEFAULT_BOARD_3D_VIEW,
  elevationToPolarDeg,
  polarToElevationDeg,
} from './chess3d/board3dView';

interface Board3DControlsBarProps {
  view: Board3dViewState;
  cameraMode: 'move' | 'orbit';
  onChangeCameraMode: (mode: 'move' | 'orbit') => void;
  onChangeView: (next: Board3dViewState) => void;
  onSwitchTo2d: () => void;
}

export const Board3DControlsBar: React.FC<Board3DControlsBarProps> = ({
  view,
  cameraMode,
  onChangeCameraMode,
  onChangeView,
  onSwitchTo2d,
}) => {
  const elevationDeg = polarToElevationDeg(view.polarDeg);
  const azimuthDeg = Math.round(view.azimuthDeg);

  return (
    <div
      className="w-full shrink-0 app-surface rounded-2xl px-2.5 py-2 border app-border-subtle space-y-2"
      aria-label="3D Board plane controls"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => onChangeCameraMode(cameraMode === 'move' ? 'orbit' : 'move')}
            title={
              cameraMode === 'move'
                ? 'Move Pieces locked — tap to drag board plane directly (or use 2 fingers / Alt+Drag)'
                : 'Adjust Plane active — drag board to tilt & rotate (tap to return to Move Pieces)'
            }
            className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
            style={
              cameraMode === 'orbit'
                ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
            }
          >
            {cameraMode === 'orbit' ? (
              <>
                <Move3d className="w-3.5 h-3.5" />
                <span>Adjust Plane</span>
              </>
            ) : (
              <>
                <Hand className="w-3.5 h-3.5" />
                <span>Move Pieces</span>
              </>
            )}
          </button>

          {BOARD_3D_PRESETS.map((preset) => {
            const active =
              Math.abs(view.polarDeg - preset.view.polarDeg) < 3 &&
              Math.abs(view.azimuthDeg - preset.view.azimuthDeg) < 4;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeView({...preset.view})}
                title={preset.title}
                className="min-h-[28px] px-2 rounded-lg text-[10.5px] font-semibold transition-colors"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                    : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onChangeView({...DEFAULT_BOARD_3D_VIEW})}
            title="Reset 3D plane to default OTB angle"
            aria-label="Reset 3D angle"
            className="min-h-[28px] min-w-[28px] px-1.5 rounded-lg app-surface-subtle text-[10.5px] font-semibold inline-flex items-center gap-1 hover:opacity-85"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onSwitchTo2d}
            title="Switch back to 2D board"
            className="min-h-[28px] px-2 rounded-lg app-surface-subtle text-[10.5px] font-semibold inline-flex items-center gap-1 hover:opacity-85"
          >
            <Box className="w-3 h-3 opacity-70" />
            <span>2D</span>
          </button>
        </div>
      </div>

      {/* Tactile Touch & Desktop Sliders for Board Plane Elevation & Rotation */}
      <div className="grid grid-cols-2 gap-3 pt-0.5">
        <label className="space-y-1 block">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-medium app-muted">Board Tilt</span>
            <span className="font-mono tabular-nums font-semibold" style={{color: 'var(--app-primary)'}}>
              {elevationDeg}°
            </span>
          </div>
          <input
            type="range"
            min={14}
            max={80}
            step={1}
            value={elevationDeg}
            onChange={(e) =>
              onChangeView({
                ...view,
                polarDeg: elevationToPolarDeg(Number(e.target.value)),
              })
            }
            aria-label="3D Board tilt elevation"
            className="w-full app-range"
          />
        </label>

        <label className="space-y-1 block">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-medium app-muted">Plane Angle</span>
            <span className="font-mono tabular-nums font-semibold" style={{color: 'var(--app-primary)'}}>
              {azimuthDeg > 0 ? `+${azimuthDeg}°` : `${azimuthDeg}°`}
            </span>
          </div>
          <input
            type="range"
            min={-90}
            max={90}
            step={1}
            value={Math.max(-90, Math.min(90, azimuthDeg))}
            onChange={(e) =>
              onChangeView({
                ...view,
                azimuthDeg: Number(e.target.value),
              })
            }
            aria-label="3D Board rotation angle"
            className="w-full app-range"
          />
        </label>
      </div>
    </div>
  );
};
