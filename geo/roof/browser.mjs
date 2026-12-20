// Test-only build. Substitute the two held-out rasters for the pilot pair in memory.
// The worker still uses the normal SHA-256 check, crop, ONNX and packing code.
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const dir = process.env.HIVE_ROOF || '.cache/roof'
const files = new Map()
const manifest = {}
for (const name of ['before.webp', 'after.webp', 'change.onnx', 'roof.onnx']) {
  const bytes = readFileSync((name.endsWith('webp') ? dir : 'public/data') + '/' + name)
  files.set('/data/' + name, bytes)
  manifest[name] = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
}
const bundle = await build({
  publicDir: false,
  logLevel: 'error',
  plugins: [
    {
      name: 'held-out-surveys',
      enforce: 'pre',
      load(id) {
        if (id.replaceAll('\\', '/') === resolve('public/data/pack.json').replaceAll('\\', '/'))
          return JSON.stringify(manifest)
      },
    },
  ],
  build: {
    write: false,
    rollupOptions: { input: 'src/inference.ts', output: { entryFileNames: 'test.js' } },
  },
})
for (const asset of bundle.output)
  files.set('/' + asset.fileName, asset.type === 'chunk' ? asset.code : asset.source)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
try {
  const page = await browser.newPage()
  await page.route('**/*', (r) => {
    const path = new URL(r.request().url()).pathname
    if (path === '/')
      return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Local test</title>' })
    if (!files.has(path)) return r.abort()
    return r.fulfill({
      contentType: path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
      body: Buffer.from(files.get(path)),
    })
  })
  await page.goto('http://localhost/')
  const values = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const worker = new Worker('/test.js', { type: 'module' })
        const values = []
        const timer = setTimeout(() => reject(Error('Timeout')), 60000)
        worker.onerror = (e) => reject(Error(e.message))
        worker.onmessage = ({ data }) => {
          if (data.error) return reject(Error(data.error))
          if (!data.ready) values.push(data.value)
          if (values.length < 48) worker.postMessage(values.length)
          else {
            clearTimeout(timer)
            worker.terminate()
            resolve(values)
          }
        }
      }),
  )
  const expected = JSON.parse(readFileSync(dir + '/parity.json'))
  let mismatches = 0,
    maxDelta = 0
  for (const [i, output] of values.entries())
    for (const key of ['before', 'after']) {
      const v = output[key],
        ref = expected[key][i]
      assert.ok(v && ref)
      const a = Buffer.from(v.mask, 'base64'),
        b = Buffer.from(ref.mask, 'base64')
      assert.equal(a.length, 2048)
      for (let j = 0; j < a.length; j++)
        mismatches += (a[j] ^ b[j]).toString(2).replaceAll('0', '').length
      maxDelta = Math.max(
        maxDelta,
        Math.abs(v.uncertainty - ref.uncertainty),
        ...v.embedding.map((x, j) => Math.abs(x - ref.embedding[j])),
      )
    }
  console.log({ chromium: browser.version(), masks: values.length * 2, mismatches, maxDelta })
  assert.equal(mismatches, 0)
  assert.ok(maxDelta <= 1)
} finally {
  await browser.close()
}
