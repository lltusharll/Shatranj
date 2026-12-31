import {useEffect, useRef, useState} from 'react';
import type {AppTab} from '../components/AppDock';
import {sharedEngine} from '../chess/engine';
import type {EngineLine, EngineSettings, EngineStatus} from '../chess/types';

export interface UseChessEngineOptions {
  activeTab: AppTab;
  analysisAiThinking: boolean;
  analysisWaitForAi: boolean;
  coachChecking: boolean;
  currentFen: string;
  currentPly: number;
  isFairPlayActive: boolean;
  isOnline: boolean;
  reviewing: boolean;
  settings: EngineSettings;
  onLiveEval?: (score: EngineLine['score'], ply: number) => void;
}

export function useChessEngine({
  activeTab,
  analysisAiThinking,
  analysisWaitForAi,
  coachChecking,
  currentFen,
  currentPly,
  isFairPlayActive,
  isOnline,
  reviewing,
  settings,
  onLiveEval,
}: UseChessEngineOptions) {
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({
    state: 'idle',
    name: 'Stockfish',
    detail: 'Ready',
  });

  const onLiveEvalRef = useRef(onLiveEval);
  onLiveEvalRef.current = onLiveEval;

  // Register engine status listener (including worker crash/recovery updates).
  useEffect(() => {
    sharedEngine.setStatusListener((status) => {
      setEngineStatus(status);
    });
    return () => {
      sharedEngine.setStatusListener(null);
    };
  }, []);

  useEffect(() => {
    sharedEngine.setCloudAllowed(isOnline);
  }, [isOnline]);

  // Live Stockfish / Cloud evaluation in Analyze tab.
  useEffect(() => {
    if (
      activeTab !== 'analyze' ||
      reviewing ||
      !settings.autoAnalyze ||
      isFairPlayActive ||
      analysisWaitForAi ||
      analysisAiThinking ||
      coachChecking
    ) {
      return;
    }
    let active = true;
    let startedAnalysis = false;
    const timer = window.setTimeout(() => {
      if (!active) return;
      startedAnalysis = true;
      sharedEngine
        .analyzePosition(currentFen, settings, (lines, status) => {
          if (!active) return;
          setEngineLines(lines);
          setEngineStatus(status);
          if (lines[0]) {
            onLiveEvalRef.current?.(lines[0].score, currentPly);
          }
        })
        .catch(() => {});
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (startedAnalysis) {
        sharedEngine.stopAnalysis();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeTab,
    analysisAiThinking,
    analysisWaitForAi,
    coachChecking,
    currentFen,
    currentPly,
    isFairPlayActive,
    isOnline,
    reviewing,
    settings.analysisDepth,
    settings.autoAnalyze,
    settings.backend,
    settings.evalSource,
    settings.multiPv,
  ]);

  return {
    engineLines,
    setEngineLines,
    engineStatus,
    setEngineStatus,
  };
}
