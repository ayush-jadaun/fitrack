// Human portion labels ("1½ katori" instead of "225 g"). Pure, no RN imports (runs under node tests).

/** 0.5 -> "½", 1.5 -> "1½", 2 -> "2", anything else -> one decimal. */
export function frac(n: number) {
  const whole = Math.floor(n + 1e-9), half = Math.abs(n - whole - 0.5) < 0.02;
  if (Math.abs(n - Math.round(n)) < 0.02) return `${Math.round(n)}`;
  if (half) return whole ? `${whole}½` : '½';
  return `${Math.round(n * 10) / 10}`;
}

/** "Dal · 1 katori": counts of a "1 <unit>" serving in half steps; otherwise grams. */
export function portion(grams: number, servingG: number, servingName: string) {
  const s = servingG > 0 ? grams / servingG : 0;
  const m = /^1 (.+)$/.exec(servingName);
  const halfStep = Math.abs(s * 2 - Math.round(s * 2)) < 0.04;
  if (!m || !halfStep || s <= 0 || s > 10) return `${Math.round(grams)} g`;
  return `${frac(s)} ${m[1]}`; // no pluralising: "2 katori", "2 roti" read fine
}
