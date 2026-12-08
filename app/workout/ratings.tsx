import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { reviewData } from '@/database/repositories/workouts';
import { weekStart } from '@/features/analytics/summary';
import { GROUPS, SMALL, muscleLoad, type Group } from '@/features/workouts/muscles';
import { rateWeek } from '@/features/workouts/split';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Card, CardSection, Info, Loading, Row, Screen, Segmented, Stat, T } from '@/components/ui';
import { BarChart, Ring } from '@/components/charts';
import { scoreColor } from '@/components/WorkoutReview';

const DAY = 86_400_000, WEEK = 7 * DAY;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** How you're doing: each session this week, this week overall, and the last 5 weeks. */
export default function Ratings() {
  const c = useColors();
  const goal = useSettings((s) => s.goals.weeklyGym);
  const [tab, setTab] = useState<'day' | 'week' | 'month'>('week');
  const [now] = useState(() => Date.now());
  const ws = weekStart(now);
  const { data } = useQuery(() => reviewData(ws - 4 * WEEK));
  if (!data) return <Loading />;

  const week = (start: number) => {
    const rs = data.reviews.filter((r) => r.start >= start && r.start < start + WEEK);
    const load = muscleLoad(data.sets.filter((s) => s.start_time >= start && s.start_time < start + WEEK), data.exercises, 1, start + WEEK);
    return { rs, load, ...rateWeek(rs.map((r) => r.score), load, goal) };
  };
  const cur = week(ws);
  const weeks = [4, 3, 2, 1, 0].map((i) => ({ start: ws - i * WEEK, ...week(ws - i * WEEK) }));
  const big = (Object.keys(GROUPS) as Group[]).filter((g) => !SMALL.includes(g));
  const daily = DAYS.map((_, i) => Math.max(0, ...cur.rs.filter((r) => r.start >= ws + i * DAY && r.start < ws + (i + 1) * DAY).map((r) => r.score)));
  const fmtDate = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });

  return (
    <Screen>
      <Segmented value={tab} onChange={setTab} options={[{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]} />

      {tab === 'day' && (
        <>
          <CardSection title="This week, per session" icon="today-outline" right={<Info title="Session score" text="Each workout gets a score out of 100 from volume, how many of that day's muscles you hit, and set quality. Tap a session for the full review." />}>
            <BarChart values={daily} labels={DAYS} target={80} color={c.accent} />
          </CardSection>
          {cur.rs.length === 0 && <T v="muted">No workouts yet this week.</T>}
          {[...data.reviews].reverse().slice(0, 10).map((r) => (
            <Card key={r.id} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: r.id } })} style={{ gap: 8 }}>
              <Row gap={12}>
                <Ring value={r.score} max={100} size={54} stroke={6} color={scoreColor(r.score, c)} label={`${r.score}`} />
                <View style={{ flex: 1 }}>
                  <T v="h3">{`${r.type} day`}</T>
                  <T v="small">{`${new Date(r.start).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })} · ${r.sets} sets`}</T>
                </View>
                <Ionicons name="chevron-forward" size={18} color={c.muted} />
              </Row>
              {r.fix[0] && <Row gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="arrow-forward-circle" size={15} color={c.warn} /><T v="small" style={{ flex: 1 }}>{r.fix[0]}</T></Row>}
            </Card>
          ))}
        </>
      )}

      {tab === 'week' && (
        <>
          <Card style={{ alignItems: 'center', gap: 12 }}>
            <Ring value={cur.score} max={100} size={150} stroke={14} color={scoreColor(cur.score, c)} label={`${cur.score}`} sub="this week" />
            <Row style={{ alignSelf: 'stretch' }}>
              <Stat label="Sessions" value={`${cur.rs.length}/${goal}`} />
              <Stat label="Muscle volume" value={`${Math.round(cur.coverage * 100)}%`} />
              <Stat label="Avg session" value={`${Math.round(cur.avg)}`} />
            </Row>
            <T v="small" style={{ textAlign: 'center' }}>Sessions vs goal 30 · muscles toward 10 sets 40 · session quality 30</T>
          </Card>
          <CardSection title="Sets per muscle this week" icon="body-outline" right={<T v="small">goal 10+</T>}>
            {[...big].sort((a, b) => cur.load[a].perWeek - cur.load[b].perWeek).map((g) => {
              const v = cur.load[g].perWeek;
              return (
                <Pressable key={g} onPress={() => router.push('/workout/muscles')} style={{ gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="small" color={c.text}>{GROUPS[g]}</T>
                    <T v="small">{`${Math.round(v * 10) / 10}`}</T>
                  </Row>
                  <Bar value={Math.min(v, 10)} max={10} color={v >= 10 ? c.good : v >= 5 ? c.warn : c.danger} />
                </Pressable>
              );
            })}
          </CardSection>
        </>
      )}

      {tab === 'month' && (
        <>
          <CardSection title="Weekly score" icon="trending-up" right={<T v="small">{`avg ${Math.round(weeks.reduce((a, w) => a + w.score, 0) / weeks.length)}`}</T>}>
            <BarChart values={weeks.map((w) => w.score)} labels={weeks.map((w) => fmtDate(w.start))} target={80} />
          </CardSection>
          <CardSection title="Sessions per week" icon="barbell-outline" right={<T v="small">{`goal ${goal}`}</T>}>
            <BarChart values={weeks.map((w) => w.rs.length)} labels={weeks.map((w) => fmtDate(w.start))} target={goal} color={c.protein} />
          </CardSection>
          <CardSection title="Muscle volume" icon="body-outline" right={<T v="small">big muscles at 10+ sets</T>}>
            <BarChart values={weeks.map((w) => Math.round(w.coverage * 100))} labels={weeks.map((w) => fmtDate(w.start))} target={100} color={c.good} fmt={(n) => `${n}%`} />
          </CardSection>
        </>
      )}
    </Screen>
  );
}
