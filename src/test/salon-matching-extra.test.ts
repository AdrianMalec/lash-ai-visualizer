import { describe, expect, it } from 'vitest';
import { rankMatches, portfolioPath, storageOrigins, type PortfolioCandidate, type RealSalon } from '../../supabase/functions/match-salons/matching';

const salon = (id: string): RealSalon => ({ id, name: id, city: '', stylist: '', price: '', owner_id: `owner-${id}` });
const photo = (id: string, salonId: string): PortfolioCandidate => ({ id, salon_id: salonId, url: id, caption: '', style_slug: null, custom_style: '' });
const score = (photo_id: string, value: number) => ({ photo_id, score: value, reason: '', visible_lashes: true });

describe('rankMatches – ograniczenia rankingu', () => {
  it('zwraca maksymalnie 3 salony', () => {
    const salons = ['a', 'b', 'c', 'd'].map(salon);
    const photos = salons.map(s => photo(`p-${s.id}`, s.id));
    const result = rankMatches(salons, photos, [score('p-a', 80), score('p-b', 90), score('p-c', 85), score('p-d', 99)]);
    expect(result.map(s => s.id)).toEqual(['d', 'b', 'c']);
  });

  it('przy remisie sortuje deterministycznie po id', () => {
    const result = rankMatches([salon('z'), salon('a')], [photo('p1', 'z'), photo('p2', 'a')], [score('p1', 88), score('p2', 88)]);
    expect(result.map(s => s.id)).toEqual(['a', 'z']);
  });

  it('wynik salonu to najlepsze zdjęcie, a zdjęcia są posortowane malejąco', () => {
    const result = rankMatches([salon('a')], [photo('p1', 'a'), photo('p2', 'a')], [score('p1', 72), score('p2', 91)]);
    expect(result[0].match).toBe(91);
    expect(result[0].photos.map(p => p.id)).toEqual(['p2', 'p1']);
  });

  it('odrzuca oceny spoza skali 70–100 i nieliczbowe', () => {
    const photos = [photo('p1', 'a'), photo('p2', 'a'), photo('p3', 'a')];
    expect(rankMatches([salon('a')], photos, [score('p1', 101), score('p2', Number.NaN), score('p3', 70)])[0].photos.map(p => p.id)).toEqual(['p3']);
  });

  it('ignoruje oceny zdjęć z innego salonu niż przypisany', () => {
    expect(rankMatches([salon('a')], [photo('p1', 'b')], [score('p1', 95)])).toEqual([]);
  });
});

describe('portfolioPath – bezpieczeństwo ścieżek', () => {
  const base = 'https://backend.test';
  it('akceptuje publiczne i uwierzytelnione URL-e magazynu', () => {
    expect(portfolioPath(`${base}/storage/v1/object/public/salon-media/owner-a/x.jpg`, base, 'owner-a')).toBe('owner-a/x.jpg');
    expect(portfolioPath(`${base}/storage/v1/object/authenticated/salon-media/owner-a/x.jpg`, base, 'owner-a')).toBe('owner-a/x.jpg');
  });
  it('dekoduje znaki w nazwie pliku', () => {
    expect(portfolioPath(`${base}/storage/v1/object/public/salon-media/owner-a/moje%20zdj%C4%99cie.jpg`, base, 'owner-a')).toBe('owner-a/moje zdjęcie.jpg');
  });
  it('blokuje przejście do katalogu innego właściciela przez zakodowane ..', () => {
    expect(portfolioPath(`${base}/storage/v1/object/public/salon-media/owner-a/%2E%2E/owner-b/x.jpg`, base, 'owner-a')).toBeNull();
  });
  it('odrzuca inne buckety i niepoprawne adresy', () => {
    expect(portfolioPath(`${base}/storage/v1/object/public/other-bucket/owner-a/x.jpg`, base, 'owner-a')).toBeNull();
    expect(portfolioPath('to-nie-jest-url', base, 'owner-a')).toBeNull();
  });
});

describe('portfolioPath w lokalnym Supabase', () => {
  const owner = '11111111-1111-1111-1111-111111111111';
  const local = `http://127.0.0.1:54321/storage/v1/object/public/salon-media/${owner}/a.jpg`;

  it('akceptuje adres z przeglądarki, gdy funkcja widzi API jako kong:8000', () => {
    expect(portfolioPath(local, 'http://kong:8000', owner)).toBeNull();
    expect(portfolioPath(local, storageOrigins('http://kong:8000'), owner)).toBe(`${owner}/a.jpg`);
  });

  it('w chmurze nie dodaje adresów lokalnych', () => {
    expect(storageOrigins('https://abc.supabase.co')).toEqual(['https://abc.supabase.co']);
    expect(portfolioPath(local, storageOrigins('https://abc.supabase.co'), owner)).toBeNull();
  });
});
