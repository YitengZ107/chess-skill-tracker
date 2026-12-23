import { analysisKey } from './analysisCache.js'

export const analysisVersion = 'sf19-lite-6000-24000-v1'
const storageKey = 'chesstracker:history-key'

function browserKey(storage) {
  let key = storage.getItem(storageKey)
  if (!key) {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    key = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    storage.setItem(storageKey, key)
  }
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid history key')
  return key
}

export function createHistory(base, storage = () => window.localStorage, enableJobs = false) {
  if (!base) return null
  const path = base.replace(/\/$/, '')
  async function request(suffix, signal, body, resource = '/analyses') {
    const headers = { Authorization: `Bearer ${browserKey(storage())}` }
    const timeout = AbortSignal.timeout(10_000)
    if (body) headers['Content-Type'] = 'application/json'
    const response = await fetch(path + resource + suffix, {
      method: body ? 'POST' : 'GET', headers, redirect: 'error',
      body: body && JSON.stringify(body),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    })
    if (!response.ok) throw Object.assign(new Error(`History unavailable (${response.status})`), { status: response.status })
    return response.json()
  }

  // Keep a pointer across reloads, even when refreshing a still-fresh chart.
  const pointer = key => 'chesstracker:job:' + analysisVersion + ':' + key
  const jobs = enableJobs ? {
    pending(key) {
      try {
        const id = storage().getItem(pointer(key))
        if (/^[a-f0-9-]{36}$/.test(id)) return id
      } catch { /* Browser-only analysis can still run. */ }
    },
    async start(profile, signal) {
      const job = await request('', signal, profile, '/jobs')
      try { storage().setItem(pointer(analysisKey(profile)), job.id) } catch { /* Storage quota. */ }
      return job
    },
    read(id, signal) {
      return request('/' + id, signal, undefined, '/jobs')
    },
    cancel(id, signal) {
      return request('/' + id + '/cancel', signal, {}, '/jobs')
    },
    forget(key, id) {
      try {
        if (this.pending(key) === id) storage().removeItem(pointer(key))
      } catch { /* Another tab may already have cleared storage. */ }
    },
  } : null

  return {
    jobs,
    save(profile, skipped, evidence) {
      return request('', undefined, { ...profile, version: analysisVersion, skipped, ...evidence })
    },
    list(profile, signal, before, take = 20) {
      const query = new URLSearchParams(profile)
      query.set('take', take)
      if (before) query.set('before', before)
      return request('?' + query, signal)
    },
    async load(profile, id, signal) {
      const snapshot = await request('/' + id, signal)
      const key = analysisKey(profile)
      if (snapshot.version !== analysisVersion || key !== analysisKey(snapshot) || snapshot.id !== id) {
        throw new Error('Incompatible analysis')
      }
      const { restoreAnalysis, skillScores } = await import('./analysisEvidence.js')
      const result = restoreAnalysis(snapshot)
      const savedAt = Date.parse(snapshot.savedAt)
      if (!Number.isFinite(savedAt) || Object.entries(skillScores(result))
        .some(([skill, score]) => snapshot.scores[skill] !== score)) {
        throw new Error('Inconsistent analysis')
      }
      return { key, savedAt, result, source: snapshot.source }
    },
  }
}
