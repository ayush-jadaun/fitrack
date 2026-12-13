import { useEffect, useState } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { listRoutines, setPlanDay, type Routine } from '@/database/repositories/workouts';
import { useColors } from './theme';
import { T } from './ui';
import { Sheet } from './nm/sheet';
import { Button } from './nm/button';
import { EmptyState } from './nm/empty-state';

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Pick which routines happen on a weekday (several allowed, e.g. Chest + Legs). Empty = rest day. */
export function PlanDayEditor({ dow, selected, onClose }: { dow: number | null; selected: string[]; onClose: (changed: boolean) => void }) {
  const c = useColors();
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [sel, setSel] = useState<string[]>(selected);
  const key = selected.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (dow != null) { setSel(selected); listRoutines().then(setRoutines); } }, [dow, key]);
  if (dow == null) return null;

  const toggle = (id: string) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return (
    <Sheet visible onClose={() => onClose(false)} title={DAY_NAMES[dow]} height={Math.round(Dimensions.get('window').height * 0.75)}>
      <View style={{ flex: 1, gap: 12 }}>
        <T v="muted">Pick one or more routines; they&apos;re combined into one workout in the order you tap them. None = rest day.</T>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8 }}>
          {routines.map((r) => {
            const i = sel.indexOf(r.id);
            const on = i >= 0;
            return (
              <Pressable key={r.id} onPress={() => toggle(r.id)} style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, opacity: pressed ? 0.7 : 1,
                borderWidth: 1.5, borderColor: on ? c.accent : c.border, backgroundColor: on ? `${c.accent}1A` : 'transparent',
              })}>
                <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
                  {on ? <T v="h3" color={c.accentText}>{i + 1}</T> : <Ionicons name="add" size={16} color={c.muted} />}
                </View>
                <View style={{ flex: 1 }}>
                  <T v="h3">{r.name}</T>
                  <T v="small">{r.count} exercise{r.count === 1 ? '' : 's'}</T>
                </View>
              </Pressable>
            );
          })}
          {!routines.length && (
            <EmptyState variant="compact" icon={<Ionicons name="list-outline" size={28} color={c.muted} />} title="No routines yet"
              description='Create one (e.g. "Chest", "Legs") first.'
              action={{ label: 'Create routine', onPress: () => { onClose(false); router.push('/workout/routine'); } }} />
          )}
          {routines.length > 0 && (
            <Button variant="ghost" size="sm" color={c.accent} iconLeft={<Ionicons name="add" size={16} color={c.accent} />}
              onPress={() => { onClose(false); router.push('/workout/routine'); }}>Create a new routine</Button>
          )}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button variant="outline" size="lg" fullWidth iconLeft={<Ionicons name="bed-outline" size={18} color={c.text} />}
            onPress={async () => { await setPlanDay(dow, []); onClose(true); }}>Rest day</Button></View>
          <View style={{ flex: 1 }}><Button size="lg" fullWidth iconLeft={<Ionicons name="checkmark" size={18} color={c.accentText} />}
            onPress={async () => { await setPlanDay(dow, sel); onClose(true); }}>Save</Button></View>
        </View>
        <T v="small">Training reminders follow this plan.</T>
      </View>
    </Sheet>
  );
}
