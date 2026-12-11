import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { listBills, monthOverview } from '@/database/repositories/money';
import { fmtINR } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Card, Icon, Row, T } from '@/components/ui';
import { Illustration } from '@/components/art/Illustration';

/** Money on the Today screen: spent today and this month, budget left, the next bill, quick add. */
export function MoneyTodayCard() {
  const c = useColors();
  const { data } = useQuery(async () => {
    const [m, bills] = await Promise.all([monthOverview(), listBills()]);
    return { m, bill: bills.find((b) => b.inDays <= 7) ?? null };
  });
  if (!data) return null;
  const { m, bill } = data;
  const tone = m.total ? (m.total.status === 'over' ? c.danger : m.total.status === 'warn' ? c.warn : c.good) : c.accent;
  return (
    <Card onPress={() => router.push('/money')} style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="wallet" size={18} color={c.accent} /><T v="h3">Money</T></Row>
        <Pressable onPress={() => router.push('/money/add')} hitSlop={10} accessibilityLabel="Add expense"
          style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={20} color={c.accentText} />
        </Pressable>
      </Row>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <T v="h1">{fmtINR(m.spentToday)}</T>
          <T v="small">spent today</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="h3">{fmtINR(m.spent)}</T>
          <T v="small">{m.total ? `of ${fmtINR(m.total.budget)} this month` : 'this month'}</T>
        </View>
      </Row>
      {m.total && <Bar value={m.spent} max={m.total.budget} color={tone} />}
      {m.total && m.total.left > 0 && <T v="small" color={tone}>{`${fmtINR(m.total.perDayLeft)}/day left to spend`}</T>}
      {m.spent === 0 && !bill && (
        <Row gap={10}>
          <Illustration name="money" size={64} />
          <T v="small" style={{ flex: 1 }}>Nothing logged this month. Tap + to add an expense in two taps.</T>
        </Row>
      )}
      {bill && (
        <T v="small" color={bill.inDays <= 1 ? c.warn : c.muted}>
          {`${bill.name} ${fmtINR(bill.amount_paise)} due ${bill.inDays < 0 ? `${-bill.inDays}d ago` : bill.inDays === 0 ? 'today' : bill.inDays === 1 ? 'tomorrow' : `in ${bill.inDays} days`}`}
        </T>
      )}
    </Card>
  );
}
