import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { muscleMap } from '@/database/repositories/workouts';
import { GROUPS, SMALL, level, toGroups, type Group, type Level } from '@/features/workouts/muscles';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Card, Info, Loading, Row, Screen, T } from '@/components/ui';
import { BACK_GROUPS, BodyMap } from '@/components/BodyMap';
import { Tag } from '@/components/nm/tag';

const TEXT: Record<Level, string> = {
  none: 'Not trained in 4 weeks',
  low: 'Too little to grow, aim for 10+ sets a week',
  building: 'Getting there, 10 sets a week is the sweet spot',
  good: 'In the growth range (10–20 sets a week)',
  high: 'Over 20 sets a week, more rest may help',
};

export default function Muscles() {
  const c = useColors();
  const { data } = useQuery(muscleMap);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [sel, setSel] = useState<Group | null>(null);
  if (!data) return <Loading />;
  const { load, exercises } = data;
  const color: Record<Level, string> = { none: `${c.danger}66`, low: c.danger, building: c.warn, good: c.good, high: c.protein };
  const fill = (g: Group) => color[level(load[g].perWeek)];
  const focus = (Object.keys(GROUPS) as Group[]).filter((g) => !SMALL.includes(g)).sort((a, b) => load[a].perWeek - load[b].perWeek).slice(0, 3);

  const s = sel ? load[sel] : null;
  const suggestions = sel
    ? exercises.filter((e) => toGroups(e.primary_muscles).includes(sel))
        .sort((a, b) => (load[sel].byEx[b.id] ?? 0) - (load[sel].byEx[a.id] ?? 0)).slice(0, 4)
    : [];

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          <Tag label="Front" selected={side === 'front'} onPress={() => setSide('front')} />
          <Tag label="Back" selected={side === 'back'} onPress={() => setSide('back')} />
        </Row>
        <Info title="Muscle map" text={'Colours show hard sets per week over the last 4 weeks. A muscle the exercise mainly works gets the full set, a helper muscle half.\n\nResearch puts the growth range at about 10–20 sets per muscle per week (Schoenfeld 2017). Tap a muscle for details.'} />
      </Row>

      <Card style={{ alignItems: 'center', gap: 12 }}>
        <BodyMap side={side} fill={fill} selected={sel} onPress={(g) => setSel(g === sel ? null : g)} height={420} />
        <Row gap={10} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {([['none', 'Not trained'], ['low', 'Neglected'], ['building', 'Building'], ['good', 'Growing'], ['high', 'A lot']] as [Level, string][]).map(([l, t]) => (
            <Row key={l} gap={4}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color[l] }} /><T v="small">{t}</T></Row>
          ))}
        </Row>
      </Card>

      {sel && s ? (
        <Card style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3">{GROUPS[sel]}</T>
            <T v="small" color={fill(sel)} style={{ fontWeight: '700' }}>{`${Math.round(s.perWeek * 10) / 10} sets / wk`}</T>
          </Row>
          <Bar value={Math.min(s.perWeek, 20)} max={20} color={fill(sel)} />
          <T v="small">{TEXT[level(s.perWeek)]}</T>
          {suggestions.length > 0 && <T v="small" style={{ marginTop: 4 }}>{level(s.perWeek) === 'good' || level(s.perWeek) === 'high' ? 'TRAINED WITH' : 'TRY'}</T>}
          {suggestions.map((e) => (
            <Pressable key={e.id} onPress={() => router.push({ pathname: '/workout/exercise', params: { id: e.id } })}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                <T>{e.name}</T>
                <Row gap={6}>
                  {s.byEx[e.id] ? <T v="small">{`${Math.round(s.byEx[e.id])} sets`}</T> : null}
                  <Ionicons name="chevron-forward" size={16} color={c.muted} />
                </Row>
              </Row>
            </Pressable>
          ))}
        </Card>
      ) : (
        <Card style={{ gap: 8 }}>
          <T v="h3">Focus next</T>
          {focus.map((g) => (
            <Pressable key={g} onPress={() => { setSel(g); setSide(BACK_GROUPS.has(g) ? 'back' : 'front'); }}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                <Row gap={8}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: fill(g) }} /><T>{GROUPS[g]}</T></Row>
                <T v="small">{`${Math.round(load[g].perWeek * 10) / 10} sets / wk`}</T>
              </Row>
            </Pressable>
          ))}
        </Card>
      )}

      <Card style={{ gap: 2 }}>
        <T v="h3" style={{ marginBottom: 6 }}>All muscles</T>
        {(Object.keys(GROUPS) as Group[]).map((g) => (
          <Pressable key={g} onPress={() => { setSel(g); setSide(BACK_GROUPS.has(g) ? 'back' : 'front'); }}>
            <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
              <Row gap={8}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: fill(g) }} /><T color={sel === g ? c.accent : c.text}>{GROUPS[g]}</T></Row>
              <T v="small">{`${Math.round(load[g].perWeek * 10) / 10} / wk`}</T>
            </Row>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
