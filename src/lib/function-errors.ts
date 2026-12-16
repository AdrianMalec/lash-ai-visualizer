/**
 * Zamienia błąd z `supabase.functions.invoke` na komunikat, z którego wiadomo, co poszło nie tak:
 * funkcja nie działa (brak `npm run functions:serve`), bramka odrzuciła żądanie albo funkcja zwróciła błąd.
 */
export async function functionErrorMessage(error: unknown, functionName: string, fallback: string) {
  const { name, context } = (error ?? {}) as { name?: string; context?: unknown };
  if (name === 'FunctionsFetchError') {
    return `Brak połączenia z funkcją ${functionName}. Sprawdź, czy działa \`npm run functions:serve\`.`;
  }
  if (context instanceof Response) {
    const body = await context.clone().json().catch(() => null) as Record<string, unknown> | null;
    if (typeof body?.error === 'string') return body.error;
    const detail = [body?.msg, body?.message].find(value => typeof value === 'string') as string | undefined;
    if (context.status === 404) {
      return `Funkcja ${functionName} nie jest uruchomiona (HTTP 404). Zrestartuj \`npm run functions:serve\`.`;
    }
    return `${fallback} (${functionName}: HTTP ${context.status}${detail ? `, ${detail}` : ''})`;
  }
  return fallback;
}
