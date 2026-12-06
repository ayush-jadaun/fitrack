import type { Units } from '@/hooks/useSettings';

const KG_PER_LB = 0.45359237;
const M_PER_MI = 1609.344;
const CM_PER_IN = 2.54;

export const weightOut = (kg: number, u: Units) => (u.weight === 'kg' ? kg : kg / KG_PER_LB);
export const weightIn = (v: number, u: Units) => (u.weight === 'kg' ? v : v * KG_PER_LB);
export const lengthOut = (cm: number, u: Units) => (u.length === 'cm' ? cm : cm / CM_PER_IN);
export const lengthIn = (v: number, u: Units) => (u.length === 'cm' ? v : v * CM_PER_IN);
export const distUnitM = (u: Units) => (u.distance === 'km' ? 1000 : M_PER_MI);
export const distOut = (m: number, u: Units) => m / distUnitM(u);
export const distIn = (v: number, u: Units) => v * distUnitM(u);

export const fmtWeight = (kg: number | null | undefined, u: Units, digits = 1) =>
  kg == null ? '—' : `${round(weightOut(kg, u), digits)} ${u.weight}`;
export const fmtLength = (cm: number | null | undefined, u: Units) =>
  cm == null ? '—' : `${round(lengthOut(cm, u), 1)} ${u.length}`;
export const fmtDist = (m: number | null | undefined, u: Units, digits = 2) =>
  m == null ? '—' : `${distOut(m, u).toFixed(digits)} ${u.distance}`;

/** pace input: seconds per km */
export function fmtPace(secPerKm: number | null | undefined, u: Units) {
  if (!secPerKm || !isFinite(secPerKm)) return '—';
  const s = Math.round((secPerKm * distUnitM(u)) / 1000);
  return `${Math.floor(s / 60)}:${`${s % 60}`.padStart(2, '0')} /${u.distance}`;
}

export function fmtDuration(totalS: number | null | undefined) {
  if (totalS == null) return '—';
  const s = Math.round(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = `${s % 60}`.padStart(2, '0');
  return h ? `${h}:${`${m}`.padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export const round = (n: number, d = 0) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

/** Parse a user-typed number, accepting comma decimals. */
export const num = (s: string) => {
  const n = parseFloat(s.replace(',', '.'));
  return isFinite(n) ? n : null;
};
