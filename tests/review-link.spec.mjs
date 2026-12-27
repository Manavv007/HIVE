import { test, expect } from '@playwright/test'
test('misspelled review URLs use the configured origin in both Markdown and plaintext', async ({
  page,
  context,
}) => {
  await page.goto('http://localhost:4174/')
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  const bad =
    'https://hive-mission.bhavnarmanav14.workers.dev/?mb=5&seconds=60&release=christchurch-roof-v2'
  const expected = await page.evaluate(async (bad) => {
    const log = document.querySelector('#ns-msgs')
    for (const rich of [false, true]) {
      const el = document.createElement('div')
      el.className = 'ns-msg bot ns-rich'
      if (rich) {
        const a = document.createElement('a')
        a.href = bad
        a.textContent = 'Start'
        el.append(a)
      } else el.textContent = 'Visit ' + bad + '.'
      log.append(el)
    }
    return (await import('/config.js')).links.reviewUrl
  }, bad)
  const links = page.locator('#ns-msgs a[data-review]')
  await expect(links).toHaveCount(2)
  for (const a of await links.all()) await expect(a).toHaveAttribute('href', expected)
  await expect(page.locator('#ns-msgs')).not.toContainText('bhavnarmanav14')
  const opened = context.waitForEvent('page')
  await links.last().click()
  const mission = await opened
  await expect(mission).toHaveURL(expected)
  await expect(mission.getByText('Start reviewing')).toBeVisible()
})
