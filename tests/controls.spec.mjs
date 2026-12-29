import { test, expect } from '@playwright/test'

async function startCompute(page) {
  await page.goto('/')
  await page.getByText('Share compute').click()
  await page.getByText('Start computing').click()
}
async function idle(page) {
  const s = await page.evaluate(async () => await (await fetch('/api/state')).json())
  expect(s.active).toEqual([])
  expect(s.quarantined).toBe(0)
}

test('a stalled runtime times out before leasing and offers review without auto-start', async ({
  page,
}) => {
  await page.clock.install()
  let sessions = 0,
    leases = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/session')) sessions++
    if (r.url().endsWith('/api/lease')) leases++
  })
  await page.route('**/*.wasm', () => {})
  const pending = page.waitForRequest('**/*.wasm')
  await startCompute(page)
  await pending
  const stop = page.waitForResponse('**/api/stop')
  await page.clock.fastForward(16000)
  await expect(page.getByText(/Waiting for the CPU runtime download/)).toBeVisible()
  expect(leases).toBe(0)
  await page.clock.fastForward(40000)
  await stop
  await expect(page.getByText(/Setup timed out/)).toBeVisible()
  await page.getByText('Choose image review').click()
  await expect(page.getByText('Start reviewing')).toBeVisible()
  expect(sessions).toBe(1)
  expect(leases).toBe(0)
  await idle(page)
})

test('wrong model bytes never reach inference or claim a cell', async ({ page }) => {
  let leases = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/lease')) leases++
  })
  await page.route('**/roof.onnx', async (route) => {
    const original = await route.fetch()
    const body = await original.body()
    body[body.length - 1] ^= 1
    await route.fulfill({ response: original, body })
  })
  const stop = page.waitForResponse('**/api/stop')
  await startCompute(page)
  await stop
  await expect(page.getByText(/Local model failed/)).toBeVisible()
  expect(leases).toBe(0)
  await idle(page)
})

test('stop during CPU setup cancels work without claiming a cell', async ({ page }) => {
  await page.route('**/*.wasm', () => {})
  const pending = page.waitForRequest('**/*.wasm')
  await startCompute(page)
  await pending
  const stop = page.waitForResponse('**/api/stop')
  await page.getByText('Stop session').click()
  await stop
  await expect(page.getByText('Session stopped')).toBeVisible()
  await idle(page)
})

test('a short review lease expires visibly before the three-minute session', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByText('3 min', { exact: true }).click()
  await page.getByText('Start reviewing').click()
  await expect(page.getByText(/Cell expires/)).toBeVisible()
  const stop = page.waitForResponse('**/api/stop')
  await page.clock.fastForward(61000)
  await stop
  await expect(page.getByText(/Task time limit reached/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Unsure', exact: true })).toHaveCount(0)
  await idle(page)
})

test('damaged cached runtime is replaced, verified and reused on a new opt-in', async ({ page }) => {
  let downloads = 0
  page.on('request', (r) => {
    if (r.url().endsWith('.wasm')) downloads++
  })
  await page.goto('/')
  await page.evaluate(async () => {
    const cache = await caches.open('hive-cpu')
    await cache.put('/hive-cache/cpu-runtime', new Response('damaged'))
  })
  // Simulate an empty queue at lease time. No result should be recorded.
  await page.route('**/api/lease', (r) => r.fulfill({ json: { empty: true } }))
  for (const expected of ['false', 'true']) {
    await startCompute(page)
    await expect(page.getByTestId('worker-stats')).toHaveAttribute('data-reused', expected)
    expect(downloads).toBe(1)
  }
  await idle(page)
})

test('a slow CPU probe exits before the first lease', async ({ page }) => {
  await page.addInitScript(() => {
    // Deliver a deterministic slow probe without a CPU-intensive timing loop.
    window.Worker = class {
      constructor() {
        setTimeout(
          () =>
            this.onmessage({
              data: { ready: true, stats: { probeMs: 2100, setupMs: 2300, reused: false, bytes: null } },
            }),
          10,
        )
      }
      terminate() {}
    }
  })
  let claims = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/lease')) claims++
  })
  const stopped = page.waitForResponse('**/api/stop')
  await startCompute(page)
  await stopped
  await expect(page.getByText(/CPU check took over/)).toBeVisible()
  await expect(page.getByText('Choose image review')).toBeVisible()
  expect(claims).toBe(0)
  await idle(page)
})

test('session deadline still stops an active short review', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByText('30 sec', { exact: true }).click()
  await page.getByText('Start reviewing').click()
  await expect(page.getByRole('button', { name: 'Unsure', exact: true })).toBeVisible()
  const stop = page.waitForResponse('**/api/stop')
  await page.clock.fastForward(30001)
  await stop
  await expect(page.getByText('Time limit reached', { exact: true })).toBeVisible()
  await idle(page)
})
