export const REFILL_DAYS = 21;

export const canReview = (status: string) => status === 'completed';

export const refillDate = (completedAt: string) => {
  const date = new Date(completedAt);
  date.setUTCDate(date.getUTCDate() + REFILL_DAYS);
  return date;
};

export const validEmail = (email: string) =>
  email.length === 0 || (email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));

export type LashMappingInput = {
  inner_mm: number;
  center_mm: number;
  outer_mm: number;
  curl: string;
  thickness: string;
  density: string;
  notes: string;
};

export const validMapping = (mapping: LashMappingInput) =>
  [mapping.inner_mm, mapping.center_mm, mapping.outer_mm].every(value => Number.isInteger(value) && value >= 4 && value <= 20);
