import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { parseReceiptTotal, receiptMerchant } from '@/features/money/parse';
import { useColors } from '@/components/theme';
import { Btn, Card, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { textExtractor } from '@/components/money/native';

/**
 * Receipt scan: photo → on-device text recognition → straight into Add with the total and shop filled in,
 * so the whole flow is photo + one category tap. No total found: Add opens with the shop and the amount focused.
 */
export default function Scan() {
  const c = useColors();
  const ocr = textExtractor();
  const [busy, setBusy] = useState(false);

  async function take(camera: boolean) {
    if (!ocr || busy) return;
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return Alert.alert('Camera access needed', 'Allow camera access in Settings to scan receipts.');
    const r = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ['images'] });
    if (r.canceled || !r.assets?.[0]) return;
    setBusy(true);
    try {
      const lines = await ocr.extractTextFromImage(r.assets[0].uri);
      const total = parseReceiptTotal(lines);
      const merchant = receiptMerchant(lines) ?? '';
      if (total) haptic.success(); else haptic.error();
      router.replace({ pathname: '/money/add', params: { kind: 'expense', merchant, ...(total ? { amount: String(total / 100) } : {}) } });
    } catch {
      haptic.error();
      setBusy(false);
      Alert.alert('Scan failed', 'Try again with the receipt flat and well lit.');
    }
  }

  if (!ocr) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Scan receipt' }} />
        <Card style={{ gap: 8 }}>
          <T v="h3">Available on the iPhone build</T>
          <T v="small">Receipt reading uses on-device text recognition, which this build of the app doesn’t include yet.</T>
          <Btn title="Add manually" icon="add" onPress={() => router.replace('/money/add')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen footer={
      <>
        <Btn title="Take photo" icon="camera-outline" style={{ flex: 1 }} disabled={busy} onPress={() => take(true)} />
        <Btn kind="secondary" title="Photos" icon="images-outline" style={{ flex: 1 }} disabled={busy} onPress={() => take(false)} />
      </>
    }>
      <Stack.Screen options={{ title: 'Scan receipt' }} />
      {busy ? (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 48 }}>
          <ActivityIndicator color={c.accent} />
          <T v="muted">Reading the receipt…</T>
        </View>
      ) : (
        <>
          <T v="h2">Snap the receipt</T>
          <T v="muted">Kaizen reads the total and the shop name, then you just pick a category. Lay it flat in good light.</T>
        </>
      )}
      <T v="small">Text is read on your phone. The photo isn’t saved or uploaded.</T>
    </Screen>
  );
}
