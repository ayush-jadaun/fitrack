import { useState } from 'react';
import { Image } from 'react-native';
import { Stack, router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { parseReceiptTotal, receiptMerchant } from '@/features/money/parse';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { textExtractor } from '@/components/money/native';

/** Receipt scan: photo → on-device text recognition → total and shop name → the add screen to confirm. */
export default function Scan() {
  const c = useColors();
  const ocr = textExtractor();
  const [uri, setUri] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [busy, setBusy] = useState(false);

  async function take(camera: boolean) {
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return Alert.alert('Camera access needed', 'Allow camera access in Settings to scan receipts.');
    const r = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ['images'] });
    if (r.canceled || !r.assets?.[0] || !ocr) return;
    setUri(r.assets[0].uri);
    setBusy(true);
    try {
      const lines = await ocr.extractTextFromImage(r.assets[0].uri);
      const total = parseReceiptTotal(lines);
      setAmount(total ? String(total / 100) : '');
      setMerchant(receiptMerchant(lines) ?? '');
      if (!total) Alert.alert("Couldn't find the total", 'Type it in below.');
    } catch {
      Alert.alert('Scan failed', 'Try again with the receipt flat and well lit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Scan receipt' }} />
      {!ocr ? (
        <Card style={{ gap: 8 }}>
          <T v="h3">Available on the iPhone build</T>
          <T v="small">Receipt reading uses on-device text recognition, which this build of the app doesn’t include yet. Use Add for now.</T>
          <Btn title="Add manually" onPress={() => router.replace('/money/add')} />
        </Card>
      ) : (
        <>
          <Row gap={10}>
            <Btn title="Take photo" icon="camera-outline" style={{ flex: 1 }} onPress={() => take(true)} />
            <Btn kind="secondary" title="From photos" icon="images-outline" style={{ flex: 1 }} onPress={() => take(false)} />
          </Row>
          {uri && <Image source={{ uri }} style={{ width: '100%', height: 260, borderRadius: 16, backgroundColor: c.surface }} resizeMode="contain" />}
          {busy && <T v="muted">Reading the receipt…</T>}
          {uri && !busy && (
            <Card style={{ gap: 12 }}>
              <Input label="Total (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
              <Input label="Shop" value={merchant} onChangeText={setMerchant} />
              <Btn title="Continue" icon="arrow-forward" disabled={!amount} onPress={() => router.replace({ pathname: '/money/add', params: { amount, merchant, kind: 'expense' } })} />
            </Card>
          )}
          <T v="small">Text is read on your phone. The photo isn’t saved or uploaded.</T>
        </>
      )}
    </Screen>
  );
}
