import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { allPRs } from '@/database/repositories/workouts';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, Info, Loading, Row, Screen, T } from '@/components/ui';
import { Input } from '@/components/nm/input';
import { EmptyState } from '@/components/nm/empty-state';
import { round, weightOut } from '@/utils/units';

/** Every exercise's best set, on its own screen so the Workout tab stays short. */
export default function Records() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [q, setQ] = useState('');
  const { data } = useQuery(allPRs);
  if (!data) return <Loading />;
  const list = data.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const kg = (v: number) => `${round(weightOut(v, units), 1)} ${units.weight}`;

  return (
    <Screen>
      {data.length === 0 ? (
        <EmptyState icon={<Ionicons name="trophy-outline" size={36} color={c.warn} />} title="No records yet"
          description="Finish a workout and your best set for every exercise shows up here." />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">{data.length} EXERCISES · NEWEST FIRST</T>
            <Info title="Personal records" text="Weighted exercises: heaviest weight × reps, plus your estimated 1-rep max. Bodyweight exercises: most reps. Beat one in a workout and the finish screen tells you." />
          </Row>
          {data.length > 6 && (
            <Input value={q} onChangeText={setQ} placeholder="Search exercises" clearable onClear={() => setQ('')}
              prefix={<Ionicons name="search" size={18} color={c.muted} />} />
          )}
          <Card style={{ paddingVertical: 4 }}>
            {list.map((p, i) => (
              <Pressable key={p.exercise_id} onPress={() => router.push({ pathname: '/workout/exercise', params: { id: p.exercise_id } })}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ flex: 1 }}>
                  <T numberOfLines={1}>{p.name}</T>
                  <T v="small">{p.max ? `est. max ~${kg(p.max.value)} · ` : ''}{new Date(p.last).toLocaleDateString([], { day: 'numeric', month: 'short' })}</T>
                </View>
                <T v="h3" color={c.warn}>{p.heaviest ? `${kg(p.heaviest.weight_kg)} × ${p.heaviest.reps}` : p.reps ? `${p.reps.reps} reps` : '—'}</T>
                <Ionicons name="chevron-forward" size={16} color={c.muted} />
              </Pressable>
            ))}
            {!list.length && <T v="muted" style={{ paddingVertical: 12 }}>No match.</T>}
          </Card>
        </>
      )}
    </Screen>
  );
}
