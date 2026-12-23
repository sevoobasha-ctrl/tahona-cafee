import { useEffect, useRef, useState } from 'react';

/**
 * Smooth ease-out count-up animation for KPI metrics.
 * Respects reduced-motion preference automatically.
 */
export function useCountUp(target: number, durationMs = 460, reducedMotion = false): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      reducedMotion ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (prefersReduced || !Number.isFinite(target)) {
      setDisplay(target);
      prevRef.current = target;
      return;
    }

    const from = prevRef.current;
    const diff = target - from;
    if (Math.abs(diff) < 0.001) {
      setDisplay(target);
      return;
    }

    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + diff * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(target);
        prevRef.current = target;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs, reducedMotion]);

  return display;
}
