import { afterEach, describe, expect, it, vi } from 'vitest';
import { approveVisualization, clearSalonMatches, type ApprovedVisualization } from '@/lib/salon-matching';

describe('zdarzenia wizualizacji (przekazanie do dopasowania salonów)', () => {
  const listeners: Array<[string, EventListener]> = [];
  const listen = (name: string, fn: EventListener) => { window.addEventListener(name, fn); listeners.push([name, fn]); };
  afterEach(() => { listeners.splice(0).forEach(([n, fn]) => window.removeEventListener(n, fn)); localStorage.clear(); sessionStorage.clear(); });

  it('approveVisualization wysyła zdarzenie lash:approved z danymi', () => {
    const handler = vi.fn();
    listen('lash:approved', e => handler((e as CustomEvent<ApprovedVisualization>).detail));
    approveVisualization({ style: 'cateye', image: 'data:image/png;base64,AAA', note: 'test' });
    expect(handler).toHaveBeenCalledWith({ style: 'cateye', image: 'data:image/png;base64,AAA', note: 'test' });
  });

  it('nie zapisuje zdjęcia (selfie) w pamięci przeglądarki', () => {
    approveVisualization({ style: 'classic', image: 'data:image/png;base64,SELFIE' });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('clearSalonMatches wysyła zdarzenie lash:reset', () => {
    const handler = vi.fn();
    listen('lash:reset', handler);
    clearSalonMatches();
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
