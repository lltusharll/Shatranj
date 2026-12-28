import React, {useState, useRef, useCallback} from 'react';
import {ChevronDown} from 'lucide-react';

interface MobileTabSwipeWrapperProps {
  onClose: () => void;
  tabName: string;
  children: React.ReactNode;
}

export const MobileTabSwipeWrapper: React.FC<MobileTabSwipeWrapperProps> = ({
  onClose,
  tabName,
  children,
}) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const currentYRef = useRef(0);

  const handleDragStart = (clientY: number) => {
    startYRef.current = clientY;
    currentYRef.current = clientY;
    startTimeRef.current = Date.now();
    setIsDragging(true);
  };

  const handleDragMove = (clientY: number, e?: React.TouchEvent | React.PointerEvent) => {
    if (!isDragging) return;
    currentYRef.current = clientY;
    const deltaY = clientY - startYRef.current;
    if (deltaY > 0) {
      if (e && e.cancelable) e.preventDefault();
      setDragY(deltaY);
    } else {
      setDragY(0);
    }
  };

  const handleDragEnd = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);
    const deltaY = currentYRef.current - startYRef.current;
    const elapsed = Math.max(1, Date.now() - startTimeRef.current);
    const velocity = deltaY / elapsed;

    if (deltaY > 80 || (velocity > 0.35 && deltaY > 35)) {
      setIsClosing(true);
      setTimeout(() => {
        onClose();
        setIsClosing(false);
        setDragY(0);
      }, 230);
    } else {
      setDragY(0);
    }
  }, [isDragging, onClose]);

  const transformStyle = isClosing
    ? 'translateY(100vh)'
    : dragY > 0
    ? `translateY(${dragY}px)`
    : 'translateY(0)';

  return (
    <div
      className="relative will-change-transform"
      style={{
        transform: transformStyle,
        transition: isDragging
          ? 'none'
          : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease-out',
        opacity: isClosing ? 0 : Math.max(0.2, 1 - dragY / 400),
      }}
    >
      {/* Mobile-only top pull-down pill bar */}
      <div
        className="lg:hidden pb-2 pt-0 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
        onTouchStart={(e) => handleDragStart(e.touches[0].clientY)}
        onTouchMove={(e) => handleDragMove(e.touches[0].clientY, e)}
        onTouchEnd={handleDragEnd}
        onTouchCancel={handleDragEnd}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          handleDragStart(e.clientY);
        }}
        onPointerMove={(e) => handleDragMove(e.clientY, e)}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
      >
        <div
          className="px-3 py-1 rounded-full app-surface-subtle border app-border inline-flex items-center gap-1.5 text-[11px] font-medium app-muted shadow-sm"
          style={{
            transform: isDragging ? 'scale(1.05)' : 'scale(1)',
            transition: 'transform 0.15s ease-out',
          }}
        >
          <div
            className="w-8 h-1 rounded-full"
            style={{backgroundColor: 'var(--app-text)', opacity: 0.35}}
          />
          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
          <span>Swipe down to close {tabName}</span>
        </div>
      </div>

      {children}
    </div>
  );
};
