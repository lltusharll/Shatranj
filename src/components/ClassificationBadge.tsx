import React from 'react';
import {CLASSIFICATION_META} from '../chess/classifier';
import {MoveClassification} from '../chess/types';

interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md' | 'board';
  showLabel?: boolean;
}

export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({
  classification,
  size = 'sm',
  showLabel = false,
}) => {
  const meta = CLASSIFICATION_META[classification];

  if (size === 'board') {
    return (
      <span
        className="inline-flex items-center justify-center rounded-full font-display font-bold text-white shadow-md select-none pointer-events-none"
        style={{
          backgroundColor: meta.color,
          width: '40%',
          height: '40%',
          minWidth: '18px',
          minHeight: '18px',
          maxWidth: '28px',
          maxHeight: '28px',
          fontSize: meta.symbol.length > 1 ? 'clamp(9px, 1.8vw, 12px)' : 'clamp(10px, 2vw, 13px)',
          border: '1.5px solid rgba(255,255,255,0.9)',
          lineHeight: 1,
        }}
        title={`${meta.label}: ${meta.shortDesc}`}
      >
        {meta.symbol}
      </span>
    );
  }

  const dim = size === 'xs' ? 'w-4 h-4 text-[9px]' : size === 'md' ? 'w-6 h-6 text-[11px]' : 'w-5 h-5 text-[10px]';

  if (showLabel) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
        <span
          className={`${dim} inline-flex items-center justify-center rounded-full font-display font-bold text-white shrink-0`}
          style={{backgroundColor: meta.color}}
        >
          {meta.symbol}
        </span>
        <span className="text-slate-700 dark:text-slate-200">{meta.label}</span>
      </span>
    );
  }

  return (
    <span
      className={`${dim} inline-flex items-center justify-center rounded-full font-display font-bold text-white shrink-0`}
      style={{backgroundColor: meta.color}}
      title={`${meta.label}: ${meta.shortDesc}`}
    >
      {meta.symbol}
    </span>
  );
};
