// Launched by pytest with a disposable database, real broker, worker and API.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { lichess } from '../tests/fixtures/games.js'

process.env.VITE_HISTORY_API = '/api/v1'
process.env.VITE_ANALYSIS_JOBS = '1'
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false } })
let browser
try {
  await vite.listen()
  const url = vite.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  const errors = []
  const submits = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/jobs')) submits.push(request.url())
  })
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()) })
  await page.route('**/api/lichess/api/games/user/**', route => route.fulfill({
    body: lichess, contentType: 'application/x-ndjson',
  }))
  await page.goto(url)
  // Compare independent Web Worker and server UCI adapters at identical budgets.
  const baseline = await page.evaluate(() => new Promise((resolve, reject) => {
    const worker = new Worker('/src/analysisWorker.js', { type: 'module' })
    worker.onerror = event => reject(new Error(event.message || 'Browser worker failed'))
    worker.onmessage = ({ data }) => {
      if (data.status === 'error' || data.engineError) reject(new Error(data.message ?? data.engineError))
      if (data.status === 'complete') {
        worker.terminate()
        resolve(data.history)
      }
    }
    worker.postMessage({ platformId: 'lichess', username: 'fixture', mode: 'Rapid', limit: 30, history: true })
  }))
  assert.equal(baseline.games.length, 6)
  const cancel = page.getByRole('button', { name: 'Cancel analysis' })
  const result = page.getByText(/6 games analyzed/)
  const detail = page.waitForResponse(res => /\/api\/v1\/analyses\/\d+$/.test(res.url()))
  await page.goto(url + '?player=fixture&platform=lichess')
  await cancel.waitFor()
  await page.reload()
  const snapshot = await (await detail).json()
  assert.equal(snapshot.source, 'server')
  assert.deepEqual(snapshot.games, baseline.games)
  assert.deepEqual(snapshot.scores, baseline.scores)
  await result.waitFor()
  assert.equal(submits.length, 1)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await cancel.waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await cancel.click()
  await page.getByText('Analysis cancelled.').waitFor()
  await result.waitFor()
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.getByRole('combobox', { name: 'Choose a previous analysis' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Chrome matched all six server games, reconnected after reload, and cancelled a refresh.')
} finally {
  await browser?.close()
  await vite.close()
}
