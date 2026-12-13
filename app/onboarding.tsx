import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMeasurement, latestValue } from '@/database/repositories/body';
import { ACTIVITY, GOALS, RUN_GOALS, bmiCategory, carbFloorPerKg, computeTargets, type Activity, type Goal, type RunGoal } from '@/features/profile/targets';
import { TRAINING_AGES, type TrainingAge } from '@/features/profile/forecast';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, Glass, Icon, Row, Segmented, T } from '@/components/ui';
import { haptic } from '@/components/motion';
import { lengthIn, lengthOut, num, round, weightIn, weightOut } from '@/utils/units';

type Step = 'goal' | 'body' | 'activity' | 'gym' | 'trainingAge' | 'runs' | 'runGoal' | 'runKm' | 'results';

function Choice({ title, sub, on, onPress }: { title: string; sub?: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Card onPress={onPress} accent={on} style={{ backgroundColor: on ? c.surface2 : c.surface }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">{title}</T>
        {on && <Icon name="checkmark-circle" color={c.accent} />}
      </Row>
      {sub ? <T v="muted">{sub}</T> : null}
    </Card>
  );
}

/** Big centered number input for one value. */
function BigNumber({ value, onChange, unit, placeholder }: { value: string; onChange: (v: string) => void; unit: string; placeholder: string }) {
  const c = useColors();
  return (
    <Row gap={10} style={{ justifyContent: 'center', paddingVertical: 24 }}>
      <TextInput value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder={placeholder} placeholderTextColor={c.border} autoFocus
        style={{ color: c.text, fontSize: 56, fontWeight: '800', minWidth: 120, textAlign: 'center', fontVariant: ['tabular-nums'] }} />
      <T v="h2" color={c.muted}>{unit}</T>
    </Row>
  );
}

/** Compact number card for the combined "About you" screen; tap the unit to switch it. */
function SmallNumber({ label, value, onChange, unit, placeholder, ok, onUnit }: {
  label: string; value: string; onChange: (v: string) => void; unit: string; placeholder: string; ok?: boolean; onUnit?: () => void;
}) {
  const c = useColors();
  return (
    <Card accent={!!value && !!ok} style={{ flex: 1, padding: 12, alignItems: 'center', gap: 2 }}>
      <T v="small">{label.toUpperCase()}</T>
      <TextInput value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder={placeholder} placeholderTextColor={c.border}
        style={{ color: c.text, fontSize: 28, fontWeight: '800', textAlign: 'center', minWidth: 60, padding: 0, fontVariant: ['tabular-nums'] }} />
      <Pressable onPress={onUnit} disabled={!onUnit} hitSlop={14} accessibilityRole={onUnit ? 'button' : undefined} accessibilityLabel={onUnit ? `Switch ${label.toLowerCase()} unit, now ${unit}` : undefined}>
        <T v="small" color={onUnit ? c.accent : c.muted}>{unit}{onUnit ? ' ⇄' : ''}</T>
      </Pressable>
    </Card>
  );
}

/** Tappable target card: shows the value, tap to type your own. */
function Target({ label, unit, rec, color, value, custom, editing, onEdit, onCommit }: {
  label: string; unit: string; rec: number; color?: string; value: number; custom: boolean; editing: boolean; onEdit: () => void; onCommit: (text: string) => void;
}) {
  const c = useColors();
  return (
    <Card onPress={onEdit} style={{ flex: 1, minWidth: 96, padding: 14, gap: 2 }}>
      <T v="small">{label.toUpperCase()}</T>
      {editing ? (
        <TextInput autoFocus keyboardType="decimal-pad" defaultValue={`${value}`} onEndEditing={(e) => onCommit(e.nativeEvent.text)}
          style={{ color: color ?? c.text, fontSize: 22, fontWeight: '800', padding: 0 }} />
      ) : <T v="h2" color={color}>{Math.round(value).toLocaleString()}<T v="small"> {unit}</T></T>}
      <T v="small" color={custom ? c.warn : c.muted}>{custom ? `yours · rec. ${rec}` : 'tap to edit'}</T>
    </Card>
  );
}

/** Step question: big title, optional one-line explanation. */
function Q({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ gap: 6, marginBottom: 8 }}>
      <T v="h1">{title}</T>
      {sub ? <T v="muted">{sub}</T> : null}
    </View>
  );
}

export default function Onboarding() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const s = useSettings();
  const { units, profile } = s;
  const [goal, setGoal] = useState<Goal>(profile.goal);
  const [sex, setSex] = useState(profile.sex);
  const [age, setAge] = useState(() => (profile.birthYear ? `${new Date().getFullYear() - profile.birthYear}` : ''));
  const [height, setHeight] = useState(profile.heightCm ? `${round(lengthOut(profile.heightCm, units), 1)}` : '');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState<Activity>(profile.activity);
  const [gym, setGym] = useState(s.goals.weeklyGym);
  const [trainingAge, setTrainingAge] = useState<TrainingAge>(profile.trainingAge);
  const [runs, setRuns] = useState(profile.runGoal !== 'none');
  const [runGoal, setRunGoal] = useState<RunGoal>(profile.runGoal === 'none' ? 'general' : profile.runGoal);
  const [runKm, setRunKm] = useState(`${s.goals.weeklyRunKm || 12}`);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [showHow, setShowHow] = useState(false);

  useEffect(() => { latestValue('weight').then((w) => w && setWeight(`${round(weightOut(w, units), 1)}`)); }, [units]);

  // the flow skips questions that don't apply
  const steps: Step[] = ['goal', 'body', 'activity', 'gym',
    ...(gym > 0 ? ['trainingAge' as const] : []), 'runs', ...(runs ? ['runGoal' as const, 'runKm' as const] : []), 'results'];
  const [i, setI] = useState(0);
  const step = steps[Math.min(i, steps.length - 1)];
  const next = () => setI((x) => Math.min(x + 1, steps.length - 1));
  const back = () => (i === 0 ? router.back() : setI(i - 1));
  const pick = (fn: () => void) => () => { fn(); setTimeout(next, 180); }; // tap a choice -> auto advance

  const ageN = num(age), hCm = num(height) != null ? lengthIn(num(height)!, units) : null, wKg = num(weight) != null ? weightIn(num(weight)!, units) : null;
  const valid: Partial<Record<Step | 'age' | 'height' | 'weight', boolean>> = {
    age: ageN != null && ageN >= 13 && ageN <= 100,
    height: hCm != null && hCm > 100 && hCm < 250,
    weight: wKg != null && wKg > 25 && wKg < 350,
    runKm: num(runKm) != null && num(runKm)! >= 0,
  };
  valid.body = !!(valid.age && valid.height && valid.weight);
  const runKmN = runs ? Math.max(0, num(runKm) ?? 0) : 0;
  const t = valid.age && valid.height && valid.weight
    ? computeTargets({ sex, age: ageN!, heightCm: hCm!, weightKg: wKg!, activity, goal, gymPerWeek: gym, runKmPerWeek: runKmN })
    : null;

  const val = (k: string, rec: number) => (edit[k] != null && num(edit[k]) != null ? num(edit[k])! : rec);
  const kcal = t ? val('kcal', t.kcal) : 0;
  const balance = t ? kcal - t.tdee : 0; // follows the user's edited calories

  // When calories are edited, fat/carbs/fibre re-derive from the new total (unless the user typed their own).
  const kcalEdited = !!t && kcal !== t.kcal;
  const protein = t ? val('protein', t.protein) : 0;
  const fatFloor = 0.6 * (wKg ?? 0);
  const r5 = (x: number) => Math.round(x / 5) * 5;
  const recFat = t ? (kcalEdited ? r5(Math.max(fatFloor, (kcal * 0.25) / 9)) : t.fat) : 0;
  const fat = val('fat', recFat);
  const recCarbs = t ? (kcalEdited ? r5(Math.max(0, (kcal - protein * 4 - fat * 9) / 4)) : t.carbs) : 0;
  const recFibre = t ? (kcalEdited ? Math.round((kcal / 1000) * 14) : t.fibre) : 0;
  const carbMin = carbFloorPerKg(runKmN) * (wKg ?? 0);
  const carbs = val('carbs', recCarbs);
  const macroKcal = protein * 4 + carbs * 4 + fat * 9;
  const minKcalForRunning = Math.ceil((protein * 4 + carbMin * 4 + fatFloor * 9) / 50) * 50;

  async function save() {
    if (!t) return;
    await s.update({
      profile: { ...profile, sex, goal, activity, trainingAge, runGoal: runs ? runGoal : 'none', heightCm: hCm, birthYear: new Date().getFullYear() - ageN! },
      goals: {
        ...s.goals, kcal, protein, carbs, fat, fibre: val('fibre', recFibre),
        waterMl: val('waterMl', t.waterMl), steps: val('steps', t.steps), weeklyGym: gym, weeklyRunKm: runKmN,
      },
      onboarded: true,
    });
    haptic.success();
    const last = await latestValue('weight');
    if (last == null || Math.abs(last - wKg!) > 0.05) await addMeasurement('weight', wKg!);
    router.replace('/');
  }

  const target = (k: string, label: string, unit: string, rec: number, color?: string) => (
    <Target label={label} unit={unit} rec={rec} color={color} value={val(k, rec)} custom={edit[k] != null && num(edit[k]) !== rec}
      editing={editing === k} onEdit={() => setEditing(k)} onCommit={(text) => { setEdit({ ...edit, [k]: text }); setEditing(null); }} />
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Row style={{ justifyContent: 'space-between', paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back"><Icon name="chevron-back" /></Pressable>
        <View style={{ flex: 1, height: 4, marginHorizontal: 16, borderRadius: 2, backgroundColor: c.surface2, overflow: 'hidden' }}>
          <View style={{ width: `${((i + 1) / steps.length) * 100}%`, height: 4, backgroundColor: c.accent }} />
        </View>
        {!s.onboarded && step !== 'results'
          ? <Pressable onPress={async () => { await s.update({ onboarded: true }); router.replace('/'); }} hitSlop={16} accessibilityRole="button" accessibilityLabel="Skip setup"><T v="small">Skip</T></Pressable>
          : <View style={{ width: 24 }} />}
      </Row>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
      <Animated.View key={step} entering={FadeInRight.duration(220)} style={{ gap: 12 }}>
        {step === 'goal' && (<>
          <Q title="What's your goal?" />
          {GOALS.map((g) => <Choice key={g.key} title={g.label} sub={g.sub} on={goal === g.key} onPress={pick(() => setGoal(g.key))} />)}
        </>)}

        {step === 'body' && (<>
          <Q title="About you" sub="For your calorie and BMI estimates." />
          <Segmented value={sex ?? 'unset'} onChange={(v) => setSex(v === 'unset' ? null : v)}
            options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }, { key: 'unset', label: 'Rather not say' }]} />
          <Row style={{ alignItems: 'stretch' }}>
            <SmallNumber label="Age" value={age} onChange={setAge} unit="yrs" placeholder="25" ok={valid.age} />
            <SmallNumber label="Height" value={height} onChange={setHeight} unit={units.length} placeholder={units.length === 'cm' ? '175' : '69'} ok={valid.height}
              onUnit={() => { s.update({ units: { ...units, length: units.length === 'cm' ? 'in' : 'cm' } }); setHeight(''); }} />
            <SmallNumber label="Weight" value={weight} onChange={setWeight} unit={units.weight} placeholder={units.weight === 'kg' ? '70' : '155'} ok={valid.weight}
              onUnit={() => { s.update({ units: { ...units, weight: units.weight === 'kg' ? 'lb' : 'kg' } }); setWeight(''); }} />
          </Row>
          {t && <T v="muted" style={{ textAlign: 'center' }}>BMI {t.bmi.toFixed(1)} · {bmiCategory(t.bmi)}</T>}
        </>)}

        {step === 'activity' && (<>
          <Q title="Your day, outside workouts" sub="Workouts are counted separately." />
          {ACTIVITY.map((a) => <Choice key={a.key} title={a.label} sub={a.sub} on={activity === a.key} onPress={pick(() => setActivity(a.key))} />)}
        </>)}

        {step === 'gym' && (<>
          <Q title="Gym sessions per week" sub="What you can realistically keep up." />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', paddingVertical: 12 }}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
              <Pressable key={n} onPress={pick(() => { haptic.select(); setGym(n); })} accessibilityRole="button" accessibilityState={{ selected: gym === n }} accessibilityLabel={`${n} per week`} style={{
                width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center',
                backgroundColor: gym === n ? c.accent : c.surface,
              }}>
                <T v="h1" color={gym === n ? c.accentText : c.text}>{n}</T>
              </Pressable>
            ))}
          </View>
        </>)}

        {step === 'trainingAge' && (<>
          <Q title="How long have you been lifting?" sub="Beginners build muscle much faster. Used for your forecast." />
          {TRAINING_AGES.map((x) => <Choice key={x.key} title={x.label} sub={x.sub} on={trainingAge === x.key} onPress={pick(() => setTrainingAge(x.key))} />)}
        </>)}

        {step === 'runs' && (<>
          <Q title="Do you run?" />
          <Choice title="Yes" sub="Set a running goal next" on={runs} onPress={pick(() => setRuns(true))} />
          <Choice title="No" sub="Skip running" on={!runs} onPress={pick(() => setRuns(false))} />
        </>)}

        {step === 'runGoal' && (<>
          <Q title="Running goal" />
          {RUN_GOALS.filter((g) => g.key !== 'none').map((g) => (
            <Choice key={g.key} title={g.label} sub={g.sub} on={runGoal === g.key} onPress={pick(() => { setRunGoal(g.key); setRunKm(`${g.km}`); })} />
          ))}
        </>)}

        {step === 'runKm' && (<><Q title="Km per week" sub="Suggested for your goal. Change it if you like." /><BigNumber value={runKm} onChange={setRunKm} unit="km" placeholder="20" /></>)}

        {step === 'results' && t && (<>
          <Q title="Your plan" sub={`${GOALS.find((g) => g.key === goal)!.label}${runs ? ` · ${RUN_GOALS.find((g) => g.key === runGoal)!.label}` : ''}`} />
          <Card accent>
            <T v="small">DAILY CALORIES</T>
            <Pressable onPress={() => setEditing('kcal')} accessibilityRole="button" accessibilityLabel={`Daily calories ${kcal}, tap to change`}>
              {editing === 'kcal' ? (
                <TextInput autoFocus keyboardType="number-pad" defaultValue={`${kcal}`} onEndEditing={(e) => { setEdit({ ...edit, kcal: e.nativeEvent.text }); setEditing(null); }}
                  style={{ color: c.text, fontSize: 48, fontWeight: '800', padding: 0 }} />
              ) : <T v="huge" style={{ fontSize: 52 }}>{kcal.toLocaleString()}</T>}
            </Pressable>
            <T v="body" color={Math.abs(balance) < 50 ? c.muted : balance < 0 ? c.good : c.carbs}>
              {Math.abs(balance) < 50 ? 'Maintenance: weight stays steady'
                : balance < 0 ? `${Math.round(-balance)} kcal deficit · ~${(-balance * 7 / 7700).toFixed(2)} kg fat/week`
                : `${Math.round(balance)} kcal surplus · ~${(balance * 7 / 7700).toFixed(2)} kg/week gain`}
            </T>
            <T v="small">You burn ~{Math.round(t.tdee).toLocaleString()} kcal/day · tap the number to change it</T>
          </Card>

          <Row style={{ alignItems: 'stretch' }}>
            {target('protein', 'Protein', 'g', t.protein, c.protein)}
            {target('carbs', 'Carbs', 'g', recCarbs, c.carbs)}
            {target('fat', 'Fat', 'g', recFat, c.fat)}
          </Row>
          <Row style={{ alignItems: 'stretch' }}>
            {target('waterMl', 'Water', 'ml', t.waterMl)}
            {target('fibre', 'Fibre', 'g', recFibre)}
            {target('steps', 'Steps', '', t.steps)}
          </Row>
          {t.carbNote && !kcalEdited && <T v="small" color={c.carbs}>{t.carbNote}</T>}
          {carbMin > 0 && carbs < carbMin - 5 && (
            <Card style={{ backgroundColor: `${c.warn}22` }}>
              <T v="small" color={c.warn}>At {kcal} kcal there&apos;s only room for {carbs} g carbs, but {runKmN} km/week of running needs ~{Math.round(carbMin)} g. Eat at least {minKcalForRunning} kcal, or run less, or expect tired runs.</T>
            </Card>
          )}
          {Math.abs(macroKcal - kcal) > 100 && (
            <T v="small" color={c.warn}>Your macros add up to {Math.round(macroKcal)} kcal, not {kcal}. Adjust one of them.</T>
          )}

          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View>
                <T v="small">BMI</T>
                <T v="h2">{t.bmi.toFixed(1)} <T v="muted">{bmiCategory(t.bmi)}</T></T>
              </View>
              <Pressable onPress={() => setShowHow(!showHow)} hitSlop={14} accessibilityRole="button"><T v="small" color={c.accent}>{showHow ? 'Hide' : 'How is this calculated?'}</T></Pressable>
            </Row>
            {showHow && (
              <T v="small">
                BMR {Math.round(t.bmr)} kcal (Mifflin-St Jeor) × daily life + {Math.round(t.exerciseKcal)} kcal/day from training = {Math.round(t.tdee)} kcal burn.
                Protein {t.proteinPerKg} g/kg{t.refKg < (wKg ?? 0) - 1 ? ` of ${Math.round(t.refKg)} kg reference weight` : ''}; fat ≥ 25%; carbs fill the rest; fibre 14 g/1000 kcal; water ~35 ml/kg + training.
                By Asian BMI cut-offs: {bmiCategory(t.bmi, true)}. Estimates, not medical advice.
              </T>
            )}
          </Card>
          {Object.keys(edit).length > 0 && <Btn small kind="ghost" icon="refresh" title="Reset to recommended" onPress={() => setEdit({})} />}
        </>)}
      </Animated.View>
      </ScrollView>

      {/* footer pinned to the bottom: same place on every step, content scrolls above it */}
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 4, borderTopWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
        <Glass />
        {step !== 'results' ? (<>
          <Btn title="Continue" icon="chevron-forward" disabled={valid[step] === false} onPress={next} />
          {(['trainingAge', 'runs', 'runGoal', 'runKm'] as Step[]).includes(step) && (
            <Btn kind="ghost" small title="Skip" onPress={() => { if (step === 'runs') setRuns(false); next(); }} />
          )}
        </>) : <Btn title="Start with this plan" icon="checkmark" onPress={save} />}
      </View>
    </KeyboardAvoidingView>
  );
}
