import {useEffect} from 'react';
import type React from 'react';
import type {Color} from 'chess.js';
import type {AppTab} from '../components/AppDock';
import {runTopBackTrap} from './backManager';

export interface UseKeyboardShortcutsOptions {
  activeTab: AppTab;
  movesLength: number;
  stepBack: () => void;
  stepForward: () => void;
  jumpToMainPly: (ply: number) => void;
  setOrientation: React.Dispatch<React.SetStateAction<Color>>;
}

export function useKeyboardShortcuts({
  activeTab,
  movesLength,
  stepBack,
  stepForward,
  jumpToMainPly,
  setOrientation,
}: UseKeyboardShortcutsOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (runTopBackTrap()) {
          e.preventDefault();
        }
        return;
      }
      const isBoardTab = activeTab === 'play' || activeTab === 'analyze';
      if (!isBoardTab) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBack();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpToMainPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpToMainPly(movesLength);
      } else if (e.key === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, jumpToMainPly, movesLength, setOrientation, stepBack, stepForward]);
}
