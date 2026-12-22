// End-to-end smoke test for a disposable local Compose database.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { restoreAnalysis } from '../src/analysisEvidence.js'
import { createHistory } from '../src/analysisHistory.js'

const endpoint = `http://127.0.0.1:${Number(process.env.SMOKE_PORT || 5174)}/api/v1`
const values = new Map()
const connect = () => createHistory(endpoint, () => ({
  getItem: name => values.get(name),
  setItem: (name, value) => values.set(name, value),
}))
const fixture = JSON.parse(execFileSync(process.execPath, ['scripts/benchmark-engine.js', '--storage-fixture']))
const { platformId, username, mode, limit, games, scores, skipped } = fixture
const profile = { platformId, username, mode, limit }
const saved = await connect().save(profile, skipped, { games, scores })
const { items } = await connect().list(profile)
assert.equal(items.length, 1)
assert.equal(items[0].id, saved.id)
assert.equal(items[0].analyzed, 300)
const loaded = await connect().load(profile, saved.id)
assert.deepEqual(loaded.result, restoreAnalysis(fixture))
console.log('300-game history passed through the Vite proxy, API and database.')
