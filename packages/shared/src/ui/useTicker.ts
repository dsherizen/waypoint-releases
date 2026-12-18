import { useEffect, useState } from 'react';

/**
 * Returns the current instant, refreshed while `active`.
 *
 * The interval exists only to trigger a re-render — elapsed time is always
 * recomputed from stored timestamps, so a late, early, or missed tick cannot
 * affect what the timer reports. No interval runs when nothing is timing, which
 * keeps the application at rest when it is idle.
 */
export function useTicker(active: boolean, intervalMs = 500): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const handle = window.setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      window.clearInterval(handle);
    };
  }, [active, intervalMs]);

  return now;
}
