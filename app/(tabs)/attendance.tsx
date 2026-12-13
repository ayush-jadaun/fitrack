import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { addExtra, dayClasses, subjectStats, type Status, type SubjectStat } from '@/database/repositories/attendance';
import { skipLine } from '@/features/attendance/calc';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, CardSection, Info, Loading, Row, Screen, T } from '@/components/ui';
import { EmptyState } from '@/components/nm/empty-state';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { DayClasses } from '@/components/attendance/DayClasses';
import { haptic } from '@/components/motion';

export default function AttendanceTab() {
  const c = useColors();
  const [day] = useState(() => dayKey());
  const [extra, setExtra] = useState(false);
  const { data, reload } = useQuery(async () => ({ s: await subjectStats(), view: await dayClasses(day) }), [day]);
  if (!data) return <Loading />;
  const { s, view } = data;
  const color = (x: SubjectStat) => (x.standing === 'risk' ? c.danger : x.standing === 'edge' ? c.warn : x.standing === 'safe' ? c.good : c.muted);

  if (!s.stats.length) {
    return (
      <Screen>
        <EmptyState icon={<Ionicons name="school-outline" size={36} color={c.accent} />} title="Track your attendance"
          description="Add your subjects (labs as their own subjects), your weekly timetable and semester dates. Then mark each class with one tap."
          action={{ label: 'Set up', onPress: () => router.push('/attendance/setup') }} />
        <Btn title="Documents (academic calendar…)" kind="ghost" icon="folder-open-outline" onPress={() => router.push('/docs')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <T v="small">OVERALL</T>
          <T v="h1">{s.overall == null ? '–' : `${Math.round(s.overall)}%`}</T>
        </View>
        <Row gap={16}>
          <Info title="How it's counted" text={'Each subject needs its own minimum (75% unless you change it). Overall is just for information.\n\nCancelled classes don\'t count. "Can skip" is how many you could miss right now and stay at the minimum; "left this sem" also counts the classes still to come before the semester ends.'} />
          <Pressable onPress={() => router.push('/docs')} hitSlop={8} accessibilityLabel="Documents"><Ionicons name="folder-open-outline" size={22} color={c.text} /></Pressable>
          <Pressable onPress={() => router.push('/attendance/timetable')} hitSlop={8} accessibilityLabel="Timetable"><Ionicons name="calendar-outline" size={22} color={c.text} /></Pressable>
          <Pressable onPress={() => router.push('/attendance/setup')} hitSlop={8} accessibilityLabel="Attendance settings"><Ionicons name="options-outline" size={22} color={c.text} /></Pressable>
        </Row>
      </Row>

      <CardSection title="Today" icon="today-outline" right={<Pressable onPress={() => setExtra(true)} hitSlop={8}><T v="small" color={c.accent}>+ Extra class</T></Pressable>}>
        {view.classes.length
          ? <DayClasses classes={view.classes} day={day} onChange={reload} />
          : <T v="small">{view.holiday ? `No classes · ${view.holiday}` : !view.inSemester ? 'Outside the semester dates' : 'No classes today'}</T>}
      </CardSection>

      <Btn kind="secondary" title="Can I skip a day?" icon="calendar-clear-outline" onPress={() => router.push('/attendance/skip')} />

      {s.stats.map((x) => (
        <Card key={x.id} onPress={() => router.push({ pathname: '/attendance/subject', params: { id: x.id } })} style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T v="h3" numberOfLines={1}>{x.name}</T>
              <T v="small">{`${x.kind === 'lab' ? 'Lab · ' : ''}${x.attended}/${x.total} · min ${x.min_pct}%`}</T>
            </View>
            <T v="h2" color={color(x)}>{x.pct == null ? '–' : `${Math.round(x.pct)}%`}</T>
          </Row>
          <Bar value={x.pct ?? 0} max={100} color={color(x)} />
          <T v="small" color={x.standing === 'risk' ? c.danger : undefined}>{skipLine(x)}</T>
        </Card>
      ))}

      <ExtraClassSheet visible={extra} day={day} subjects={s.stats} onClose={(added) => { setExtra(false); if (added) reload(); }} />
    </Screen>
  );
}

function ExtraClassSheet({ visible, day, subjects, onClose }: { visible: boolean; day: string; subjects: SubjectStat[]; onClose: (added: boolean) => void }) {
  const [subject, setSubject] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('present');
  const save = async () => {
    if (!subject) return;
    haptic.tap();
    await addExtra(subject, day, status, new Date().toTimeString().slice(0, 5));
    setSubject(null);
    onClose(true);
  };
  return (
    <Sheet visible={visible} onClose={() => onClose(false)} title="Extra class today">
      <View style={{ gap: 14 }}>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {subjects.map((x) => <Tag key={x.id} label={x.name} selected={subject === x.id} onPress={() => setSubject(x.id)} />)}
        </Row>
        <Row gap={6}>
          {(['present', 'absent', 'cancelled'] as Status[]).map((st) => <Tag key={st} label={st[0].toUpperCase() + st.slice(1)} selected={status === st} onPress={() => setStatus(st)} />)}
        </Row>
        <Btn title="Add" icon="add" onPress={save} disabled={!subject} />
      </View>
    </Sheet>
  );
}
