import { useEffect, useState } from 'react'

export function HistoryPicker({ history, request, onSelect }) {
  const [page, setPage] = useState({ items: [] })
  const [pending, setPending] = useState(true)
  const [error, setError] = useState(false)
  const [action, setAction] = useState({})

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function read() {
      setPending(true)
      setError(false)
      try {
        if (action.id) {
          const saved = await history.load(request, action.id, signal)
          if (!signal.aborted) onSelect(saved)
        } else {
          const result = await history.list(request, signal, action.before)
          if (!signal.aborted) {
            setPage(current => ({
              items: action.before ? current.items.concat(result.items) : result.items,
              next: result.next,
            }))
          }
        }
      } catch {
        if (!signal.aborted) setError(true)
      } finally {
        if (!signal.aborted) setPending(false)
      }
    }
    read()
    return () => controller.abort()
  }, [history, request, action, onSelect])

  return (
    <div className="analysis-history" aria-label="Previous analyses" role="group">
      <span>Saved on the server for this browser</span>
      {page.items.length > 0 && (
        <label className="select-wrap">
          <span className="sr-only">Choose a previous analysis</span>
          <select value="" disabled={pending} onChange={event => setAction({ id: Number(event.target.value) })}>
            <option value="" disabled>Choose a date</option>
            {page.items.map(item => (
              <option key={item.id} value={item.id}>
                {new Date(item.savedAt).toLocaleString()} · {item.analyzed} games
                {item.source === 'server' ? ' · Server' : ' · Browser'}
                {item.rating != null && ` · Rated ${item.rating}`}
                {item.wins + item.draws + item.losses === item.analyzed &&
                  ` · ${item.wins}W ${item.draws}D ${item.losses}L`}
              </option>
            ))}
          </select>
        </label>
      )}
      {page.next && (
        <button className="text-button" disabled={pending} onClick={() => setAction({ before: page.next })}>
          Load older results
        </button>
      )}
      <span role="status">
        {pending ? 'Loading…' : error ? 'Couldn’t load history.' : !page.items.length && 'No saved analyses yet.'}
      </span>
      {error && <button className="text-button" onClick={() => setAction({ ...action })}>Try again</button>}
    </div>
  )
}
