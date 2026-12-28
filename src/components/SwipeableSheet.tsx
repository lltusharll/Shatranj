import React, {useState, useRef, useEffect, useCallback} from 'react';
import {X} from 'lucide-react';

interface SwipeableSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxHeight?: string;
}

export const SwipeableSheet: React.FC<SwipeableSheetProps> = ({
  open,
  onClose,
  title,
  children,
  maxHeight = '82dvh',
}) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const currentYRef = useRef(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isTouchOnHeaderRef = useRef(false);

  // Reset states when open changes
  useEffect(() => {
    if (open) {
      setDragY(0);
      setIsDragging(false);
      setIsClosing(false);
    }
  }, [open]);

  const handleDragStart = (clientY: number, isHeader = true) => {
    startYRef.current = clientY;
    currentYRef.current = clientY;
    startTimeRef.current = Date.now();
    isTouchOnHeaderRef.current = isHeader;
    setIsDragging(true);
  };

  const handleDragMove = (clientY: number, e?: React.TouchEvent | React.PointerEvent) => {
    if (!isDragging) return;
    currentYRef.current = clientY;
    const deltaY = clientY - startYRef.current;

    // Only allow dragging downward
    if (deltaY > 0) {
      // If dragging from header or scrolled to top, prevent body scroll
      if (isTouchOnHeaderRef.current || (scrollContainerRef.current && scrollContainerRef.current.scrollTop <= 0)) {
        if (e && e.cancelable) {
          e.preventDefault();
        }
        setDragY(deltaY);
      }
    } else {
      // Resistance if dragging upward
      setDragY(0);
    }
  };

  const handleDragEnd = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);

    const deltaY = currentYRef.current - startYRef.current;
    const elapsed = Math.max(1, Date.now() - startTimeRef.current);
    const velocity = deltaY / elapsed; // px per ms

    // Threshold: dragged down > 80px or quick swipe > 35px with velocity > 0.35
    if (deltaY > 80 || (velocity > 0.35 && deltaY > 35)) {
      setIsClosing(true);
      setTimeout(() => {
        onClose();
        setIsClosing(false);
        setDragY(0);
      }, 230);
    } else {
      // Snap back
      setDragY(0);
    }
  }, [isDragging, onClose]);

  // Handle escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const backdropOpacity = isClosing
    ? 0
    : Math.max(0, Math.min(1, 1 - dragY / 320));

  const sheetTransform = isClosing
    ? 'translateY(100%)'
    : dragY > 0
    ? `translateY(${dragY}px)`
    : 'translateY(0)';

  return (
    <div
      className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end p-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] transition-colors duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px] transition-opacity"
        style={{
          opacity: backdropOpacity,
          transition: isDragging ? 'none' : 'opacity 0.23s cubic-bezier(0.2, 0.9, 0.3, 1)',
        }}
        onClick={() => {
          setIsClosing(true);
          setTimeout(() => {
            onClose();
            setIsClosing(false);
          }, 230);
        }}
      />

      {/* Swipeable Sheet Card */}
      <div
        className="relative z-10 w-full flex flex-col rounded-[28px] app-surface border app-border overflow-hidden shadow-2xl select-none"
        style={{
          maxHeight,
          boxShadow: 'var(--app-dock-shadow)',
          transform: sheetTransform,
          transition: isDragging
            ? 'none'
            : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.23s ease-out',
          willChange: 'transform',
        }}
      >
        {/* Top Swipe Zone & Tactile Drag Handle */}
        <div
          className="pt-3 pb-1.5 px-4 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing touch-none shrink-0"
          onTouchStart={(e) => handleDragStart(e.touches[0].clientY, true)}
          onTouchMove={(e) => handleDragMove(e.touches[0].clientY, e)}
          onTouchEnd={handleDragEnd}
          onTouchCancel={handleDragEnd}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            handleDragStart(e.clientY, true);
          }}
          onPointerMove={(e) => handleDragMove(e.clientY, e)}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
        >
          {/* Visual Grab Bar */}
          <div
            className="w-12 h-1.5 rounded-full transition-all duration-150"
            style={{
              backgroundColor: 'var(--app-text)',
              opacity: isDragging ? 0.6 : 0.28,
              transform: isDragging ? 'scaleX(1.15)' : 'scaleX(1)',
            }}
          />
        </div>

        {/* Header Bar */}
        <div
          className="px-4 pb-2.5 flex items-center justify-between border-b shrink-0 select-none touch-none"
          style={{borderColor: 'var(--app-border-subtle)'}}
          onTouchStart={(e) => handleDragStart(e.touches[0].clientY, true)}
          onTouchMove={(e) => handleDragMove(e.touches[0].clientY, e)}
          onTouchEnd={handleDragEnd}
          onTouchCancel={handleDragEnd}
        >
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-sm font-bold truncate">{title}</h2>
            <span
              className="text-[10px] app-muted font-normal hidden sm:inline"
            >
              · Swipe down to close
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsClosing(true);
              setTimeout(() => {
                onClose();
                setIsClosing(false);
              }, 230);
            }}
            aria-label="Close"
            className="min-h-[34px] min-w-[34px] rounded-xl inline-flex items-center justify-center app-surface-subtle app-hover transition-opacity"
            style={{color: 'var(--app-muted)'}}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Body with Top-Scroll Drag Detection */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 select-text"
          onTouchStart={(e) => {
            if (scrollContainerRef.current && scrollContainerRef.current.scrollTop <= 0) {
              handleDragStart(e.touches[0].clientY, false);
            }
          }}
          onTouchMove={(e) => {
            if (isDragging && scrollContainerRef.current && scrollContainerRef.current.scrollTop <= 0) {
              handleDragMove(e.touches[0].clientY, e);
            }
          }}
          onTouchEnd={handleDragEnd}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
