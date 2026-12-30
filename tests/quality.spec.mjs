import { test, expect } from '@playwright/test'

test('narrow-screen accessibility scan of all four sites and standalone card', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript({ path: 'node_modules/axe-core/axe.min.js' })
  for (const path of ['4173/', '4174/', '4175/', '4176/', '4174/starter.html']) {
    await page.goto('http://localhost:' + path)
    if (path.endsWith('/')) await expect(page.getByText('Browser agents ready')).toBeVisible()
    else await expect(page.getByRole('combobox')).toBeEnabled()
    const issues = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
        })
      ).violations.map((v) => [v.id, v.nodes[0].target]),
    )
    expect(issues, path).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})
test('keyboard review, no automatic third-party requests or stored review identifiers', async ({
  page,
}) => {
  const urls = []
  page.on('request', (r) => urls.push(r.url()))
  const response = await page.goto('/?mb=5')
  expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  const start = page.getByText('Start reviewing')
  await expect(start).toBeEnabled()
  await start.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: /Review cell/ })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText(/Pin on .*65, 64/)).toBeVisible()
  await page.getByText('Stop session').click()
  expect(
    urls.every(
      (u) => new URL(u).origin === 'http://localhost:4173' && !/\.wasm|\.onnx|\/runtime\//.test(u),
    ),
  ).toBe(true)
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
})
test('mismatched acknowledgement never gives credit', async ({ page }) => {
  await page.route('**/api/result', (r) =>
    r.fulfill({ json: { status: 'recorded', tile: 1, id: 'wrong' } }),
  )
  await page.goto('/?mb=5')
  await page.getByText('Start reviewing').click()
  await page.getByText('Unsure', { exact: true }).click()
  await expect(page.getByText(/Receipt unknown/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No confirmed results yet' })).toBeVisible()
})
test('insufficient budget and invalid publisher report never start work', async ({ page }) => {
  await page.goto('/?mb=1')
  await expect(page.getByText(/at least 5 MB/)).toBeVisible()
  await expect(page.getByText('Start reviewing')).toHaveCount(0)
  await page.route('**/api/events', (r) =>
    r.fulfill({ contentType: 'text/event-stream', body: 'data: {}\n\n' }),
  )
  await page.goto('/?mb=5')
  await expect(page.getByText('Start reviewing')).toBeDisabled()
})

test('host budget tool handles 40 boundary inputs without granting work', async ({ page }) => {
  await page.goto('http://localhost:4174/')
  const cases = [
    undefined,
    0,
    0.1,
    1,
    2,
    3,
    4,
    4.99,
    4.999,
    4.9999,
    5,
    5.001,
    6,
    7,
    8,
    9,
    10,
    12,
    15,
    20,
    25,
    30,
    35,
    40,
    45,
    48,
    49,
    49.1,
    49.99,
    49.999,
    50,
    50.01,
    51,
    60,
    75,
    80,
    100,
    500,
    1000,
    100000,
  ]
  const results = await page.evaluate(async (budgets) => {
    const { registerActions } = await import('/actions.js')
    let tool
    registerActions({
      register(action) {
        tool = action
      },
    })
    if (tool.effect !== 'read') throw Error('Expected read only')
    return Promise.all(budgets.map(async (mb) => (await tool.execute({ mb })).fits))
  }, cases)
  for (let i = 0; i < 40; i++)
    expect(results[i]).toEqual(
      i === 0
        ? ['ask for budget']
        : i < 10
          ? []
          : i < 30 || process.env.HIVE_PUBLISHER === 'field'
            ? ['review']
            : ['review', 'compute'],
    )
})
test('publisher redirect cannot forward the lookup to another origin', async ({ page }) => {
  const { createServer } = await import('node:http')
  let forwarded = false,
    contacted = false
  const server = createServer((req, res) => {
    if (req.url === '/api/availability') {
      contacted = true
      res.writeHead(302, { location: '/other', 'Access-Control-Allow-Origin': 'http://localhost:4174' })
    } else forwarded = true
    res.end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const origin = 'http://127.0.0.1:' + server.address().port
    await page.route('**/trust.js', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: 'export const trusted=' + JSON.stringify([origin]),
      }),
    )
    await page.route('**/publishers.json', (r) =>
      r.fulfill({
        json: {
          selected: 'test',
          publishers: { test: { title: 'Test', survey: '2025', release: 'test', origin } },
        },
      }),
    )
    await page.goto('http://localhost:4174/starter.html')
    await page.getByRole('button', { name: 'View open tasks' }).click()
    await expect(page.getByRole('status')).toHaveText(/Could not reach/, { timeout: 9000 })
    expect(contacted).toBe(true)
    expect(forwarded).toBe(false)
  } finally {
    server.close()
  }
})

test('one-minute review link respects the budget and never starts work', async ({ page }) => {
  await page.goto('http://localhost:4174/')
  const links = await page.evaluate(async () => {
    const { registerActions } = await import('/actions.js')
    let tool
    registerActions({
      register(action) {
        tool = action
      },
    })
    return Promise.all([4, 5].map(async (mb) => (await tool.execute({ mb })).oneMinuteReviewUrl))
  })
  expect(links[0]).toBeFalsy()
  const url = new URL(links[1])
  expect(url.searchParams.get('mb')).toBe('5')
  expect(url.searchParams.get('seconds')).toBe('60')
  const field = process.env.HIVE_PUBLISHER === 'field'
  expect(url.origin).toBe(field ? 'http://localhost:4176' : 'http://localhost:4173')
  expect(url.searchParams.get('release')).toBe(
    (await (await page.request.get('http://localhost:4174/publishers.json')).json()).publishers[
      field ? 'field' : 'mission'
    ].release,
  )
  const writes = []
  page.on('request', (r) => {
    if (r.method() === 'POST') writes.push(r.url())
  })
  await page.goto(url.href)
  await expect(page.getByRole('button', { name: /Start reviewing|Start image review/i }).first()).toBeVisible()
  expect(writes).toEqual([])
})
