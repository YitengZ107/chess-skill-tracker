import { analysisKey, createAnalysisCache, lifetime } from './analysisCache.js'

const browserCache = createAnalysisCache()

// A profile and game window share a session. Only modes explicitly opened
// by the player start workers, with one job per mode.
export function createAnalysisSession(notify, createWorker, cache = browserCache, history = null) {
  const jobs = new Map()
  const uploads = new Map()

  function load(request, { refresh = false, previous, local = false } = {}) {
    const key = analysisKey(request)
    if (jobs.has(key)) return
    // A chart can expire while it is open. Keep it visible during a manual refresh.
    let saved = cache.read(key) ?? (refresh && previous?.key === key ? previous : undefined)
    uploads.delete(key)
    const remote = local ? null : history?.jobs
    const pending = remote?.pending(key)
    if (saved && !refresh && !pending) {
      notify(key, { saved })
      return
    }

    const job = { controller: new AbortController() }
    jobs.set(key, job)
    notify(key, { saved, update: { status: 'fetching' } })

    function receive({ history: evidence, ...data }) {
      if (jobs.get(key) !== job) return
      if (['complete', 'empty', 'error'].includes(data.status)) {
        jobs.delete(key)
        job.worker?.terminate()
      }
      const entry = data.status === 'complete' && cache.save(key, data)
      if (entry && history && evidence) {
        // A failed upload must never replace a chart or a newer refresh.
        uploads.set(key, job)
        notify(key, { saved: entry, syncing: true })
        function finishUpload(syncFailed) {
          if (uploads.get(key) !== job) return
          uploads.delete(key)
          notify(key, { saved: entry, syncFailed })
        }
        history.save(request, data.skipped, evidence).then(() => finishUpload(false), () => finishUpload(true))
      } else notify(key, entry ? { saved: entry } : { saved, update: data })
    }

    const failed = () => receive({ status: 'error', message: 'Couldn’t run the game analysis. Try again.' })
    const { signal } = job.controller
    function remoteError(message) {
      receive({ status: 'error', message, server: true })
    }

    async function watch(state) {
      if (jobs.get(key) !== job) return
      if (analysisKey(state) !== key || state.id !== job.id) throw new Error('Incompatible job')
      if (state.state === 'completed') {
        if (state.snapshotId) {
          const entry = await history.load(request, state.snapshotId, signal)
          if (jobs.get(key) !== job) return
          if (entry.source !== 'server') throw new Error('Unverified analysis')
          // Identical evidence reuses a historical snapshot. Freshness comes
          // from job completion, even when reopening the page days later.
          const savedAt = Math.min(Date.now(), Date.parse(state.updatedAt))
          if (!Number.isFinite(savedAt)) throw new Error('Invalid completion time')
          if (Date.now() - savedAt >= lifetime) {
            remote.forget(key, job.id)
            jobs.delete(key)
            return load(request, { refresh: true, previous: { ...entry, savedAt } })
          }
          const cached = cache.save(key, entry.result, savedAt)
          if (!cached) throw new Error('Incomplete analysis')
          jobs.delete(key)
          notify(key, { saved: cached })
        } else receive({ status: 'empty' })
      } else if (state.state === 'failed') {
        remoteError(state.message || 'Server analysis failed.')
      } else if (state.state === 'cancelled') {
        jobs.delete(key)
        notify(key, { saved, update: { status: 'cancelled' } })
      } else {
        job.failures = 0
        const status = state.state === 'queued' ? 'queued' : state.total ? 'analyzing' : 'fetching'
        notify(key, { saved, update: { status, server: true, message: state.message,
          analyzed: state.total, evaluated: state.evaluated, skipped: state.skipped } })
        job.timer = setTimeout(poll, 1500)
        return
      }
      remote.forget(key, job.id)
    }

    async function poll() {
      if (signal.aborted || job.cancelling) return
      try {
        const state = await remote.read(job.id, signal)
        if (!job.cancelling) await watch(state)
      } catch (error) {
        if (jobs.get(key) !== job || job.cancelling) return
        if (error.status === 404) {
          remote.forget(key, job.id)
          return remoteError('This job is no longer available. Start a new analysis.')
        }
        job.failures = (job.failures ?? 0) + 1
        if (job.failures >= 4) return remoteError('Lost contact with the server. Retry to reconnect.')
        notify(key, { saved, update: { status: 'reconnecting', server: true } })
        job.timer = setTimeout(poll, 1500 * job.failures)
      }
    }

    job.cancel = async () => {
      if (!job.id || job.cancelling) return
      job.cancelling = true
      clearTimeout(job.timer)
      notify(key, { saved, update: { status: 'cancelling', server: true } })
      try {
        const state = await remote.cancel(job.id, signal)
        await watch(state)
      } catch {
        if (!signal.aborted) remoteError('Couldn’t confirm cancellation. Retry to check the job.')
      }
    }
    // A StrictMode effect replay or immediate unmount can cancel the job
    // before the worker starts fetching games.
    queueMicrotask(async () => {
      if (jobs.get(key) !== job) return
      if (pending) {
        job.id = pending
        return poll()
      }
      if (history && !refresh) {
        try {
          const { items } = await history.list(request, signal, undefined, 1)
          if (items.length && !signal.aborted) {
            const latest = await history.load(request, items[0].id, signal)
            if (signal.aborted) return
            const age = Date.now() - latest.savedAt
            if (age >= 0 && age < lifetime) {
              saved = cache.save(key, latest.result, latest.savedAt)
              if (saved) {
                jobs.delete(key)
                notify(key, { saved })
                return
              }
            } else if (Number.isFinite(age)) {
              saved = latest
              notify(key, { saved, update: { status: 'fetching' } })
            }
          }
        } catch {
          // The browser engine still works when storage or the API is unavailable.
        }
      }
      if (jobs.get(key) !== job) return
      if (remote) {
        try {
          const state = await remote.start(request, signal)
          job.id = state.id
          return await watch(state)
        } catch (error) {
          if (signal.aborted) return
          if (job.id) return poll()
          if (error.status === 429) return remoteError('The analysis queue is full. Try again shortly.')
          // The server could not accept a job. Use the existing browser worker.
          job.fallback = true
        }
      }
      try {
        job.worker = createWorker()
        job.worker.onmessage = ({ data }) => {
          if (job.fallback && data.status !== 'complete') data.fallback = true
          receive(data)
        }
        job.worker.onerror = failed
        job.worker.onmessageerror = failed
        job.worker.postMessage(history ? { ...request, history: true } : request)
        if (job.fallback) notify(key, { saved, update: { status: 'fetching', fallback: true } })
      } catch {
        failed()
      }
    })
  }

  function dispose() {
    for (const job of jobs.values()) {
      job.controller.abort()
      clearTimeout(job.timer)
      job.worker?.terminate()
    }
    jobs.clear()
    uploads.clear()
  }

  return { load, dispose, cancel: request => jobs.get(analysisKey(request))?.cancel() }
}
