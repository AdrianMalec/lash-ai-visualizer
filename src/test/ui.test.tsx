import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotFound from '@/pages/NotFound';
import { cn } from '@/lib/utils';

describe('cn – łączenie klas Tailwind', () => {
  it('scala klasy i rozwiązuje konflikty na korzyść ostatniej', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
    const hidden = false;
    expect(cn('text-sm', hidden && 'hidden', undefined, 'font-bold')).toBe('text-sm font-bold');
  });
});

describe('strona 404', () => {
  it('pokazuje komunikat i link do strony głównej oraz loguje ścieżkę', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<MemoryRouter initialEntries={['/nie-ma-takiej']}><NotFound /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: '404' })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('404'), '/nie-ma-takiej');
    spy.mockRestore();
  });
});
