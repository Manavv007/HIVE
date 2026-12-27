import { test, expect } from '@playwright/test'
test('mission rejects malformed and oversized grants without echoing private fields', async ({
  request,
}) => {
  const headers = { origin: 'http://localhost:4173', 'content-type': 'application/json' }
  for (const [data, status] of [
    ['[]', 400],
    ['{', 400],
    [{ mode: 'é'.repeat(1024) }, 413],
    [{ mode: 'review', mb: 5, seconds: 60, email: 'private' }, 400],
  ]) {
    const response = await request.post('/api/session', { headers, data })
    expect(response.status()).toBe(status)
    expect(response.headers()['cache-control']).toBe('no-store')
    expect(await response.text()).not.toContain('private')
  }
})
