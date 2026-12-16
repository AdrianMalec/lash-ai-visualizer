// Suma kontrolna NIP: wagi 6,5,7,2,3,4,5,6,7 dla pierwszych 9 cyfr, reszta z dzielenia przez 11 = cyfra kontrolna.
export const validNip = (nip: string) => {
  if (!/^\d{10}$/.test(nip)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = w.reduce((s, x, i) => s + x * +nip[i], 0);
  return sum % 11 === +nip[9];
};
