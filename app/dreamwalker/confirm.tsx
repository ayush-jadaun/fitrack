import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { isHighRisk, secondsLeft, useDw, type Ask } from '@/features/dreamwalker/store';
import { useMountLog } from '@/features/dreamwalker/debug';
import { dw, dwHeader } from '@/features/dreamwalker/theme';
import { DwButton } from '@/components/dreamwalker/parts';
import { haptic } from '@/components/motion';
import { localAuth } from '@/components/money/native';

const CLOSED = { phone: 'Answered from this phone.', laptop: 'Answered on the laptop.', timeout: 'No answer in time, so Orbi didn’t do it.' } as const;

// Stable header options. Presentation ('modal') is set where the route is registered (app/_layout.tsx): changing
// it from inside a mounted screen made iOS re-wrap and remount this prompt (push -> modal), and a fresh options
// object on every render re-ran setOptions with each countdown tick.
const OPTIONS = { ...dwHeader, title: 'Confirm' };

/** Permission prompt (modal). Allow / Deny one action. Answers are signed with this phone's key; high-risk yes needs Face ID. */
export default function DreamwalkerConfirm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ask = useDw((s) => s.asks.find((a) => a.id === id));
  const answer = useDw((s) => s.answer);
  const markPrompted = useDw((s) => s.markPrompted);
  const [expired, setExpired] = useState(() => !!ask && secondsLeft(ask) === 0);
  const [busy, setBusy] = useState(false);
  const open = !!ask && !ask.closed && !ask.mine && !expired;
  const high = !!ask && isHighRisk(ask);
  useMountLog('confirm', id);

  // Opened (by the chat or the banner): the chat must not open this question again by itself.
  useEffect(() => { if (id) markPrompted(id); }, [id, markPrompted]);

  // One timer for the deadline instead of re-rendering the whole prompt every second (the countdown text ticks on its own).
  useEffect(() => {
    if (!ask || ask.closed || ask.mine || expired) return;
    const t = setTimeout(() => setExpired(true), Math.max(0, secondsLeft(ask) * 1000));
    return () => clearTimeout(t);
  }, [ask, expired]);

  const decide = async (approve: boolean) => {
    if (!ask || busy) return;
    setBusy(true);
    try {
      if (approve && high) {
        // Device owner check before a risky yes. Without biometrics/passcode set up (or the native module), the
        // signed answer alone is what the PWA offers too.
        const la = localAuth();
        if (la && (await la.hasHardwareAsync()) && (await la.isEnrolledAsync())) {
          const r = await la.authenticateAsync({ promptMessage: `Allow Orbi to: ${ask.summary.slice(0, 80)}`, fallbackLabel: 'Use passcode' });
          if (!r.success) return;
        }
      }
      if (approve) haptic.heavy(); else haptic.tap();
      await answer(ask.id, approve);
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: dw.bg }} contentContainerStyle={{ padding: 20, gap: 16, flexGrow: 1 }}>
      <Stack.Screen options={OPTIONS} />
      {!ask ? <Closed text="This request is no longer waiting." />
        : ask.closed ? <Closed text={CLOSED[ask.closed]} />
        : ask.mine ? <Closed text={ask.mine === 'yes' ? 'You allowed it. Waiting for the laptop…' : 'You said no.'} />
        : !open ? <Closed text={CLOSED.timeout} />
        : (
          <>
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor: high ? dw.err : dw.att, backgroundColor: dw.attWash, padding: 18, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="alert-circle" size={18} color={high ? dw.err : dw.att} />
                <Text style={{ color: high ? dw.err : dw.att, fontWeight: '700', flex: 1 }}>Orbi wants to{ask.risk ? ` · ${ask.risk} risk` : ''}</Text>
              </View>
              <Text style={{ color: dw.tx, fontSize: 22, fontWeight: '600', lineHeight: 28 }} accessibilityRole="header">{ask.summary}</Text>
              <Text style={{ color: dw.tx2, fontSize: 14 }}>
                {high ? 'This may not be undoable. You’ll confirm it’s you first.' : 'Check it’s what you asked for.'}
              </Text>
            </View>
            <Countdown ask={ask} />
            <View style={{ flex: 1 }} />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <DwButton title="Deny" kind="secondary" onPress={() => void decide(false)} disabled={busy} style={{ flex: 1 }} />
              <DwButton title="Allow" icon={high ? 'finger-print' : undefined} kind={high ? 'danger' : 'attention'} onPress={() => void decide(true)} disabled={busy} style={{ flex: 1 }} />
            </View>
          </>
        )}
    </ScrollView>
  );
}

/** Only this line re-renders each second. */
function Countdown({ ask }: { ask: Ask }) {
  const [left, setLeft] = useState(() => secondsLeft(ask));
  useEffect(() => {
    const t = setInterval(() => setLeft(secondsLeft(ask)), 1000);
    return () => clearInterval(t);
  }, [ask]);
  return <Text style={{ color: dw.tx3, fontSize: 13, fontFamily: dw.mono }} accessibilityLiveRegion="polite">{`No answer in ${left} s = no`}</Text>;
}

function Closed({ text }: { text: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Text style={{ color: dw.tx2, fontSize: 16, textAlign: 'center' }}>{text}</Text>
      <DwButton title="Close" kind="secondary" onPress={() => router.back()} />
    </View>
  );
}
