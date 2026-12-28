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
        a.href = 'https://hive-mission.bhavsarmanav14.workers.dev/oneMinuteReview'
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

test('short sessions and retries preserve the time limit without calling any partner', async ({
  page,
}) => {
  const requests = []
  await page.goto('http://localhost:4174/')
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  await page.route('**/*', (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  const input = page.locator('#ns-input')
  const send = page.locator('#ns-send')
  const log = page.locator('#ns-msgs')
  await input.fill('I have 20 seconds. Can I participate in a normal volunteer session?')
  await input.press('Enter')
  await expect(log).toContainText('20 seconds is too short')
  await expect(log).toContainText('30 seconds')
  await log.evaluate((el) => {
    for (const [role, text] of [
      ['user', 'I have 5 MB. What can I review?'],
      ['bot', 'The agents did not finish within the 90 seconds each message gets.'],
    ]) {
      const node = document.createElement('div')
      node.className = 'ns-msg ' + role
      node.textContent = text
      el.append(node)
    }
  })
  await input.fill('try again')
  await send.click()
  await expect(input).toHaveValue('I have 5 MB. What can I review?')
  await expect(log).toContainText('Original question restored')
  await input.fill('Try that again')
  await send.click()
  await expect(log).toContainText('repeat the full question')
  expect(requests).toEqual([])
})
