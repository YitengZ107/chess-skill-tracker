import { analysisKey, createAnalysisCache } from './analysisCache.js'

const browserCache = createAnalysisCache()

// A profile and game window share a session. Only modes explicitly opened
// by the player start workers, with one job per mode.
export function createAnalysisSession(notify, createWorker, cache = browserCache) {
  const jobs = new Map()

  function load(request, { refresh = false, previous } = {}) {
    const key = analysisKey(request)
    if (jobs.has(key)) return
    // A chart can expire while it is open. Keep it visible during a manual refresh.
    const saved = cache.read(key) ?? (refresh && previous?.key === key ? previous : undefined)
    if (saved && !refresh) {
      notify(key, { saved })
      return
    }

    const job = {}
    jobs.set(key, job)
    notify(key, { saved, update: { status: 'fetching' } })

    function receive(data) {
      if (jobs.get(key) !== job) return
      if (['complete', 'empty', 'error'].includes(data.status)) {
        jobs.delete(key)
        job.worker?.terminate()
      }
      const entry = data.status === 'complete' && cache.save(key, data)
      notify(key, entry ? { saved: entry } : { saved, update: data })
    }

    const failed = () => receive({ status: 'error', message: 'Couldn’t run the game analysis. Try again.' })
    // A StrictMode effect replay or immediate unmount can cancel the job
    // before the worker starts fetching games.
    queueMicrotask(() => {
      if (jobs.get(key) !== job) return
      try {
        job.worker = createWorker()
        job.worker.onmessage = ({ data }) => receive(data)
        job.worker.onerror = failed
        job.worker.onmessageerror = failed
        job.worker.postMessage(request)
      } catch {
        failed()
      }
    })
  }

  function dispose() {
    for (const job of jobs.values()) job.worker?.terminate()
    jobs.clear()
  }

  return { load, dispose }
}
