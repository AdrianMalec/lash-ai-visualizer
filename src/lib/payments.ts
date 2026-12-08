import { supabase } from '@/integrations/supabase/client';

export const AI_PACK = { credits: 10, label: '10 wizualizacji AI', price: '5 zł' };
export const SALON_PLAN = { price: '99 zł / miesiąc', trialDays: 14 };

/** Deposit in grosze; 0 when the salon does not require one. Matches the create-payment function. */
export const depositAmount = (priceCents: number, percent: number) =>
  priceCents > 0 && percent > 0 ? Math.round((priceCents * Math.min(percent, 100)) / 100) : 0;

/** Reads the first amount from a free-text price such as "od 220 zł" or "199,50 zł". */
export const parsePriceCents = (price: string) => {
  const match = price.match(/\d+(?:[.,]\d{1,2})?/);
  return match ? Math.round(Number(match[0].replace(',', '.')) * 100) : 0;
};

export const formatPln = (cents: number) =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(cents / 100);

async function invokeForUrl(name: string, body?: object) {
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(name, { body: body ?? {} });
  if (error) {
    let message = 'Nie udało się otworzyć płatności';
    const response = (error as { context?: Response }).context;
    if (response instanceof Response) {
      const parsed = await response.json().catch(() => null);
      if (typeof parsed?.error === 'string') message = parsed.error;
    }
    throw new Error(message);
  }
  if (!data?.url) throw new Error(data?.error ?? 'Nie udało się otworzyć płatności');
  return data.url;
}

export const openCheckout = async (name: string, body?: object) => {
  window.location.href = await invokeForUrl(name, body);
};
