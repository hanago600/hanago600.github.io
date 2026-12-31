import { useCallback, useEffect, useRef } from 'react';

/**
 * Attaches native non-passive `touchstart`, `contextmenu`, and `selectstart`
 * guards directly to a tactile CW keyer/paddle element so iOS Safari and mobile
 * browsers never trigger text selection, "Select All", or OS callout menus on
 * long press. Only attach to controls handled via Pointer Events (`onPointerDown`
 * / `onPointerUp`), since preventing `touchstart` suppresses synthesized clicks.
 */
export function useTouchKeyGuard<T extends HTMLElement = HTMLButtonElement>() {
  const cleanupRef = useRef<(() => void) | null>(null);

  const attach = useCallback((node: T | null) => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
    if (!node) return;

    const preventTouch = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      try {
        window.getSelection?.()?.removeAllRanges?.();
      } catch {
        // ignore
      }
    };

    const preventDefault = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };

    node.addEventListener('touchstart', preventTouch, { passive: false });
    node.addEventListener('contextmenu', preventDefault);
    node.addEventListener('selectstart', preventDefault);

    cleanupRef.current = () => {
      node.removeEventListener('touchstart', preventTouch);
      node.removeEventListener('contextmenu', preventDefault);
      node.removeEventListener('selectstart', preventDefault);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
    };
  }, []);

  return attach;
}

/**
 * Suppresses document-level text selection while a Straight Key or Iambic paddle
 * is actively held down so stray pointer drift never highlights adjacent labels.
 */
export function useHoldSelectionLock(isHolding: boolean) {
  useEffect(() => {
    if (!isHolding) return;
    try {
      window.getSelection?.()?.removeAllRanges?.();
    } catch {
      // ignore
    }
    const preventSelect = (e: Event) => {
      e.preventDefault();
    };
    document.addEventListener('selectstart', preventSelect);
    return () => {
      document.removeEventListener('selectstart', preventSelect);
    };
  }, [isHolding]);
}
