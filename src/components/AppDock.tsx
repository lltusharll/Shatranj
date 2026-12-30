import React from 'react';
import {BarChart3, GraduationCap, List, Newspaper, Puzzle, Sparkles, Swords} from 'lucide-react';
import {AppDockPosition} from './AppTheme';

export type AppTab = 'play' | 'analyze' | 'insights' | 'training' | 'puzzles' | 'feed' | 'more';

interface AppDockProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  hasActiveMoreTool: boolean;
  dockPosition?: AppDockPosition;
}

/**
 * Floating rounded macOS / Linux-style dock.
 * On mobile viewports it stays centered along the bottom edge; on desktop (md+)
 * users can anchor it to the bottom, left, or right edge cleanly.
 */
export const AppDock: React.FC<AppDockProps> = React.memo(({
  activeTab,
  onSelectTab,
  hasActiveMoreTool,
  dockPosition = 'bottom',
}) => {
  const items: Array<{
    id: AppTab;
    label: string;
    icon: React.ReactNode;
    mobileHidden?: boolean;
  }> = [
    {id: 'play', label: 'Play', icon: <Swords className="w-[18px] h-[18px]" />},
    {id: 'analyze', label: 'Analyze', icon: <Sparkles className="w-[18px] h-[18px]" />},
    {id: 'insights', label: 'Insights', icon: <BarChart3 className="w-[18px] h-[18px]" />},
    {id: 'training', label: 'Training', icon: <GraduationCap className="w-[18px] h-[18px]" />, mobileHidden: true},
    {id: 'puzzles', label: 'Puzzles', icon: <Puzzle className="w-[18px] h-[18px]" />},
    {id: 'feed', label: 'Feed', icon: <Newspaper className="w-[18px] h-[18px]" />, mobileHidden: true},
    {id: 'more', label: 'More', icon: <List className="w-[18px] h-[18px]" />},
  ];

  const isMobileMoreTab = activeTab === 'training' || activeTab === 'feed';

  const isSideDesktop = dockPosition === 'left' || dockPosition === 'right';

  const navPositionClass =
    dockPosition === 'left'
      ? 'fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 md:left-4 md:right-auto md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:translate-x-0 z-40 max-w-[calc(100vw-1rem)]'
      : dockPosition === 'right'
      ? 'fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 md:right-4 md:left-auto md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:translate-x-0 z-40 max-w-[calc(100vw-1rem)]'
      : 'fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1rem)]';

  const containerClass = isSideDesktop
    ? 'app-dock app-dock-vertical rounded-[24px] p-1.5 flex md:flex-col items-center gap-1 overflow-x-auto md:overflow-y-auto md:max-h-[calc(100dvh-5rem)] thin-scroll'
    : 'app-dock rounded-[24px] p-1.5 flex items-center gap-1 overflow-x-auto thin-scroll';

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
          const isDesktopActive =
            item.id === 'more'
              ? activeTab === 'more' || hasActiveMoreTool
              : activeTab === item.id && !hasActiveMoreTool;
          const isMobileActive =
            item.id === 'more'
              ? activeTab === 'more' || hasActiveMoreTool || isMobileMoreTab
              : isDesktopActive;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isDesktopActive ? 'page' : undefined}
              title={item.label}
              className={`app-dock-item relative min-w-[58px] sm:min-w-[62px] min-h-[48px] ${
                isSideDesktop ? 'md:min-w-[62px] md:min-h-[52px] md:px-2' : 'px-2 sm:px-2.5'
              } px-2 sm:px-2.5 py-1.5 rounded-[16px] ${
                item.mobileHidden ? 'hidden md:flex' : 'flex'
              } flex-col items-center justify-center gap-0.5 whitespace-nowrap shrink-0`}
              style={
                isDesktopActive
                  ? {
                      backgroundColor: 'var(--app-primary-soft)',
                      color: 'var(--app-primary)',
                    }
                  : item.id === 'more' && isMobileActive
                  ? {
                      color: 'var(--app-primary)',
                    }
                  : {
                      color: 'var(--app-muted)',
                    }
              }
            >
              {item.icon}
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  isDesktopActive || (item.id === 'more' && isMobileActive) ? 'font-bold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
              <span
                aria-hidden="true"
                className={`${dotPositionClass} ${
                  item.id === 'more' && isMobileActive && !isDesktopActive ? 'md:hidden' : ''
                }`}
                style={{
                  backgroundColor: 'var(--app-primary)',
                  opacity: isDesktopActive || (item.id === 'more' && isMobileActive) ? 1 : 0,
                }}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
});
