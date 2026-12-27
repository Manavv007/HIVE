import { test, expect } from '@playwright/test'

// The router is intercepted in tests only. The engine and cross-origin bridge are real.
const sites =
  process.env.HIVE_CHECK_EDGE === '1'
    ? (await import('../.edge/build.json', { with: { type: 'json' } })).default.links
    : {
        host: 'http://localhost:4174',
        mission: 'http://localhost:4173',
        field: 'http://localhost:4176',
        evidence: 'http://localhost:4175',
      }
const selected =
  process.env.HIVE_CHECK_EDGE !== '1' && process.env.HIVE_PUBLISHER === 'field' ? 'field' : 'mission'
for (const [from, to, peer, action, marker] of [
  ['host', selected, 'mission_desk', 'website_read_queue', 'reviewMB'],
  ['mission', 'evidence', 'evidence_desk', 'website_read_evidence', 'roof pixels'],
])
  for (const allow of [false, true])
    test(from + (allow ? ' permits ' : ' denies ') + to, async ({ page }) => {
      const publisher = sites[to] + '/'
      const blocked = []
      await page.route('**/*', (route) => {
        const r = route.request()
        if (r.method() !== 'GET' || !Object.values(sites).includes(new URL(r.url()).origin)) {
          blocked.push(r.method() + ' ' + new URL(r.url()).origin)
          return route.abort()
        }
        return route.continue()
      })
      const requests = [],
        calls = []
      page.on('request', (r) => {
        if (r.url().startsWith(publisher)) requests.push([r.url(), r.headers().authorization])
      })
      await page.route('https://api.groq.com/openai/v1/**', async (route) => {
        const { messages, tools, model } = route.request().postDataJSON()
        expect(model).toBe('openai/gpt-oss-120b')
        const names = tools.map((t) => t.function.name)
        calls.push({ messages, names })
        const seen = messages.some((m) => m.role === 'tool')
        const tool = seen ? null : names.includes(peer) ? peer : action
        const delta = tool
          ? {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id: 'call_' + calls.length,
                  type: 'function',
                  function: {
                    name: tool,
                    arguments: JSON.stringify(
                      tool === peer
                        ? {
                            request:
                              from === 'host' ? 'Which public tasks remain?' : 'What was measured?',
                          }
                        : {},
                    ),
                  },
                },
              ],
            }
          : { role: 'assistant', content: 'finished' }
        const chunk = {
          id: 'test',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta, finish_reason: tool ? 'tool_calls' : 'stop' }],
        }
        await route.fulfill({
          status: 200,
          contentType: 'text/event-stream',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
        })
      })
      await page.goto(sites[from] + '/')
      await expect(page.getByText('Browser agents ready')).toBeVisible()
      expect(requests).toEqual([])
      const result = await page.evaluate(async (allow) => {
        const { Engine } = await import('/runtime/index.js')
        const engine = new Engine({ originUrl: location.origin, byokKey: 'stand-in-key' })
        const contacts = []
        engine.onConsent = async (info) => {
          contacts.push(info.peerOrigin)
          return allow ? 'allow' : 'decline'
        }
        await engine.loadTop()
        const text = await engine.run('What remains?', { slyData: { never_send: 'private-sentinel' } })
        return { contacts, text }
      }, allow)
      expect(result.contacts).toEqual([new URL(sites[to]).host])
      expect(blocked).toEqual([])
      expect(result.text).toContain('finished')
      expect(JSON.stringify(calls)).not.toContain('private-sentinel')
      if (!allow) expect(requests).toEqual([])
      else {
        expect(requests.some(([u]) => u.includes('/bridge/action-bridge.html'))).toBe(true)
        if (from === 'host') expect(requests.some(([u]) => u.endsWith('/api/state'))).toBe(true)
        expect(requests.every(([, auth]) => !auth)).toBe(true)
        expect(JSON.stringify(calls)).toContain(marker)
      }
    })
