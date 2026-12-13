import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buildPPLPlan, getPlan, muscleMap } from '@/database/repositories/workouts';
import { level, muscleLoad, type Group } from '@/features/workouts/muscles';
import { PPL_WEEK, TEMPLATES, type DayType } from '@/features/workouts/split';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Info, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { Button } from '@/components/nm/button';
import { BodyMap } from '@/components/BodyMap';
import { celebrate, haptic } from '@/components/motion';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Plan my week: Push / Pull / Legs twice. Tap a day to see its exercises. */
export default function Plan() {
  const c = useColors();
  const { data } = useQuery(async () => ({ m: await muscleMap(), plan: await getPlan() }));
  const [dow, setDow] = useState(() => (PPL_WEEK[new Date().getDay()] ? new Date().getDay() : 1));
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const typeColor: Record<DayType, string> = { Push: c.carbs, Pull: c.protein, Legs: c.accent };
  const day = PPL_WEEK[dow];

  const byName = new Map(data.m.exercises.map((e) => [e.name, e]));
  const planned = muscleLoad(
    PPL_WEEK.flatMap((d) => (d ? TEMPLATES[d] : [])).flatMap((t) => Array.from({ length: t.sets }, () => ({ exercise_id: byName.get(t.name)?.id ?? '', start_time: 1 }))),
    data.m.exercises, 1, 1,
  );
  const lv = { none: c.line, low: c.danger, building: c.warn, good: c.good, high: c.protein };
  const fill = (g: Group) => lv[level(planned[g].perWeek)];

  const apply = () => {
    const go = async () => { setBusy(true); await buildPPLPlan(); celebrate(); router.back(); };
    if (data.plan.length) Alert.alert('Replace your weekly plan?', 'Your other routines stay saved.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Use this plan', onPress: go },
    ]);
    else go();
  };

  return (
    <Screen footer={
      <View style={{ flex: 1 }}>
        <Button size="lg" fullWidth loading={busy} onPress={apply} iconLeft={<Ionicons name="calendar" size={18} color={c.accentText} />}>Use this plan</Button>
      </View>
    }>
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <T v="h2">Push · Pull · Legs</T>
          <T v="small">Every muscle, twice a week</T>
        </View>
        <Info title="How this plan works" text={'Monday was legs, so Thursday is legs again; push and pull fill the other days.\n\nAbout 10–12 sets per muscle per week, where most growth happens (Schoenfeld 2017), split over two sessions.\n\nWeights start from what you last lifted. Change anything later under Routines.'} />
      </Row>

      <Row gap={6}>
        {ORDER.map((d) => {
          const t = PPL_WEEK[d], on = d === dow;
          const col = t ? typeColor[t] : c.muted;
          return (
            <Pressable key={d} onPress={() => { haptic.select(); setDow(d); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${SHORT[d]}: ${t ?? 'rest'}`} style={{
              flex: 1, alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: 12,
              backgroundColor: on ? `${col}26` : 'transparent', borderWidth: 1.5, borderColor: on ? col : c.line,
            }}>
              <T v="small" color={on ? c.text : c.muted} style={{ fontSize: 11 }}>{SHORT[d]}</T>
              <T v="small" color={col} style={{ fontWeight: '800', fontSize: 12 }}>{t ?? 'Rest'}</T>
            </Pressable>
          );
        })}
      </Row>

      <Card style={{ gap: 12 }}>
        {day ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="h3" color={typeColor[day]}>{`${day} day`}</T>
              <T v="small">{`${TEMPLATES[day].length} exercises · ~${TEMPLATES[day].reduce((n, t) => n + t.sets, 0) * 3} min`}</T>
            </Row>
            {TEMPLATES[day].map((t) => (
              <Pressable key={t.name} onPress={() => { const id = byName.get(t.name)?.id; if (id) router.push({ pathname: '/workout/exercise', params: { id } }); }}>
                <Row gap={10}>
                  <T style={{ flex: 1 }} numberOfLines={1}>{t.name.replace(/ \(.*\)$/, '')}</T>
                  <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: c.surface2 }}>
                    <T v="small" color={c.text}>{`${t.sets}×${t.reps}`}</T>
                  </View>
                  <Ionicons name="play-circle-outline" size={18} color={c.muted} />
                </Row>
              </Pressable>
            ))}
          </>
        ) : (
          <Row gap={10}><Ionicons name="bed-outline" size={20} color={c.muted} /><T v="muted">Rest day. Walk, stretch, sleep well.</T></Row>
        )}
      </Card>

      <Card style={{ alignItems: 'center', gap: 8 }}>
        <Row gap={20}>
          <BodyMap side="front" fill={fill} height={190} />
          <BodyMap side="back" fill={fill} height={190} />
        </Row>
        <T v="small">Weekly sets per muscle with this plan</T>
        <Row gap={12}>
          {([[c.good, '10+ sets'], [c.warn, '5–10'], [c.danger, 'under 5']] as const).map(([col, t]) => (
            <Row key={t} gap={4}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: col }} /><T v="small">{t}</T></Row>
          ))}
        </Row>
      </Card>
    </Screen>
  );
}
