import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api, { ApiError, apiRequest } from './api.js';

function mockResponse({ status = 200, ok = true, body = '' } = {}) {
  return {
    status,
    ok,
    text: vi.fn().mockResolvedValue(body),
  };
}

describe('shared API client', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(mockResponse({ body: '{"status":"ok"}' }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('normalizes API paths and uses the helper method for each HTTP verb', async () => {
    await api.get('/api/spaces');
    await api.post('transactions', { amount: '12.00' });
    await api.put('/categories/category-id', { name: 'Updated' });
    await api.patch('/spaces/space-id/archive');
    await api.delete('/budgets/budget-id');

    expect(fetchMock.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['/api/spaces', 'GET'],
      ['/api/transactions', 'POST'],
      ['/api/categories/category-id', 'PUT'],
      ['/api/spaces/space-id/archive', 'PATCH'],
      ['/api/budgets/budget-id', 'DELETE'],
    ]);
  });

  it('sends JSON headers and serializes object request bodies', async () => {
    await api.post('/transactions', {
      type: 'expense',
      amount: '25.50',
    });

    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers.get('Content-Type')).toBe('application/json');
    expect(options.body).toBe('{"type":"expense","amount":"25.50"}');
  });

  it('preserves a caller content type and leaves FormData unencoded by the helper', async () => {
    const customBody = { raw: 'value' };
    await apiRequest('/custom-body', {
      method: 'POST',
      body: JSON.stringify(customBody),
      headers: { 'Content-Type': 'application/vnd.spendwise+json' },
    });

    let options = fetchMock.mock.calls[0][1];
    expect(options.headers.get('Content-Type')).toBe('application/vnd.spendwise+json');
    expect(options.body).toBe(JSON.stringify(customBody));

    const formData = new FormData();
    formData.append('attachment', 'test payload');
    await api.post('/upload', formData);

    options = fetchMock.mock.calls[1][1];
    expect(options.body).toBe(formData);
    expect(options.headers.has('Content-Type')).toBe(false);
  });

  it('includes session credentials by default and forwards request-specific options and headers', async () => {
    await api.get('/me');
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include');

    const controller = new AbortController();
    await api.get('/spaces', {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      headers: { 'X-Test-Request': 'api-client-test' },
      method: 'DELETE',
    });

    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/spaces');
    expect(options).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
    expect(options.headers.get('X-Test-Request')).toBe('api-client-test');
  });

  it('parses successful JSON responses', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({ body: '{"status":"ok","items":[1,2]}' })
    );

    await expect(api.get('/items')).resolves.toEqual({ status: 'ok', items: [1, 2] });
  });

  it('returns null for an empty response and wraps successful non-JSON text as a message', async () => {
    fetchMock
      .mockResolvedValueOnce(mockResponse({ body: '' }))
      .mockResolvedValueOnce(mockResponse({ body: 'Created' }));

    await expect(api.get('/empty')).resolves.toBeNull();
    await expect(api.get('/text')).resolves.toEqual({ message: 'Created' });
  });

  it('throws ApiError with status, server message, and validation errors', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({
        status: 422,
        ok: false,
        body: JSON.stringify({
          status: 'error',
          message: 'Amount must be greater than zero',
          errors: [{ field: 'amount', message: 'Amount must be greater than zero' }],
        }),
      })
    );

    await expect(api.post('/transactions', { amount: '0' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: 'Amount must be greater than zero',
      errors: [{ field: 'amount', message: 'Amount must be greater than zero' }],
    });
  });

  it('represents unauthorized responses as ApiError with the server message', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({
        status: 401,
        ok: false,
        body: JSON.stringify({ status: 'error', message: 'Authentication required' }),
      })
    );

    await expect(api.get('/me')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Authentication required',
    });
  });

  it('uses the generic status message for a non-JSON error response', async () => {
    fetchMock.mockResolvedValueOnce(
      mockResponse({ status: 503, ok: false, body: 'Service unavailable' })
    );

    await expect(api.get('/health')).rejects.toMatchObject({
      status: 503,
      message: 'Service unavailable',
    });
  });

  it('preserves query strings and URL encoding supplied by the caller', async () => {
    const query = new URLSearchParams({
      space_id: 'space id/with slash',
      month: '2053-07',
    });
    await api.get(`/budgets?${query.toString()}`);

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/budgets?space_id=space+id%2Fwith+slash&month=2053-07'
    );
  });

  it('propagates network failures without converting them to HTTP errors', async () => {
    const networkError = new TypeError('Network request failed');
    fetchMock.mockRejectedValueOnce(networkError);

    await expect(api.get('/transactions')).rejects.toBe(networkError);
    expect(networkError).not.toBeInstanceOf(ApiError);
  });
});
