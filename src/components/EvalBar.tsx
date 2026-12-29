import React from 'react';
import {evalToBarPercent, formatEval} from '../chess/classifier';
import {Color, EvalScore} from '../chess/types';

interface EvalBarProps {
  score?: EvalScore;
  orientation: Color;
  /** Hide numeric score & fill during live Play mode so the game stays spoiler-free */
  hidden?: boolean;
}

export const EvalBar: React.FC<EvalBarProps> = React.memo(({score, orientation, hidden = false}) => {
  if (hidden) {
    return null;
  }

  const whitePct = evalToBarPercent(score);
  const label = formatEval(score);
  const whiteWinning =
    score?.mate !== null && score?.mate !== undefined
      ? score.mate === 0
        ? (score.cp ?? 0) >= 0
        : score.mate > 0
      : (score?.cp ?? 0) >= 0;

  const bottomIsWhite = orientation === 'w';

  return (
    <div
      className="relative w-6 sm:w-7 shrink-0 self-stretch min-h-[200px] overflow-hidden rounded-md bg-slate-800 border border-slate-300/60 dark:border-slate-700/80 select-none shadow-sm"
      aria-label={`Engine evaluation ${label}`}
      title={`Evaluation: ${label}`}
    >
      <div
        className="absolute left-0 right-0 bg-[#f4f6f8] transition-[height] duration-300 ease-out"
        style={
          bottomIsWhite
            ? {bottom: 0, height: `${whitePct}%`}
            : {top: 0, height: `${whitePct}%`}
        }
      />
      <div
        className={`absolute left-0 right-0 flex justify-center py-1 text-[9px] sm:text-[10px] font-mono font-bold tabular-nums leading-none drop-shadow-sm ${
          whiteWinning
            ? bottomIsWhite
              ? 'bottom-0 text-slate-900'
              : 'top-0 text-slate-900'
            : bottomIsWhite
            ? 'top-0 text-slate-100'
            : 'bottom-0 text-slate-100'
        }`}
      >
        {label.replace('+', '')}
      </div>
    </div>
  );
});
