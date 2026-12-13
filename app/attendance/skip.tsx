import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { skipPlanData } from '@/database/repositories/attendance';
import { addDays, isClassDay, planSkipDay, skipVerdict } from '@/features/attendance/calc';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Loading, Row, Screen, T } from '@/components/ui';
import { Tag } from '@/components/nm/tag';
import { EmptyState } from '@/components/nm/empty-state';
import { haptic } from '@/components/motion';

const DAYS = 21;
const date = (d: string) => new Date(`${d}T00:00:00`);
const label = (d: string, today: string) => (d === today ? 'today' : d === addDays(today, 1) ? 'tomorrow'
  : d < addDays(today, 7) ? date(d).toLocaleDateString([], { weekday: 'long' }) : date(d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }));
const chip = (d: string, today: string) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : date(d).toLocaleDateString([], { weekday: 'short', day: 'numeric' }));
const p = (x: number) => `${Math.round(x)}%`;

/**
 * "Can I skip a day?": only days that actually have classes are offered, the next one after today is pre-picked,
 * the verdict comes first, then each subject's % before → after in one card; the day's timetable sits behind a tap.
 */
export default function SkipPlanner() {
  const c = useColors();
  const { data } = useQuery(() => skipPlanData(DAYS));
  const [picked, setPicked] = useState<string | null>(null);
  const [showClasses, setShowClasses] = useState(false);
  const days = useMemo(() => {
    if (!data) return [];
    const dows = data.slots.map((s) => s.dow);
    return Array.from({ length: DAYS }, (_, n) => addDays(data.today, n)).filter((d) => isClassDay(d, dows, data.holidays, data.sem));
  }, [data]);
  // the usual question is about the next class day, not today
  const day = picked && days.includes(picked) ? picked : days.find((d) => d > (data?.today ?? '')) ?? days[0] ?? null;
  const plan = useMemo(() => (data && day ? planSkipDay(day, data.today, data) : null), [data, day]);
  if (!data) return <Loading />;

  if (!data.stats.length || !days.length || !plan || !day) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Can I skip?' }} />
        <EmptyState icon={<Ionicons name="calendar-outline" size={36} color={c.accent} />}
          title={data.stats.length ? 'No classes in the next 3 weeks' : 'No subjects yet'}
          description={data.stats.length ? 'Nothing on the timetable (or it’s all holidays / outside the semester). Check the timetable.'
            : 'Add your subjects and weekly timetable, and this tells you which days you can safely skip.'}
          action={data.stats.length ? { label: 'Edit timetable', onPress: () => router.push('/attendance/timetable') }
            : { label: 'Set up', onPress: () => router.push('/attendance/setup') }} />
      </Screen>
    );
  }

  const name = label(day, data.today);
  const marked = plan.classes.length > 0 && plan.classes.every((x) => x.status);
  const verdict = marked ? `Every class ${name} is already marked` : skipVerdict(name, plan);
  const tone = !plan.rows.length ? c.muted : plan.safe ? c.good : c.danger;
  const subject = (id: string) => data.stats.find((s) => s.id === id);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Can I skip?' }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
        {days.map((d) => (
          <Tag key={d} label={chip(d, data.today)} selected={d === day} haptic={false}
            onPress={() => { if (d !== day) { haptic.select(); setPicked(d); setShowClasses(false); } }} />
        ))}
      </ScrollView>

      {/* the answer */}
      <Card accent={plan.rows.length > 0} style={{ gap: 6, borderColor: plan.rows.length ? tone : undefined }}>
        <Row gap={10}>
          <Ionicons name={!plan.rows.length ? 'cafe-outline' : plan.safe ? 'checkmark-circle' : 'alert-circle'} size={28} color={tone} />
          <T v="h2" color={tone} style={{ flex: 1 }}>{`${verdict[0].toUpperCase()}${verdict.slice(1)}`}</T>
        </Row>
        {plan.rows.length > 0 && <T v="small">Assumes you attend every class until then.</T>}
      </Card>

      {plan.rows.length > 0 && (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {plan.rows.map((r, i) => (
            <Row key={r.id} style={{ justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.border }}>
              <View style={{ flex: 1 }}>
                <T numberOfLines={1}>{r.name}</T>
                <T v="small">{`${subject(r.id)?.kind === 'lab' ? 'Lab · ' : ''}misses ${r.onDay} · min ${r.min_pct}%`}</T>
              </View>
              <Row gap={6}>
                <T v="muted">{p(r.before)}</T>
                <Ionicons name="arrow-forward" size={14} color={c.muted} />
                <T v="h3" color={r.ok ? c.good : c.danger}>{p(r.after)}</T>
              </Row>
            </Row>
          ))}
        </Card>
      )}

      {plan.classes.length > 0 && (
        showClasses ? (
          <Card style={{ gap: 6 }}>
            <T v="small">{`CLASSES ${name.toUpperCase()}`}</T>
            {plan.classes.map((x) => (
              <Row key={x.id} style={{ justifyContent: 'space-between' }}>
                <T numberOfLines={1} style={{ flex: 1 }}>{subject(x.subject_id)?.name ?? ''}</T>
                <T v="small">{`${x.start}–${x.end_time}${x.status ? ` · ${x.status}` : ''}`}</T>
              </Row>
            ))}
          </Card>
        ) : (
          <Btn small kind="ghost" icon="chevron-down" title={`${plan.classes.length} class${plan.classes.length === 1 ? '' : 'es'} ${name}`}
            onPress={() => { haptic.select(); setShowClasses(true); }} />
        )
      )}
    </Screen>
  );
}
