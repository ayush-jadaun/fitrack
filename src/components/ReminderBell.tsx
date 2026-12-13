import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getSettings, useSettings, type Settings } from '@/hooks/useSettings';
import { requestNotificationPermission, rescheduleNotifications } from '@/services/notifications';
import { Alert } from './Dialog';
import { Sheet } from './nm/sheet';
import { Switch } from './nm/switch';
import { DayPicker, TimePill } from './fields';
import { useColors } from './theme';
import { haptic } from './motion';
import { Row, Segmented, T } from './ui';

type Notify = Settings['notify'];
export type ReminderKind = 'water' | 'weighIn' | 'lunch' | 'eveningCheck' | 'workout';

/**
 * The one write path for reminder settings (Settings → Notifications and every ReminderBell):
 * patch, save, rebuild the schedule. `turningOn` also switches notifications on, asking permission once;
 * returns false when permission is refused.
 */
export async function updateNotify(patch: Partial<Notify>, turningOn = false) {
  if (turningOn && !getSettings().notify.enabled) {
    if (!(await requestNotificationPermission())) {
      haptic.error();
      Alert.alert('Notifications are off', 'Allow notifications for Kaizen in system settings.');
      return false;
    }
    patch = { ...patch, enabled: true };
  }
  await getSettings().update({ notify: { ...getSettings().notify, ...patch } });
  await rescheduleNotifications();
  return true;
}

/** Per reminder: label, whether it's on, and the patch that turns it on/off (pre-filled with sensible defaults). */
export const REMINDERS: Record<ReminderKind, { title: string; on: (n: Notify) => boolean; set: (n: Notify, on: boolean) => Partial<Notify>; summary: (n: Notify) => string }> = {
  water: {
    title: 'Water', on: (n) => n.waterEveryH > 0, set: (_, on) => ({ waterEveryH: on ? 2 : 0 }),
    summary: (n) => `Every ${n.waterEveryH} h · ${n.waterFrom}–${n.waterTo}`,
  },
  weighIn: {
    title: 'Weigh-in', on: (n) => !!n.weighIn, set: (_, on) => ({ weighIn: on ? '07:30' : null }),
    summary: (n) => `Every morning at ${n.weighIn}`,
  },
  lunch: {
    title: 'Log your lunch', on: (n) => n.meals, set: (_, on) => ({ meals: on }),
    summary: () => '14:00, only if nothing is logged',
  },
  eveningCheck: {
    title: 'Evening check', on: (n) => !!n.eveningCheck, set: (_, on) => ({ eveningCheck: on ? '20:30' : null }),
    summary: (n) => `Protein & calories left · ${n.eveningCheck}`,
  },
  // ponytail: "off" = no days; when a weekly plan exists the plan still picks training days (needs a notify flag to fully mute)
  workout: {
    title: 'Training', on: (n) => n.workoutDays.length > 0, set: (_, on) => ({ workoutDays: on ? [1, 3, 5] : [] }),
    summary: (n) => `${n.workoutTime} on training days`,
  },
};

/** Time pill(s) and extra controls for one reminder. Shared by the bell's sheet and the Settings overview. */
export function ReminderControls({ kind }: { kind: ReminderKind }) {
  const n = useSettings((s) => s.notify);
  if (!REMINDERS[kind].on(n)) return null;
  switch (kind) {
    case 'water':
      return (
        <View style={{ gap: 10 }}>
          <Segmented value={`${n.waterEveryH}`} onChange={(v) => updateNotify({ waterEveryH: Number(v) })}
            options={['1', '1.5', '2', '3'].map((h) => ({ key: h, label: `${h} h` }))} />
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="muted">From</T><TimePill value={n.waterFrom} onCommit={(t) => updateNotify({ waterFrom: t })} />
            <T v="muted">until</T><TimePill value={n.waterTo} onCommit={(t) => updateNotify({ waterTo: t })} />
          </Row>
        </View>
      );
    case 'weighIn':
      return <Row style={{ justifyContent: 'space-between' }}><T v="muted">Every morning at</T><TimePill value={n.weighIn!} onCommit={(t) => updateNotify({ weighIn: t })} /></Row>;
    case 'eveningCheck':
      return <Row style={{ justifyContent: 'space-between' }}><T v="muted">Every evening at</T><TimePill value={n.eveningCheck!} onCommit={(t) => updateNotify({ eveningCheck: t })} /></Row>;
    case 'workout':
      return (
        <View style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}><T v="muted">Remind me at</T><TimePill value={n.workoutTime} onCommit={(t) => updateNotify({ workoutTime: t })} /></Row>
          <DayPicker value={n.workoutDays} onChange={(workoutDays) => { haptic.select(); updateNotify({ workoutDays }); }} />
          <T v="small">Your weekly plan picks the days when one is set.</T>
        </View>
      );
    case 'lunch':
      return <T v="small">At 14:00, only if nothing is logged for lunch yet.</T>;
  }
}

/** On/off switch for one reminder (turning on also enables notifications). */
export function ReminderSwitch({ kind }: { kind: ReminderKind }) {
  const n = useSettings((s) => s.notify);
  const r = REMINDERS[kind];
  return <Switch value={n.enabled && r.on(n)} onValueChange={(on) => { haptic.select(); updateNotify(r.set(n, on), on); }} />;
}

/**
 * Bell next to the thing it reminds you about (water card, weigh-in, workout, meals).
 * Filled accent when the reminder is on; tap for a small sheet with the switch and time.
 */
export function ReminderBell({ kind, size = 20 }: { kind: ReminderKind; size?: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const n = useSettings((s) => s.notify);
  const [open, setOpen] = useState(false);
  const ref = useRef<ComponentRef<typeof Pressable>>(null);
  const r = REMINDERS[kind];
  const on = n.enabled && r.on(n);
  return (
    <>
      <Pressable ref={ref} onPress={() => { haptic.tap(); setOpen(true); }} hitSlop={12} accessibilityRole="button"
        accessibilityLabel={`${r.title} reminder, ${on ? 'on' : 'off'}`}
        style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={on ? 'notifications' : 'notifications-outline'} size={size} color={on ? c.accent : c.muted} />
      </Pressable>
      <Sheet visible={open} onClose={() => { setOpen(false); haptic.success(); }} title={`${r.title} reminder`}
        height={Math.round(height * 0.4)} bottomInset={insets.bottom} returnFocusRef={ref}>
        <View style={{ gap: 14 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T>{on ? 'On' : 'Off'}</T>
              {on ? <T v="small">{r.summary(n)}</T> : null}
            </View>
            <ReminderSwitch kind={kind} />
          </Row>
          {n.enabled ? <ReminderControls kind={kind} /> : null}
        </View>
      </Sheet>
    </>
  );
}
