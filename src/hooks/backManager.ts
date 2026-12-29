import {useEffect, useRef} from 'react';

export type BackHandler = () => boolean;

interface RegisteredTrap {
  id: number;
  priority: number;
  order: number;
  handler: BackHandler;
}

let nextId = 1;
let nextOrder = 1;
const traps: RegisteredTrap[] = [];
const stateListeners = new Set<() => void>();

function notifyListeners() {
  stateListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function registerBackTrap(priority: number, handler: BackHandler): () => void {
  const entry: RegisteredTrap = {
    id: nextId++,
    priority,
    order: nextOrder++,
    handler,
  };
  traps.push(entry);
  notifyListeners();
  return () => {
    const idx = traps.findIndex((t) => t.id === entry.id);
    if (idx !== -1) {
      traps.splice(idx, 1);
      notifyListeners();
    }
  };
}

export function hasActiveBackTraps(): boolean {
  return traps.length > 0;
}

export function subscribeBackTraps(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

/**
 * Runs the highest-priority (most recently registered on tie) back trap that handles the event.
 * Returns true if a layer handled the back gesture, or false when the app is at root.
 */
export function runTopBackTrap(): boolean {
  if (traps.length === 0) return false;
  const sorted = [...traps].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.order - a.order;
  });
  for (const trap of sorted) {
    try {
      if (trap.handler()) return true;
    } catch {
      // ignore handler errors and try next layer
    }
  }
  return false;
}

/**
 * React hook that registers a back-gesture / Escape trap while `active` is true.
 * Higher `priority` closes first (e.g. 100 fullscreen, 90 modal, 80 drawer, 60 sub-view).
 */
export function useBackTrap(active: boolean, priority: number, onBack: () => boolean | void): void {
  const cbRef = useRef(onBack);
  cbRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    return registerBackTrap(priority, () => {
      const res = cbRef.current();
      return res === undefined ? true : res;
    });
  }, [active, priority]);
}
