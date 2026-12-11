import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { listAccounts, listBills, monthOverview } from '@/database/repositories/money';
import { fmtINR, shiftMonth } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Card, CardSection, Loading, Row, RowItem, Screen, T, type IconName } from '@/components/ui';
import { MoneyLock } from '@/components/money/MoneyLock';
import { TxnItem } from '@/components/money/TxnItem';

/** Money tab: this month's spending, budgets, accounts, bills due and recent entries. */
export default function MoneyTab() {
  return <MoneyLock><MoneyHome /></MoneyLock>;
}

function MoneyHome() {
  const c = useColors();
  const [month, setMonth] = useState(dayKey());
  const { data, reload } = useQuery(async () => {
    const [m, accounts, bills] = await Promise.all([monthOverview(month), listAccounts(), listBills()]);
    return { m, accounts, bills };
  }, [month]);
  if (!data) return <Loading />;
  const { m, accounts, bills } = data;
  const current = month.slice(0, 7) === dayKey().slice(0, 7);
  const label = new Date(`${m.from}T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const tone = (s: 'ok' | 'warn' | 'over') => (s === 'over' ? c.danger : s === 'warn' ? c.warn : c.good);
  const total = accounts.reduce((a, b) => a + b.balance, 0);
  const soon = bills.filter((b) => b.inDays <= 10).slice(0, 3);

  return (
    <Screen>
      {/* month switcher */}
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => setMonth(shiftMonth(month, -1))} hitSlop={12}><Ionicons name="chevron-back" size={22} color={c.text} /></Pressable>
        <T v="h3">{label}</T>
        <Pressable onPress={() => !current && setMonth(shiftMonth(month, 1))} hitSlop={12}><Ionicons name="chevron-forward" size={22} color={current ? c.line : c.text} /></Pressable>
      </Row>

      <Card style={{ gap: 12 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <T v="small">SPENT</T>
            <T v="big">{fmtINR(m.spent)}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T v="small">INCOME</T>
            <T v="h2" color={c.good}>{fmtINR(m.income)}</T>
          </View>
        </Row>
        {m.total ? (
          <View style={{ gap: 6 }}>
            <Bar value={m.spent} max={m.total.budget} color={tone(m.total.status)} />
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="small" color={tone(m.total.status)}>
                {m.total.left >= 0 ? `${fmtINR(m.total.left)} left${current ? ` · ${fmtINR(m.total.perDayLeft)}/day` : ''}` : `${fmtINR(-m.total.left)} over budget`}
              </T>
              <T v="small">{`budget ${fmtINR(m.total.budget)}`}</T>
            </Row>
          </View>
        ) : (
          <Pressable onPress={() => router.push('/money/budgets')}><T v="small" color={c.accent}>Set a monthly budget ›</T></Pressable>
        )}
      </Card>

      <Row gap={8}>
        {([['add-circle', 'Add', '/money/add'], ['scan', 'Scan', '/money/scan'], ['document-text', 'Import', '/money/import'], ['list', 'All', '/money/transactions']] as const).map(([icon, text, href]) => (
          <Pressable key={href} onPress={() => router.push(href)} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 14, backgroundColor: href === '/money/add' ? c.accent : c.surface, borderWidth: 1, borderColor: href === '/money/add' ? c.accent : c.line }}>
            <Ionicons name={icon} size={20} color={href === '/money/add' ? c.accentText : c.accent} />
            <T v="small" color={href === '/money/add' ? c.accentText : c.text}>{text}</T>
          </Pressable>
        ))}
      </Row>

      {soon.length > 0 && current && (
        <CardSection title="Bills due" icon="calendar-outline" color={c.warn} right={<Pressable onPress={() => router.push('/money/bills')} hitSlop={8}><T v="small" color={c.accent}>All ›</T></Pressable>}>
          {soon.map((b) => (
            <Row key={b.id} style={{ justifyContent: 'space-between' }}>
              <T>{b.name}</T>
              <T v="small" color={b.inDays <= 1 ? c.warn : c.muted}>{`${fmtINR(b.amount_paise)} · ${b.inDays < 0 ? 'overdue' : b.inDays === 0 ? 'today' : b.inDays === 1 ? 'tomorrow' : `in ${b.inDays}d`}`}</T>
            </Row>
          ))}
        </CardSection>
      )}

      {m.budgets.length > 0 ? (
        <CardSection title="Budgets" icon="pie-chart-outline" right={<Pressable onPress={() => router.push('/money/budgets')} hitSlop={8}><T v="small" color={c.accent}>Edit ›</T></Pressable>}>
          {m.budgets.slice(0, 4).map((b) => (
            <View key={b.id} style={{ gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="small" color={c.text}>{b.name}</T>
                <T v="small" color={tone(b.status)}>{`${fmtINR(b.spent)} / ${fmtINR(b.budget_paise!)}`}</T>
              </Row>
              <Bar value={b.spent} max={b.budget_paise!} color={tone(b.status)} />
            </View>
          ))}
        </CardSection>
      ) : m.top.length > 0 ? (
        <CardSection title="Where it went" icon="pie-chart-outline">
          {m.top.slice(0, 4).map((x) => (
            <Row key={x.id} style={{ justifyContent: 'space-between' }}>
              <T v="small" color={c.text}>{x.cat?.name ?? 'Other'}</T>
              <T v="small">{`${fmtINR(x.v)} · ${Math.round((x.v / Math.max(1, m.spent)) * 100)}%`}</T>
            </Row>
          ))}
        </CardSection>
      ) : null}

      <CardSection title="Recent" icon="time-outline" right={<Pressable onPress={() => router.push('/money/transactions')} hitSlop={8}><T v="small" color={c.accent}>All ›</T></Pressable>}>
        {m.txns.length === 0 ? <T v="muted">{current ? 'Nothing logged this month yet. Tap Add.' : 'Nothing logged this month.'}</T>
          : m.txns.slice(0, 6).map((t) => <TxnItem key={t.id} t={t} onPress={() => router.push({ pathname: '/money/add', params: { id: t.id } })} />)}
      </CardSection>

      <Card>
        <RowItem icon="business-outline" title="Accounts" sub={`${accounts.length} · ${fmtINR(total)}`} onPress={() => router.push('/money/accounts')} />
        <RowItem icon="receipt-outline" color={c.warn} title="Bills & subscriptions" sub={bills.length ? `${bills.length} active` : 'Rent, phone, Netflix, EMIs'} onPress={() => router.push('/money/bills')} />
        <RowItem icon="people-outline" color={c.protein} title="Lend & borrow" sub="Who owes whom" onPress={() => router.push('/money/people')} />
        <RowItem icon="flag-outline" color={c.good} title="Savings goals" onPress={() => router.push('/money/goals')} />
        <RowItem icon={'trending-up-outline' as IconName} color={c.carbs} title="Investments & net worth" onPress={() => router.push('/money/networth')} />
        <RowItem icon="flash-outline" title="Auto-log from bank SMS" sub="iPhone Shortcuts setup" onPress={() => router.push('/money/shortcut')} />
        <RowItem icon="settings-outline" color={c.muted} title="Money settings" sub="Face ID lock, categories" onPress={() => { router.push('/money/settings'); reload(); }} last />
      </Card>
    </Screen>
  );
}
