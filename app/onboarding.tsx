import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { addMeasurement, latestValue } from '@/database/repositories/body';
import { ACTIVITY, GOALS, RUN_GOALS, bmiCategory, computeTargets, type Activity, type Goal, type RunGoal } from '@/features/profile/targets';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Icon, Input, Row, Screen, Segmented, Stat, T } from '@/components/ui';
import { lengthIn, lengthOut, num, round, weightIn, weightOut } from '@/utils/units';

function Choice({ title, sub, on, onPress }: { title: string; sub: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={{
      padding: 14, borderRadius: 12, borderWidth: 2, gap: 2,
      borderColor: on ? c.accent : c.border, backgroundColor: on ? c.surface2 : c.surface,
    }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">{title}</T>
        {on && <Icon name="checkmark-circle" color={c.accent} />}
      </Row>
      <T v="muted">{sub}</T>
    </Pressable>
  );
}

const STEPS = ['Goal', 'Body', 'Activity', 'Running', 'Targets'];

export default function Onboarding() {
  const c = useColors();
  const s = useSettings();
  const { units, profile } = s;
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal>(profile.goal);
  const [activity, setActivity] = useState<Activity>(profile.activity);
  const [runGoal, setRunGoal] = useState<RunGoal>(profile.runGoal);
  const [sex, setSex] = useState(profile.sex);
  const [age, setAge] = useState(profile.birthYear ? `${new Date().getFullYear() - profile.birthYear}` : '');
  const [height, setHeight] = useState(profile.heightCm ? `${round(lengthOut(profile.heightCm, units), 1)}` : '');
  const [weight, setWeight] = useState('');
  const [gym, setGym] = useState(`${s.goals.weeklyGym}`);
  const [runKm, setRunKm] = useState(`${s.goals.weeklyRunKm}`);
  const [edit, setEdit] = useState<Record<string, string>>({});

  useEffect(() => { latestValue('weight').then((w) => w && setWeight(`${round(weightOut(w, units), 1)}`)); }, [units]);

  const ageN = num(age), hCm = num(height) != null ? lengthIn(num(height)!, units) : null, wKg = num(weight) != null ? weightIn(num(weight)!, units) : null;
  const bodyOk = ageN != null && ageN >= 13 && ageN <= 100 && hCm != null && hCm > 100 && hCm < 250 && wKg != null && wKg > 25 && wKg < 350;
  const t = bodyOk ? computeTargets({
    sex, age: ageN!, heightCm: hCm!, weightKg: wKg!, activity, goal,
    gymPerWeek: Math.max(0, Math.min(14, Math.round(num(gym) ?? 0))), runKmPerWeek: Math.max(0, num(runKm) ?? 0),
  }) : null;

  // final values: user's manual edits override the recommendation
  const FIELDS = t ? ([
    ['kcal', 'Calories', 'kcal', t.kcal],
    ['protein', 'Protein', 'g', t.protein],
    ['carbs', 'Carbs', 'g', t.carbs],
    ['fat', 'Fat', 'g', t.fat],
    ['fibre', 'Fibre', 'g', t.fibre],
    ['waterMl', 'Water', 'ml', t.waterMl],
    ['steps', 'Steps', '/day', t.steps],
    ['weeklyGym', 'Gym sessions', '/week', t.weeklyGym],
    ['weeklyRunKm', 'Running', 'km/week', t.weeklyRunKm],
  ] as const) : [];
  const finalVal = (k: string, rec: number) => (edit[k] != null && num(edit[k]) != null ? num(edit[k])! : rec);

  async function save() {
    if (!t) return;
    const goals = { ...s.goals };
    for (const [k, , , rec] of FIELDS) (goals as Record<string, number>)[k] = finalVal(k, rec);
    await s.update({
      profile: { ...profile, sex, goal, activity, runGoal, heightCm: hCm, birthYear: new Date().getFullYear() - ageN! },
      goals, onboarded: true,
    });
    const last = await latestValue('weight');
    if (last == null || Math.abs(last - wKg!) > 0.05) await addMeasurement('weight', wKg!);
    router.replace('/');
  }

  const next = () => {
    if (step === 1 && !bodyOk) return Alert.alert('Check your details', 'Enter a valid age, height and weight.');
    setStep(step + 1);
  };

  return (
    <Screen>
      <Row gap={6}>
        {STEPS.map((x, i) => <View key={x} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? c.accent : c.surface2 }} />)}
      </Row>
      <T v="small">STEP {step + 1} OF {STEPS.length} · {STEPS[step].toUpperCase()}</T>

      {step === 0 && (<>
        <T v="h1">What's your body goal?</T>
        <T v="muted">This sets your calories and protein. You can change it anytime.</T>
        <Row gap={8} style={{ backgroundColor: c.surface, padding: 10, borderRadius: 10 }}>
          <Icon name="walk-outline" color={c.accent} />
          <T v="muted" style={{ flex: 1 }}>Also running? You'll add a running goal in step 4. It combines with any of these.</T>
        </Row>
        {GOALS.map((g) => <Choice key={g.key} title={g.label} sub={g.sub} on={goal === g.key} onPress={() => setGoal(g.key)} />)}
      </>)}

      {step === 1 && (<>
        <T v="h1">About you</T>
        <T v="small">SEX (FOR BMR FORMULA)</T>
        <Segmented value={sex ?? 'unset'} onChange={(v) => setSex(v === 'unset' ? null : v)}
          options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }, { key: 'unset', label: 'Skip' }]} />
        <Input label="Age" keyboardType="number-pad" value={age} onChangeText={setAge} placeholder="25" />
        <Row>
          <Input label={`Height (${units.length})`} keyboardType="decimal-pad" value={height} onChangeText={setHeight} placeholder={units.length === 'cm' ? '175' : '69'} />
          <Input label={`Weight (${units.weight})`} keyboardType="decimal-pad" value={weight} onChangeText={setWeight} placeholder={units.weight === 'kg' ? '70' : '155'} />
        </Row>
        <Segmented value={units.length} onChange={(length) => { s.update({ units: { ...units, length } }); setHeight(''); }} options={[{ key: 'cm', label: 'cm' }, { key: 'in', label: 'inches' }]} />
        <Segmented value={units.weight} onChange={(w) => { s.update({ units: { ...units, weight: w } }); setWeight(''); }} options={[{ key: 'kg', label: 'kg' }, { key: 'lb', label: 'lb' }]} />
        {t && <T v="muted">BMI {t.bmi.toFixed(1)} · {bmiCategory(t.bmi)} (WHO) · {bmiCategory(t.bmi, true)} by Asian cut-offs</T>}
      </>)}

      {step === 2 && (<>
        <T v="h1">Your day outside workouts</T>
        <T v="muted">Workouts are counted separately below, so pick based on your job and daily walking.</T>
        {ACTIVITY.map((a) => <Choice key={a.key} title={a.label} sub={a.sub} on={activity === a.key} onPress={() => setActivity(a.key)} />)}
        <T v="small">GYM SESSIONS YOU CAN DO PER WEEK</T>
        <Row gap={6}>
          {['0', '1', '2', '3', '4', '5', '6', '7'].map((n) => (
            <Btn key={n} small title={n} kind={gym === n ? 'primary' : 'secondary'} onPress={() => setGym(n)} style={{ flex: 1, paddingHorizontal: 0 }} />
          ))}
        </Row>
      </>)}

      {step === 3 && (<>
        <T v="h1">Running goal</T>
        <T v="muted">Sets weekly distance and makes sure you eat enough carbs to fuel it.</T>
        {RUN_GOALS.map((g) => <Choice key={g.key} title={g.label} sub={g.sub} on={runGoal === g.key} onPress={() => { setRunGoal(g.key); setRunKm(`${g.km}`); }} />)}
        <Input label="Planned running per week (km)" keyboardType="decimal-pad" value={runKm} onChangeText={setRunKm} placeholder="0" />
      </>)}

      {step === 4 && t && (<>
        <T v="h1">Your targets</T>
        <T v="h3" color={c.accent}>{GOALS.find((g) => g.key === goal)!.label}{runGoal !== 'none' ? ` · ${RUN_GOALS.find((g) => g.key === runGoal)!.label}` : ''}</T>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="BMI" value={t.bmi.toFixed(1)} sub={bmiCategory(t.bmi)} />
          <Stat label="BMR" value={`${Math.round(t.bmr)}`} sub="kcal at rest" />
          <Stat label="Daily burn" value={`${Math.round(t.tdee)}`} sub="TDEE kcal" />
        </Row>
        <T v="small">Daily burn = BMR × daily life + {Math.round(t.exerciseKcal)} kcal/day average from {t.weeklyGym} gym sessions and {t.weeklyRunKm} km running per week.</T>
        {t.carbNote && <T v="small" color={c.carbs}>{t.carbNote}</T>}
        <T v="muted">
          {GOALS.find((g) => g.key === goal)!.label}: {t.kcal > t.tdee + 50 ? `+${Math.round(t.kcal - t.tdee)} kcal surplus` : t.kcal < t.tdee - 50 ? `${Math.round(t.kcal - t.tdee)} kcal deficit` : 'eat at maintenance'}.
          {' '}Protein {t.proteinPerKg} g/kg{t.refKg < (wKg ?? 0) - 1 ? ` of a ${Math.round(t.refKg)} kg reference weight` : ''}, fat ≥25% of calories, carbs fill the rest, fibre 14 g per 1000 kcal, water ~35 ml/kg + training.
        </T>
        <T v="small">RECOMMENDED: TAP ANY NUMBER TO SET YOUR OWN</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FIELDS.map(([k, label, unit, rec]) => (
            <View key={k} style={{ width: '31%' }}>
              <Input label={`${label} ${unit}`} keyboardType="decimal-pad" value={edit[k] ?? `${rec}`} onChangeText={(v) => setEdit({ ...edit, [k]: v })}
                style={edit[k] != null && num(edit[k]) !== rec ? { borderWidth: 1, borderColor: c.warn } : undefined} />
            </View>
          ))}
        </View>
        {Object.keys(edit).length > 0 && <Btn small kind="ghost" icon="refresh" title="Reset to recommended" onPress={() => setEdit({})} />}
        <T v="small">Estimates from standard formulas (Mifflin-St Jeor, ISSN protein guidance). Not medical advice. Adjust after 2-3 weeks based on your weight trend.</T>
      </>)}

      <Row>
        {step > 0 && <Btn title="Back" kind="secondary" icon="chevron-back" onPress={() => setStep(step - 1)} style={{ flex: 1 }} />}
        {step < STEPS.length - 1 ? <Btn title="Next" icon="chevron-forward" onPress={next} style={{ flex: 2 }} />
          : <Btn title="Save targets" icon="checkmark" onPress={save} style={{ flex: 2 }} />}
      </Row>
      {!s.onboarded && step === 0 && (
        <Btn small kind="ghost" title="Skip for now (use defaults)" onPress={async () => { await s.update({ onboarded: true }); router.replace('/'); }} />
      )}
    </Screen>
  );
}
