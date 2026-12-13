import { View } from 'react-native';
import { fmtINR, type budgetPace } from '@/features/money/money';
import { useColors } from '@/components/theme';
import { Bar, Row, T } from '@/components/ui';

type B = {
  name: string; spent: number; budget_paise: number | null; left: number; perDayLeft: number; status: 'ok' | 'warn' | 'over';
  pace: ReturnType<typeof budgetPace>;
};

/**
 * One budget: "₹4,200 left · ₹300/day for 14 days", a bar with a tick where today's fair share sits,
 * and the bar turns warn-coloured when spending is running ahead of that pace.
 */
export function BudgetRow({ b, current }: { b: B; current: boolean }) {
  const c = useColors();
  const budget = b.budget_paise ?? 0;
  const tone = b.status === 'over' ? c.danger : b.pace.hot || b.status === 'warn' ? c.warn : c.good;
  const line = b.left < 0 ? `${fmtINR(-b.left)} over`
    : current ? `${fmtINR(b.left)} left · ${fmtINR(b.perDayLeft)}/day for ${b.pace.daysLeft} day${b.pace.daysLeft === 1 ? '' : 's'}`
    : `${fmtINR(b.left)} left`;
  return (
    <View style={{ gap: 4 }} accessible accessibilityLabel={`${b.name}: ${line}${b.pace.hot ? `, ${fmtINR(b.pace.ahead)} ahead of pace` : ''}`}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="body" numberOfLines={1} style={{ flex: 1 }}>{b.name}</T>
        <T v="small">{`${fmtINR(b.spent)} / ${fmtINR(budget)}`}</T>
      </Row>
      <View>
        <Bar value={b.spent} max={budget} color={tone} />
        {current && b.pace.paceAt < 1 && (
          <View pointerEvents="none" style={{ position: 'absolute', top: -2, bottom: -2, width: 2, borderRadius: 1, backgroundColor: c.text, opacity: 0.55, left: `${b.pace.paceAt * 100}%` }} />
        )}
      </View>
      <T v="small" color={b.left < 0 || b.pace.hot ? tone : c.muted}>{line}</T>
    </View>
  );
}
