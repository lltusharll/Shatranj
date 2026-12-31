import React, {useEffect, useState} from 'react';
import {Check, ChevronDown, Shield} from 'lucide-react';

const PRE_MOVE_STEPS = [
  {id: 'king', label: 'Is my king safe?'},
  {id: 'threat', label: "What is my opponent's threat?"},
  {id: 'hanging', label: 'Any undefended pieces?'},
  {id: 'cct', label: 'Checks, captures, or threats?'},
  {id: 'after', label: 'What changes after my move?'},
];

interface ThinkingChecklistCardProps {
  /** Resets check-offs automatically when the board advances to a new move */
  resetKey: number;
}

export const ThinkingChecklistCard: React.FC<ThinkingChecklistCardProps> = ({resetKey}) => {
  const [expanded, setExpanded] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setChecked({});
  }, [resetKey]);

  const doneCount = PRE_MOVE_STEPS.filter((s) => checked[s.id]).length;

  return (
    <div className="rounded-2xl border app-border-subtle app-surface-subtle overflow-hidden">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="w-full min-h-[38px] px-3 flex items-center justify-between gap-2 text-left hover:opacity-90 transition-opacity"
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold">
          <Shield className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
          <span>Thinking checklist</span>
          <span className="font-mono text-[11px] font-semibold app-muted tabular-nums">
            {doneCount}/{PRE_MOVE_STEPS.length}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 opacity-50 transition-transform ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded && (
        <div className="px-2.5 pb-2.5 pt-1 border-t app-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {PRE_MOVE_STEPS.map((step, idx) => {
            const isChecked = Boolean(checked[step.id]);
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setChecked((prev) => ({...prev, [step.id]: !prev[step.id]}))}
                className="min-h-[34px] px-2.5 py-1.5 rounded-xl border text-left flex items-center gap-2 transition-colors"
                style={
                  isChecked
                    ? {
                        backgroundColor: 'var(--app-primary-soft)',
                        borderColor: 'var(--app-primary-border)',
                      }
                    : {
                        backgroundColor: 'var(--app-surface)',
                        borderColor: 'var(--app-border-subtle)',
                      }
                }
              >
                <span
                  className="w-5 h-5 rounded-md text-[10.5px] font-bold inline-flex items-center justify-center shrink-0"
                  style={
                    isChecked
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                  }
                >
                  {isChecked ? <Check className="w-3 h-3" /> : idx + 1}
                </span>
                <span className="text-[11.5px] font-medium leading-tight">{step.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
