import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { listAccounts, listBills, monthOverview } from '@/database/repositories/money';
import { fmtINR, shiftMonth } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, CardSection, Loading, Press, Row, RowItem, Screen, T, type IconName } from '@/components/ui';
import { haptic } from '@/components/motion';
import { MoneyLock } from '@/components/money/MoneyLock';
import { TxnItem, editTxn, useTxnActions } from '@/components/money/TxnItem';
import { BudgetRow } from '@/components/money/BudgetRow';
import { Illustration } from '@/components/art/Illustration';

/** Money tab: answer first (spent this month vs budget), a pace nudge, one Add button, then bills, budgets, recent. */
export default function MoneyTab() {
  return <MoneyLock><MoneyHome /></MoneyLock>;
}

const dueIn = (d: number) => (d < 0 ? 'overdue' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d}d`);

function MoneyHome() {
  const c = useColors();
  // null = the current month, resolved at load time: the tab stays mounted across midnight / month end
  const [picked, setMonth] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const { data, reload } = useQuery(async () => {
    const [m, accounts, bills] = await Promise.all([monthOverview(picked ?? dayKey()), listAccounts(), listBills()]);
    return { m, accounts, bills };
  }, [picked]);
  const actions = useTxnActions(reload);
  const derived = useMemo(() => data && ({
    total: data.accounts.reduce((a, b) => a + b.balance, 0),
    soon: data.bills.filter((b) => b.inDays <= 10).slice(0, 3),
  }), [data]);
  if (!data || !derived) return <Loading />;
  const { m, accounts, bills } = data;
  const month = picked ?? dayKey();
  const current = m.from.slice(0, 7) === dayKey().slice(0, 7);
  const label = new Date(`${m.from}T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const tone = (s: 'ok' | 'warn' | 'over') => (s === 'over' ? c.danger : s === 'warn' ? c.warn : c.good);
  const shift = (n: number) => {
    haptic.select();
    const next = shiftMonth(month, n);
    setMonth(next.slice(0, 7) === dayKey().slice(0, 7) ? null : next);
  };

  const sticky = (
    <Row style={{ justifyContent: 'space-between' }}>
      <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityLabel="Previous month"><Ionicons name="chevron-back" size={22} color={c.text} /></Pressable>
      <T v="h3">{label}</T>
      <Pressable onPress={() => shift(1)} hitSlop={12} accessibilityLabel="Next month" disabled={current}>
        <Ionicons name="chevron-forward" size={22} color={current ? c.line : c.text} />
      </Pressable>
    </Row>
  );

  return (
    <Screen sticky={sticky}>
      {/* the answer: what's gone this month, and what's left */}
      <Card style={{ gap: 10 }}>
        <T v="small">{current ? 'SPENT THIS MONTH' : 'SPENT'}</T>
        <T v="big">{fmtINR(m.spent)}</T>
        {m.total ? (
          <View style={{ gap: 6 }}>
            <Bar value={m.spent} max={m.total.budget} color={tone(m.total.status)} />
            <T v="small" color={tone(m.total.status)}>
              {m.total.left >= 0
                ? `${fmtINR(m.total.left)} left of ${fmtINR(m.total.budget)}${current ? ` · ${fmtINR(m.total.perDayLeft)}/day` : ''}`
                : `${fmtINR(-m.total.left)} over your ${fmtINR(m.total.budget)} budget`}
            </T>
          </View>
        ) : (
          <Pressable onPress={() => router.push('/money/budgets')} hitSlop={6}><T v="small" color={c.accent}>Set a monthly budget ›</T></Pressable>
        )}
        {(m.income > 0 || (current && m.spentToday > 0)) && (
          <T v="small">{[current && m.spentToday ? `${fmtINR(m.spentToday)} today` : null, m.income ? `${fmtINR(m.income)} came in` : null].filter(Boolean).join(' · ')}</T>
        )}
      </Card>

      {m.hot && (
        <Card onPress={() => router.push('/money/budgets')} style={{ borderColor: c.warn, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="flame-outline" size={20} color={c.warn} />
          <T style={{ flex: 1 }}>{`${m.hot.name} is running hot: ${fmtINR(m.hot.pace.ahead)} ahead of pace`}</T>
        </Card>
      )}

      <Row gap={8}>
        <Btn title="Add expense" icon="add" onPress={() => router.push('/money/add')} style={{ flex: 1 }} />
        {([['scan-outline', 'Scan a receipt', '/money/scan'], ['document-text-outline', 'Import a statement', '/money/import']] as const).map(([icon, a11y, href]) => (
          <Press key={href} onPress={() => router.push(href)} accessibilityLabel={a11y}
            style={{ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
            <Ionicons name={icon} size={22} color={c.accent} />
          </Press>
        ))}
      </Row>

      {derived.soon.length > 0 && current && (
        <CardSection title="Bills due" icon="calendar-outline" color={c.warn} right={<Pressable onPress={() => router.push('/money/bills')} hitSlop={8}><T v="small" color={c.accent}>All ›</T></Pressable>}>
          {derived.soon.map((b) => (
            <Row key={b.id} style={{ justifyContent: 'space-between' }}>
              <T style={{ flex: 1 }} numberOfLines={1}>{b.name}</T>
              <T v="small" color={b.inDays <= 1 ? c.warn : c.muted}>{`${fmtINR(b.amount_paise)} · ${dueIn(b.inDays)}`}</T>
            </Row>
          ))}
        </CardSection>
      )}

      {m.budgets.length > 0 ? (
        <CardSection title="Budgets" icon="pie-chart-outline"
          right={<Pressable onPress={() => router.push('/money/budgets')} hitSlop={8}><T v="small" color={c.accent}>{m.budgets.length > 3 ? `All ${m.budgets.length} ›` : 'Edit ›'}</T></Pressable>}>
          <View style={{ gap: 14 }}>
            {m.budgets.slice(0, 3).map((b) => <BudgetRow key={b.id} b={b} current={current} />)}
          </View>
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

      <CardSection title="Recent" icon="time-outline"
        right={m.txns.length ? <Pressable onPress={() => router.push('/money/transactions')} hitSlop={8}><T v="small" color={c.accent}>All ›</T></Pressable> : undefined}>
        {m.txns.length === 0 ? (
          <Row gap={10}>
            <Illustration name="money" size={56} />
            <T v="small" style={{ flex: 1 }}>{current ? 'Nothing logged yet this month. Type an amount, tap a category, done.' : 'Nothing logged this month.'}</T>
          </Row>
        ) : m.txns.slice(0, 5).map((t) => <TxnItem key={t.id} t={t} onPress={() => editTxn(t)} onLongPress={() => actions.open(t)} />)}
      </CardSection>

      <Card style={{ gap: 0 }}>
        <RowItem icon="business-outline" title="Accounts" sub={`${accounts.length} · ${fmtINR(derived.total)}`} onPress={() => router.push('/money/accounts')} />
        <RowItem icon="receipt-outline" color={c.warn} title="Bills & subscriptions" sub={bills.length ? `${bills.length} active` : 'Rent, phone, Netflix, EMIs'} onPress={() => router.push('/money/bills')} />
        <RowItem icon="people-outline" color={c.protein} title="Lend & borrow" sub="Who owes whom · split a bill" onPress={() => router.push('/money/people')} last={!more} />
        {more && (
          <>
            <RowItem icon="flag-outline" color={c.good} title="Savings goals" onPress={() => router.push('/money/goals')} />
            <RowItem icon={'trending-up-outline' as IconName} color={c.carbs} title="Investments & net worth" onPress={() => router.push('/money/networth')} />
            <RowItem icon="flash-outline" title="Auto-log from bank SMS" sub="iPhone Shortcuts setup" onPress={() => router.push('/money/shortcut')} />
            <RowItem icon="settings-outline" color={c.muted} title="Money settings" sub="Face ID lock, budgets, categories" onPress={() => router.push('/money/settings')} last />
          </>
        )}
      </Card>
      {!more && <Btn kind="ghost" small title="Goals, net worth, SMS, settings" icon="chevron-down" onPress={() => { haptic.select(); setMore(true); }} />}
      {actions.sheet}
    </Screen>
  );
}
