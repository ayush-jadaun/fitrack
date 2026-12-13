import { useMemo, useState } from 'react';
import { Dimensions, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { addExtra, dayClasses, subjectStats, type Status, type SubjectStat } from '@/database/repositories/attendance';
import { skipLine } from '@/features/attendance/calc';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, CardSection, Loading, Press, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { ActionSheet } from '@/components/nm/action-sheet';
import { EmptyState } from '@/components/nm/empty-state';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { DayClasses } from '@/components/attendance/DayClasses';
import { haptic } from '@/components/motion';

export default function AttendanceTab() {
  const c = useColors();
  const [extra, setExtra] = useState(false);
  const [menu, setMenu] = useState(false);
  // "today" is read at load time (every focus), not frozen at mount: the tab stays mounted past midnight
  const { data, reload } = useQuery(async () => {
    const day = dayKey();
    const [s, view] = await Promise.all([subjectStats(), dayClasses(day)]);
    return { s, view, day };
  });
  // lowest subject first: that's the one to worry about
  const subjects = useMemo(() => [...(data?.s.stats ?? [])].sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101)), [data]);
  if (!data) return <Loading />;
  const { s, view, day } = data;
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
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T v="small">OVERALL</T>
          <T v="big">{s.overall == null ? '–' : `${Math.round(s.overall)}%`}</T>
          {(() => {
            const risk = subjects.filter((x) => x.standing === 'risk');
            return risk.length
              ? <T v="small" color={c.danger}>{`${risk.map((x) => x.name).join(', ')} below minimum`}</T>
              : subjects[0]?.pct != null ? <T v="small">{`Lowest: ${subjects[0].name} ${Math.round(subjects[0].pct)}%`}</T> : null;
          })()}
        </View>
        <Pressable onPress={() => { haptic.select(); setMenu(true); }} hitSlop={10} accessibilityLabel="Timetable, documents and setup">
          <Ionicons name="ellipsis-horizontal-circle-outline" size={26} color={c.text} />
        </Pressable>
      </Row>

      <CardSection title="Today" icon="today-outline" right={<Pressable onPress={() => { haptic.select(); setExtra(true); }} hitSlop={8}><T v="small" color={c.accent}>+ Extra class</T></Pressable>}>
        {view.classes.length
          ? <DayClasses classes={view.classes} day={day} onChange={reload} />
          : <T v="small">{view.holiday ? `No classes · ${view.holiday}` : !view.inSemester ? 'Outside the semester dates' : 'No classes today'}</T>}
      </CardSection>

      <Btn kind="secondary" title="Can I skip a day?" icon="calendar-clear-outline" onPress={() => router.push('/attendance/skip')} />


      <CardSection title="Subjects" icon="school-outline">
        {subjects.map((x, i) => (
          <Press key={x.id} onPress={() => router.push({ pathname: '/attendance/subject', params: { id: x.id } })} scaleTo={0.98}
            style={{ gap: 6, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T numberOfLines={1}>{`${x.name}${x.kind === 'lab' ? ' · Lab' : ''}`}</T>
                <T v="small" color={x.standing === 'risk' ? c.danger : undefined} numberOfLines={1}>{skipLine(x)}</T>
              </View>
              <T v="h2" color={color(x)}>{x.pct == null ? '–' : `${Math.round(x.pct)}%`}</T>
            </Row>
            <Bar value={x.pct ?? 0} max={100} color={color(x)} />
          </Press>
        ))}
      </CardSection>

      <ActionSheet isOpen={menu} onClose={() => setMenu(false)} actions={[
        { label: 'Timetable', onPress: () => router.push('/attendance/timetable') },
        { label: 'Documents (academic calendar…)', onPress: () => router.push('/docs') },
        { label: 'Subjects, semester & reminder', onPress: () => router.push('/attendance/setup') },
        { label: 'How it’s counted', onPress: () => Alert.alert('How it’s counted', 'Each subject needs its own minimum (75% unless you change it). Overall is just for information.\n\nCancelled classes don\'t count. "Can skip" is how many you could miss right now and stay at the minimum; "left this sem" also counts the classes still to come before the semester ends.') },
      ]} />

      <ExtraClassSheet visible={extra} day={day} subjects={s.stats} onClose={(added) => { setExtra(false); if (added) reload(); }} />
    </Screen>
  );
}

function ExtraClassSheet({ visible, day, subjects, onClose }: { visible: boolean; day: string; subjects: SubjectStat[]; onClose: (added: boolean) => void }) {
  const [subject, setSubject] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('present');
  const save = async () => {
    if (!subject) return;
    haptic.success();
    await addExtra(subject, day, status, new Date().toTimeString().slice(0, 5));
    setSubject(null);
    onClose(true);
  };
  return (
    <Sheet visible={visible} onClose={() => onClose(false)} title="Extra class today" height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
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
