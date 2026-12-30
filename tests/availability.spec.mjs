import { test, expect } from '@playwright/test'
test('field refresh explains empty, failed and reopened queues', async ({ page }) => {
  let available = 0,
    fail = false
  await page.route('**/api/state', async (route) => {
    if (fail) return route.fulfill({ status: 503 })
    const response = await route.fetch()
    const state = await response.json()
    state.open.review = available
    await route.fulfill({ response, json: state })
  })
  await page.goto('http://localhost:4176/')
  const refresh = page.getByRole('button', { name: 'Refresh availability' })
  await refresh.click()
  await expect(page.getByText(/No cells are open/)).toBeVisible()
  await expect(page.getByText('Find another task')).toHaveAttribute(
    'href',
    'http://localhost:4174/#match',
  )
  fail = true
  await refresh.click()
  await expect(page.getByText(/Could not check availability/)).toBeVisible()
  fail = false
  available = 2
  await refresh.click()
  await expect(page.getByRole('button', { name: 'Start image review' })).toBeEnabled()
})
