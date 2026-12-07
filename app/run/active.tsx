import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import {
  type ActiveRun, checkPermissions, discardRun, finishRun, getActiveRun, loadRawPoints, pauseRun, resumeRun, timerSeconds,
} from '@/features/running/tracker';
import { currentPace, estimateCalories, processRun } from '@/features/running/gps';
import { latestValue } from '@/database/repositories/body';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Icon, Row, Screen, T } from '@/components/ui';
import { distOut, fmtDuration, fmtPace } from '@/utils/units';

type Live = { distance: number; pace: number | null; avg: number | null; acc: number | null; lastFix: number | null; kcal: number };

export default function ActiveRunScreen() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [run, setRun] = useState<ActiveRun | null>(null);
  const [live, setLive] = useState<Live>({ distance: 0, pace: null, avg: null, acc: null, lastFix: null, kcal: 0 });
  const [, tick] = useState(0);
  const [permLost, setPermLost] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const r = await getActiveRun();
    if (!r) return router.replace('/run');
    setRun(r);
    // stats are recomputed from persisted samples, so the UI always matches what will be saved
    const raw = await loadRawPoints(r.id);
    const s = processRun(raw);
    const last = raw[raw.length - 1];
    const w = await latestValue('weight');
    setLive({
      distance: s.distance_m, pace: r.status === 'active' ? currentPace(s.points) : null, avg: s.avg_pace,
      acc: last?.accuracy ?? null, lastFix: last?.ts ?? null, kcal: estimateCalories(r.mode, s.distance_m, w),
    });
  }, []);

  useEffect(() => {
    refresh();
    const a = setInterval(() => tick((n) => n + 1), 1000);
    const b = setInterval(refresh, 3000);
    const p = setInterval(async () => setPermLost(!(await checkPermissions()).foreground), 10000);
    return () => { clearInterval(a); clearInterval(b); clearInterval(p); };
  }, [refresh]);

  if (!run) return <Screen><T v="muted">Loading…</T></Screen>;
  const paused = run.status === 'paused';
  const age = live.lastFix ? (Date.now() - live.lastFix) / 1000 : Infinity;
  const gps = paused ? { label: 'GPS paused', col: c.muted }
    : age > 15 ? { label: 'Searching for GPS…', col: c.danger }
    : (live.acc ?? 99) <= 10 ? { label: `GPS good ±${Math.round(live.acc!)} m`, col: c.good }
    : (live.acc ?? 99) <= 25 ? { label: `GPS fair ±${Math.round(live.acc!)} m`, col: c.warn }
    : { label: 'GPS weak', col: c.danger };

  const act = (fn: () => Promise<unknown>) => async () => {
    if (busy) return;
    setBusy(true);
    try { await fn(); await refresh(); } catch (e) { Alert.alert('Error', String(e)); } finally { setBusy(false); }
  };

  const finish = () => Alert.alert('Finish activity?', 'It will be saved to your history.', [
    { text: 'Cancel' },
    { text: 'Finish', onPress: act(async () => { const id = await finishRun(run); router.replace(`/run/${id}`); }) },
  ]);
  const discard = () => Alert.alert('Discard activity?', 'The recorded route will be permanently deleted.', [
    { text: 'Keep' },
    { text: 'Discard', style: 'destructive', onPress: act(async () => { await discardRun(run); router.replace('/run'); }) },
  ]);

  return (
    <Screen scroll={false} style={{ flex: 1, justifyContent: 'space-between' }}>
      <View style={{ gap: 6 }}>
        {permLost && <T color={c.danger}>Location permission was revoked. Recording has stopped; re-enable it in settings, then Resume.</T>}
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={6}><Icon name="radio-button-on" size={14} color={paused ? c.muted : c.danger} /><T v="h3">{paused ? 'PAUSED' : run.mode === 'walk' ? 'WALKING' : 'RUNNING'}</T></Row>
          <Row gap={6}><Icon name="navigate" size={14} color={gps.col} /><T v="small" color={gps.col}>{gps.label}</T></Row>
        </Row>
      </View>

      <View style={{ alignItems: 'center', gap: 4 }}>
        <T v="small">TIME</T>
        <T v="huge">{fmtDuration(timerSeconds(run))}</T>
        <T v="small" style={{ marginTop: 16 }}>DISTANCE ({units.distance.toUpperCase()})</T>
        <T v="huge" color={c.accent}>{distOut(live.distance, units).toFixed(2)}</T>
      </View>

      <Row style={{ justifyContent: 'space-around' }}>
        <View style={{ alignItems: 'center' }}><T v="small">PACE NOW</T><T v="big">{fmtPace(live.pace, units).split(' ')[0]}</T></View>
        <View style={{ alignItems: 'center' }}><T v="small">AVG PACE</T><T v="big">{fmtPace(live.avg, units).split(' ')[0]}</T></View>
        <View style={{ alignItems: 'center' }}><T v="small">KCAL (EST.)</T><T v="big">{Math.round(live.kcal)}</T></View>
      </Row>

      <View style={{ gap: 12 }}>
        {paused ? (
          <Row>
            <Btn title="Resume" icon="play" onPress={act(() => resumeRun(run))} style={{ flex: 1, paddingVertical: 22 }} disabled={busy} />
            <Btn title="Finish" icon="flag" kind="secondary" onPress={finish} style={{ flex: 1, paddingVertical: 22 }} disabled={busy} />
          </Row>
        ) : (
          <Btn title="Pause" icon="pause" kind="secondary" onPress={act(() => pauseRun(run))} style={{ paddingVertical: 22 }} disabled={busy} />
        )}
        <Btn title="Discard" icon="trash-outline" kind="ghost" onPress={discard} disabled={busy} />
      </View>
    </Screen>
  );
}
