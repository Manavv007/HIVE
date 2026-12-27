import { test, expect } from '@playwright/test'
const host = 'http://localhost:4174'
for (const [port, mode] of [
  [4174, 'mission'],
  [4174, 'field'],
  [4173, 'mission'],
  [4176, 'field'],
]) {
  test('isolated practice ' + port + ' ' + mode, async ({ page }) => {
    const origin = 'http://localhost:' + port
    await page.setViewportSize({ width: 320, height: 740 })
    const blocked = []
    await page.route('**/*', (route) => {
      const r = route.request(),
        url = new URL(r.url())
      if (url.origin !== origin || r.method() !== 'GET' || /^\/(api|runtime)\//.test(url.pathname)) {
        blocked.push(r.url())
        return route.abort()
      }
      return route.continue()
    })
    await page.goto(origin + '/?practice=' + mode)
    const cell = page.locator('.eyebrow')
    const first = await cell.innerText()
    if (mode === 'mission') {
      await page.getByRole('button', { name: 'Mark 2025 photo' }).press('Enter')
      await page.getByText('Slide to compare').click()
      await page.getByLabel('Compare this cell').press('End')
      await page.getByText('Changed', { exact: true }).click()
      await expect(page.getByRole('status')).toContainText('pin at 64, 64')
    } else {
      await expect(page.getByRole('img')).toBeVisible()
      await page.getByText('Roof visible', { exact: true }).click()
      await expect(page.getByRole('status')).toContainText('Roof visible')
    }
    await page.getByText('Try another cell').click()
    await expect(cell).not.toHaveText(first)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByText('Unsure', { exact: true }).click()
    await page.reload()
    await expect(cell).toHaveText(first)
    expect(blocked).toEqual([])
  })
}
test('an empty publisher still offers local practice without reserving work', async ({ page }) => {
  await page.route('**/api/availability', (r) =>
    r.fulfill({
      headers: { 'access-control-allow-origin': host },
      json: { issued: Date.now(), release: 'christchurch-roof-v2', open: { review: 0, compute: 0 } },
    }),
  )
  await page.goto(host)
  await page.getByRole('combobox', { name: 'Mission publisher' }).selectOption('mission')
  await page.getByRole('button', { name: 'View open tasks' }).click()
  await expect(page.getByText('No tasks are open right now.')).toBeVisible()
  await page.getByRole('link', { name: /Try a practice review/ }).click()
  await expect(page.getByRole('heading', { name: 'Try a review' })).toBeVisible()
})
