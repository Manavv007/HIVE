import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test('three browsers recover the busiest disconnected worker’s last lease exactly once', async ({
  browser,
}) => {
  test.setTimeout(55000)
  const server = spawn(process.execPath, ['server/start.mjs'], {
    env: { ...process.env, HIVE_DB: ':memory:', PORT: '4373' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const pages = []
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw Error('Recovery server stopped')
      }),
    ])
    for (let i = 0; i < 3; i++) pages.push(await browser.newPage())
    const [lost, a, b] = pages
    const url = 'http://localhost:4373/'
    await Promise.all(
      pages.map(async (p) => {
        await p.goto(url)
        await p.getByText('Share compute').click()
      }),
    )
    // Interrupt the twenty-sixth upload. Suppress graceful release to exercise real server expiry.
    let attempts = 0,
      interrupted
    const blocked = new Promise((resolve) => {
      interrupted = resolve
    })
    await lost.route('**/api/result', (route) => {
      if (++attempts !== 26) return route.continue()
      const request = route.request()
      interrupted({ body: request.postDataJSON(), authorization: request.headers().authorization })
    })
    await lost.route('**/api/stop', (r) => r.abort())
    await lost.getByText('Start computing').click()
    const late = await blocked
    expect(late.body.tile).toBe(25)
    await lost.context().setOffline(true)
    await lost.close()
    await Promise.all([a, b].map((p) => p.getByText('Start computing').click()))
    await expect(a.getByText(/Waiting for the last checks/)).toBeVisible({ timeout: 9000 })
    await expect(a.getByText('No open tasks right now')).toBeVisible({ timeout: 18000 })
    await expect(b.getByText('No open tasks right now')).toBeVisible({ timeout: 5000 })
    const board = a.getByRole('region', { name: 'Compute contributions' })
    await expect(board.getByRole('button', { name: /D2.*Recovered/ })).toBeVisible()
    const status = await a.evaluate(
      async ({ body, authorization }) =>
        (
          await fetch('/api/result', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', authorization },
            body: JSON.stringify(body),
          })
        ).status,
      late,
    )
    expect(status).toBe(409)
    await b.reload()
    await expect(b.getByText(/0 working · 1 recovered/)).toBeVisible()
    const state = await b.evaluate(async () => await (await fetch('/api/state')).json())
    // Read through the same registered action a permitted peer invokes.
    const report = await b.evaluate(async () => {
      const { registerActions } = await import('/actions.js')
      let action
      registerActions({
        register(a) {
          action = a
        },
      })
      return action.execute({})
    })
    expect(report.coordination).toEqual({
      inProgress: 0,
      recorded: 48,
      recovered: 1,
      contributingSessions: 3,
    })
    expect(report.statusLine).toBe(
      '48 cells open for review, 48 compute checks recorded, 1 check recovered.',
    )
    expect(JSON.stringify(report)).not.toContain('workers')
    const counts = state.contributions.workers.map((w) => w.completed)
    expect(counts).toHaveLength(3)
    expect(counts[0]).toBe(25)
    expect(counts.reduce((a, b) => a + b)).toBe(48)
    expect(state.active).toHaveLength(0)
    expect(state.quarantined).toBe(0)
    expect(state.tiles.filter((t) => t.score != null)).toHaveLength(48)
    expect(state.contributions.transfers).toHaveLength(1)
    if (process.env.HIVE_SCREENSHOT) await board.screenshot({ path: process.env.HIVE_SCREENSHOT })
    await b.setViewportSize({ width: 390, height: 844 })
    expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await b.getByRole('button', { name: /D2.*Recovered/ }).click()
    await expect(b.getByRole('heading', { name: 'Cell D2' })).toBeVisible()
  } finally {
    await Promise.all(pages.map((p) => p.close()))
    if (server.exitCode === null) {
      const stopped = once(server, 'exit')
      server.kill()
      await stopped
    }
  }
})
