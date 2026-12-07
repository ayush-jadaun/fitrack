import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { listRoutines, setPlanDay, type Routine } from '@/database/repositories/workouts';
import { useColors } from './theme';
import { Btn, Item, Icon, Row, T } from './ui';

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
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onClose(false)}>
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 16, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="h2">{DAY_NAMES[dow]}</T>
          <Btn small kind="ghost" icon="close" title="Cancel" onPress={() => onClose(false)} />
        </Row>
        <T v="muted">Pick one or more routines. They're combined into one workout, in the order you tap them. None = rest day.</T>
        <ScrollView>
          {routines.map((r) => {
            const i = sel.indexOf(r.id);
            return (
              <Item key={r.id} icon={i >= 0 ? 'checkmark-circle' : 'ellipse-outline'} iconColor={i >= 0 ? c.accent : c.muted}
                title={r.name} sub={`${r.count} exercises`} onPress={() => toggle(r.id)}
                right={i >= 0 ? <T v="h3" color={c.accent}>{i + 1}</T> : <View />} />
            );
          })}
          {!routines.length && <T v="muted">No routines yet. Create one (e.g. "Chest", "Legs") first.</T>}
          <Btn small kind="ghost" icon="add" title="Create a new routine" onPress={() => { onClose(false); router.push('/workout/routine'); }} />
        </ScrollView>
        <Row>
          <Btn title="Rest day" icon="bed-outline" kind="secondary" onPress={async () => { await setPlanDay(dow, []); onClose(true); }} style={{ flex: 1 }} />
          <Btn title="Save" icon="checkmark" onPress={async () => { await setPlanDay(dow, sel); onClose(true); }} style={{ flex: 1 }} />
        </Row>
        <Row gap={6}><Icon name="notifications-outline" size={14} color={c.muted} /><T v="small">Training reminders follow this plan.</T></Row>
      </View>
    </Modal>
  );
}
