import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useDw } from '@/features/dreamwalker/store';
import { dw, dwHeader } from '@/features/dreamwalker/theme';
import { DwButton, Orb } from '@/components/dreamwalker/parts';
import { haptic } from '@/components/motion';

/** Pair with the laptop: scan the QR from Orbi → Phone (it holds the relay address and the code), or paste it. */
const OPTIONS = { ...dwHeader, title: 'Pair with your laptop' };

export default function DreamwalkerPair() {
  const link = useDw((s) => s.link);
  const revoked = useDw((s) => s.revoked);
  const pair = useDw((s) => s.pair);
  const [perm, requestPerm] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scanned = useRef(false);
  const connecting = link === 'connecting';

  useEffect(() => {
    if (link === 'online' || link === 'laptop-offline') { haptic.success(); router.replace('/dreamwalker'); } // paired: the chat explains an offline laptop
    if (link === 'bad-code') { haptic.error(); scanned.current = false; }
  }, [link]);
  const shownError = error ?? (link === 'bad-code' ? 'That code was wrong: scan the QR code on the laptop again.' : null);

  const submit = async (input: string) => {
    if (!input.trim() || connecting) return;
    setError(null);
    const err = await pair(input);
    if (err) { haptic.error(); setError(err); scanned.current = false; }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: dw.bg }} contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={OPTIONS} />
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Orb agent={connecting ? 'thinking' : 'idle'} size={52} />
        <Text style={{ color: dw.tx2, fontSize: 14, textAlign: 'center' }}>On your laptop: Orbi → Phone → Show pairing QR code.</Text>
        {revoked && <Text style={{ color: dw.att, fontSize: 13, textAlign: 'center' }}>The laptop made a new pairing code. Scan it again.</Text>}
      </View>

      <View style={{ aspectRatio: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: dw.surf, borderWidth: 1, borderColor: dw.line, alignItems: 'center', justifyContent: 'center' }}>
        {!perm ? <ActivityIndicator color={dw.acc} />
          : !perm.granted ? (
            <View style={{ padding: 24, gap: 12, alignItems: 'center' }}>
              <Text style={{ color: dw.tx, fontSize: 15, textAlign: 'center' }}>The camera is only used to read the pairing QR code.</Text>
              {perm.canAskAgain
                ? <DwButton title="Allow camera" icon="camera" onPress={requestPerm} />
                : <DwButton title="Open Settings" kind="secondary" onPress={() => Linking.openSettings()} />}
            </View>
          ) : (
            <CameraView style={{ width: '100%', height: '100%' }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={connecting ? undefined : ({ data }) => {
                if (scanned.current) return;
                scanned.current = true;
                haptic.tap();
                void submit(data);
              }} />
          )}
        {connecting && (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(14,16,19,0.82)', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <ActivityIndicator color={dw.acc} />
            <Text style={{ color: dw.tx }}>Connecting…</Text>
          </View>
        )}
      </View>

      {shownError && <Text style={{ color: dw.err, fontSize: 14 }} accessibilityLiveRegion="assertive">{shownError}</Text>}

      <View style={{ gap: 8 }}>
        <Text style={{ color: dw.tx3, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 }}>Or paste the link or code</Text>
        <TextInput value={code} onChangeText={setCode} placeholder="https://…/#t=…" placeholderTextColor={dw.tx3} autoCapitalize="none" autoCorrect={false}
          secureTextEntry onSubmitEditing={() => void submit(code)} accessibilityLabel="Pairing link or code"
          style={{ color: dw.tx, fontFamily: dw.mono, fontSize: 15, backgroundColor: dw.surf, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: dw.line }} />
        <DwButton title="Connect" onPress={() => void submit(code)} disabled={!code.trim() || connecting} />
      </View>
      <Text style={{ color: dw.tx3, fontSize: 12 }}>
        The code stays in this phone’s secure storage and is only sent over HTTPS. This phone makes its own approval key, so
        only it can say yes to Orbi from here. No laptop handy? Type “demo”.
      </Text>
    </ScrollView>
  );
}
