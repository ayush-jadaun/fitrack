import { useEffect, useState } from 'react';
import { Dimensions, View } from 'react-native';
import { deleteSubject, saveSubject, type Kind, type Subject } from '@/database/repositories/attendance';
import { Alert } from '@/components/Dialog';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { Btn, Input, Row, T } from '@/components/ui';
import { num } from '@/utils/units';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { reloadAllQueries } from '@/hooks/useQuery';

/** Add or edit a subject. `subject === undefined` → closed, `null` → new. */
export function SubjectSheet({ subject, onClose }: { subject: Subject | null | undefined; onClose: (changed: boolean) => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Kind>('lecture');
  const [min, setMin] = useState('75');
  const [att, setAtt] = useState('');
  const [tot, setTot] = useState('');

  useEffect(() => {
    if (subject === undefined) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form each time the sheet opens
    setName(subject?.name ?? '');
    setKind(subject?.kind ?? 'lecture');
    setMin(`${subject?.min_pct ?? 75}`);
    setAtt(subject?.initial_total ? `${subject.initial_attended}` : '');
    setTot(subject?.initial_total ? `${subject.initial_total}` : '');
  }, [subject]);

  const save = async () => {
    const a = Math.round(num(att) ?? 0), t = Math.round(num(tot) ?? 0), m = num(min) ?? 75;
    const oops = (x: string, y: string) => { haptic.error(); Alert.alert(x, y); };
    if (!name.trim()) return oops('Name needed', 'e.g. Operating Systems, or DBMS Lab.');
    if (a > t) return oops('Check the numbers', 'Attended can\'t be more than the total held.');
    if (m <= 0 || m > 100) return oops('Minimum %', 'Use a number between 1 and 100.');
    await saveSubject({ id: subject?.id, name, kind, min_pct: m, initial_attended: a, initial_total: t });
    haptic.success();
    onClose(true);
  };
  const remove = async () => {
    if (!subject) return;
    haptic.heavy();
    const undo = await deleteSubject(subject.id);
    onClose(true);
    toast(`Deleted ${subject.name} with its timetable and history`, async () => { await undo(); reloadAllQueries(); });
  };

  return (
    <Sheet visible={subject !== undefined} onClose={() => onClose(false)} title={subject ? 'Edit subject' : 'New subject'} height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
      <View style={{ gap: 12 }}>
        <Input label="Name" value={name} onChangeText={setName} placeholder="e.g. Operating Systems" autoFocus={!subject} />
        <Row gap={6}>
          <Tag label="Lecture" selected={kind === 'lecture'} onPress={() => setKind('lecture')} />
          <Tag label="Lab" selected={kind === 'lab'} onPress={() => setKind('lab')} />
        </Row>
        <Input label="Minimum attendance" value={min} onChangeText={setMin} keyboardType="decimal-pad" suffixText="%" />
        <T v="small">Starting mid-semester? Enter the portal numbers so far (optional).</T>
        <Row>
          <View style={{ flex: 1 }}><Input label="Attended" value={att} onChangeText={setAtt} keyboardType="number-pad" placeholder="0" /></View>
          <View style={{ flex: 1 }}><Input label="Total held" value={tot} onChangeText={setTot} keyboardType="number-pad" placeholder="0" /></View>
        </Row>
        <Btn title="Save" icon="checkmark" onPress={save} />
        {subject ? <Btn title="Delete subject" kind="ghost" icon="trash-outline" onPress={remove} /> : null}
      </View>
    </Sheet>
  );
}
