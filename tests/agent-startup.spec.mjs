import { test, expect } from '@playwright/test'

test('slow agent startup exposes the real key and message controls together', async ({ page }) => {
  let release
  const hold = new Promise((resolve) => {
    release = resolve
  })
  let downloads = 0
  await page.route('**/runtime/index.js', async (route) => {
    downloads++
    await hold
    await route.continue()
  })
  await page.goto('http://localhost:4174/', { waitUntil: 'commit' })
  await expect(page.getByText('Loading browser agents…')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ask HIVE' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Open default publisher' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View open tasks' })).toBeEnabled()
  release()
  await page.waitForLoadState()
  await expect(page.getByRole('link', { name: 'Ask HIVE' })).toBeVisible()
  for (const id of ['key', 'apply', 'input', 'send']) {
    await expect(page.locator('#agent-app #ns-' + id)).toHaveCount(1)
  }
  expect(downloads).toBe(1)
})
