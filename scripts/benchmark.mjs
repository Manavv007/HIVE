// Each run gets an isolated in-memory database. No model router requests.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
const port = 4321
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
async function trial(pages) {
  const child = spawn(process.execPath, ['server/start.mjs'], {
    env: { ...process.env, PORT: String(port), HIVE_DB: ':memory:' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw Error('Server unavailable')
      }),
    ])
    await Promise.all(
      pages.map(async (p) => {
        await p.goto('http://localhost:' + port)
        await p.getByText('Share compute').click()
        await p.getByText('Start computing').waitFor()
      }),
    )
    let lastResult = 0
    const record = (response) => {
      if (response.url().endsWith('/api/result') && response.ok()) lastResult = performance.now()
    }
    for (const page of pages) page.on('response', record)
    const started = performance.now()
    await Promise.all(pages.map((p) => p.getByText('Start computing').click()))
    await Promise.all(
      pages.map((p) => p.getByText('No open tasks right now').waitFor({ timeout: 30000 })),
    )
    for (const page of pages) page.off('response', record)
    const ms = Math.round(lastResult - started)
    assert.ok(ms > 0)
    const snapshot = await pages[0].evaluate(async () => await (await fetch('/api/state')).json())
    assert.equal(snapshot.tiles.filter((t) => t.score != null).length, 48)
    assert.equal(snapshot.quarantined, 0)
    const counts = await Promise.all(
      pages.map(async (p) => parseInt(await p.locator('.panel h2').innerText(), 10)),
    )
    assert.equal(
      counts.reduce((a, b) => a + b, 0),
      48,
    )
    const workers = await Promise.all(
      pages.map((p) =>
        p.getByTestId('worker-stats').evaluate((el) => ({
          setupMs: Number(el.dataset.setup),
          reused: el.dataset.reused === 'true',
          transferBytes: el.dataset.transfer == null ? null : Number(el.dataset.transfer),
        })),
      ),
    )
    await Promise.all(pages.map((p) => p.goto('about:blank')))
    return { ms, counts, workers }
  } finally {
    if (child.exitCode == null) {
      const exit = once(child, 'exit')
      child.kill()
      await exit
    }
  }
}
try {
  console.log(JSON.stringify({ chrome: browser.version(), node: process.version }))
  for (let repeat = 0; repeat < 5; repeat++)
    for (const clients of repeat % 2 ? [2, 1] : [1, 2]) {
      const pages = await Promise.all(Array.from({ length: clients }, () => browser.newPage()))
      for (const cache of ['cold', 'repeat'])
        console.log(JSON.stringify({ repeat, clients, cache, ...(await trial(pages)) }))
      await Promise.all(pages.map((p) => p.close()))
    }
} finally {
  await browser.close()
}
