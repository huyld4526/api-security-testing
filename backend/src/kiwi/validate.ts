// Carries a message that is safe to show in the Portal; anything else stays generic.
export class KiwiProblem extends Error {}

export function requireKiwi(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid Kiwi data');
}

export function numericId(value: unknown): number | null {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}

export function id(value: unknown): number {
  const result = numericId(value);
  requireKiwi(result !== null);
  return result;
}
