import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, Pressable, Switch } from 'react-native';
import { uuid } from '@/database/db';
import { useSettings, type Settings } from '@/hooks/useSettings';
import { connectHealth, syncSteps } from '@/services/health';
import { requestNotificationPermission, rescheduleNotifications } from '@/services/notifications';
import { createBackup, deleteAllData, exportCsv, restoreBackup } from '@/services/backup';
import { useColors } from '@/components/theme';
import { SyncSection } from '@/components/SyncSection';
import { Btn, Input, Item, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { lengthIn, lengthOut, num, round } from '@/utils/units';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const validTime = (s: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s);

/** Number field that commits on blur so typing never fights re-renders. */
function NumField({ label, value, onCommit }: { label: string; value: number | null; onCommit: (n: number | null) => void }) {
  const [v, setV] = useState(value == null ? '' : `${value}`);
  return <Input label={label} keyboardType="decimal-pad" value={v} onChangeText={setV} onEndEditing={() => onCommit(num(v))} />;
}
function TimeField({ label, value, onCommit }: { label: string; value: string; onCommit: (t: string) => void }) {
  const [v, setV] = useState(value);
  return <Input label={label} value={v} onChangeText={setV} placeholder="HH:MM" keyboardType="numbers-and-punctuation"
    onEndEditing={() => (validTime(v) ? onCommit(v.padStart(5, '0')) : (Alert.alert('Use 24h HH:MM, e.g. 07:30'), setV(value)))} />;
}
function DayPicker({ value, onChange }: { value: number[]; onChange: (d: number[]) => void }) {
  const c = useColors();
  return (
    <Row gap={6}>
      {DAYS.map((d, i) => {
        const on = value.includes(i);
        return (
          <Pressable key={i} onPress={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort())}
            style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface }}>
            <T v="h3" color={on ? c.accentText : c.muted}>{d}</T>
          </Pressable>
        );
      })}
    </Row>
  );
}

export default function SettingsScreen() {
  const c = useColors();
  const s = useSettings();
  const { profile, goals, units, notify } = s;
  const [newRem, setNewRem] = useState({ label: '', time: '08:00' });
  const setGoal = (k: keyof Settings['goals']) => (n: number | null) => n != null && n >= 0 && s.update({ goals: { ...goals, [k]: n } });
  const setNotify = async (p: Partial<Settings['notify']>) => { await s.update({ notify: { ...notify, ...p } }); rescheduleNotifications(); };
  const confirm = (title: string, msg: string, run: () => Promise<unknown>) => Alert.alert(title, msg, [
    { text: 'Cancel' }, { text: 'Continue', style: 'destructive', onPress: () => run().catch((e) => Alert.alert('Failed', String(e))) },
  ]);

  return (
    <Screen>
      <Item icon="calculator-outline" title="Recalculate my targets" sub="Goal, body, activity → calories, macros, water, BMI" onPress={() => router.push('/onboarding')} />
      <Section title="Profile">
        <Row>
          <NumField label={`Height (${units.length})`} value={profile.heightCm ? round(lengthOut(profile.heightCm, units), 1) : null}
            onCommit={(n) => s.update({ profile: { ...profile, heightCm: n ? lengthIn(n, units) : null } })} />
          <NumField label="Birth year" value={profile.birthYear} onCommit={(n) => s.update({ profile: { ...profile, birthYear: n ? Math.round(n) : null } })} />
        </Row>
        <Segmented value={profile.sex ?? 'unset'} onChange={(v) => s.update({ profile: { ...profile, sex: v === 'unset' ? null : v } })}
          options={[{ key: 'unset', label: 'Prefer not to say' }, { key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }]} />
      </Section>

      <Section title="Daily goals">
        <Row><NumField label="Calories" value={goals.kcal} onCommit={setGoal('kcal')} /><NumField label="Protein g" value={goals.protein} onCommit={setGoal('protein')} /></Row>
        <Row><NumField label="Carbs g" value={goals.carbs} onCommit={setGoal('carbs')} /><NumField label="Fat g" value={goals.fat} onCommit={setGoal('fat')} /><NumField label="Fibre g" value={goals.fibre} onCommit={setGoal('fibre')} /></Row>
        <Row><NumField label="Water ml" value={goals.waterMl} onCommit={setGoal('waterMl')} /><NumField label="Steps" value={goals.steps} onCommit={setGoal('steps')} /></Row>
        <Row><NumField label="Weekly run km" value={goals.weeklyRunKm} onCommit={setGoal('weeklyRunKm')} /><NumField label="Gym sessions/wk" value={goals.weeklyGym} onCommit={setGoal('weeklyGym')} /></Row>
        <T v="small">Exercise calories are shown separately and never added back to your food budget.</T>
      </Section>

      <Section title="Units">
        <Segmented value={units.weight} onChange={(weight) => s.update({ units: { ...units, weight } })} options={[{ key: 'kg', label: 'kg' }, { key: 'lb', label: 'lb' }]} />
        <Segmented value={units.distance} onChange={(distance) => s.update({ units: { ...units, distance } })} options={[{ key: 'km', label: 'km' }, { key: 'mi', label: 'miles' }]} />
        <Segmented value={units.length} onChange={(length) => s.update({ units: { ...units, length } })} options={[{ key: 'cm', label: 'cm' }, { key: 'in', label: 'inches' }]} />
      </Section>

      <Section title="Appearance">
        <Segmented value={s.theme} onChange={(theme) => s.update({ theme })} options={[{ key: 'dark', label: 'Dark' }, { key: 'light', label: 'Light' }, { key: 'system', label: 'System' }]} />
      </Section>

      <Section title="Steps (Health Connect / Apple Health)">
        <Item icon="footsteps-outline" title={s.healthEnabled ? 'Connected' : 'Connect'} sub="Reads daily step count only. Nothing is written or uploaded."
          right={<Switch value={s.healthEnabled} onValueChange={async (on) => {
            if (!on) return s.update({ healthEnabled: false });
            const r = await connectHealth();
            if (!r.ok) return Alert.alert('Could not connect', r.reason);
            await s.update({ healthEnabled: true });
            await syncSteps(30);
          }} />} />
      </Section>

      <Section title="Notifications & reminders">
        <Item icon="notifications-outline" title="Enable notifications" sub="Local only. Scheduled on this phone."
          right={<Switch value={notify.enabled} onValueChange={async (on) => {
            if (on && !(await requestNotificationPermission())) return Alert.alert('Permission denied', 'Enable notifications for FitOS in system settings.');
            setNotify({ enabled: on });
          }} />} />
        {notify.enabled && (<>
          <T v="small">COACH TONE</T>
          <Segmented value={notify.tone} onChange={(tone) => setNotify({ tone })} options={[{ key: 'hard', label: 'Hard (tough love)' }, { key: 'gentle', label: 'Gentle' }]} />

          <Item icon="scale-outline" title="Morning weigh-in" right={<Switch value={!!notify.weighIn} onValueChange={(on) => setNotify({ weighIn: on ? '07:30' : null })} />} />
          {notify.weighIn && <TimeField label="Weigh-in time" value={notify.weighIn} onCommit={(t) => setNotify({ weighIn: t })} />}

          <Item icon="water-outline" title="Water reminders" sub="Skipped once today's water goal is reached"
            right={<Switch value={notify.waterEveryH > 0} onValueChange={(on) => setNotify({ waterEveryH: on ? 2 : 0 })} />} />
          {notify.waterEveryH > 0 && (<>
            <Segmented value={`${notify.waterEveryH}`} onChange={(v) => setNotify({ waterEveryH: Number(v) })}
              options={['1', '1.5', '2', '3'].map((h) => ({ key: h, label: `Every ${h} h` }))} />
            <Row>
              <TimeField label="From" value={notify.waterFrom} onCommit={(t) => setNotify({ waterFrom: t })} />
              <TimeField label="Until" value={notify.waterTo} onCommit={(t) => setNotify({ waterTo: t })} />
            </Row>
          </>)}

          <Item icon="restaurant-outline" title="Meal-logging nudge (14:00)" right={<Switch value={notify.meals} onValueChange={(meals) => setNotify({ meals })} />} />

          <T v="small">TRAINING DAYS</T>
          <DayPicker value={notify.workoutDays} onChange={(workoutDays) => setNotify({ workoutDays })} />
          <TimeField label="Training reminder time" value={notify.workoutTime} onCommit={(t) => setNotify({ workoutTime: t })} />

          <Item icon="moon-outline" title="Evening check (protein / calories left)" right={<Switch value={!!notify.eveningCheck} onValueChange={(on) => setNotify({ eveningCheck: on ? '20:30' : null })} />} />
          {notify.eveningCheck && <TimeField label="Evening check time" value={notify.eveningCheck} onCommit={(t) => setNotify({ eveningCheck: t })} />}

          <T v="small">CUSTOM REMINDERS</T>
          {notify.custom.map((r) => (
            <Item key={r.id} icon="alarm-outline" title={r.label} sub={`${r.time} · ${r.days.map((d) => DAYS[d]).join(' ')}`}
              onLongPress={() => setNotify({ custom: notify.custom.filter((x) => x.id !== r.id) })} />
          ))}
          <Row>
            <Input placeholder="e.g. Take creatine" value={newRem.label} onChangeText={(label) => setNewRem({ ...newRem, label })} />
            <Input placeholder="HH:MM" value={newRem.time} onChangeText={(time) => setNewRem({ ...newRem, time })} style={{ maxWidth: 80 }} />
          </Row>
          <Btn small kind="secondary" icon="add" title="Add daily reminder" disabled={!newRem.label.trim() || !validTime(newRem.time)}
            onPress={() => { setNotify({ custom: [...notify.custom, { id: uuid(), label: newRem.label.trim(), time: newRem.time.padStart(5, '0'), days: [0, 1, 2, 3, 4, 5, 6] }] }); setNewRem({ label: '', time: '08:00' }); }} />
          <T v="small">Hold a custom reminder to delete it.</T>
        </>)}
      </Section>

      <Section title="Your data">
        <Item icon="cloud-download-outline" title="Back up everything" sub="One .db file incl. progress photos. Save it to Drive, Files, etc." onPress={() => createBackup().catch((e) => Alert.alert('Backup failed', String(e)))} />
        <Item icon="refresh-outline" title="Restore from backup" sub="Replaces all current data"
          onPress={() => confirm('Restore backup?', 'All current data will be replaced by the backup.', async () => {
            const r = await restoreBackup();
            if (r === 'restored') { await s.load(); Alert.alert('Restored', 'Your data has been restored.'); }
          })} />
        {(['workouts', 'nutrition', 'body', 'runs'] as const).map((k) => (
          <Item key={k} icon="document-text-outline" title={`Export ${k} (CSV)`} onPress={() => exportCsv(k).catch((e) => Alert.alert('Export failed', String(e)))} />
        ))}
        <Item icon="trash-outline" iconColor={c.danger} title="Delete all data" sub="Runs, workouts, food logs, body data, photos"
          onPress={() => confirm('Delete ALL data?', 'This permanently erases everything on this device. Make a backup first.', async () => {
            await deleteAllData(); await s.load(); Alert.alert('Done', 'All data deleted.');
          })} />
      </Section>
      <SyncSection />
      <T v="small">FitOS has no account, no ads and no analytics. Everything stays on this device unless you export it or turn on sync to your own Supabase.</T>
    </Screen>
  );
}
