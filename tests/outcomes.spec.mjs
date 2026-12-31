import { test, expect } from '@playwright/test'
test('public results separate findings from votes and wrap within a filter', async ({
  page,
  request,
}) => {
  const s = await (await request.get('/api/state')).json()
  for (const [i, verdict, finding] of [
    [0, 'confirmed', 'same'],
    [1, 'rejected'],
    [2, 'pending'],
    [3, 'confirmed', 'change'],
    [4, 'confirmed', 'change'],
  ]) {
    Object.assign(s.tiles[i], {
      reviewId: 'test' + i,
      vote: i === 3 ? 'same' : 'change',
      verdict,
      finding,
    })
  }
  s.seeds = [3, 4]
  await page.route('**/api/events', (r) =>
    r.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify(s) + '\n\n' }),
  )
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/')
  const section = page.getByRole('region', { name: 'Mapping outcomes' })
  await expect(section).toContainText('0.72 ha')
  await expect(section).toContainText('Volunteer response · Looks the same')
  await section.getByText('Previous area').click()
  await expect(section).toContainText('A5 · Change confirmed')
  await section.getByText('Next area').click()
  await expect(section).toContainText('A4 · Change confirmed')
  for (const [filter, label] of [
    ['Unchanged', 'A1 · Confirmed unchanged'],
    ['Rejected', 'A2 · Report rejected'],
    ['Awaiting review', 'A3 · Awaiting a curator'],
  ]) {
    await section.getByRole('button', { name: new RegExp(filter) }).click()
    await expect(section).toContainText(label)
    await expect(section.getByText('Next area')).toHaveCount(0)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
