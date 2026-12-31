import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'

test('lost acknowledgement, pinned report, curator gate, offline evidence and undo', async ({
  page,
}) => {
  test.setTimeout(60000)
  const child = spawn(process.execPath, ['server/start.mjs'], {
    env: { ...process.env, HIVE_DB: ':memory:', PORT: '4473', CURATOR_KEY: 'evidence-test-only' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw Error('Server unavailable')
      }),
    ])
    await page.goto('http://localhost:4473/')
    const results = page.getByRole('region', { name: 'Mapping outcomes' })
    await expect(results).toContainText('Photo example · F4')
    const sent = []
    let original
    await page.route('**/api/result', async (route) => {
      const body = route.request().postDataJSON()
      if (sent.length >= 2) return route.continue()
      sent.push(body)
      const response = await route.fetch()
      const ack = await response.json()
      if (sent.length === 1) {
        original = ack
        return route.abort('failed')
      }
      expect(ack).toEqual(original)
      return route.fulfill({ response })
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByText('Start reviewing').click()
    await expect(results).toHaveCount(0)
    await page.getByLabel('Mark 2025 photo').click()
    await expect(page.getByText(/Pin on 2025/)).toBeVisible()
    await page.getByText('Changed', { exact: true }).click()
    await expect(page.getByText(/1 recorded/i)).toBeVisible()
    await page.getByText('Stop session').click()
    expect(sent[0]).toEqual(sent[1])
    await expect(page.getByText('Session receipts (1)')).toBeVisible()
    await expect(results).toContainText('A1 · Awaiting a curator')
    await expect(results).toContainText('No changes confirmed yet')
    await results.getByText('Open evidence for A1').click()
    await expect(page.getByText(/Reviewer pin/)).toBeVisible()
    await page.getByText('Curator decision').click()
    await page.getByLabel('Curator key').fill('evidence-test-only')
    await page.getByText('Save decision').click()
    await expect(page.getByText('Decision recorded')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(results).toContainText('0.36 ha of survey coverage')
    await expect(results).toContainText('A1 · Change confirmed')
    await page.getByText('Back to mission').click()
    await page.getByText('Share compute').click()
    await page.getByText('Start computing').click()
    await expect(page.getByText('No open tasks right now')).toBeVisible({ timeout: 20000 })
    const peer = await page.context().newPage()
    await peer.goto('http://localhost:4473/')
    const panel = peer.getByRole('region', { name: 'Review priorities' })
    await expect(panel.getByText('Roof density', { exact: true })).toBeVisible()
    const initial = await panel.locator('button strong').allTextContents()
    await page.getByLabel('View A1', { exact: true }).click()
    await page.getByText('Curator decision').click()
    await page.getByRole('checkbox', { name: /Use this 2025 correction/ }).check()
    await page.getByLabel('Curator key').fill('evidence-test-only')
    await page.getByText('Save decision').click()
    await expect(page.getByText('Decision recorded')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel.getByText('Correction follow-up')).toBeVisible()
    expect(await panel.locator('button strong').allTextContents()).not.toEqual(initial)
    await expect(panel.locator('button')).toHaveCount(3)
    await page.getByText('Download evidence for verification').click()
    await page.getByLabel('Evidence key').fill('wrong')
    await page.getByText('Save snapshot').click()
    await expect(page.getByText('Curator access required')).toBeVisible()
    await page.getByLabel('Evidence key').fill('evidence-test-only')
    const down = page.waitForEvent('download')
    await page.getByText('Save snapshot').click()
    const file = await down
    if (process.env.HIVE_AUDIT) await file.saveAs(process.env.HIVE_AUDIT)
    const buffer = await readFile(await file.path())
    const data = JSON.parse(buffer)
    expect(data.rankingEvents.at(-1).policy).toBe('assisted')
    expect(data.rankingEvents.at(-1).moves).toHaveLength(47)
    expect(data.receipts).toHaveLength(49)
    expect(data.areas.features).toHaveLength(1)
    expect(data.points.features).toHaveLength(1)
    expect(data.points.features[0].id).toEqual(original.id)
    expect(data.candidates.features.length).toBeGreaterThan(0)
    expect(buffer.toString()).not.toContain('evidence-test-only')
    await page.getByLabel('View A1', { exact: true }).click()
    await page.getByText('Curator decision').click()
    await page.getByLabel('Decision', { exact: true }).selectOption('pending')
    await page.getByLabel('Curator key').fill('evidence-test-only')
    await page.getByText('Save decision').click()
    await expect(page.getByText('Decision recorded')).toBeVisible()
    await expect(panel.getByText('Roof density', { exact: true })).toBeVisible()
    expect(await panel.locator('button strong').allTextContents()).toEqual(initial)
    await expect(results).toContainText('No changes confirmed yet')
    await expect(results).toContainText('A1 · Awaiting a curator')
    await peer.close()
    for (const path of ['points', 'export']) {
      const geo = await page.evaluate(async (path) => await (await fetch('/api/' + path)).json(), path)
      expect(geo.features).toHaveLength(0)
    }
    await page.goto('http://localhost:4475/')
    await page.getByLabel('Inspection budget').selectOption('next20')
    await expect(page.getByText('39.6', { exact: true })).toBeVisible()
    await page.getByText('Apply example correction').click()
    await expect(page.getByText('#5 → #1')).toBeVisible()
    await page.getByText('Undo example').click()
    const load = (buf) =>
      page
        .getByLabel('Evidence snapshot')
        .setInputFiles({ name: 'audit.json', mimeType: 'application/json', buffer: buf })
    await load(buffer)
    await expect(page.getByText(/Receipt links checked/)).toBeVisible()
    data.points.features[0].properties.receipt = 'bad'
    await load(Buffer.from(JSON.stringify(data)))
    await expect(page.getByText(/Could not reconcile/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  } finally {
    if (child.exitCode === null) {
      const done = once(child, 'exit')
      child.kill()
      await done
    }
  }
})
