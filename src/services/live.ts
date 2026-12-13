import { endActivity, setShared, startActivity, type LiveKind, type LivePayload } from '../../modules/kaizen-bridge';
import { ACCENTS } from '@/components/theme';
import { getSettings } from '@/hooks/useSettings';

/**
 * Live Activities (iPhone lock screen + Dynamic Island) in the app's accent colour. No-ops on Android and on
 * builds without the native code. The widget extension renders them (targets/widget/KaizenLive.swift).
 */
export function startLive(kind: LiveKind, p: Omit<LivePayload, 'tint'>) {
  const tint = ACCENTS[getSettings().accent]?.a;
  if (tint) setShared('tint', tint); // Siri's rest timer uses it too
  return startActivity(kind, { ...p, tint });
}

export const endLive = endActivity;

const DAY = 86_400_000;

/** Running activity: counts up from the time it would have started without pauses; frozen while paused. */
export function liveRun(mode: string, activeS: number, paused: boolean) {
  const t = Date.now();
  const start = t - activeS * 1000;
  startLive('run', {
    title: mode === 'walk' ? 'Walk' : 'Run', subtitle: paused ? 'Paused' : 'Recording',
    start, end: start + DAY, countsDown: false, pausedAt: paused ? t : undefined,
    icon: mode === 'walk' ? 'figure.walk' : 'figure.run',
  });
}
