import { test, expect } from '@playwright/test'
const host = 'http://localhost:4174'
async function visit(page) {
  await page.goto(host + '/?private=sentinel')
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  const card = page.getByRole('region', { name: 'Find my task' })
  return {
    card,
    go: card.getByRole('button', { name: 'Check and recommend' }),
    data: card.getByLabel('Task data (MB)'),
    seconds: card.getByLabel('Seconds'),
    cpu: card.getByRole('checkbox'),
  }
}
test('real queues, local limits and CPU opt-in never start a task', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const outside = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== host || r.method() !== 'GET') outside.push(r)
  })
  const { card, go, data, seconds, cpu } = await visit(page)
  await seconds.fill('20')
  await expect(go).toBeDisabled()
  await seconds.fill('60')
  await data.fill('4')
  await expect(go).toBeDisabled()
  expect(outside).toHaveLength(0)
  await data.fill('50')
  await go.click()
  await expect(card.getByText('Compare two aerial photos')).toBeVisible()
  expect(outside).toHaveLength(2)
  await seconds.fill('30')
  await expect(card.getByText('Open review')).toHaveCount(0)
  await cpu.check()
  await go.click()
  await expect(card.getByText('Open compute')).toHaveAttribute(
    'href',
    /^http:\/\/localhost:4173\/\?mb=50&seconds=30&release=christchurch-roof-v2&mode=compute$/,
  )
  expect(outside).toHaveLength(3)
  for (const r of outside) {
    expect(r.method()).toBe('GET')
    expect(r.url()).toMatch(/^http:\/\/localhost:417[36]\/api\/availability$/)
    const headers = await r.allHeaders()
    expect(headers.cookie || headers.authorization || headers.referer).toBeFalsy()
  }
  await card.getByText(/Draft a question/).click()
  await expect(page.locator('#ns-input')).toHaveValue(/30 seconds and 50 MB.*CPU/)
  expect(outside).toHaveLength(3)
})
test('unavailable is unknown, expired results disappear, alternate project remains usable', async ({
  page,
}) => {
  await page.route('http://localhost:4173/api/availability', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': host },
      json: { open: { review: 999, compute: 0 }, issued: Date.now(), release: 'wrong' },
    }),
  )
  const { card, go } = await visit(page)
  await go.click()
  await expect(card.getByText('Open review')).toHaveAttribute('href', /^http:\/\/localhost:4176\//)
  await expect(card).toContainText('Christchurch · availability unknown')
  await page.clock.install()
  await go.click()
  await expect(card.getByText('Open review')).toBeVisible()
  await page.clock.fastForward(32000)
  await expect(card).toContainText('Counts expired')
  await expect(card.getByText('Open review')).toHaveCount(0)
})
test('empty queues explain practice and late reports cannot restore a match', async ({ page }) => {
  let delayed = false,
    release
  const hold = new Promise((r) => (release = r))
  await page.route('**/api/availability', async (route) => {
    const r = await route.fetch(),
      body = await r.json()
    if (delayed) await hold
    else body.open = { review: 0, compute: 0 }
    await route.fulfill({ response: r, json: body }).catch(() => {})
  })
  const { card, go, data } = await visit(page)
  await go.click()
  await expect(card).toContainText('No matching public tasks')
  await expect(card.getByText('Practice without submitting')).toBeVisible()
  delayed = true
  const pending = page.waitForRequest('**/api/availability')
  await go.click()
  await pending
  await data.fill('1')
  release()
  await expect(card).toContainText('Review needs 5 MB')
  await expect(card.getByText('Open review')).toHaveCount(0)
})
test('configured preview breaks ties and CPU fallback explains the budget', async ({ page }) => {
  const { card, go, cpu } = await visit(page)
  await page.getByLabel('Mission publisher').selectOption('field')
  await cpu.check()
  await go.click()
  await expect(card).toContainText('CPU checks need 50 MB')
  await expect(card.getByText('Open review')).toHaveAttribute('href', /^http:\/\/localhost:4176\//)
  await page.getByLabel('Mission publisher').selectOption('mission')
  await expect(card.getByText('Open review')).toHaveCount(0)
})
test('failed or redirected lookups never yield a task link', async ({ page }) => {
  const leaked = []
  await page.route('**/untrusted', (r) => {
    leaked.push(r.request().url())
    return r.abort()
  })
  await page.route('**/api/availability', (r) =>
    r.fulfill({
      status: 302,
      headers: { location: host + '/untrusted', 'access-control-allow-origin': host },
    }),
  )
  const { card, go } = await visit(page)
  await go.click()
  await expect(card).toContainText('Could not verify availability')
  await expect(card.getByText('Open review')).toHaveCount(0)
  expect(leaked).toEqual([])
})
