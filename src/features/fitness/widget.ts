import { dayKey } from '@/database/db';
import { dayLogs, sumMacros, waterTotal } from '@/database/repositories/nutrition';
import { getSettings } from '@/hooks/useSettings';
import type { WidgetItem } from '../../../modules/kaizen-bridge';

/** Fitness lines for the home-screen widget: calories left and protein. */
export async function fitnessWidgetItems(): Promise<WidgetItem[]> {
  const { goals } = getSettings();
  const m = sumMacros((await dayLogs(dayKey())).map((l) => l.m));
  const left = Math.round(goals.kcal - m.kcal);
  return [
    {
      label: 'Calories left', value: left >= 0 ? `${left}` : `+${-left}`, sub: `${Math.round(m.kcal)} / ${goals.kcal} kcal`,
      progress: goals.kcal ? m.kcal / goals.kcal : 0, tone: left >= 0 ? 'accent' : 'bad', url: 'kaizen://fitness',
    },
    {
      label: 'Protein', value: `${Math.round(m.protein)} g`, sub: `of ${goals.protein} g`,
      progress: goals.protein ? m.protein / goals.protein : 0, tone: m.protein >= goals.protein - 10 ? 'good' : 'warn', url: 'kaizen://nutrition',
    },
  ];
}

/** Water for the interactive widget and Siri; a tap adds one glass (same 250 ml as Quick add). */
export async function waterWidget() {
  return { ml: await waterTotal(dayKey()), goal: getSettings().goals.waterMl, glass: 250 };
}
