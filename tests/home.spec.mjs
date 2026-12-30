import { test, expect } from '@playwright/test'
const host = 'http://localhost:4174'
test('mobile choices are visible and asking drafts without sending', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const outside = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== host || r.method() !== 'GET') outside.push(r.url())
  })
  await page.goto(host)
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  const choices = page.getByRole('group', { name: 'How would you like to help?' })
  await expect(choices.getByRole('link')).toHaveCount(3)
  await expect(choices).toBeInViewport({ ratio: 1 })
  const ai = choices.getByRole('link', { name: /Let AI/ })
  await ai.click()
  const draft = page.locator('#ns-input')
  await expect(draft).toHaveValue(/5 MB/)
  await draft.fill('Keep this question')
  await ai.click()
  await expect(draft).toHaveValue('Keep this question')
  expect(outside).toEqual([])
})
test('review follows the preview, compute stays in Christchurch and waits for consent', async ({
  page,
}) => {
  const writes = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && !r.url().endsWith('/api/rooms')) writes.push(r.url())
  })
  await page.goto(host + '/?private=never-forward')
  const choice = page.getByRole('link', { name: /Review aerial photos/ })
  await expect(choice).toHaveAttribute(
    'href',
    /^http:\/\/localhost:4173\/\?mb=5&seconds=60&release=christchurch-roof-v2$/,
  )
  await page.getByLabel('Mission publisher').selectOption('field')
  await expect(choice).toHaveAttribute('href', /^http:\/\/localhost:4176\/\?mb=5&seconds=60&release=/)
  await page.getByRole('link', { name: /Share computing power/ }).click()
  await expect(page).toHaveURL(/^http:\/\/localhost:4173\/.*mode=compute/)
  expect(await page.evaluate(() => document.referrer)).toBe('')
  const compute = page.getByRole('button', { name: /Share compute/ })
  await expect(compute).toHaveAttribute('aria-pressed', 'true')
  await page.getByText('Create rehearsal room').click()
  await expect(page.getByText('Room connected')).toBeVisible()
  await expect(compute).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Start computing')).toBeEnabled()
  expect(writes).toEqual([])
})
