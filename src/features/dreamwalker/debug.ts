import { useEffect } from 'react';
import { mountBurst } from './protocol';

// Dev-only lifecycle logging for the Dreamwalker screens (Metro / device logs, prefixed [dw]).
// A screen that mounts 3+ times in 5 s is a remount loop: logged as a warning with its key.

const mounts = new Map<string, number[]>();

export function dwLog(...args: unknown[]): void {
  if (__DEV__) console.log('[dw]', ...args);
}

/** Logs mount/unmount of a screen and warns when the same screen keeps remounting. */
export function useMountLog(screen: string, key = ''): void {
  useEffect(() => {
    if (!__DEV__) return;
    const k = key ? `${screen}:${key}` : screen;
    dwLog('mount', k);
    if (mountBurst(mounts, k)) console.warn(`[dw] remount loop: ${k} mounted 3+ times in 5 s`);
    return () => dwLog('unmount', k);
  }, [screen, key]);
}
