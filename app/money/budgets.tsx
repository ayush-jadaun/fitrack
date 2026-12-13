import { useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { archiveCategory, getPref, listCategories, monthOverview, saveCategory, setBudget, setPref, type Category } from '@/database/repositories/money';
import { budgetPace, budgetStatus, fmtINR, toPaise } from '@/features/money/money';
import { dayKey } from '@/database/db';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, CardSection, Info, Input, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { BudgetRow } from '@/components/money/BudgetRow';

/** Budgets: this month's pace per category first, then the limits (overall and per category) and the category list. */
export default function Budgets() {
  const c = useColors();
  const [kind, setKind] = useState<Category['kind']>('expense');
  const [editing, setEditing] = useState(false);
  const { data, reload } = useQuery(async () => {
    const [cats, m, overall] = await Promise.all([listCategories(), monthOverview(), getPref('monthly_budget')]);
    return { cats, m, overall: overall ? Number(overall) : null };
  });
  if (!data) return <Loading />;
  const today = dayKey();
  const sumCats = data.cats.filter((x) => x.kind === 'expense').reduce((a, b) => a + (b.budget_paise ?? 0), 0);
  const commit = async (fn: () => Promise<unknown>) => { await fn(); reload(); };
  const list = data.cats.filter((x) => x.kind === kind);
  const removeCat = async (cat: Category) => {
    haptic.heavy();
    const undo = await archiveCategory(cat.id);
    reload();
    toast(`Removed ${cat.name}`, async () => { await undo(); reload(); });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Budgets' }} />
      {data.m.total && (
        <View style={{ gap: 2 }}>
          <T v="small">THIS MONTH</T>
          <T v="big" color={data.m.total.left < 0 ? c.danger : c.text}>{data.m.total.left < 0 ? `${fmtINR(-data.m.total.left)} over` : `${fmtINR(data.m.total.left)} left`}</T>
          <T v="small">{`${fmtINR(data.m.spent)} of ${fmtINR(data.m.total.budget)}${data.m.total.left > 0 ? ` · ${fmtINR(data.m.total.perDayLeft)}/day` : ''}`}</T>
        </View>
      )}

      {data.m.budgets.length > 0 && !editing && (
        <CardSection title="Pace" icon="speedometer-outline"
          right={<Info title="Pace" text={'The tick on each bar is where spending would be if you spread the budget evenly over the month.\n\nPast the tick means you are ahead of pace; more than 15% ahead turns the bar amber and shows a nudge on the Money tab.'} />}>
          <View style={{ gap: 16 }}>
            {data.m.budgets.map((b) => <BudgetRow key={b.id} b={b} current />)}
          </View>
        </CardSection>
      )}

      {!editing && !data.m.budgets.length && (
        <T v="muted">Give a category a monthly limit (Food ₹6,000, say) and see each day how much is left and whether you are ahead of pace.</T>
      )}
      {!editing && (
        <Btn kind={data.m.budgets.length ? 'secondary' : 'primary'} icon="create-outline"
          title={data.m.budgets.length ? 'Edit limits & categories' : 'Set budgets'} onPress={() => { haptic.select(); setEditing(true); }} />
      )}

      {editing && (
        <>
          <CardSection title="Monthly budget" icon="wallet-outline" right={<Info title="Monthly budget" text={'Your total spending limit for a month. Leave it empty to use the sum of the category budgets.\n\nWarnings: amber at 80% or when your pace would overshoot by month end, red when over.'} />}>
            <Input placeholder={sumCats ? `Sum of categories: ${fmtINR(sumCats)}` : 'e.g. 20000'} keyboardType="decimal-pad" defaultValue={data.overall ? String(data.overall / 100) : ''}
              onEndEditing={(e) => commit(() => setPref('monthly_budget', toPaise(e.nativeEvent.text) ? String(toPaise(e.nativeEvent.text)) : null))} />
          </CardSection>

          <Segmented value={kind} onChange={(k) => { haptic.select(); setKind(k); }} options={[{ key: 'expense', label: 'Spending' }, { key: 'income', label: 'Income' }]} />
          <Card style={{ gap: 14 }}>
            {list.map((cat) => {
              const spent = data.m.byCategory.get(cat.id) ?? 0;
              return (
                <View key={cat.id} style={{ gap: 6 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T style={{ flex: 1 }} numberOfLines={1}>{cat.name}</T>
                    {kind === 'expense' && <T v="small">{`${fmtINR(spent)} this month`}</T>}
                    {!cat.id.startsWith('mcat_') && <Btn small kind="ghost" title="Remove" onPress={() => removeCat(cat)} />}
                  </Row>
                  {kind === 'expense' && (
                    <Input placeholder="No budget" keyboardType="decimal-pad" defaultValue={cat.budget_paise ? String(cat.budget_paise / 100) : ''}
                      onEndEditing={(e) => commit(() => setBudget(cat.id, toPaise(e.nativeEvent.text)))} suffixText="₹ / month" />
                  )}
                  {kind === 'expense' && cat.budget_paise ? (
                    <BudgetRow b={{ ...cat, spent, ...budgetStatus(cat.budget_paise, spent, today), pace: budgetPace(cat.budget_paise, spent, today) }} current />
                  ) : null}
                </View>
              );
            })}
          </Card>
          <Btn kind="secondary" title={`New ${kind === 'expense' ? 'spending' : 'income'} category`} icon="add"
            onPress={() => Alert.prompt('New category', undefined, (name) => name.trim() && commit(() => saveCategory({ name: name.trim(), kind })))} />
          <Btn title="Done" icon="checkmark" onPress={() => { haptic.success(); setEditing(false); }} />
        </>
      )}
    </Screen>
  );
}
