import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addWater, undoWater } from '@/database/repositories/nutrition';
import { dayKey } from '@/database/db';
import { useColors } from './theme';
import { Icon, type IconName, Press, T } from './ui';
import { haptic } from './motion';
import { toast } from './undo';

/** Meal that fits the current time of day, so "Log food" opens the right one. */
export const mealNow = () => {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snacks' : 'dinner';
};

/** Floating + button (Cal AI / MacroFactor pattern) with the most common quick actions. */
export function QuickAdd({ onChanged }: { onChanged?: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const go = (fn: () => void) => () => { setOpen(false); fn(); };
  const actions: { icon: IconName; label: string; color: string; run: () => void }[] = [
    { icon: 'restaurant', label: 'Log food', color: c.carbs, run: () => router.push({ pathname: '/nutrition/add', params: { meal: mealNow(), day: dayKey() } }) },
    { icon: 'water', label: '+250 ml water', color: c.protein, run: async () => {
      const day = dayKey();
      await addWater(250, day); haptic.success(); onChanged?.();
      toast('+250 ml water', async () => { await undoWater(day); onChanged?.(); });
    } },
    { icon: 'scale', label: 'Log weight', color: c.fat, run: () => router.push('/body') },
    { icon: 'barbell', label: 'Workout', color: c.accent, run: () => router.push('/workout') },
    { icon: 'walk', label: 'Run', color: c.good, run: () => router.push('/run') },
  ];
  return (
    <>
      {/* sits above the floating tab bar (49 pt + home indicator), not under it */}
      <Press onPress={() => setOpen(true)} accessibilityLabel="Quick add" scaleTo={0.92}
        style={{
          position: 'absolute', right: 20, bottom: insets.bottom + 49 + 16, width: 60, height: 60, borderRadius: 30, backgroundColor: c.accent,
          alignItems: 'center', justifyContent: 'center', elevation: 6,
        }}>
        <Icon name="add" size={32} color={c.accentText} />
      </Press>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: insets.bottom + 20, gap: 6, borderWidth: 1, borderColor: c.border }}>
            <T v="h2" style={{ marginBottom: 6 }}>Quick add</T>
            {actions.map((a) => (
              <Press key={a.label} onPress={go(a.run)} accessibilityLabel={a.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
                <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: `${a.color}22`, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={a.icon} color={a.color} size={22} />
                </View>
                <T v="h3">{a.label}</T>
              </Press>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
