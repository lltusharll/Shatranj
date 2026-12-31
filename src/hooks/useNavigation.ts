import {useState} from 'react';
import type {AppTab} from '../components/AppDock';

export type AnalyzeSub = 'lines' | 'moves' | 'review';
export type MoreTool = 'menu' | 'clock' | 'editor' | 'players' | 'blindfold';
export type PlayPositionMode = 'standard' | 'openings' | 'endgames' | 'custom';
export type MoreQuickGroup = 'board' | 'analysis' | null;

export function useNavigation() {
  const [activeTab, setActiveTab] = useState<AppTab>('play');
  const [moreTool, setMoreTool] = useState<MoreTool>('menu');
  const [analyzeSub, setAnalyzeSub] = useState<AnalyzeSub>('lines');
  const [playPositionMode, setPlayPositionMode] = useState<PlayPositionMode>('standard');
  const [showStartPosPicker, setShowStartPosPicker] = useState<boolean>(false);
  const [boardEditorReturnToPlay, setBoardEditorReturnToPlay] = useState<boolean>(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [moreQuickGroup, setMoreQuickGroup] = useState<MoreQuickGroup>(null);

  return {
    activeTab,
    setActiveTab,
    moreTool,
    setMoreTool,
    analyzeSub,
    setAnalyzeSub,
    playPositionMode,
    setPlayPositionMode,
    showStartPosPicker,
    setShowStartPosPicker,
    boardEditorReturnToPlay,
    setBoardEditorReturnToPlay,
    mobileSheetOpen,
    setMobileSheetOpen,
    moreQuickGroup,
    setMoreQuickGroup,
  };
}
