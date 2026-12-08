import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buildPPLPlan, getPlan, muscleMap } from '@/database/repositories/workouts';
import { GROUPS, SMALL, level, muscleLoad, type Group } from '@/features/workouts/muscles';
import { PPL_WEEK, TEMPLATES, type DayType } from '@/features/workouts/split';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Card, CardSection, Info, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { Button } from '@/components/nm/button';
import { celebrate } from '@/components/motion';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Plan my week: Push / Pull / Legs twice, so every muscle gets trained twice. Exercises pre-filled. */
export default function Plan() {
  const c = useColors();
  const { data } = useQuery(async () => ({ m: await muscleMap(), plan: await getPlan() }));
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const typeColor: Record<DayType, string> = { Push: c.carbs, Pull: c.protein, Legs: c.accent };

  // planned weekly sets per muscle, from the templates and each exercise's muscles
  const byName = new Map(data.m.exercises.map((e) => [e.name, e]));
  const planned = muscleLoad(
    PPL_WEEK.flatMap((d) => (d ? TEMPLATES[d] : [])).flatMap((t) => Array.from({ length: t.sets }, () => ({ exercise_id: byName.get(t.name)?.id ?? '', start_time: 1 }))),
    data.m.exercises, 1, 1,
  );
  const big = (Object.keys(GROUPS) as Group[]).filter((g) => !SMALL.includes(g));
  const lv: Record<string, string> = { none: c.danger, low: c.danger, building: c.warn, good: c.good, high: c.protein };

  const apply = () => {
    const go = async () => {
      setBusy(true);
      await buildPPLPlan();
      celebrate();
      router.back();
    };
    if (data.plan.length) Alert.alert('Replace your weekly plan?', 'Your days get Push, Pull and Legs routines. Your other routines stay saved.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Use this plan', onPress: go },
    ]);
    else go();
  };

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <T v="h1">Push · Pull · Legs ×2</T>
        <T v="muted">Six days, every muscle trained twice a week. Monday is legs, so Thursday is legs again.</T>
      </View>

      <Row gap={6} style={{ justifyContent: 'space-between' }}>
        {ORDER.map((dow) => {
          const d = PPL_WEEK[dow];
          return (
            <View key={dow} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: d ? typeColor[d] : c.line, backgroundColor: d ? `${typeColor[d]}1A` : 'transparent' }}>
              <T v="small">{SHORT[dow]}</T>
              <T v="small" color={d ? typeColor[d] : c.muted} style={{ fontWeight: '800' }}>{d ?? 'Rest'}</T>
            </View>
          );
        })}
      </Row>

      {(['Legs', 'Push', 'Pull'] as DayType[]).map((d) => (
        <CardSection key={d} title={`${d} day`} icon={d === 'Legs' ? 'walk-outline' : d === 'Push' ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'} color={typeColor[d]}
          right={<T v="small">{ORDER.filter((dow) => PPL_WEEK[dow] === d).map((dow) => SHORT[dow]).join(' + ')}</T>}>
          {TEMPLATES[d].map((t) => (
            <Row key={t.name} style={{ justifyContent: 'space-between' }}>
              <T style={{ flex: 1 }} numberOfLines={1}>{t.name}</T>
              <T v="small" color={c.text}>{`${t.sets} × ${t.reps}`}</T>
            </Row>
          ))}
        </CardSection>
      ))}

      <CardSection title="Weekly sets per muscle" icon="body-outline" right={<Info title="Why these numbers" text="10–20 hard sets per muscle per week is where most growth happens (Schoenfeld 2017). Training each muscle twice a week beats once for the same sets (Schoenfeld 2016). Helper muscles count half." />}>
        {big.map((g) => (
          <View key={g} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="small" color={c.text}>{GROUPS[g]}</T>
              <T v="small">{`${Math.round(planned[g].perWeek * 10) / 10} sets`}</T>
            </Row>
            <Bar value={Math.min(planned[g].perWeek, 20)} max={20} color={lv[level(planned[g].perWeek)]} />
          </View>
        ))}
      </CardSection>

      <Card style={{ gap: 6 }}>
        <Row gap={8}><Ionicons name="information-circle-outline" size={17} color={c.muted} /><T v="small" style={{ flex: 1 }}>Weights start from what you last lifted (0 if new). Change any exercise, set or weight later under Routines.</T></Row>
      </Card>
      <Button size="lg" fullWidth loading={busy} onPress={apply} iconLeft={<Ionicons name="calendar" size={18} color={c.accentText} />}>Use this plan</Button>
    </Screen>
  );
}
