// Opt-in local smoke test. Use a fresh in-memory mission and local inference build.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
try {
  for (const [port, question] of [
    [
      4173,
      'Use the live queue tool. How many cells are open for review, how many compute checks have been recorded and how many were recovered? Answer in one sentence.',
    ],
    [
      4174,
      'I have 5 MB and no GPU. Call mission_desk with the request "Which public tasks remain?" then use website_estimate_budget with mb 5. Give the eligible mode and its one-sentence description.',
    ],
  ]) {
    const page = await browser.newPage()
    const calls = []
    let reads = 0,
      blocked = 0
    await page.route('**/*', (route) => {
      const r = route.request(),
        u = new URL(r.url())
      if (
        ![
          'http://localhost:4173',
          'http://localhost:4174',
          'http://localhost:4175',
          'http://127.0.0.1:8099',
        ].includes(u.origin) ||
        r.headers().authorization ||
        (u.pathname.startsWith('/api/') && r.method() !== 'GET')
      ) {
        blocked++
        return route.abort()
      }
      if (u.pathname === '/api/state') reads++
      if (u.pathname.endsWith('/chat/completions') && r.method() === 'POST') {
        const body = r.postDataJSON()
        calls.push(body.messages.filter((m) => m.role === 'tool').map((m) => String(m.content)))
      }
      return route.continue()
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 200))
    })
    await page.goto('http://localhost:' + port + '/')
    await page.getByText('Browser agents ready').waitFor()
    const result = await page.evaluate(async (question) => {
      const { Engine } = await import('/runtime/index.js')
      const engine = new Engine({ originUrl: location.origin })
      const contacts = []
      engine.onConsent = async (info) => {
        contacts.push(info.peerOrigin)
        return info.peerOrigin === 'localhost:4173' ? 'allow' : 'decline'
      }
      await engine.loadTop()
      if (!engine.publisherFundedLLM || engine.mockLLM)
        throw Error('Build with the loopback provider before running the probe.')
      return { reply: await engine.run(question), contacts }
    }, question)
    console.log(JSON.stringify({ port, ...result, reads, modelRequests: calls.length }))
    assert.equal(blocked, 0)
    assert.ok(reads > 0 && calls.length >= 2)
    const tools = calls.flat().join(' ')
    assert.match(tools, /#read_queue/)
    assert.match(tools, /48 cells open for review, 0 compute checks recorded, 0 checks recovered/)
    if (port === 4173) {
      assert.match(result.reply, /48 cells open for review/i)
      assert.match(result.reply, /0 compute checks recorded/i)
      assert.match(result.reply, /0 checks recovered/i)
    } else {
      assert.deepEqual(result.contacts, ['localhost:4173'])
      assert.match(tools, /#estimate_budget/)
      assert.match(result.reply, /review/i)
      assert.match(result.reply, /photo|imagery|images/i)
      assert.doesNotMatch(result.reply, /which public tasks remain/i)
      assert.doesNotMatch(result.reply, /you can (do|finish|complete|perform) 48/i)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
