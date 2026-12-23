import React from 'react';
import {evalToNumericCp, formatEval} from '../chess/classifier';
import {AnalyzedMove} from '../chess/types';

interface EvalChartProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalChart: React.FC<EvalChartProps> = ({moves, currentPly, onSelectPly}) => {
  const evaluated = moves.filter((m) => m.evalAfter);
  if (evaluated.length === 0) {
    return (
      <div className="h-20 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
        Run game review to plot the evaluation graph.
      </div>
    );
  }

  const width = 360;
  const height = 78;
  const midY = height / 2;
  const maxCp = 700;

  const points: Array<{ply: number; x: number; y: number; cp: number; label: string; san?: string; cls?: string}> = [
    {ply: 0, x: 0, y: midY, cp: 20, label: '0.2'},
  ];

  const totalPlies = Math.max(1, moves.length);
  for (const m of moves) {
    const score = m.san.endsWith('#')
      ? {cp: m.color === 'w' ? 10000 : -10000, mate: 0}
      : m.evalAfter;
    const rawCp = score ? evalToNumericCp(score) : points[points.length - 1].cp;
    const clamped = Math.max(-maxCp, Math.min(maxCp, rawCp));
    const y = midY - (clamped / maxCp) * (midY - 4);
    const x = (m.ply / totalPlies) * width;
    points.push({
      ply: m.ply,
      x,
      y,
      cp: rawCp,
      label: score ? formatEval(score) : '',
      san: m.san,
      cls: m.classification,
    });
  }

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${width} ${midY} L 0 ${midY} Z`;
  const activePoint = points.find((p) => p.ply === currentPly);

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(relX * totalPlies);
    onSelectPly(Math.max(0, Math.min(moves.length, targetPly)));
  };

  return (
    <div className="w-full rounded-lg bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-20 cursor-pointer block"
        onClick={handleClick}
        preserveAspectRatio="none"
        role="img"
        aria-label="Evaluation graph across game moves"
      >
        <defs>
          <clipPath id="above-mid">
            <rect x="0" y="0" width={width} height={midY} />
          </clipPath>
          <clipPath id="below-mid">
            <rect x="0" y={midY} width={width} height={midY} />
          </clipPath>
        </defs>

        {/* Center equality line */}
        <line x1="0" y1={midY} x2={width} y2={midY} stroke="rgba(148,163,184,0.35)" strokeWidth="1" />

        {/* White advantage fill */}
        <path d={areaPath} fill="rgba(241,245,249,0.88)" clipPath="url(#above-mid)" />
        {/* Black advantage fill */}
        <path d={areaPath} fill="rgba(30,41,59,0.95)" clipPath="url(#below-mid)" />

        {/* Curve stroke */}
        <path d={linePath} fill="none" stroke="rgba(148,163,184,0.6)" strokeWidth="1.2" />

        {/* Critical mistake / brilliant dots */}
        {points
          .filter((p) => p.cls === 'brilliant' || p.cls === 'blunder' || p.cls === 'mistake' || p.cls === 'great')
          .map((p) => (
            <circle
              key={`dot-${p.ply}`}
              cx={p.x}
              cy={p.y}
              r={2.8}
              fill={
                p.cls === 'brilliant'
                  ? '#1baca6'
                  : p.cls === 'great'
                  ? '#5c8bb0'
                  : p.cls === 'mistake'
                  ? '#f97316'
                  : '#ef4444'
              }
              stroke="#0f172a"
              strokeWidth="0.8"
            />
          ))}

        {/* Current ply cursor */}
        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1="0"
              x2={activePoint.x}
              y2={height}
              stroke="#10b981"
              strokeWidth="1.4"
              strokeDasharray="2 2"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3.6"
              fill="#10b981"
              stroke="#ffffff"
              strokeWidth="1.2"
            />
          </>
        )}
      </svg>
    </div>
  );
};
