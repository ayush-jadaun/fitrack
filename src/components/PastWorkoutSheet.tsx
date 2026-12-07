import { useState } from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getActiveWorkout, startWorkout, type Routine } from '@/database/repositories/workouts';
import { useColors } from './theme';
import { T } from './ui';
import { validTime } from './fields';
import { Sheet } from './nm/sheet';
import { Tag } from './nm/tag';
import { Input } from './nm/input';
import { Button } from './nm/button';
import { num } from '@/utils/units';

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const dayLabel = (d: number) => (d === 0 ? 'Today' : d === 1 ? 'Yesterday'
  : new Date(Date.now() - d * 86_400_000).toLocaleDateString([], { weekday: 'short', day: 'numeric' }));

/** Log a workout after the fact: pick day, start time, duration and an optional routine, then fill sets in the normal logger. */
export function PastWorkoutSheet({ visible, routines, onClose }: { visible: boolean; routines: Routine[]; onClose: () => void }) {
  const c = useColors();
  const [daysAgo, setDaysAgo] = useState(1);
  const [time, setTime] = useState('18:00');
  const [mins, setMins] = useState('60');
  const [rid, setRid] = useState('');

  async function go() {
    if (!validTime(time)) return Alert.alert('Start time', 'Use 24h time, e.g. 07:30 or 18:15');
    const m = num(mins) ?? 0;
    if (m <= 0) return Alert.alert('How long was it?', 'Enter the duration in minutes.');
    if (await getActiveWorkout()) return Alert.alert('Workout in progress', 'Finish or discard your current workout first.');
    const [hh, mm] = time.split(':').map(Number);
    const d = new Date(Date.now() - daysAgo * 86_400_000);
    d.setHours(hh, mm, 0, 0);
    const start = d.getTime();
    if (start > Date.now()) return Alert.alert('That time is in the future', 'Pick an earlier time or day.');
    await startWorkout(rid ? [rid] : [], { start, end: start + m * 60_000 });
    onClose();
    router.push('/workout/active');
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Log a past workout" height={Math.round(Dimensions.get('window').height * 0.8)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <View style={{ gap: 8 }}>
          <T v="small">DAY</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {DAYS.map((d) => <Tag key={d} label={dayLabel(d)} selected={daysAgo === d} onPress={() => setDaysAgo(d)} />)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Input label="Started at" value={time} onChangeText={setTime} placeholder="18:00" keyboardType="numbers-and-punctuation" maxLength={5} selectTextOnFocus /></View>
          <View style={{ flex: 1 }}><Input label="Duration" value={mins} onChangeText={setMins} suffixText="min" keyboardType="number-pad" selectTextOnFocus /></View>
        </View>
        <View style={{ gap: 8 }}>
          <T v="small">START FROM</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Tag label="Empty workout" selected={rid === ''} onPress={() => setRid('')} />
            {routines.map((r) => <Tag key={r.id} label={r.name} selected={rid === r.id} onPress={() => setRid(r.id)} />)}
          </View>
        </View>
        <T v="small">Next you enter each exercise with the weight and reps of every set, exactly like a live workout. Sets with reps are saved even if you don't tick them.</T>
        <Button size="lg" fullWidth onPress={go} iconLeft={<Ionicons name="create-outline" size={20} color={c.accentText} />}>Enter exercises</Button>
      </ScrollView>
    </Sheet>
  );
}
