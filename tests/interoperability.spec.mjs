import { test, expect } from '@playwright/test'

const host = 'http://localhost:4174'
test('reference engine rejects broken networks, cycles, depth excess and disallowed origins before peer contact', async ({
  page,
}) => {
  const outside = []
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === host) return route.continue()
    outside.push(route.request().url())
    return route.abort()
  })
  await page.goto(host)
  await expect(page.getByText('Browser agents ready')).toBeVisible()
  const errors = await page.evaluate(async () => {
    const { Engine } = await import('/runtime/index.js')
    const engine = new Engine({ originUrl: location.origin, byokKey: 'fixture' })
    await engine.loadTop()
    const ref = 'http://localhost:4173/mission_desk'
    const errors = []
    for (const [target, chain] of [
      [ref, ['http://localhost:4173::mission_desk']],
      [ref, ['a', 'b', 'c', 'd', 'e']],
      ['http://localhost:4175/evidence_desk', []],
    ]) {
      try {
        await engine.resolveRemote(target, chain)
        errors.push('unexpected success')
      } catch (error) {
        errors.push(error.message)
      }
    }
    return errors
  })
  expect(errors[0]).toContain('composition cycle')
  expect(errors[1]).toContain('depth limit')
  expect(errors[2]).toContain('refusing to contact')
  await page.route('**/hive_guide.network.json', async (route) => {
    const config = await (await route.fetch()).json()
    config.tools[0].tools.push('missing_capability')
    await route.fulfill({ json: config })
  })
  const invalid = await page.evaluate(async () => {
    const { Engine } = await import('/runtime/index.js')
    try {
      await new Engine({ originUrl: location.origin, byokKey: 'fixture' }).loadTop()
      return 'unexpected success'
    } catch (error) {
      return error.message
    }
  })
  expect(invalid).toMatch(/failed validation.*missing_capability/)
  expect(outside).toEqual([])
})

for (const exhaust of [false, true])
  test(
    exhaust
      ? 'host stops after its six-step tool budget'
      : 'internal advisor executes the registered budget action',
    async ({ page }) => {
      const calls = []
      await page.route('https://api.groq.com/openai/v1/**', async (route) => {
        const { messages, tools } = route.request().postDataJSON()
        calls.push(messages)
        const done = messages.some((m) => m.role === 'tool')
        const delegate = !exhaust && tools.some((t) => t.function.name === 'resource_advisor')
        const tool = done && !exhaust ? null : delegate ? 'resource_advisor' : 'website_estimate_budget'
        const delta = tool
          ? {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id: 'step_' + calls.length,
                  type: 'function',
                  function: {
                    name: tool,
                    arguments: JSON.stringify(delegate ? { request: 'What fits 5 MB?' } : { mb: 5 }),
                  },
                },
              ],
            }
          : { role: 'assistant', content: delegate ? 'review eligible' : 'review only' }
        const data = {
          id: 'fixture',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta, finish_reason: tool ? 'tool_calls' : 'stop' }],
        }
        await route.fulfill({
          contentType: 'text/event-stream',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: 'data: ' + JSON.stringify(data) + '\n\ndata: [DONE]\n\n',
        })
      })
      await page.goto(host)
      const answer = await page.evaluate(async () => {
        const { Engine } = await import('/runtime/index.js')
        const engine = new Engine({ originUrl: location.origin, byokKey: 'fixture' })
        await engine.loadTop()
        try {
          return await engine.run('What fits 5 MB?')
        } catch (error) {
          return error.message
        }
      })
      if (exhaust) {
        expect(answer).toContain('used all 6')
        expect(calls).toHaveLength(6)
      } else {
        expect(answer).toContain('review eligible')
        expect(JSON.stringify(calls.at(-1))).toContain('review only')
        expect(JSON.stringify(calls)).toContain('oneMinuteReviewUrl')
        await expect(page.getByText(/Last guide check/)).toContainText('5 MB')
      }
    },
  )

test('visitor router and model override remain active during an approved peer lookup', async ({
  page,
}) => {
  const calls = []
  const unexpected = []
  const router = 'https://visitor.invalid/v1'
  await page.route('**/*', async (route) => {
    const req = route.request()
    if (
      req.url() === 'https://visitor.invalid/agent-manifest.json' &&
      req.method() === 'GET' &&
      !req.headers().authorization
    )
      return route.fulfill({ status: 404, body: '' })
    if (req.url().startsWith(router + '/')) {
      const { model, tools, messages } = req.postDataJSON()
      calls.push([model, req.headers().authorization])
      const delegate =
        tools.some((t) => t.function.name === 'mission_desk') && !messages.some((m) => m.role === 'tool')
      const delta = delegate
        ? {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: 'peer',
                type: 'function',
                function: {
                  name: 'mission_desk',
                  arguments: JSON.stringify({ request: 'Which public tasks remain?' }),
                },
              },
            ],
          }
        : { role: 'assistant', content: 'finished' }
      const chunk = {
        id: 'fixture',
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta, finish_reason: delegate ? 'tool_calls' : 'stop' }],
      }
      return route.fulfill({
        contentType: 'text/event-stream',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
      })
    }
    if (
      ![host, 'http://localhost:4173'].includes(new URL(req.url()).origin) ||
      req.headers().authorization
    ) {
      unexpected.push(req.url())
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(host)
  const answer = await page.evaluate(async (routerOverride) => {
    const { Engine } = await import('/runtime/index.js')
    const engine = new Engine({
      originUrl: location.origin,
      byokKey: 'test-only',
      routerOverride,
      modelOverride: 'visitor-model',
    })
    engine.onConsent = async () => 'allow'
    await engine.loadTop()
    return engine.run('What remains?')
  }, router)
  expect(answer).toContain('finished')
  expect(unexpected).toEqual([])
  expect(calls).toEqual(Array(3).fill(['visitor-model', 'Bearer test-only']))
})
