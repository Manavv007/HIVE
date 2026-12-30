import { test, expect } from '@playwright/test'
const host = 'http://localhost:4174',
  field = 'http://localhost:4176',
  mission = 'http://localhost:4173'
test('clean host changes publishers without sharing context or starting work', async ({
  page,
  context,
  request,
}) => {
  const traffic = []
  await context.addCookies([{ name: 'secret', value: 'private-sentinel', url: host }])
  page.on('request', (r) => {
    if (r.url().startsWith(field) || r.url().startsWith(mission)) traffic.push(r)
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(host + '/starter.html?private=private-sentinel')
  const select = page.getByRole('combobox'),
    check = page.getByRole('button', { name: 'View open tasks' })
  await expect(select).toBeEnabled()
  expect(traffic).toHaveLength(0)
  await select.selectOption('mission')
  await check.click()
  const open = page.getByText('Open image review')
  await expect(open).toHaveAttribute('href', /^http:\/\/localhost:4173/)
  await select.selectOption('field')
  await expect(open).toBeHidden()
  expect(traffic).toHaveLength(1)
  await check.click()
  await expect(open).toHaveAttribute('href', /^http:\/\/localhost:4176/)
  expect(traffic).toHaveLength(2)
  for (const r of traffic) {
    const headers = await r.allHeaders()
    expect(new URL(r.url()).pathname).toBe('/api/availability')
    expect(headers.cookie || headers.referer || headers.authorization).toBeFalsy()
    expect(JSON.stringify([r.url(), headers, r.postData()])).not.toContain('private-sentinel')
  }
  await open.click()
  await expect(page.getByRole('heading', { name: 'Pointe-Noire' })).toBeVisible()
  const begin = page.getByText('Start image review')
  await expect(begin).toBeVisible()
  expect(traffic.some((r) => r.method() === 'POST' || r.url().includes('atlas.webp'))).toBe(false)
  await begin.click()
  await expect(page.getByText('Roof visible', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByText('Roof visible', { exact: true }).click()
  await expect(page.getByText(/Observation saved/)).toBeVisible()
  await expect(page.getByText(/Observation saved/)).toContainText('Photo 1 · Roof visible')
  const fc = await (await request.get(field + '/api/observations')).json()
  expect(fc.features[0].properties).toMatchObject({ observation: 'visible', status: 'unverified' })
  expect(
    (await request.get(field + '/api/availability', { headers: { origin: mission } })).status(),
  ).toBe(403)
  expect(
    (await request.post(field + '/api/review', { headers: { origin: host }, data: {} })).status(),
  ).toBe(403)
  await page.goto(field + '/?release=old')
  await expect(page.getByText(/Mission changed/)).toBeVisible()
  await expect(begin).toHaveCount(0)
})
test('host refuses stale reports, wrong releases, empty queues and unaffordable work', async ({
  page,
}) => {
  let report = {}
  await page.route(mission + '/api/availability', (r) =>
    r.fulfill({
      json: {
        release: 'christchurch-roof-v2',
        issued: Date.now(),
        open: { review: 3, compute: 0 },
        ...report,
      },
      headers: { 'Access-Control-Allow-Origin': host },
    }),
  )
  await page.goto(host + '/starter.html')
  await page.getByRole('combobox').selectOption('mission')
  for (const [body, message] of [
    [{ issued: Date.now() - 60000 }, /Stale/],
    [{ release: 'wrong' }, /Stale/],
    [{ open: { review: 0, compute: 1 } }, /exceed/],
    [{ open: { review: 0, compute: 0 } }, /No tasks/],
  ]) {
    report = body
    await page.getByRole('button', { name: 'View open tasks' }).click()
    await expect(page.getByRole('status')).toHaveText(message)
    await expect(page.getByText('Open image review')).toBeHidden()
  }
})
test('untrusted publisher never gets contacted', async ({ page }) => {
  let contacted = false
  await page.route('https://not-approved.invalid/**', (r) => {
    contacted = true
    return r.abort()
  })
  await page.route(host + '/publishers.json', async (r) => {
    const json = await (await r.fetch()).json()
    json.publishers.field.origin = 'https://not-approved.invalid'
    await r.fulfill({ json })
  })
  await page.goto(host + '/starter.html')
  await expect(page.getByRole('status')).toHaveText(/untrusted/)
  await expect(page.getByRole('button', { name: 'View open tasks' })).toBeDisabled()
  expect(contacted).toBe(false)
})

test('an old publisher cannot restore its proposal after a switch', async ({ page }) => {
  let finish
  const held = new Promise((resolve) => {
    finish = resolve
  })
  let received
  const started = new Promise((resolve) => {
    received = resolve
  })
  await page.route(mission + '/api/availability', async (r) => {
    received()
    await held
    await r.fulfill({
      json: { release: 'christchurch-roof-v2', issued: Date.now(), open: { review: 7, compute: 0 } },
      headers: { 'Access-Control-Allow-Origin': host },
    })
  })
  await page.goto(host + '/starter.html')
  const picker = page.getByRole('combobox')
  await picker.selectOption('mission')
  await page.getByRole('button', { name: 'View open tasks' }).click()
  await started
  await picker.selectOption('field')
  await page.getByRole('button', { name: 'View open tasks' }).click()
  const open = page.getByText('Open image review')
  await expect(open).toHaveAttribute('href', /^http:\/\/localhost:4176/)
  finish()
  await page.waitForLoadState('networkidle')
  await expect(open).toHaveAttribute('href', /^http:\/\/localhost:4176/)
})
test('corrupted photos are rejected before claiming a review', async ({ page }) => {
  const posts = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await page.route(field + '/release/atlas.webp', (r) => r.fulfill({ body: 'damaged' }))
  await page.goto(field + '/')
  await page.getByText('Start image review').click()
  await expect(page.getByText('Photo verification failed.')).toBeVisible()
  expect(posts).toEqual([])
})

test('the match report uses one public read and expires with its offer', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.clock.install()
  const reads = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== host) reads.push([r.method(), r.url()])
  })
  await page.goto(host)
  const select = page.getByRole('combobox', { name: 'Mission publisher' })
  const check = page.getByRole('button', { name: 'View open tasks' })
  const summary = page.getByText('How HIVE checked this match')
  await select.selectOption('mission')
  await expect(summary).toBeHidden()
  await check.click()
  await summary.click()
  const details = page.locator('hive-missions details')
  await expect(details).toContainText('localhost:4173')
  await expect(details).toContainText('needs 50 MB')
  await expect(details).toContainText('christchurch-roof-v2')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await select.selectOption('field')
  await expect(summary).toBeHidden()
  await expect(details).not.toContainText('localhost:4173')
  await check.click()
  await summary.click()
  await expect(details).toContainText('localhost:4176')
  await expect(details).not.toContainText('needs 50 MB')
  await page.clock.fastForward(31000)
  await expect(summary).toBeHidden()
  await expect(page.getByText('Availability expired. Check again.')).toBeVisible()
  expect(reads).toEqual([
    ['GET', mission + '/api/availability'],
    ['GET', field + '/api/availability'],
  ])
})

test('a mismatched observation receipt cannot credit a field review', async ({ page }) => {
  await page.goto(field)
  await page.getByText('Start image review').click()
  await page.getByText('Roof visible', { exact: true }).waitFor()
  await page.route('**/api/review', async (route) => {
    if (route.request().postDataJSON().action === 'vote')
      return route.fulfill({ json: { tile: 999, vote: 'visible' } })
    return route.continue()
  })
  await page.getByText('Roof visible', { exact: true }).click()
  await expect(page.getByText(/Could not confirm the save/)).toBeVisible()
  await expect(page.getByText(/Observation saved/)).toHaveCount(0)
  await page.getByText('Stop review').click()
})
