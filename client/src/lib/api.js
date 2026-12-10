export class ApiError extends Error {
  constructor(status, message, errors = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    if (errors !== undefined) {
      this.errors = errors;
    }
  }
}

function normalizeApiPath(path) {
  if (path.startsWith('/api/')) {
    return path;
  }
  if (path.startsWith('/')) {
    return `/api${path}`;
  }
  return `/api/${path}`;
}

export async function apiRequest(path, options = {}) {
  const { body, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  const config = {
    credentials: 'include',
    ...rest,
    headers,
  };

  if (body !== undefined) {
    if (body instanceof FormData) {
      config.body = body;
    } else {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      config.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
  }

  const response = await fetch(normalizeApiPath(path), config);
  const text = await response.text();

  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.message || `Request failed with status ${response.status}`,
      data?.errors
    );
  }

  return data;
}

export const api = {
  get: (path, options) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options) =>
    apiRequest(path, { ...options, method: 'POST', body }),
  put: (path, body, options) =>
    apiRequest(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) =>
    apiRequest(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) =>
    apiRequest(path, { ...options, method: 'DELETE' }),
};

export default api;
