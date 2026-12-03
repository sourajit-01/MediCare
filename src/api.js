export async function api(path, options = {}) {
  const { body, ...request } = options;
  const form = body instanceof FormData;
  const response = await fetch('/api'+path, {
    credentials:'same-origin', ...request,
    headers:body && !form ? { 'Content-Type':'application/json' } : undefined,
    body:body && !form ? JSON.stringify(body) : body
  });
  if (response.status===204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.error || 'Unable to connect. Please try again.'), { status:response.status });
  return data;
}
