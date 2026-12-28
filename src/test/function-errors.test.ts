import { describe, expect, it } from 'vitest';
import { functionErrorMessage } from '@/lib/function-errors';

const httpError = (status: number, body: unknown) => ({
  name: 'FunctionsHttpError',
  context: new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
});

describe('komunikaty błędów funkcji serwerowych', () => {
  it('pokazuje komunikat zwrócony przez funkcję', async () => {
    expect(await functionErrorMessage(httpError(403, { error: 'Konto wymaga akceptacji administratora' }), 'create-payment', 'x'))
      .toBe('Konto wymaga akceptacji administratora');
  });
  it('podpowiada uruchomienie funkcji, gdy nie ma z nimi połączenia', async () => {
    expect(await functionErrorMessage({ name: 'FunctionsFetchError', context: new TypeError('Failed to fetch') }, 'create-payment', 'x'))
      .toMatch(/functions:serve/);
  });
  it('rozpoznaje funkcję, której nie ma w uruchomionym serwerze', async () => {
    expect(await functionErrorMessage(httpError(404, { message: 'Function not found' }), 'create-checkout', 'x'))
      .toMatch(/create-checkout.*404/);
  });
  it('dokleja status i treść błędu bramki, np. odrzucony token', async () => {
    expect(await functionErrorMessage(httpError(401, { msg: 'Invalid JWT' }), 'create-payment', 'Nie udało się otworzyć płatności'))
      .toBe('Nie udało się otworzyć płatności (create-payment: HTTP 401, Invalid JWT)');
  });
  it('radzi sobie z odpowiedzią, która nie jest JSON-em', async () => {
    expect(await functionErrorMessage(httpError(502, 'Bad Gateway'), 'create-payment', 'Nie udało się otworzyć płatności'))
      .toBe('Nie udało się otworzyć płatności (create-payment: HTTP 502)');
  });
});
