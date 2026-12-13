import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { requireOptionalNativeModule } from 'expo';
import { DAY_MS, db, dayKey, now, startOfDay } from '@/database/db';
import { dayLogs, sumMacros, waterTotal } from '@/database/repositories/nutrition';
import { getSettings } from '@/hooks/useSettings';
import { getPlan } from '@/database/repositories/workouts';
import { moduleRemindersFor, moduleTimedReminders } from './moduleReminders';

// All notifications are local (scheduled on-device). Nothing is sent to a server.
// Local notifications can't compute content at fire time, so we reschedule the next 7 days
// on app start and every time the app goes to background (3 days ahead: iOS caps pending
// notifications at 64); today's messages use today's real numbers.

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export type Tone = 'hard' | 'gentle';
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

const COPY = {
  weigh: {
    hard: ['Step on the scale. Data beats feelings.', "Weigh in. You can't manage what you refuse to measure.", 'Scale. Now. Before coffee, before excuses.'],
    gentle: ['Morning! Time for a quick weigh-in.', 'A quick weigh-in keeps your trend accurate.'],
  },
  water: {
    hard: ['Drink water. Your performance is leaking.', "Dehydrated muscles don't grow. Drink.", 'Bottle. Mouth. Now.'],
    gentle: ['Hydration check: grab some water.', 'Time for a glass of water.'],
  },
  meal: {
    hard: ["Log your lunch. Untracked calories still count.", "If you didn't log it, you're guessing. Log it.", 'Your diary is empty. Discipline is not.'],
    gentle: ["Don't forget to log lunch.", 'Quick reminder to log your meal.'],
  },
  workout: {
    hard: ["Training day. Nobody is coming to do it for you.", 'The weights are waiting. Your excuses are not welcome.', 'Show up. Lift. Leave stronger. Go.', "You planned this session. Don't betray yourself."],
    gentle: ["It's a training day. You've got this!", 'Workout time. Every session counts.'],
  },
  lapsed: {
    hard: ['{n} days without training. Comfort is the enemy.', "{n} days off. That's not rest, that's drift. Get back in.", '{n} days. Your future self is disappointed. Fix it today.'],
    gentle: ["It's been {n} days. A short session today would feel great.", 'Missing the gym? {n} days since your last workout.'],
  },
  evening: {
    hard: ['Close the day. Log everything, no hiding.', "Day's ending. Did you earn it? Log it and find out."],
    gentle: ['Wrap up your day: log any remaining meals.', 'Evening check-in: anything left to log?'],
  },
};
const say = (k: keyof typeof COPY, tone: Tone, vars: Record<string, string | number> = {}) =>
  pick(COPY[k][tone]).replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? ''));

// Custom sounds (assets/sounds, synthesised by scripts/make-sounds.mjs, bundled via the expo-notifications plugin).
export type Sound = 'rin' | 'kane' | 'koto' | 'chime' | 'taiko' | 'coin' | 'drop';
const SOUND_NAMES: Record<Sound, string> = {
  rin: 'Habits & evening (temple bowl)', kane: 'Attendance (bell)', koto: 'Meals (koto)', chime: 'Tasks & reminders (chimes)',
  taiko: 'Workouts (taiko)', coin: 'Money & bills (coin)', drop: 'Water (drop)',
};
// Android ties sound to a channel, so there is one channel per sound.
// A channel's sound can never change once created, so builds without the sound files (the old FitOS dev client,
// which also lacks expo-application) must not create kz-* channels; they use 'coach' with the default sound.
let customSounds = Platform.OS !== 'android' ||
  (requireOptionalNativeModule<{ applicationId?: string }>('ExpoApplication')?.applicationId ?? 'dev.fitos.app') !== 'dev.fitos.app';
async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('coach', { name: 'Coach & reminders', importance: Notifications.AndroidImportance.DEFAULT });
  if (!customSounds) return;
  for (const [s, name] of Object.entries(SOUND_NAMES)) {
    await Notifications.setNotificationChannelAsync(`kz-${s}`, { name, importance: Notifications.AndroidImportance.DEFAULT, sound: `${s}.wav` });
  }
}

export async function requestNotificationPermission() {
  await ensureChannels().catch(() => {});
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

const at = (dayStart: number, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(dayStart);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
};

async function schedule(when: number, title: string, body: string, sound: Sound = 'chime', url = '/') {
  if (when <= now() + 60_000) return; // past or too close
  const send = (custom: boolean) =>
    Notifications.scheduleNotificationAsync({
      content: { title, body, sound: custom ? `${sound}.wav` : 'default', data: { url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: custom ? `kz-${sound}` : 'coach' },
    });
  try {
    await send(customSounds);
  } catch (e) {
    if (!customSounds) throw e;
    customSounds = false; // sound file missing from this build
    await send(false);
  }
}

/** Cancel and rebuild the next 3 days of notifications from current data. Safe to call often. */
export async function rescheduleNotifications() {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await ensureChannels().catch(() => {});
    const { notify: n, goals } = getSettings();
    if (!n.enabled || !(await Notifications.getPermissionsAsync()).granted) return;
    const tone = n.tone;
    const today = dayKey();
    const todayStart = startOfDay();

    // today's real numbers
    const [macros, water, lastGym, gymToday, weighedToday, lunchLogged, plan] = await Promise.all([
      dayLogs(today).then((l) => sumMacros(l.map((x) => x.m))),
      waterTotal(today),
      db.getFirstAsync<{ t: number }>("SELECT MAX(start_time) AS t FROM workouts WHERE status = 'completed'"),
      db.getFirstAsync("SELECT 1 FROM workouts WHERE status = 'completed' AND start_time >= ?", todayStart),
      db.getFirstAsync("SELECT 1 FROM body_measurements WHERE type = 'weight' AND recorded_at >= ?", todayStart),
      db.getFirstAsync("SELECT 1 FROM food_logs WHERE day = ? AND meal = 'lunch'", today),
      getPlan(),
    ]);

    for (let i = 0; i < 3; i++) {
      const ds = todayStart + i * DAY_MS;
      const isToday = i === 0;
      const dow = new Date(ds).getDay();

      if (n.weighIn && !(isToday && weighedToday)) await schedule(at(ds, n.weighIn), 'Weigh-in', say('weigh', tone), 'chime', '/body');
      if (n.waterEveryH > 0 && !(isToday && water >= goals.waterMl)) {
        for (let t = at(ds, n.waterFrom); t <= at(ds, n.waterTo); t += n.waterEveryH * 3_600_000) {
          await schedule(t, 'Water', isToday ? `${say('water', tone)} (${Math.round(water)}/${goals.waterMl} ml)` : say('water', tone), 'drop', '/nutrition');
        }
      }
      for (const c of n.custom) if (c.days.includes(dow)) await schedule(at(ds, c.time), 'Reminder', c.label, 'chime');
      // Kaizen modules (habits, tasks, attendance, money): each supplies its own reminders for the day
      for (const r of await moduleRemindersFor(dayKey(ds))) await schedule(at(ds, r.time), r.title, r.body, r.sound, r.url);
      if (n.meals && !(isToday && lunchLogged)) await schedule(at(ds, '14:00'), 'Food log', say('meal', tone), 'koto', '/nutrition');
      // the weekly plan, when set, decides training days and names the session
      const planned = plan.filter((p) => p.dow === dow).map((p) => p.name);
      const trainingDay = plan.length ? planned.length > 0 : n.workoutDays.includes(dow);
      if (trainingDay && !(isToday && gymToday)) {
        await schedule(at(ds, n.workoutTime), planned.length ? `Today: ${planned.join(' + ')}` : 'Training', say('workout', tone), 'taiko', '/workout');
      }

      if (n.eveningCheck) {
        let body = say('evening', tone);
        if (isToday) {
          const pLeft = Math.round(goals.protein - macros.protein);
          const kLeft = Math.round(goals.kcal - macros.kcal);
          if (pLeft > 10) body = tone === 'hard' ? `${pLeft} g protein short. Fix it before bed.` : `You're ${pLeft} g away from your protein goal.`;
          else if (kLeft < -goals.kcal * 0.1) body = tone === 'hard' ? `${-kLeft} kcal over target. Own it, tomorrow is a new log.` : `You're ${-kLeft} kcal over today. No stress, reset tomorrow.`;
        }
        await schedule(at(ds, n.eveningCheck), 'Daily check', body, 'rin');
      }
    }
    // modules that compute exact times themselves (attendance after-college reminder, bills, tasks)
    for (const r of await moduleTimedReminders(3)) await schedule(r.when, r.title, r.body, r.sound, r.url);

    // lapsed-training nudge: next morning at 9 if it has been 2+ days
    if (lastGym?.t) {
      const days = Math.floor((todayStart - startOfDay(lastGym.t)) / DAY_MS) + 1;
      if (days >= 2) await schedule(at(todayStart + DAY_MS, '09:00'), 'No training lately', say('lapsed', tone, { n: days }), 'taiko', '/workout');
    }
  } catch (e) {
    console.warn('notification schedule failed', e);
  }
}
