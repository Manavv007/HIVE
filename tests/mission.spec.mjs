import { test, expect } from '@playwright/test'

test('phone review, curator gate and GeoJSON with no model download', async ({ page }) => {
  const models = []
  page.on('request', (r) => {
    if (/\.wasm|\.onnx|inference-/.test(r.url())) models.push(r.url())
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  await page.getByText('Start reviewing').click()
  const cell = await page.getByRole('heading', { name: /^Cell [A-Z]\d+$/ }).innerText()
  await page.getByText('Changed', { exact: true }).click()
  await expect(page.getByText(/1 RECORDED/i)).toBeVisible()
  await page.getByText('Stop session').click()
  await expect(page.getByRole('heading', { name: 'You reviewed 1 area' })).toBeVisible()
  const geo = () => page.evaluate(async () => await (await fetch('/api/export')).json())
  expect((await geo()).features).toHaveLength(0)
  const saved = page.getByRole('region', { name: 'Your saved work' })
  await expect(saved).toContainText('Awaiting a curator')
  await saved.getByRole('button', { name: /Inspect/ }).click()
  await expect(page.getByRole('dialog', { name: cell })).toBeVisible()
  await expect(page.getByText(/A curator must confirm/)).toBeVisible()
  await page.getByText('Curator decision').click()
  await page.getByLabel('Curator key').fill('wrong')
  await page.getByText('Save decision').click()
  await expect(page.getByText('Curator access required')).toBeVisible()
  await page.getByLabel('Curator key').fill('local-test-only')
  await page.getByText('Save decision').click()
  await expect(page.getByText('Decision recorded')).toBeVisible()
  expect((await geo()).features).toHaveLength(1)
  await expect(page.getByRole('dialog').getByText('Change confirmed', { exact: true })).toBeVisible()
  await expect(page.getByText('Download all confirmed areas')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(saved).toContainText('Change confirmed')
  for (const [decision, status] of [
    ['same', 'Confirmed unchanged'],
    ['rejected', 'Report rejected'],
    ['pending', 'Awaiting a curator'],
  ]) {
    await saved.getByRole('button', { name: /Inspect/ }).click()
    await page.getByText('Curator decision').click()
    await page.getByLabel('Decision', { exact: true }).selectOption(decision)
    await page.getByLabel('Curator key').fill('local-test-only')
    await page.getByText('Save decision').click()
    await expect(page.getByText('Decision recorded')).toBeVisible()
    await expect(saved).toContainText(status)
    await expect(page.getByText('Download all confirmed areas')).toHaveCount(0)
    expect((await geo()).features).toHaveLength(0)
    await page.keyboard.press('Escape')
  }
  expect(models).toEqual([])
})
test('two real workers complete distinct tasks with reproducible CPU results', async ({ browser }) => {
  const pages = await Promise.all([browser.newPage(), browser.newPage()])
  const claims = [new Set(), new Set()]
  try {
    await Promise.all(
      pages.map(async (p, i) => {
        p.on('response', async (r) => {
          if (r.url().endsWith('/api/result')) {
            const body = await r.json()
            if (body.status === 'recorded') claims[i].add(body.tile)
          }
        })
        await p.goto('http://localhost:4173/')
        await p.getByText('Share compute').click()
      }),
    )
    await Promise.all(pages.map((p) => p.getByText('Start computing').click()))
    for (const p of pages)
      await expect(p.getByText('No open tasks right now')).toBeVisible({ timeout: 20000 })
    expect(claims[0].size).toBeGreaterThan(0)
    expect(claims[1].size).toBeGreaterThan(0)
    expect(claims[0].size + claims[1].size).toBe(48)
    expect(new Set([...claims[0], ...claims[1]]).size).toBe(48)
    const s = await pages[0].evaluate(async () => await (await fetch('/api/state')).json())
    expect(s.quarantined).toBe(0)
    const page = pages[0]
    await page.getByText('Show roof outlines').click()
    await expect(page.locator('.scene .outlines')).toHaveCount(3)
    await page.getByLabel('View B3', { exact: true }).click()
    await expect(page.getByText('Predicted roof cover', { exact: true })).toBeVisible()
    await expect(page.locator('dialog .outlines')).toHaveCount(3)
    await page.keyboard.press('Escape')
    const candidates = await page.evaluate(async () => await (await fetch('/api/candidates')).json())
    expect(candidates.features.every((f) => f.properties.status === 'unverified')).toBe(true)
    expect(new Set(candidates.features.map((f) => f.properties.kind))).toEqual(
      new Set(['before', 'after', 'unmatched']),
    )
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await page.reload()
    await page.getByText('Show roof outlines').click()
    await expect(page.locator('.scene .outlines')).toHaveCount(3)
    await page.getByText('Start reviewing').click()
    await expect(page.getByRole('button', { name: 'Unsure', exact: true })).toBeVisible()
    await expect(page.locator('.outlines')).toHaveCount(0)
    await expect(page.getByLabel('View B3', { exact: true })).toBeDisabled()
    await page.getByText('Stop session').click()
    await expect(page.locator('.scene .outlines')).toHaveCount(3)
    expect(s.tiles.filter((t) => t.score != null)).toHaveLength(48)
  } finally {
    await Promise.all(pages.map((p) => p.close()))
  }
})
test('hidden tab releases outstanding review and sends no further claims', async ({ page }) => {
  await page.goto('/')
  await page.getByText('Start reviewing').click()
  await expect(page.getByRole('button', { name: 'Unsure', exact: true })).toBeVisible()
  const stopped = page.waitForResponse((r) => r.url().endsWith('/api/stop'))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await stopped
  await expect(page.getByText(/Stopped when/)).toBeVisible()
  const state = await page.evaluate(async () => await (await fetch('/api/state')).json())
  expect(state.active).toEqual([])
})
test('host embed needs a click and limits its landing page to review', async ({ page }) => {
  const requests = []
  page.on('request', (r) => {
    if (r.url().startsWith('http://localhost:4173/')) requests.push(r.url())
  })
  await page.goto('http://localhost:4174/example.html')
  expect(requests).toEqual([])
  await page.getByText('Open a Christchurch image review').click()
  await expect(page.getByRole('button', { name: /Share compute/ })).toBeDisabled()
  expect(requests.some((u) => u.endsWith('/session'))).toBe(false)
})
