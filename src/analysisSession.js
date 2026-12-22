import { analysisKey, createAnalysisCache, lifetime } from './analysisCache.js'

const browserCache = createAnalysisCache()

// A profile and game window share a session. Only modes explicitly opened
// by the player start workers, with one job per mode.
export function createAnalysisSession(notify, createWorker, cache = browserCache, history = null) {
  const jobs = new Map()
  const uploads = new Map()

  function load(request, { refresh = false, previous } = {}) {
    const key = analysisKey(request)
    if (jobs.has(key)) return
    // A chart can expire while it is open. Keep it visible during a manual refresh.
    let saved = cache.read(key) ?? (refresh && previous?.key === key ? previous : undefined)
    uploads.delete(key)
    if (saved && !refresh) {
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
    // A StrictMode effect replay or immediate unmount can cancel the job
    // before the worker starts fetching games.
    queueMicrotask(async () => {
      if (jobs.get(key) !== job) return
      if (history && !refresh) {
        try {
          const { signal } = job.controller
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
      try {
        job.worker = createWorker()
        job.worker.onmessage = ({ data }) => receive(data)
        job.worker.onerror = failed
        job.worker.onmessageerror = failed
        job.worker.postMessage(history ? { ...request, history: true } : request)
      } catch {
        failed()
      }
    })
  }

  function dispose() {
    for (const job of jobs.values()) {
      job.controller.abort()
      job.worker?.terminate()
    }
    jobs.clear()
    uploads.clear()
  }

  return { load, dispose }
}
