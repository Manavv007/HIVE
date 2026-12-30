import { test, expect } from '@playwright/test'
test('survey preview and draft stay on the host until permission', async ({ page }) => {
  const outside = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== 'http://localhost:4174') outside.push(r.url())
  })
  await page.goto('http://localhost:4174/')
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  const select = page.getByRole('combobox', { name: 'Mission publisher' })
  await select.selectOption('mission')
  const slider = page.getByLabel('Compare Christchurch surveys')
  await slider.press('ArrowLeft')
  await expect(slider).toHaveValue('50')
  await select.selectOption('field')
  await expect(slider).toHaveCount(0)
  const atlas = page.getByAltText(/Pointe-Noire roofs/)
  await expect.poll(() => atlas.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'My data budget' }).click()
  const draft = page.locator('#ns-input')
  await expect(draft).toHaveValue(/5 MB/)
  await page.getByRole('button', { name: 'Device requirements' }).click()
  await expect(draft).toHaveValue(/5 MB/)
  expect(outside).toEqual([])
})
test('comparing a cell preserves an optional pin without submitting it', async ({ page }) => {
  await page.goto('/?mb=5')
  await page.getByText('Start reviewing').click()
  await page.getByRole('button', { name: 'Mark 2025 photo' }).press('Enter')
  await page.getByText('Slide to compare').click()
  await page.getByLabel('Compare this cell').press('End')
  await expect(page.getByLabel('Compare this cell')).toHaveValue('100')
  await page.getByText('Side by side', { exact: true }).click()
  await expect(page.getByText(/Pin on 2025 · 64, 64/)).toBeVisible()
  await page.getByText('Stop session').click()
  await expect(page.getByRole('heading', { name: 'No confirmed results yet' })).toBeVisible()
})

test('the guide runs its budget tool without chat or publisher contact', async ({ page }) => {
  const requests = []
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== 'http://localhost:4174' || r.method() !== 'GET')
      requests.push(r.url())
  })
  await page.goto('http://localhost:4174/')
  const panel = page.getByRole('region', { name: 'Local budget check' })
  const field = process.env.HIVE_PUBLISHER === 'field'
  for (const [mb, expected] of [
    [1, 'at least 5 MB'],
    [5, field ? 'one photo' : 'Compare two aerial photos'],
    [50, field ? 'one photo' : 'local CPU'],
  ]) {
    await panel.getByRole('button', { name: 'Try ' + mb + ' MB', exact: true }).click()
    await expect(panel.getByRole('status')).toContainText(expected)
  }
  expect(requests).toEqual([])
})
