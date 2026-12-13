import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { skipPlanData } from '@/database/repositories/attendance';
import { addDays, planSkipDay, skipVerdict } from '@/features/attendance/calc';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Loading, Row, Screen, T } from '@/components/ui';
import { Tag } from '@/components/nm/tag';
import { EmptyState } from '@/components/nm/empty-state';
import { haptic } from '@/components/motion';

const DAYS = 21;
const date = (d: string) => new Date(`${d}T00:00:00`);
const chip = (d: string, i: number) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : date(d).toLocaleDateString([], { weekday: 'short', day: 'numeric' }));
const label = (d: string, i: number) => (i === 0 ? 'today' : i === 1 ? 'tomorrow'
  : i < 7 ? date(d).toLocaleDateString([], { weekday: 'long' }) : date(d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }));
const p = (x: number) => `${Math.round(x)}%`;

/** "Can I skip a day?": pick a day, see the verdict first, then each subject's % before → after missing it. */
export default function SkipPlanner() {
  const c = useColors();
  const { data } = useQuery(() => skipPlanData(DAYS));
  const [i, setI] = useState(1); // tomorrow: the usual question
  const days = useMemo(() => (data ? Array.from({ length: DAYS }, (_, n) => addDays(data.today, n)) : []), [data]);
  const plan = useMemo(() => (data ? planSkipDay(days[i], data.today, data) : null), [data, days, i]);
  if (!data || !plan) return <Loading />;

  if (!data.stats.length) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Can I skip?' }} />
        <EmptyState icon={<Ionicons name="calendar-outline" size={36} color={c.accent} />} title="No subjects yet"
          description="Add your subjects and weekly timetable, and this tells you which days you can safely skip."
          action={{ label: 'Set up', onPress: () => router.push('/attendance/setup') }} />
      </Screen>
    );
  }

  const name = label(days[i], i);
  const marked = plan.classes.length > 0 && plan.classes.every((x) => x.status);
  const verdict = plan.off === 'holiday' ? `No classes ${name} · holiday`
    : plan.off === 'outside' ? `${name[0].toUpperCase()}${name.slice(1)} is outside the semester`
    : marked ? `Every class ${name} is already marked`
    : skipVerdict(name, plan).replace(/^No classes on (today|tomorrow)/, 'No classes $1');
  const tone = !plan.rows.length ? c.muted : plan.safe ? c.good : c.danger;
  const subject = (id: string) => data.stats.find((s) => s.id === id);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Can I skip?' }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
        {days.map((d, n) => (
          <Tag key={d} label={chip(d, n)} selected={n === i} haptic={false} onPress={() => { if (n !== i) { haptic.select(); setI(n); } }} />
        ))}
      </ScrollView>

      <Card accent={plan.rows.length > 0} style={{ gap: 6, borderColor: plan.rows.length ? tone : undefined }}>
        <Row gap={10}>
          <Ionicons name={!plan.rows.length ? 'cafe-outline' : plan.safe ? 'checkmark-circle' : 'alert-circle'} size={28} color={tone} />
          <T v="h2" color={tone} style={{ flex: 1 }}>{verdict}</T>
        </Row>
        {plan.rows.length > 0 && <T v="small">Assumes you attend every class until then.</T>}
      </Card>

      {plan.rows.map((r) => {
        const s = subject(r.id);
        return (
          <Card key={r.id} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T v="h3" numberOfLines={1}>{r.name}</T>
                <T v="small">{`${s?.kind === 'lab' ? 'Lab · ' : ''}misses ${r.onDay} class${r.onDay === 1 ? '' : 'es'} · min ${r.min_pct}%`}</T>
              </View>
              <Row gap={6}>
                <T v="muted">{p(r.before)}</T>
                <Ionicons name="arrow-forward" size={14} color={c.muted} />
                <T v="h2" color={r.ok ? c.good : c.danger}>{p(r.after)}</T>
              </Row>
            </Row>
          </Card>
        );
      })}

      {plan.classes.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="small">CLASSES</T>
          {plan.classes.map((x) => (
            <Row key={x.id} style={{ justifyContent: 'space-between' }}>
              <T v="body" numberOfLines={1} style={{ flex: 1 }}>{subject(x.subject_id)?.name ?? ''}</T>
              <T v="small">{`${x.start}–${x.end_time}${x.status ? ` · ${x.status}` : ''}`}</T>
            </Row>
          ))}
        </Card>
      )}
      {!plan.classes.length && !plan.off && <Btn kind="ghost" title="Edit timetable" icon="calendar-outline" onPress={() => router.push('/attendance/timetable')} />}
    </Screen>
  );
}
