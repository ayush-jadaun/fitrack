import { useEffect, useState } from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { Ionicons } from '@expo/vector-icons';
import {
  MEALS, type LogRow, type Meal, entryMacros, removeLog, logAgain, macrosFor, moveLog, setLogMacros, updateLogGrams,
} from '@/database/repositories/nutrition';
import { dayKey } from '@/database/db';
import { num } from '@/utils/units';
import { useColors } from './theme';
import { T } from './ui';
import { haptic } from './motion';
import { toast } from './undo';
import { Sheet } from './nm/sheet';
import { Tabs } from './nm/tabs';
import { Tag } from './nm/tag';
import { Input } from './nm/input';
import { Button } from './nm/button';
import { Switch } from './nm/switch';

const title = (m: string) => m[0].toUpperCase() + m.slice(1);
const QUICK = [0.5, 1, 1.5, 2, 3];

/**
 * Edit a logged food: amount (quick servings or grams), meal, and optionally this entry's own macros
 * (today's portion differs: more oil, bigger piece). The saved food itself never changes.
 */
export function EditLogSheet({ log, onClose, onRestored }: { log: LogRow | null; onClose: (changed: boolean) => void; onRestored?: () => void }) {
  const c = useColors();
  const [grams, setGrams] = useState('');
  const [meal, setMeal] = useState<Meal>('breakfast');
  const [custom, setCustom] = useState(false);
  const [o, setO] = useState({ kcal: '', protein: '', carbs: '', fat: '' });

  useEffect(() => {
    if (!log) return;
    setGrams(`${Math.round(log.grams)}`);
    setMeal(log.meal);
    setCustom(log.overridden);
    setO({ kcal: `${Math.round(log.m.kcal)}`, protein: `${round1(log.m.protein)}`, carbs: `${round1(log.m.carbs)}`, fat: `${round1(log.m.fat)}` });
  }, [log]);
  if (!log) return null;

  const g = num(grams) ?? 0;
  const servings = log.serving_g ? g / log.serving_g : 0;
  const auto = macrosFor(log, g);
  const m = custom
    ? entryMacros(log, g, { o_kcal: num(o.kcal), o_protein: num(o.protein), o_carbs: num(o.carbs), o_fat: num(o.fat) })
    : auto;

  const setServ = (s: number) => {
    const ng = s * log.serving_g;
    setGrams(`${Math.round(ng)}`);
    // keep custom macros proportional when the amount changes
    if (custom && g > 0) {
      const k = ng / g;
      setO({ kcal: `${Math.round((num(o.kcal) ?? 0) * k)}`, protein: `${round1((num(o.protein) ?? 0) * k)}`, carbs: `${round1((num(o.carbs) ?? 0) * k)}`, fat: `${round1((num(o.fat) ?? 0) * k)}` });
    }
  };

  async function save() {
    if (g <= 0) { haptic.error(); return Alert.alert('Enter an amount', 'Or use Remove to delete it.'); }
    if (Math.abs(g - log!.grams) > 0.01) await updateLogGrams(log!.log_id, g);
    if (meal !== log!.meal) await moveLog(log!.log_id, meal);
    await setLogMacros(log!.log_id, custom && num(o.kcal) != null
      ? { kcal: num(o.kcal)!, protein: num(o.protein) ?? auto.protein, carbs: num(o.carbs) ?? auto.carbs, fat: num(o.fat) ?? auto.fat }
      : null);
    haptic.success();
    onClose(true);
  }
  // instant delete, Undo in the toast; onClose(true) reloads the list, the undo reloads it again via onRestored
  const remove = async () => {
    haptic.heavy();
    const restore = await removeLog(log.log_id);
    onClose(true);
    toast(`Deleted ${log.name}`, async () => { await restore(); onRestored?.(); });
  };
  const again = async () => { await logAgain(log, meal, log.day ?? dayKey()); onClose(true); };

  return (
    <Sheet visible onClose={() => onClose(false)} title={log.name} height={Math.round(Dimensions.get('window').height * 0.85)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        {/* live summary */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tile label="kcal" v={m.kcal} unit="kcal" />
          <Tile label="protein" v={m.protein} unit="g" color={c.protein} />
          <Tile label="carbs" v={m.carbs} unit="g" color={c.carbs} />
          <Tile label="fat" v={m.fat} unit="g" color={c.fat} />
        </View>

        <View style={{ gap: 8 }}>
          <T v="small">AMOUNT · {round1(servings)} × {log.serving_name}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {QUICK.map((s) => (
              <Tag key={s} label={s === 0.5 ? '½' : `${s}`} selected={Math.abs(servings - s) < 0.01} onPress={() => { haptic.select(); setServ(s); }} />
            ))}
          </View>
          <Input label="Grams" keyboardType="decimal-pad" value={grams} onChangeText={setGrams} suffixText="g" selectTextOnFocus />
        </View>

        <View style={{ gap: 8 }}>
          <T v="small">MEAL</T>
          <Tabs variant="pill" size="sm" activeKey={meal} onChange={(k) => setMeal(k as Meal)} items={MEALS.map((x) => ({ key: x, label: title(x) }))} />
        </View>

        {/* per-entry macros */}
        <View style={{ gap: 10, backgroundColor: c.surface2, borderRadius: 14, padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="options-outline" size={20} color={c.accent} />
            <View style={{ flex: 1 }}>
              <T v="h3">Different today?</T>
              <T v="small">Today&apos;s portion was different? Your saved food stays the same.</T>
            </View>
            <Switch value={custom} onValueChange={setCustom} />
          </View>
          {custom && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Input size="sm" label="Calories" suffixText="kcal" keyboardType="decimal-pad" value={o.kcal} onChangeText={(v) => setO({ ...o, kcal: v })} selectTextOnFocus /></View>
                <View style={{ flex: 1 }}><Input size="sm" label="Protein" suffixText="g" keyboardType="decimal-pad" value={o.protein} onChangeText={(v) => setO({ ...o, protein: v })} selectTextOnFocus /></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Input size="sm" label="Carbs" suffixText="g" keyboardType="decimal-pad" value={o.carbs} onChangeText={(v) => setO({ ...o, carbs: v })} selectTextOnFocus /></View>
                <View style={{ flex: 1 }}><Input size="sm" label="Fat" suffixText="g" keyboardType="decimal-pad" value={o.fat} onChangeText={(v) => setO({ ...o, fat: v })} selectTextOnFocus /></View>
              </View>
              <T v="small">Food default for {Math.round(g)} g: {Math.round(auto.kcal)} kcal · P {round1(auto.protein)} · C {round1(auto.carbs)} · F {round1(auto.fat)}. Micronutrients still follow the food.</T>
            </View>
          )}
        </View>

        <Button size="lg" fullWidth onPress={save} iconLeft={<Ionicons name="checkmark" size={20} color={c.accentText} />}>Save changes</Button>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button variant="outline" fullWidth onPress={again} iconLeft={<Ionicons name="repeat" size={18} color={c.text} />}>Log again</Button></View>
          <View style={{ flex: 1 }}><Button variant="ghost" fullWidth color={c.danger} onPress={remove} iconLeft={<Ionicons name="trash-outline" size={18} color={c.danger} />}>Remove</Button></View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function Tile({ label, v, unit, color }: { label: string; v: number; unit: string; color?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.surface2, borderRadius: 12, padding: 10, alignItems: 'center' }}>
      <T v="h2" color={color}>{unit === 'kcal' ? Math.round(v) : round1(v)}</T>
      <T v="small">{label}</T>
    </View>
  );
}
