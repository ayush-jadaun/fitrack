import { useState } from 'react';
import { Dimensions, Pressable, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { deleteSlot, listSlots, listSubjects, saveSlot, type SlotRow, type Subject } from '@/database/repositories/attendance';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Loading, Row, Screen, T } from '@/components/ui';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { validTime } from '@/components/fields';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const plusMinutes = (hhmm: string, mins: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${`${Math.floor(t / 60)}`.padStart(2, '0')}:${`${t % 60}`.padStart(2, '0')}`;
};
const pad = (t: string) => t.padStart(5, '0');

type Draft = { id?: string; subject_id: string | null; dow: number; start: string; end_time: string };

/** Weekly timetable: one card per weekday, tap a class to edit, + to add. */
export default function Timetable() {
  const c = useColors();
  const { data, reload } = useQuery(async () => ({ slots: await listSlots(), subjects: await listSubjects() }));
  const [draft, setDraft] = useState<Draft | null>(null);
  if (!data) return <Loading />;
  const { slots, subjects } = data;

  const add = (dow: number) => {
    const last = slots.filter((s) => s.dow === dow).at(-1);
    const start = last?.end_time ?? '09:00';
    setDraft({ subject_id: null, dow, start, end_time: plusMinutes(start, 60) });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Timetable' }} />
      {ORDER.map((dow) => {
        const day = slots.filter((s) => s.dow === dow);
        if (dow === 0 && !day.length) return null; // Sunday only when used
        return (
          <Card key={dow} style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="h3">{DAY_NAMES[dow]}</T>
              <Pressable onPress={() => add(dow)} hitSlop={8} accessibilityLabel={`Add a class on ${DAY_NAMES[dow]}`}>
                <Ionicons name="add-circle-outline" size={24} color={c.accent} />
              </Pressable>
            </Row>
            {day.length === 0 ? <T v="small">No classes</T> : day.map((s: SlotRow) => (
              <Pressable key={s.id} onPress={() => setDraft({ id: s.id, subject_id: s.subject_id, dow: s.dow, start: s.start, end_time: s.end_time })}>
                <Row gap={10} style={{ paddingVertical: 2 }}>
                  <T v="small" color={c.text} style={{ width: 92 }}>{`${s.start}–${s.end_time}`}</T>
                  <T style={{ flex: 1 }} numberOfLines={1}>{s.name}</T>
                  {s.kind === 'lab' ? <T v="small" color={c.accent}>Lab</T> : null}
                </Row>
              </Pressable>
            ))}
          </Card>
        );
      })}
      {(slots.some((s) => s.dow === 0)) ? null : <Btn small kind="ghost" title="Add a Sunday class" onPress={() => add(0)} />}
      <SlotSheet draft={draft} setDraft={setDraft} subjects={subjects} onClose={(changed) => { setDraft(null); if (changed) reload(); }} />
    </Screen>
  );
}

function SlotSheet({ draft, setDraft, subjects, onClose }: {
  draft: Draft | null; setDraft: (d: Draft) => void; subjects: Subject[]; onClose: (changed: boolean) => void;
}) {
  const cur = draft;
  const set = (p: Partial<Draft>) => cur && setDraft({ ...cur, ...p });

  const save = async () => {
    if (!cur?.subject_id) { haptic.error(); return Alert.alert('Pick a subject', 'Add subjects in Attendance setup first if the list is empty.'); }
    if (!validTime(cur.start) || !validTime(cur.end_time)) { haptic.error(); return Alert.alert('Times', 'Use 24h time, e.g. 09:30 and 10:30.'); }
    if (pad(cur.end_time) <= pad(cur.start)) { haptic.error(); return Alert.alert('Times', 'The class ends before it starts.'); }
    await saveSlot({ id: cur.id, subject_id: cur.subject_id, dow: cur.dow, start: pad(cur.start), end_time: pad(cur.end_time) });
    haptic.success();
    onClose(true);
  };
  const remove = async () => {
    if (!cur?.id) return onClose(false);
    haptic.heavy();
    const undo = await deleteSlot(cur.id);
    onClose(true);
    toast('Class removed from timetable', async () => { await undo(); onClose(true); });
  };

  return (
    <Sheet visible={!!draft} onClose={() => onClose(false)} title={cur?.id ? 'Edit class' : 'Add class'} height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
      {cur ? (
        <View style={{ gap: 14 }}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {subjects.map((s) => (
              <Tag key={s.id} label={s.kind === 'lab' ? `${s.name} (lab)` : s.name} selected={cur.subject_id === s.id}
                onPress={() => set({ subject_id: s.id, end_time: !cur.id && s.kind === 'lab' ? plusMinutes(cur.start, 120) : cur.end_time })} />
            ))}
          </Row>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {ORDER.map((dow) => <Tag key={dow} size="sm" label={DAY_NAMES[dow].slice(0, 3)} selected={cur.dow === dow} onPress={() => set({ dow })} />)}
          </Row>
          <Row>
            <Input label="Starts" value={cur.start} onChangeText={(v) => set({ start: v })} placeholder="09:00" keyboardType="numbers-and-punctuation" maxLength={5} />
            <Input label="Ends" value={cur.end_time} onChangeText={(v) => set({ end_time: v })} placeholder="10:00" keyboardType="numbers-and-punctuation" maxLength={5} />
          </Row>
          <Btn title="Save" icon="checkmark" onPress={save} />
          {cur.id ? <Btn title="Remove from timetable" kind="ghost" icon="trash-outline" onPress={remove} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}
