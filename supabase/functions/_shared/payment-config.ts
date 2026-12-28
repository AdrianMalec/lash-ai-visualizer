export const STRIPE_API_VERSION = '2025-08-27.basil';
export const CURRENCY = 'pln';
export const AI_PACK_CREDITS = 10;
export const AI_PACK_AMOUNT = 500;
export const SALON_PLAN_AMOUNT = 9900;

/**
 * Ceny są przekazywane do Stripe Checkout jako `price_data`, a nie jako identyfikatory
 * cen z konkretnego konta. Dzięki temu tryb testowy działa z dowolnym kontem Stripe
 * bez ręcznego zakładania produktów.
 */
export const aiPackPriceData = () => ({
  currency: CURRENCY,
  unit_amount: AI_PACK_AMOUNT,
  product_data: { name: `Pakiet ${AI_PACK_CREDITS} wizualizacji AI` },
});

export const depositPriceData = (amount: number) => ({
  currency: CURRENCY,
  unit_amount: amount,
  product_data: { name: 'Zadatek za wizytę' },
});

export const salonPlanPriceData = () => ({
  currency: CURRENCY,
  unit_amount: SALON_PLAN_AMOUNT,
  recurring: { interval: 'month' as const },
  product_data: { name: 'Abonament salonu LASHIQUE' },
});
