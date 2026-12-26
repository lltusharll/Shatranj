import React from 'react';
import {EyeOff, GraduationCap, List, Newspaper, Puzzle, Sparkles, Swords} from 'lucide-react';
import {V3DockPosition} from './v3Theme';

export type V3Tab = 'play' | 'analyze' | 'blindfold' | 'training' | 'puzzles' | 'feed' | 'more';

interface V3DockProps {
  activeTab: V3Tab;
  onSelectTab: (tab: V3Tab) => void;
  hasActiveMoreTool: boolean;
  dockPosition?: V3DockPosition;
}

/**
 * Floating rounded macOS / Linux-style dock.
 * On mobile viewports it stays centered along the bottom edge; on desktop (md+)
 * users can anchor it to the bottom, left, or right edge cleanly.
 */
export const V3Dock: React.FC<V3DockProps> = ({
  activeTab,
  onSelectTab,
  hasActiveMoreTool,
  dockPosition = 'bottom',
}) => {
  const items: Array<{
    id: V3Tab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {id: 'play', label: 'Play', icon: <Swords className="w-[18px] h-[18px]" />},
    {id: 'analyze', label: 'Analyze', icon: <Sparkles className="w-[18px] h-[18px]" />},
    {id: 'blindfold', label: 'Blindfold', icon: <EyeOff className="w-[18px] h-[18px]" />},
    {id: 'training', label: 'Training', icon: <GraduationCap className="w-[18px] h-[18px]" />},
    {id: 'puzzles', label: 'Puzzles', icon: <Puzzle className="w-[18px] h-[18px]" />},
    {id: 'feed', label: 'Feed', icon: <Newspaper className="w-[18px] h-[18px]" />},
    {id: 'more', label: 'More', icon: <List className="w-[18px] h-[18px]" />},
  ];

  const isSideDesktop = dockPosition === 'left' || dockPosition === 'right';

  const navPositionClass =
    dockPosition === 'left'
      ? 'fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 md:left-4 md:right-auto md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:translate-x-0 z-40 max-w-[calc(100vw-1rem)]'
      : dockPosition === 'right'
      ? 'fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 md:right-4 md:left-auto md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:translate-x-0 z-40 max-w-[calc(100vw-1rem)]'
      : 'fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1rem)]';

  const containerClass = isSideDesktop
    ? 'v3-dock v3-dock-vertical rounded-[24px] p-1.5 flex md:flex-col items-center gap-1 overflow-x-auto md:overflow-y-auto md:max-h-[calc(100dvh-5rem)] thin-scroll'
    : 'v3-dock rounded-[24px] p-1.5 flex items-center gap-1 overflow-x-auto thin-scroll';

  const dotPositionClass =
    dockPosition === 'left'
      ? 'w-1 h-1 rounded-full absolute bottom-1 md:left-1 md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:w-1 md:h-3.5 transition-opacity duration-150'
      : dockPosition === 'right'
      ? 'w-1 h-1 rounded-full absolute bottom-1 md:right-1 md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:w-1 md:h-3.5 transition-opacity duration-150'
      : 'w-1 h-1 rounded-full absolute bottom-1 transition-opacity duration-150';

  return (
    <nav aria-label="Primary navigation dock" className={navPositionClass}>
      <div className={containerClass}>
        {items.map((item) => {
          const isActive =
            item.id === 'more'
              ? activeTab === 'more' || hasActiveMoreTool
              : activeTab === item.id && !hasActiveMoreTool;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              title={item.label}
              className={`v3-dock-item relative min-w-[46px] sm:min-w-[60px] min-h-[46px] sm:min-h-[48px] ${
                isSideDesktop ? 'md:min-w-[62px] md:min-h-[52px] md:px-2' : 'px-1.5 sm:px-2.5'
              } px-1.5 sm:px-2.5 py-1.5 rounded-[16px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap shrink-0`}
              style={
                isActive
                  ? {
                      backgroundColor: 'var(--v3-primary-soft)',
                      color: 'var(--v3-primary)',
                    }
                  : {
                      color: 'var(--v3-muted)',
                    }
              }
            >
              {item.icon}
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
              <span
                aria-hidden="true"
                className={dotPositionClass}
                style={{
                  backgroundColor: 'var(--v3-primary)',
                  opacity: isActive ? 1 : 0,
                }}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
};
