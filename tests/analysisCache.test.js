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

function setupSession(history) {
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
  }, cache, history)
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

const settled = () => new Promise(resolve => setImmediate(resolve))

test('fresh server results retain their original expiry and do not trigger a worker or another upload', async () => {
  const savedAt = Date.now() - 120_000
  const { session, workers, cache, panels } = setupSession({
    list: async () => ({ items: [{ id: 9 }] }),
    load: async () => ({ key, savedAt, result: complete(81) }),
  })
  session.load(blitz)
  await settled()
  assert.equal(workers.length, 0)
  assert.equal(cache.read(key).savedAt, savedAt)
  assert.equal(panels.get(key).saved.result.tactics.score, 81)
  session.load(blitz, { refresh: true })
  await settled()
  assert.deepEqual(workers[0].request, { ...blitz, history: true })
})

test('expired server chart is a fallback while live analysis runs', async () => {
  const previous = { key, savedAt: 1, result: complete(27) }
  const { session, workers, cache, panels } = setupSession({
    list: async () => ({ items: [{ id: 1 }] }),
    load: async () => previous,
  })
  session.load(blitz)
  await settled()
  assert.equal(cache.read(key), undefined)
  assert.equal(panels.get(key).saved, previous)
  workers[0].send({ status: 'error', message: 'offline' })
  assert.equal(panels.get(key).saved, previous)
})

test('offline history preserves the current result and keeps evidence out of local storage', async () => {
  const saves = []
  const { session, workers, cache, panels } = setupSession({
    list: async () => { throw new Error('offline') },
    save: async (...args) => { saves.push(args); throw new Error('offline') },
  })
  session.load(blitz)
  await settled()
  const history = { games: [{ sourceId: 'one' }] }
  workers[0].send({ status: 'analyzing', history })
  assert.equal(saves.length, 0)
  workers[0].send({ ...complete(), history })
  await settled()
  assert.deepEqual(saves, [[blitz, 0, history]])
  assert.deepEqual(cache.read(key).result, complete())
  assert.equal(panels.get(key).syncFailed, true)
  session.load(blitz, { refresh: true })
  await settled()
  workers[1].send({ ...complete(), engineError: 'failed', history })
  assert.equal(saves.length, 1)
})

test('disposing during a server read discards stale responses', async () => {
  const pending = Promise.withResolvers()
  const { session, workers, cache } = setupSession({
    list: async () => ({ items: [{ id: 1 }] }),
    load: () => pending.promise,
  })
  session.load(blitz)
  await settled()
  session.dispose()
  pending.resolve({ key, savedAt: Date.now(), result: complete() })
  await settled()
  assert.equal(cache.read(key), undefined)
  assert.equal(workers.length, 0)
})

test('an earlier save failure cannot overwrite a newer complete analysis', async () => {
  const pending = Promise.withResolvers()
  let uploads = 0
  const { session, panels, workers } = setupSession({
    list: async () => ({ items: [] }),
    save: () => ++uploads === 1 ? pending.promise : Promise.resolve(),
  })
  session.load(blitz)
  await settled()
  workers[0].send({ ...complete(40), history: {} })
  assert.equal(panels.get(key).syncing, true)
  session.load(blitz, { refresh: true })
  await settled()
  workers[1].send({ ...complete(75), history: {} })
  pending.reject(new Error('old failure'))
  await settled()
  assert.equal(panels.get(key).saved.result.tactics.score, 75)
  assert.equal(panels.get(key).syncFailed, false)
})

function serverSession(overrides = {}) {
  let pending
  const calls = []
  const state = { ...blitz, id: 'job', state: 'queued' }
  const history = {
    list: async () => ({ items: [] }),
    load: async () => ({ key, source: 'server', result: complete(94), savedAt: 1 }),
    save: async () => calls.push('upload'),
    jobs: {
      pending: () => pending,
      start: async () => { calls.push('start'); pending = state.id; return state },
      read: async () => { calls.push('poll'); return state },
      cancel: async () => { calls.push('cancel'); return { ...state, state: 'cancelled' } },
      forget: () => { pending = null },
      ...overrides,
    },
  }
  return { ...setupSession(history), history, calls, state }
}

test('server refresh survives navigation, wins over a fresh cached result and never reuploads', async () => {
  const { session, cache, panels, workers, calls, state } = serverSession()
  cache.save(key, complete(28))
  session.load(blitz, { refresh: true })
  await settled()
  assert.equal(panels.get(key).update.status, 'queued')
  session.dispose()
  const finished = Date.now() - 30_000
  Object.assign(state, { state: 'completed', snapshotId: 7, updatedAt: new Date(finished).toISOString() })
  session.load(blitz)
  await settled()
  assert.deepEqual(calls, ['start', 'poll'])
  assert.equal(workers.length, 0)
  assert.equal(cache.read(key).result.tactics.score, 94)
  assert.equal(cache.read(key).savedAt, finished)
  assert.equal(panels.get(key).saved.result.tactics.score, 94)
})

test('progress and cancellation preserve the old chart and discard a late progress response', async () => {
  const reading = Promise.withResolvers()
  const { session, panels, cache, workers, calls, state } = serverSession({ read: () => reading.promise })
  cache.save(key, complete(33))
  Object.assign(state, { state: 'running', total: 28, evaluated: 6, skipped: 2 })
  session.load(blitz, { refresh: true })
  await settled()
  assert.equal(panels.get(key).update.evaluated, 6)
  assert.equal(panels.get(key).update.analyzed, 28)
  session.dispose()
  session.load(blitz)
  await settled()
  await session.cancel(blitz)
  reading.resolve(state)
  await settled()
  assert.deepEqual(calls, ['start', 'cancel'])
  assert.equal(panels.get(key).update.status, 'cancelled')
  assert.equal(cache.read(key).result.tactics.score, 33)
  assert.equal(workers.length, 0)
})

test('a completed job reopened days later stays visible while a fresh run starts', async () => {
  const { session, panels, calls } = serverSession({
    read: async () => ({ ...blitz, id: 'job', state: 'completed', snapshotId: 7, updatedAt: new Date(1).toISOString() }),
  })
  session.load(blitz)
  await settled()
  session.dispose()
  session.load(blitz)
  await settled()
  assert.deepEqual(calls, ['start', 'start'])
  assert.equal(panels.get(key).saved.result.tactics.score, 94)
  assert.equal(panels.get(key).update.status, 'queued')
  session.dispose()
})

test('unavailable submission falls back locally, while an accepted job stays on the server', async () => {
  const offline = async () => { throw new Error('offline') }
  const initial = serverSession({ start: offline })
  initial.session.load(blitz)
  await settled()
  assert.equal(initial.workers.length, 1)
  assert.equal(initial.panels.get(key).update.fallback, true)
  initial.session.dispose()
  const running = serverSession({ read: offline })
  running.session.load(blitz)
  await settled()
  running.session.dispose()
  running.session.load(blitz)
  await settled()
  assert.equal(running.workers.length, 0)
  assert.equal(running.panels.get(key).update.status, 'reconnecting')
  running.session.dispose()
})

test('an empty or failed server job never stores an incomplete chart', async () => {
  for (const [state, status] of [['completed', 'empty'], ['failed', 'error']]) {
    const { session, panels, cache, history } = serverSession({
      start: async () => ({ ...blitz, id: 'job', state, snapshotId: null }),
    })
    session.load(blitz)
    await settled()
    assert.equal(panels.get(key).update.status, status)
    assert.equal(cache.read(key), undefined)
    assert.equal(history.jobs.pending(key), null)
  }
})
