import { test, expect } from '@playwright/test'
test('shared rehearsal is repeatable and isolated', async ({ page, browser, request }) => {
  test.setTimeout(90000)
  const board = async (base = '/api') => (await (await request.get(base + '/state')).json()).tiles
  const before = await board()
  await page.goto('/')
  await page.getByText('Create rehearsal room').click()
  await page.waitForURL(/room=/)
  const link = page.url(),
    base = '/api/rooms/' + new URL(link).searchParams.get('room')
  await page.getByRole('button', { name: 'Invite' }).click()
  await expect(page.getByRole('link', { name: /Open mission/ })).toHaveAttribute('href', link)
  await page.keyboard.press('Escape')
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await phone.goto(link)
  const cells = await Promise.all(
    [page, phone].map(async (p) => {
      await p.getByText('Start reviewing').click()
      return p.getByRole('heading', { name: /^Cell [A-Z]\d+$/ }).innerText()
    }),
  )
  expect(cells[0]).not.toBe(cells[1])
  for (const p of [page, phone]) await p.getByText('Stop session').click()
  await phone.close()
  await page.getByText('Back to mission').click()
  await page.getByText('Share compute').click()
  await page.getByText('Start computing').click()
  await expect(page.getByText('No open tasks right now')).toBeVisible({ timeout: 40000 })
  expect((await board(base)).filter((t) => t.score != null)).toHaveLength(48)
  await page.getByText('Start fresh room').click()
  await page.waitForURL((u) => u.href !== link && u.searchParams.has('room'))
  await expect(page.getByText('Room connected')).toBeVisible()
  expect(await board()).toEqual(before)
  await page.goto('/?room=bad')
  await expect(page.getByText(/Invalid rehearsal link/)).toBeVisible()
})
