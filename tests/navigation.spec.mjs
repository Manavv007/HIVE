import { test, expect } from '@playwright/test'
const hub = 'http://localhost:4174'
test.use({ viewport: { width: 320, height: 720 } })
for (const [port, title, mode] of [
  [4173, 'Christchurch', 'mission'],
  [4174, 'Volunteer hub', 'mission'],
  [4175, 'Evidence', 'mission'],
  [4176, 'Pointe-Noire', 'field'],
]) {
  test('mobile navigation and private walkthrough from ' + title, async ({ page }) => {
    await page.goto('http://localhost:' + port)
    const menu = page.getByRole('button', { name: 'Menu', exact: true })
    await menu.click()
    await expect(page.locator('#sites [aria-current]')).toHaveText(title)
    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
    await menu.click()
    await page.getByText('Learn to review').click()
    await expect(page).toHaveURL(hub + '/?practice=' + mode + '&guide=1')
    const requests = []
    page.on('request', (r) => requests.push(r.url()))
    await expect(page.locator('h1')).toContainText('1 of 3')
    await page.getByText('Ready to choose').click()
    await expect(page.locator('h1')).toContainText('2 of 3')
    await page.getByRole('button', { name: 'Unsure' }).click()
    await expect(page.locator('h1')).toContainText('3 of 3')
    await expect(page.getByText('Find another task')).toHaveAttribute('href', hub + '/#match')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await page.getByText('Try another cell').click()
    await expect(page.locator('h1')).toContainText('1 of 3')
    expect(requests.filter((url) => url.includes('/api/') || !url.startsWith(hub + '/'))).toEqual([])
  })
}
test('leaving a rehearsal requires a choice', async ({ page }) => {
  await page.goto('/')
  await page.getByText('Create rehearsal room').click()
  await page.waitForURL(/room=/)
  await page.getByText('Start reviewing').click()
  const cell = page.getByRole('heading', { name: /^Cell [A-Z]\d+$/ })
  await expect(cell).toBeVisible()
  const exit = page.getByText('Exit rehearsal')
  page.once('dialog', (d) => d.dismiss())
  await exit.click()
  await expect(cell).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await exit.click()
  await expect(page).toHaveURL('http://localhost:4173/')
})
