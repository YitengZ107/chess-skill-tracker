import test from 'node:test'
import assert from 'node:assert/strict'
import { analysisKey, createAnalysisCache } from '../src/analysisCache.js'
import { createAnalysisSession } from '../src/analysisSession.js'
import { SKILL_AXES } from '../src/skills.js'
import { STYLE_AXES } from '../src/styleAxes.js'

const blitz = { platformId: 'chesscom', username: 'ChessBox411', mode: 'Blitz', limit: 30 }
const rapid = { ...blitz, mode: 'Rapid' }
const key = analysisKey(blitz)

function complete(score = 57) {
  const result = {
    status: 'complete', analyzed: 30, skipped: 0, phases: { opening: {}, middlegame: {}, endgame: {} },
    style: Object.fromEntries(STYLE_AXES.map(({ id }) => [id, { value: null, opportunities: 0 }])),
  }
  for (const { id } of SKILL_AXES) {
    result[id] = { weight: 10, weightedPoints: 600, opportunities: 6, games: 4 }
  }
  Object.assign(result.tactics, { score, multiMove: 3 })
  return result
}

function storage() {
  const values = new Map()
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), values }
}

test('cached profiles survive reload but are isolated by account, platform, speed and requested window', () => {
  const local = storage()
  const saved = createAnalysisCache(() => local).save(key, complete())
  const reloaded = createAnalysisCache(() => local)
  assert.deepEqual(reloaded.read(analysisKey({ ...blitz, username: ' chessbox411 ' })), saved)
  for (const change of [{ username: 'another' }, { platformId: 'lichess' }, { mode: 'Bullet' },
    { mode: 'Rapid' }, { limit: 100 }, { limit: 300 }]) {
    assert.equal(reloaded.read(analysisKey({ ...blitz, ...change })), undefined)
  }
})

test('an hour expires a result even when read repeatedly, and only 24 snapshots are retained', () => {
  let now = 1000
  const local = storage()
  const cache = createAnalysisCache(() => local, () => now)
  cache.save(key, complete())
  now += 3_599_999
  assert.ok(cache.read(key))
  now++
  assert.equal(cache.read(key), undefined)
  for (let i = 0; i < 25; i++) cache.save(String(i), complete(i))
  assert.equal(cache.read('0'), undefined)
  assert.equal(cache.read('1').result.tactics.score, 1)
  assert.equal(cache.read('24').result.tactics.score, 24)
})

test('corrupt, incomplete and failed results never become a cached profile', () => {
  const local = storage()
  const cache = createAnalysisCache(() => local)
  for (const bad of [{ status: 'analyzing' }, { status: 'empty' }, { status: 'error' },
    { ...complete(), analyzed: 0 }, { ...complete(), engineError: 'failure' },
    { ...complete(), tactics: {} }, { ...complete(), style: {} }, complete(110)]) {
    assert.equal(cache.save(key, bad), undefined)
  }
  assert.equal(local.values.size, 0)
  cache.save(key, complete())
  const [storageKey] = local.values.keys()
  for (const malformed of ['{invalid', 'null', '[null]', '[{"key":"invalid"}]']) {
    local.setItem(storageKey, malformed)
    assert.equal(createAnalysisCache(() => local).read(key), undefined)
  }
})

test('denied storage or a full quota keeps a usable in-memory cache', () => {
  const denied = () => { throw new Error('denied') }
  for (const storageFactory of [denied, () => ({ getItem: () => null, setItem: denied })]) {
    const cache = createAnalysisCache(storageFactory)
    cache.save(key, complete())
    assert.deepEqual(cache.read(key).result, complete())
  }
})

function setupSession() {
  const local = storage()
  const cache = createAnalysisCache(() => local)
  const workers = []
  const panels = new Map()
  const session = createAnalysisSession((key, panel) => panels.set(key, panel), () => {
    const worker = {
      postMessage(request) { this.request = request },
      send(data) { this.onmessage({ data }) },
      terminate() { this.terminated = true },
    }
    workers.push(worker)
    return worker
  }, cache)
  return { cache, panels, session, workers }
}

test('switching modes retains in-flight work and completed tabs never restart a worker', async () => {
  const { cache, panels, session, workers } = setupSession()
  session.load(blitz)
  session.load(rapid)
  await Promise.resolve()
  workers[0].send({ status: 'analyzing', evaluated: 18 })
  session.load(blitz)
  assert.equal(panels.get(key).update.evaluated, 18)
  assert.equal(cache.read(key), undefined)
  workers[0].send(complete())
  workers[1].send(complete(63))
  session.load(blitz)
  session.load(rapid)
  await Promise.resolve()
  assert.deepEqual(workers.map(w => w.request), [blitz, rapid])
  assert.ok(workers.every(w => w.terminated))
  assert.equal(panels.get(key).saved.result.tactics.score, 57)
  assert.equal(panels.get(analysisKey(rapid)).saved.result.tactics.score, 63)
})

test('manual refresh preserves the old profile through errors and replaces it on success', async () => {
  const { cache, panels, session, workers } = setupSession()
  cache.save(key, complete())
  session.load(blitz, { refresh: true })
  await Promise.resolve()
  assert.deepEqual(panels.get(key).saved.result, complete())
  workers[0].send({ ...complete(0), engineError: 'timeout' })
  assert.equal(panels.get(key).update.engineError, 'timeout')
  assert.deepEqual(cache.read(key).result, complete())
  session.load(blitz, { refresh: true })
  await Promise.resolve()
  workers[1].send(complete(76))
  assert.deepEqual(cache.read(key).result, complete(76))
})

test('refresh keeps an expired chart visible only for its original profile and mode', async () => {
  const { panels, session, workers } = setupSession()
  const previous = { key, savedAt: 0, result: complete() }
  session.load(blitz, { refresh: true, previous })
  session.load(rapid, { refresh: true, previous })
  await Promise.resolve()
  assert.equal(workers.length, 2)
  assert.equal(panels.get(key).saved, previous)
  assert.equal(panels.get(analysisKey(rapid)).saved, undefined)
  workers[0].send(complete(61))
  assert.equal(panels.get(key).saved.result.tactics.score, 61)
  session.dispose()
})

test('effect replays, teardown and late results cannot duplicate or overwrite a job', async () => {
  const { cache, session, workers } = setupSession()
  session.load(blitz)
  session.dispose()
  session.load(blitz)
  await Promise.resolve()
  assert.equal(workers.length, 1)
  session.dispose()
  assert.ok(workers[0].terminated)
  workers[0].send(complete())
  assert.equal(cache.read(key), undefined)
})
