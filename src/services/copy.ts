// Notification copy: quirky title + body pairs (Zomato/Blinkit style). {var} placeholders get real numbers.
// Each schedule picks one at random, and the scheduler rebuilds often, so the same reminder rarely repeats.
type Pair = [title: string, body: string];
export type Tone = 'hard' | 'gentle';

const C = {
  weigh: {
    hard: [
      ['⚖️ The scale misses you', 'Not emotionally. It just needs your number. Step on.'],
      ['⚖️ Moment of truth', 'Pee, step on, log. Before chai, before excuses.'],
      ['📉 Numbers don’t lie', 'You might. The scale won’t. 10-second weigh-in.'],
      ['⚖️ Data > drama', 'One weigh-in keeps the trend honest. Go.'],
    ],
    gentle: [
      ['⚖️ Morning check-in', 'Quick weigh-in? Takes 10 seconds.'],
      ['☀️ Good morning!', 'Hop on the scale so your trend stays accurate.'],
    ],
  },
  water: {
    hard: [
      ['💧 Paani peelo', '{have} of {goal} ml. Your kidneys have filed a complaint.'],
      ['🫗 Hydration police', '{have}/{goal} ml. Sip happens. Make it happen.'],
      ['💧 Bottle → mouth', 'Dry muscles don’t grow. {left} ml to go.'],
      ['🌵 You, right now', 'Basically a cactus. {left} ml left today.'],
    ],
    gentle: [
      ['💧 Water break', '{have}/{goal} ml so far. Grab a glass?'],
      ['🫗 Sip sip', 'A glass now keeps the afternoon slump away.'],
    ],
  },
  meal: {
    hard: [
      ['🍛 Lunch happened. Diary doesn’t know.', 'Untracked calories still count. Log it.'],
      ['📝 Khaana khaaya? Log kiya?', 'If it’s not logged, you’re guessing.'],
      ['🍱 Plot twist', 'Your food log is empty. Your stomach isn’t.'],
    ],
    gentle: [
      ['🍛 Lunch o’clock', 'Log your lunch while you still remember it.'],
      ['🥗 Quick one', 'Add today’s lunch. 20 seconds, promise.'],
    ],
  },
  workout: {
    hard: [
      ['🏋️ {session} is calling', 'Nobody is coming to lift for you. Go.'],
      ['💪 Gym > scroll', 'Phone down, {session} up. You planned this.'],
      ['🔥 It’s {session} o’clock', 'The weights are ready. Are you?'],
      ['🏋️ Reminder from future you', 'Do {session} today. Future you says thanks.'],
    ],
    gentle: [
      ['🏋️ {session} today', 'Even a short session counts. You’ve got this.'],
      ['💪 Training day', '{session} is on the plan. Ready when you are.'],
    ],
  },
  lapsed: {
    hard: [
      ['🛋️ {n} days off', 'That’s not rest anymore, that’s a sofa subscription.'],
      ['👀 Gym asked about you', "It's been {n} days. Show up today, even for 20 min."],
      ['📉 {n} days, no lifts', 'Muscles have a short memory. Remind them.'],
    ],
    gentle: [
      ['🌱 Ease back in', "It's been {n} days. A light session today would feel great."],
      ['👋 Miss the gym?', '{n} days since your last workout. Small steps.'],
    ],
  },
  evening: {
    hard: [
      ['🌙 Day’s closing', 'Log everything. No hiding snacks.'],
      ['🧾 End-of-day audit', 'Did you earn it? Log it and find out.'],
    ],
    gentle: [
      ['🌙 Wind-down', 'Anything left to log from today?'],
      ['✨ Wrap up', 'Quick look at today before bed?'],
    ],
  },
  protein: {
    hard: [
      ['🥚 {p} g protein short', 'Paneer, eggs, whey. Pick one and fix it before bed.'],
      ['🍗 Protein debt: {p} g', 'Muscles don’t accept IOUs.'],
    ],
    gentle: [
      ['🥚 Almost there', 'You’re {p} g away from your protein goal.'],
      ['🥛 Protein check', '{p} g to go. A shake would do it.'],
    ],
  },
  over: {
    hard: [
      ['🍕 {k} kcal over', 'It happened. Own it, log it, reset tomorrow.'],
      ['📈 Slightly extra today', '{k} kcal over target. One day doesn’t ruin a trend.'],
    ],
    gentle: [
      ['🍕 A bit over today', '{k} kcal above target. No stress, reset tomorrow.'],
    ],
  },
} satisfies Record<string, Record<Tone, Pair[]>>;

// Module copy (one voice for everyone)
const M = {
  habit: [
    ['✅ {name} o’clock', 'Tick it off. Tiny wins compound.'],
    ['⏰ {name}', 'You said you would. Now’s the time.'],
    ['✨ {name}, anyone?', 'Takes less time than reading this.'],
  ],
  habitStreak: [
    ['🔥 {streak}-day {name} streak', 'Don’t let it go cold today.'],
    ['🔥 {name}: day {next} loading…', 'Keep the {streak}-day streak alive.'],
  ],
  habitCount: [
    ['🎯 {name}', 'Goal today: {target}. Chalo, start.'],
  ],
  habitQuit: [
    ['🛡️ {streak} clean days', '{name}: still winning. Keep it that way.'],
    ['💪 Day {next} without {name}', 'Craving? It passes in 10 minutes. You don’t.'],
  ],
  streakNudge: [
    ['🚨 {streak}-day {name} streak at risk', '3 hours left to save it.{more}'],
    ['🔥 Don’t break the chain', '{name} streak is {streak} days. 3 hours left.{more}'],
  ],
  task: [
    ['📌 {title}', '{when}Tick it off and feel smug.'],
    ['⏰ Psst… {title}', '{when}Future you will thank you.'],
  ],
  taskUrgent: [
    ['🚨 P{p}: {title}', '{when}This one matters. Do it first.'],
    ['🔴 {title}', '{when}High priority. Just start, 5 minutes.'],
  ],
  bill: [
    ['💸 {name} due {due}', '{amount}. Pay it before late fees eat your chai budget.'],
    ['🧾 Bill alert: {name}', '{amount} due {due}. Tap to mark it paid.'],
  ],
  attendance: [
    ['🎒 Roll call!', 'Mark today’s classes. One tap each.'],
    ['📚 Present, sir!', 'Log today’s attendance before you forget.'],
  ],
  attendanceRisk: [
    ['⚠️ Attendance danger zone', 'Below minimum: {risk}. Mark today’s classes.'],
    ['🚨 Shortage alert', '{risk}. Every class counts now. Mark today’s.'],
  ],
} satisfies Record<string, Pair[]>;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

export function say(k: keyof typeof C, tone: Tone, v: Record<string, string | number> = {}) {
  const [title, body] = pick(C[k][tone] as Pair[]);
  return { title: fill(title, v), body: fill(body, v) };
}
export function line(k: keyof typeof M, v: Record<string, string | number> = {}) {
  const [title, body] = pick(M[k] as Pair[]);
  return { title: fill(title, v), body: fill(body, v) };
}
