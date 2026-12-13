import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getPref } from '@/database/repositories/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Loading, T } from '@/components/ui';
import { localAuth } from './native';

let unlocked = false; // per app session; locks again whenever the app goes to the background
AppState.addEventListener('change', (s) => { if (s === 'background') unlocked = false; });

/** Face ID gate for Money (Money → Settings → Lock). Without the native module it can't lock, so it lets you in. */
export function MoneyLock({ children }: { children: ReactNode }) {
  const c = useColors();
  const { data: enabled } = useQuery(() => getPref('lock').then((v) => v === '1'));
  const [ok, setOk] = useState(unlocked);
  const asking = useRef(false);

  const auth = useCallback(async () => {
    const la = localAuth();
    if (!la || asking.current) return;
    asking.current = true;
    try {
      const r = await la.authenticateAsync({ promptMessage: 'Unlock Money', fallbackLabel: 'Use passcode' });
      if (r.success) { unlocked = true; setOk(true); }
    } finally {
      asking.current = false;
    }
  }, []);

  // Ask only while a Money screen is actually showing. Tabs stay mounted in the background, so without this
  // unlocking the phone on any other tab would pop Face ID for Money.
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (enabled && !unlocked) auth();
    return () => { focused.current = false; };
  }, [enabled, auth]));

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') setOk(false);
      if (s === 'active' && enabled && !unlocked && focused.current) auth();
    });
    return () => sub.remove();
  }, [enabled, auth]);

  if (enabled === undefined) return <Loading />;
  if (!enabled || ok || !localAuth()) return <>{children}</>; // without the native module it can't lock
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
      <Ionicons name="lock-closed" size={44} color={c.accent} />
      <T v="h2">Money is locked</T>
      <Btn title="Unlock with Face ID" icon="scan-outline" onPress={auth} />
    </View>
  );
}
