import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const server = spawn(process.execPath, ['server/start.mjs'], {
  env: { ...process.env, HIVE_DB: ':memory:', PORT: '4601' },
})
await once(server.stdout, 'data')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
try {
  for (let run = 1; run <= 5; run++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 80,
      downloadThroughput: 625000,
      uploadThroughput: 125000,
    })
    let bytes = 0
    cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength))
    cdp.on('Network.eventSourceMessageReceived', (e) => (bytes += Buffer.byteLength(e.data)))
    for (const cache of ['cold', 'repeat']) {
      bytes = 0
      const start = performance.now()
      await page.goto('http://localhost:4601/?mb=5&seconds=60')
      await page.getByText('Start reviewing').click()
      await page.getByText('Unsure', { exact: true }).waitFor()
      await page.evaluate(() =>
        Promise.all([...document.querySelectorAll('.scene img')].map((x) => x.decode())),
      )
      const ms = Math.round(performance.now() - start)
      console.log(JSON.stringify({ run, cache, ms, bytes }))
      assert(ms < 5000 && bytes < 1000000)
      await page.getByText('Stop session').click()
      await page.goto('about:blank')
    }
    await page.close()
  }
} finally {
  await browser.close()
  server.kill()
}
