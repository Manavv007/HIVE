import { test, expect } from '@playwright/test'

// The router is intercepted in tests only. The engine and cross-origin bridge are real.
for (const allow of [false, true])
  test('host ' + (allow ? 'permits' : 'denies') + ' a mission peer', async ({ page }) => {
    const publisher =
      process.env.HIVE_PUBLISHER === 'field' ? 'http://localhost:4176/' : 'http://localhost:4173/'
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
      const tool = seen ? null : names.includes('mission_desk') ? 'mission_desk' : 'website_read_queue'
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
                    tool === 'mission_desk' ? { request: 'Which public tasks remain?' } : {},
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
    await page.goto('http://localhost:4174/')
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
    expect(result.contacts).toHaveLength(1)
    expect(result.text).toContain('finished')
    expect(JSON.stringify(calls)).not.toContain('private-sentinel')
    if (!allow) expect(requests).toEqual([])
    else {
      expect(requests.some(([u]) => u.endsWith('/api/state'))).toBe(true)
      expect(requests.every(([, auth]) => !auth)).toBe(true)
      expect(JSON.stringify(calls)).toContain('reviewMB')
    }
  })
