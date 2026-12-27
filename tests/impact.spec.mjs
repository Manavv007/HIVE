import { test, expect } from '@playwright/test'
import { makeStudy, summarize } from '../scripts/study.mjs'
import { readFile } from 'node:fs/promises'

test('evidence shows the scope of the advantage and full coverage tie', async ({ page }) => {
  await page.goto('http://localhost:4175/')
  const panel = page.getByRole('region', { name: 'Inspection comparison' })
  await expect(panel.getByText('17.24')).toBeVisible()
  await panel.getByRole('slider').press('End')
  await expect(panel.getByText('57.25')).toHaveCount(4)
  await panel.getByRole('combobox').selectOption('025025')
  await expect(panel.getByText('49.00')).toHaveCount(4)
})
test('offline study requires consent, permits withdrawal and exports local responses', async ({
  page,
}) => {
  const calls = []
  page.on('request', (r) => calls.push(r.url()))
  const { html, version } = makeStudy(1)
  await page.setContent(html)
  await expect(page.getByText('Begin')).toBeDisabled()
  await page.getByRole('checkbox').check()
  await page.getByText('Begin').click()
  await page.getByText('Withdraw and discard').click()
  await expect(page.getByText(/Responses discarded/)).toBeVisible()
  await page.goto('about:blank')
  await page.setContent(html)
  await page.getByRole('checkbox').check()
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: /Begin/ }).click()
    for (let j = 0; j < 8; j++) await page.getByRole('button', { name: 'Same' }).click()
  }
  const download = page.waitForEvent('download')
  await page.getByText('Download my responses').click()
  const trial = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(calls.filter((x) => x.startsWith('http'))).toEqual([])
  const mapper = { code: 0, version, rounds: [{ answers: Array(48).fill('changed'), ms: 100000 }] }
  const report = summarize([trial, mapper])
  expect(report.results.map((r) => r.missedChanges)).toEqual([8, 8])
  expect(() => summarize([trial, trial, mapper])).toThrow()
})

test('evidence exposes a counterexample, sensitivity and the underlying timing runs on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('http://localhost:4175/')
  const panel = page.getByRole('region', { name: 'Inspection comparison' })
  await expect(panel.getByText('+28.7% to +55.1%')).toBeVisible()
  await panel.getByRole('slider').press('Home')
  await expect(panel.getByText(/trails in 1/)).toBeVisible()
  await panel.getByRole('combobox').selectOption('029031')
  await expect(panel.getByText(/fewer misses than random/)).toBeVisible()
  await expect(panel.getByText('Does one area drive the result?')).toHaveCount(0)
  await panel.getByText('Browser performance across 20 local runs').click()
  await expect(panel.getByRole('row')).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  const download = page.waitForEvent('download')
  await panel.getByRole('link', { name: /Download all 20/ }).click()
  const file = await download
  expect(await readFile(await file.path(), 'utf8')).toBe(await readFile('docs/phase17.jsonl', 'utf8'))
})
