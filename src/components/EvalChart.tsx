import React, {useMemo, useState} from 'react';
import {evalToNumericCp, formatEval} from '../chess/classifier';
import {AnalyzedMove} from '../chess/types';

type GraphFilter = 'all' | 'issues' | 'strong' | 'w' | 'b';

interface EvalChartProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  showFilters?: boolean;
  title?: string;
}

export const EvalChart: React.FC<EvalChartProps> = React.memo(({
  moves,
  currentPly,
  onSelectPly,
  showFilters = true,
  title = 'Position graph',
}) => {
  const [filter, setFilter] = useState<GraphFilter>('all');
  const [hoverPly, setHoverPly] = useState<number | null>(null);

  const evaluatedCount = useMemo(() => moves.filter((m) => m.evalAfter).length, [moves]);
  const hasClassifications = useMemo(
    () => moves.some((m) => m.classification && m.classification !== 'good' && m.classification !== 'book'),
    [moves]
  );

  const width = 360;
  const height = 84;
  const midY = height / 2;
  const maxCp = 700;
  const totalPlies = Math.max(1, moves.length);

  const {points, linePath, areaPath} = useMemo(() => {
    const pts: Array<{
      ply: number;
      x: number;
      y: number;
      cp: number;
      label: string;
      san?: string;
      color?: 'w' | 'b';
      cls?: string;
      hasEval: boolean;
    }> = [{ply: 0, x: 0, y: midY, cp: 20, label: '+0.2', hasEval: true}];

    for (const m of moves) {
      const score = m.san.endsWith('#')
        ? {cp: m.color === 'w' ? 10000 : -10000, mate: 0}
        : m.evalAfter;
      const rawCp = score ? evalToNumericCp(score) : pts[pts.length - 1].cp;
      const clamped = Math.max(-maxCp, Math.min(maxCp, rawCp));
      const y = midY - (clamped / maxCp) * (midY - 5);
      const x = (m.ply / totalPlies) * width;
      pts.push({
        ply: m.ply,
        x,
        y,
        cp: rawCp,
        label: score ? formatEval(score) : '',
        san: m.san,
        color: m.color,
        cls: m.classification,
        hasEval: Boolean(score),
      });
    }

    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L ${width} ${midY} L 0 ${midY} Z`;
    return {points: pts, linePath: line, areaPath: area};
  }, [moves, totalPlies]);

  const filteredDots = useMemo(
    () =>
      points.filter((p) => {
        if (p.ply === 0) return false;
        if (filter === 'issues') return p.cls === 'blunder' || p.cls === 'mistake' || p.cls === 'miss' || p.cls === 'inaccuracy';
        if (filter === 'strong') return p.cls === 'brilliant' || p.cls === 'great';
        if (filter === 'w') return p.color === 'w' && p.hasEval;
        if (filter === 'b') return p.color === 'b' && p.hasEval;
        return p.cls === 'brilliant' || p.cls === 'blunder' || p.cls === 'mistake' || p.cls === 'great';
      }),
    [points, filter]
  );

  if (evaluatedCount === 0) {
    return (
      <div className="h-[88px] px-3 flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/60 dark:bg-slate-900/40">
        <span>Move through positions or run Review to plot the live graph.</span>
      </div>
    );
  }

  const displayPoint =
    points.find((p) => p.ply === (hoverPly ?? currentPly)) ?? points[points.length - 1];
  const activePoint = points.find((p) => p.ply === currentPly);

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(relX * totalPlies);
    onSelectPly(Math.max(0, Math.min(moves.length, targetPly)));
  };

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(relX * totalPlies);
    setHoverPly(Math.max(0, Math.min(moves.length, targetPly)));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 min-w-0 text-[11px]">
          <span className="font-semibold text-slate-600 dark:text-slate-300 truncate">{title}</span>
          {displayPoint && (
            <span
              className="font-mono font-bold tabular-nums shrink-0"
              style={{color: 'var(--app-primary, #059669)'}}
            >
              {displayPoint.ply > 0 ? `${Math.ceil(displayPoint.ply / 2)}.${displayPoint.color === 'b' ? '..' : ''} ${displayPoint.san} ` : 'Start '}
              {displayPoint.label}
            </span>
          )}
        </div>
        {showFilters && (
          <div className="flex items-center gap-1 shrink-0">
            {(
              [
                {id: 'all', label: 'All'},
                ...(hasClassifications
                  ? [
                      {id: 'issues' as const, label: '?!'},
                      {id: 'strong' as const, label: '!!'},
                    ]
                  : []),
                {id: 'w', label: 'W'},
                {id: 'b', label: 'B'},
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                  filter === f.id
                    ? 'text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
                style={
                  filter === f.id
                    ? {
                        backgroundColor: 'var(--app-primary, #059669)',
                        color: 'var(--app-primary-ink, #ffffff)',
                      }
                    : undefined
                }
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        className="w-full rounded-xl bg-slate-100/80 dark:bg-slate-900/90 border border-slate-300/70 dark:border-slate-800 overflow-hidden"
        style={{
          backgroundColor: 'var(--app-input-bg, rgba(241, 245, 249, 0.85))',
          borderColor: 'var(--app-border-subtle, rgba(148, 163, 184, 0.28))',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[84px] cursor-pointer block"
          onClick={handleClick}
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverPly(null)}
          preserveAspectRatio="none"
          role="img"
          aria-label="Evaluation graph across game moves"
        >
          <defs>
            <clipPath id="above-mid-live">
              <rect x="0" y="0" width={width} height={midY} />
            </clipPath>
            <clipPath id="below-mid-live">
              <rect x="0" y={midY} width={width} height={midY} />
            </clipPath>
          </defs>

          <line x1="0" y1={midY} x2={width} y2={midY} stroke="rgba(100,116,139,0.34)" strokeWidth="1" />
          <path
            d={areaPath}
            className="fill-white/95 dark:fill-slate-100/90"
            clipPath="url(#above-mid-live)"
          />
          <path
            d={areaPath}
            className="fill-slate-400/25 dark:fill-slate-800/95"
            clipPath="url(#below-mid-live)"
          />
          <path d={linePath} fill="none" stroke="rgba(100,116,139,0.68)" strokeWidth="1.25" />

          {filteredDots.map((p) => (
            <circle
              key={`dot-${p.ply}`}
              cx={p.x}
              cy={p.y}
              r={filter === 'all' ? 2.6 : 3.2}
              fill={
                p.cls === 'brilliant'
                  ? '#1baca6'
                  : p.cls === 'great'
                  ? '#5c8bb0'
                  : p.cls === 'inaccuracy'
                  ? '#eab308'
                  : p.cls === 'mistake' || p.cls === 'miss'
                  ? '#f97316'
                  : p.cls === 'blunder'
                  ? '#ef4444'
                  : p.color === 'w'
                  ? '#10b981'
                  : '#64748b'
              }
              className="stroke-white dark:stroke-slate-900"
              strokeWidth="0.8"
            />
          ))}

          {activePoint && (
            <>
              <line
                x1={activePoint.x}
                y1="0"
                x2={activePoint.x}
                y2={height}
                stroke="var(--app-primary, #10b981)"
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="3.8"
                fill="var(--app-primary, #10b981)"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
            </>
          )}
        </svg>
      </div>
    </div>
  );
});
