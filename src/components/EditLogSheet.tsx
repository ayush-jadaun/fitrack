import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEALS, type LogRow, type Meal, deleteLog, macrosFor, moveLog, updateLogGrams } from '@/database/repositories/nutrition';
import { num } from '@/utils/units';
import { useColors } from './theme';
import { Btn, Input, Row, Segmented, T } from './ui';

const title = (m: string) => m[0].toUpperCase() + m.slice(1);

/** Bottom sheet for a logged food: change amount, move to another meal, or remove it. */
export function EditLogSheet({ log, onClose }: { log: LogRow | null; onClose: (changed: boolean) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [by, setBy] = useState<'serving' | 'grams'>('serving');
  const [amount, setAmount] = useState('');
  const [meal, setMeal] = useState<Meal>('breakfast');

  useEffect(() => {
    if (!log) return;
    setBy('serving');
    setAmount(`${Math.round((log.grams / log.serving_g) * 100) / 100}`);
    setMeal(log.meal);
  }, [log]);
  if (!log) return null;

  const grams = by === 'serving' ? (num(amount) ?? 0) * log.serving_g : num(amount) ?? 0;
  const m = macrosFor(log, grams);

  async function save() {
    if (grams <= 0) return Alert.alert('Enter an amount', 'Or use Remove to delete it.');
    if (Math.abs(grams - log!.grams) > 0.01) await updateLogGrams(log!.log_id, grams);
    if (meal !== log!.meal) await moveLog(log!.log_id, meal);
    onClose(true);
  }
  const remove = () => Alert.alert('Remove from today?', log.name, [
    { text: 'Cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { await deleteLog(log.log_id); onClose(true); } },
  ]);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => onClose(false)}>
      <Pressable onPress={() => onClose(false)} style={{ flex: 1, backgroundColor: '#000000AA' }} />
      <View style={{ backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: insets.bottom + 20, gap: 14, borderWidth: 1, borderColor: c.border }}>
        <T v="h2" numberOfLines={2}>{log.name}</T>

        <View style={{ gap: 6 }}>
          <T v="small">AMOUNT</T>
          <Segmented value={by} onChange={(v) => { setBy(v); setAmount(v === 'serving' ? `${Math.round((grams / log.serving_g) * 100) / 100}` : `${Math.round(grams)}`); }}
            options={[{ key: 'serving', label: `Servings (${log.serving_name})` }, { key: 'grams', label: 'Grams' }]} />
          {/* Input is built to share a Row; give it one so it keeps its height */}
          <Row><Input keyboardType="decimal-pad" value={amount} onChangeText={setAmount} selectTextOnFocus /></Row>
          <T v="small">{Math.round(grams)} g · {Math.round(m.kcal)} kcal · {m.protein.toFixed(1)} g protein</T>
        </View>

        <View style={{ gap: 6 }}>
          <T v="small">MEAL</T>
          <Segmented value={meal} onChange={setMeal} options={MEALS.map((x) => ({ key: x, label: title(x) }))} />
        </View>

        <Btn title="Save changes" icon="checkmark" onPress={save} />
        <Row>
          <Btn title="Remove" icon="trash-outline" kind="danger" onPress={remove} style={{ flex: 1 }} />
          <Btn title="Cancel" kind="secondary" onPress={() => onClose(false)} style={{ flex: 1 }} />
        </Row>
      </View>
    </Modal>
  );
}
