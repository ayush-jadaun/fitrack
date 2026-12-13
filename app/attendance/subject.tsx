import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { deleteRecord, getSubject, setRecordStatus, subjectHistory, subjectStats, type Status, type Subject } from '@/database/repositories/attendance';
import { skipLine } from '@/features/attendance/calc';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Loading, Row, Screen, Stat, T } from '@/components/ui';
import { haptic } from '@/components/motion';
import { SubjectSheet } from '@/components/attendance/SubjectSheet';
import { toast } from '@/components/undo';

const NEXT: Record<Status, Status> = { present: 'absent', absent: 'cancelled', cancelled: 'present' };
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/** One subject: %, can-skip, semester projection, and the full history (tap to change, hold to delete). */
export default function SubjectScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [editing, setEditing] = useState<Subject | null | undefined>(undefined);
  const [all, setAll] = useState(false);
  const { data, reload } = useQuery(async () => ({
    subject: await getSubject(id), stat: (await subjectStats()).stats.find((s) => s.id === id), history: await subjectHistory(id),
  }), [id]);
  if (!data) return <Loading />;
  const { subject, stat, history } = data;
  if (!subject || !stat) return <Screen><T v="muted">Subject not found.</T></Screen>;

  const color = stat.standing === 'risk' ? c.danger : stat.standing === 'edge' ? c.warn : stat.standing === 'safe' ? c.good : c.muted;
  const tone: Record<Status, string> = { present: c.good, absent: c.danger, cancelled: c.muted };

  return (
    <Screen>
      <Stack.Screen options={{ title: subject.name }} />
      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <T v="big" color={color}>{stat.pct == null ? '–' : `${Math.round(stat.pct)}%`}</T>
            <T v="small">{`minimum ${subject.min_pct}%${subject.kind === 'lab' ? ' · lab' : ''}`}</T>
          </View>
          <T v="small" color={stat.standing === 'risk' ? c.danger : c.text}>{skipLine(stat)}</T>
        </Row>
        <Bar value={stat.pct ?? 0} max={100} color={color} />
        <Row style={{ flexWrap: 'wrap', rowGap: 10 }}>
          <Stat label="Attended" value={`${stat.attended}/${stat.total}`} />
          <Stat label="Absent" value={`${stat.absent}`} />
          <Stat label="Cancelled" value={`${stat.cancelled}`} />
          {stat.remaining != null && <Stat label="Left this sem" value={`${stat.remaining}`} sub="scheduled" />}
        </Row>
        {subject.initial_total > 0 && <T v="small">{`Includes ${subject.initial_attended}/${subject.initial_total} from before you started tracking.`}</T>}
      </Card>

      <T v="small">HISTORY · tap to change, hold to delete</T>
      {history.length === 0 ? <T v="muted">Nothing marked yet.</T> : (
        <Card style={{ gap: 2 }}>
          {(all ? history : history.slice(0, 10)).map((h) => (
            <Pressable key={h.id}
              onPress={() => { haptic.tap(); setRecordStatus(h.id, NEXT[h.status]).then(reload); }}
              onLongPress={async () => {
                haptic.heavy();
                const undo = await deleteRecord(h.id);
                reload();
                toast(`Deleted ${fmtDay(h.day)}${h.start ? ` · ${h.start}` : ''}`, async () => { await undo(); reload(); });
              }}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }}>
                <T style={{ flex: 1 }} numberOfLines={1}>{`${fmtDay(h.day)}${h.start ? ` · ${h.start}` : ''}${h.slot_id ? '' : ' · extra'}`}</T>
                <T v="small" color={tone[h.status]} style={{ fontWeight: '700' }}>{h.status}</T>
              </Row>
            </Pressable>
          ))}
          {!all && history.length > 10 && <Btn small kind="ghost" title={`Show all ${history.length}`} onPress={() => { haptic.select(); setAll(true); }} />}
        </Card>
      )}

      <Btn kind="secondary" icon="create-outline" title="Edit subject" onPress={() => setEditing(subject)} />
      <SubjectSheet subject={editing} onClose={(changed) => {
        setEditing(undefined);
        if (!changed) return;
        getSubject(id).then((s) => (s ? reload() : router.back())); // deleted → leave
      }} />
    </Screen>
  );
}
