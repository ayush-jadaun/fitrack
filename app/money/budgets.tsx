import { useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { archiveCategory, getPref, listCategories, monthOverview, saveCategory, setBudget, setPref, type Category } from '@/database/repositories/money';
import { fmtINR, toPaise } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, CardSection, Info, Input, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';

/** Monthly budget (overall and per category) and the category list. */
export default function Budgets() {
  const c = useColors();
  const [kind, setKind] = useState<Category['kind']>('expense');
  const { data, reload } = useQuery(async () => {
    const [cats, m, overall] = await Promise.all([listCategories(), monthOverview(), getPref('monthly_budget')]);
    return { cats, m, overall: overall ? Number(overall) : null };
  });
  if (!data) return <Loading />;
  const sumCats = data.cats.filter((x) => x.kind === 'expense').reduce((a, b) => a + (b.budget_paise ?? 0), 0);

  const commit = async (fn: () => Promise<unknown>) => { await fn(); reload(); };
  const list = data.cats.filter((x) => x.kind === kind);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Budgets & categories' }} />
      <CardSection title="Monthly budget" icon="wallet-outline" right={<Info title="Monthly budget" text={'Your total spending limit for a month. Leave it empty to use the sum of the category budgets.\n\nWarnings: yellow at 80% or when your pace would overshoot by month end, red when over.'} />}>
        <Input placeholder={sumCats ? `Sum of categories: ${fmtINR(sumCats)}` : 'e.g. 20000'} keyboardType="decimal-pad" defaultValue={data.overall ? String(data.overall / 100) : ''}
          onEndEditing={(e) => commit(() => setPref('monthly_budget', toPaise(e.nativeEvent.text) ? String(toPaise(e.nativeEvent.text)) : null))} />
      </CardSection>

      <Segmented value={kind} onChange={setKind} options={[{ key: 'expense', label: 'Spending' }, { key: 'income', label: 'Income' }]} />
      <Card style={{ gap: 14 }}>
        {list.map((cat) => {
          const spent = data.m.byCategory.get(cat.id) ?? 0;
          const over = cat.budget_paise ? spent > cat.budget_paise : false;
          return (
            <View key={cat.id} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T style={{ flex: 1 }} numberOfLines={1}>{cat.name}</T>
                {kind === 'expense' && <T v="small" color={over ? c.danger : c.muted}>{`${fmtINR(spent)} this month`}</T>}
              </Row>
              {kind === 'expense' && (
                <Row gap={8}>
                  <View style={{ flex: 1 }}>
                    <Input placeholder="No budget" keyboardType="decimal-pad" defaultValue={cat.budget_paise ? String(cat.budget_paise / 100) : ''}
                      onEndEditing={(e) => commit(() => setBudget(cat.id, toPaise(e.nativeEvent.text)))} suffixText="₹ / month" />
                  </View>
                </Row>
              )}
              {kind === 'expense' && cat.budget_paise ? <Bar value={spent} max={cat.budget_paise} color={over ? c.danger : spent > cat.budget_paise * 0.8 ? c.warn : c.good} /> : null}
              {!cat.id.startsWith('mcat_') && (
                <Btn small kind="ghost" title="Remove category" onPress={() => Alert.alert(`Remove ${cat.name}?`, 'Past entries keep it; it just disappears from the picker.', [
                  { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => commit(() => archiveCategory(cat.id)) },
                ])} />
              )}
            </View>
          );
        })}
      </Card>
      <Btn kind="secondary" title={`New ${kind === 'expense' ? 'spending' : 'income'} category`} icon="add"
        onPress={() => Alert.prompt('New category', undefined, (name) => name.trim() && commit(() => saveCategory({ name: name.trim(), kind })))} />
    </Screen>
  );
}
