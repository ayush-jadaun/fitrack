import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  addHoliday, deleteHoliday, getSemester, listHolidays, listSubjects, saveSemester, type Subject,
} from '@/database/repositories/attendance';
import { requestNotificationPermission, rescheduleNotifications } from '@/services/notifications';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, CardSection, Info, Input, Loading, Row, Screen, T } from '@/components/ui';
import { Switch } from '@/components/nm/switch';
import { Alert } from '@/components/Dialog';
import { TimePill } from '@/components/fields';
import { SubjectSheet } from '@/components/attendance/SubjectSheet';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s).getTime());
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export default function AttendanceSetup() {
  const c = useColors();
  const { data, reload } = useQuery(async () => ({ sem: await getSemester(), subjects: await listSubjects(), holidays: await listHolidays() }));
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [editing, setEditing] = useState<Subject | null | undefined>(undefined);
  const [hFrom, setHFrom] = useState('');
  const [hTo, setHTo] = useState('');
  const [hLabel, setHLabel] = useState('');

  useEffect(() => {
    if (!data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load saved dates into the editable inputs
    setStart(data.sem.start_day ?? '');
    setEnd(data.sem.end_day ?? '');
  }, [data?.sem.start_day, data?.sem.end_day]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Loading />;
  const { sem, subjects, holidays } = data;

  const saveDates = async () => {
    if ((start && !validDay(start)) || (end && !validDay(end))) { haptic.error(); return Alert.alert('Dates', 'Use YYYY-MM-DD, e.g. 2027-01-08.'); }
    if (start && end && end < start) { haptic.error(); return Alert.alert('Dates', 'The semester ends before it starts.'); }
    await saveSemester({ start_day: start || null, end_day: end || null });
    await rescheduleNotifications();
    haptic.success();
    reload();
  };
  const setReminder = async (on: boolean, time = sem.remind_at) => {
    if (on && !(await requestNotificationPermission())) return Alert.alert('Notifications are off', 'Allow notifications for Kaizen in system settings.');
    await saveSemester({ remind_on: on ? 1 : 0, remind_at: time });
    await rescheduleNotifications();
    reload();
  };
  const saveHoliday = async () => {
    const to = hTo || hFrom;
    if (!validDay(hFrom) || !validDay(to)) { haptic.error(); return Alert.alert('Holiday', 'Use YYYY-MM-DD for the dates.'); }
    await addHoliday(hFrom, to, hLabel);
    setHFrom(''); setHTo(''); setHLabel('');
    reload();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Attendance setup' }} />

      <CardSection title="Subjects" icon="book-outline" right={<Info title="Subjects" text={'Add every subject you need 75% in. Add labs as their own subject (e.g. "DBMS Lab") so they get their own percentage.\n\nStarting mid-semester? Enter the attended / total numbers from your college portal so the % matches.'} />}>
        {subjects.map((s) => (
          <Pressable key={s.id} onPress={() => setEditing(s)}>
            <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
              <T style={{ flex: 1 }} numberOfLines={1}>{s.name}</T>
              <T v="small">{`${s.kind === 'lab' ? 'Lab · ' : ''}min ${s.min_pct}%`}</T>
              <Ionicons name="chevron-forward" size={16} color={c.muted} />
            </Row>
          </Pressable>
        ))}
        <Btn small kind="secondary" icon="add" title="Add subject" onPress={() => setEditing(null)} />
      </CardSection>

      <CardSection title="Timetable" icon="calendar-outline">
        <T v="small">Your weekly classes. Each day they show up for one-tap marking.</T>
        <Btn small kind="secondary" icon="grid-outline" title="Edit timetable" onPress={() => router.push('/attendance/timetable')} disabled={!subjects.length} />
      </CardSection>

      <CardSection title="Semester" icon="flag-outline" right={<Info title="Why dates" text="With an end date, each subject also shows how many classes you can still skip before the semester ends (holidays excluded)." />}>
        <Row>
          <Input label="Starts" value={start} onChangeText={setStart} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
          <Input label="Ends" value={end} onChangeText={setEnd} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
        </Row>
        <Btn small title="Save dates" onPress={saveDates} />
      </CardSection>

      <CardSection title="Holidays" icon="sunny-outline">
        {holidays.map((h) => (
          <Row key={h.id} style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T>{h.label || 'Holiday'}</T>
              <T v="small">{h.from_day === h.to_day ? fmtDay(h.from_day) : `${fmtDay(h.from_day)} – ${fmtDay(h.to_day)}`}</T>
            </View>
            <Pressable hitSlop={8} onPress={async () => { haptic.heavy(); const undo = await deleteHoliday(h.id); reload(); toast(`Removed ${h.label || 'holiday'}`, async () => { await undo(); reload(); }); }} accessibilityLabel={`Delete ${h.label || 'holiday'}`}>
              <Ionicons name="close" size={18} color={c.muted} />
            </Pressable>
          </Row>
        ))}
        <Row>
          <Input label="From" value={hFrom} onChangeText={setHFrom} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
          <Input label="To (optional)" value={hTo} onChangeText={setHTo} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
        </Row>
        <Input label="Name" value={hLabel} onChangeText={setHLabel} placeholder="e.g. Diwali break" />
        <Btn small kind="secondary" icon="add" title="Add holiday" onPress={saveHoliday} disabled={!hFrom} />
      </CardSection>

      <CardSection title="Reminder" icon="notifications-outline">
        <Switch label="Remind me to mark the day" description="On class days, after college" value={!!sem.remind_on} onValueChange={(v) => setReminder(v)} />
        {sem.remind_on ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">Time</T>
            <TimePill value={sem.remind_at} onCommit={(t) => setReminder(true, t)} />
          </Row>
        ) : null}
      </CardSection>

      <SubjectSheet subject={editing} onClose={(changed) => { setEditing(undefined); if (changed) reload(); }} />
    </Screen>
  );
}
