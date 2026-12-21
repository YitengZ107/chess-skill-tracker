import { useEffect, useState } from 'react'
import { Fingerprint } from './Charts.jsx'
import { SKILL_AXES } from './data.js'

const minimumOpeningOpportunities = 5

function formatCount(value) {
  return value.toLocaleString()
}

function observedSkills(result) {
  return SKILL_AXES.map(axis => {
    const counts = result[axis.id]
    const limitedEvidence = axis.id === 'opening' && counts &&
      counts.opportunities < minimumOpeningOpportunities
    return {
      ...axis,
      score: counts?.opportunities && !limitedEvidence
        ? Math.round((counts.points ?? 100 * counts.successful) / counts.opportunities)
        : null,
      status: limitedEvidence ? 'Limited evidence' : undefined,
    }
  })
}

export function LiveFingerprint({ platformId, username, mode, limit }) {
  const [analysis, setAnalysis] = useState({ status: 'fetching' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const worker = new Worker(new URL('./analysisWorker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => setAnalysis(data)
    worker.onerror = () => setAnalysis({
      status: 'error',
      message: 'Couldn’t start the game analysis. Try again.',
    })
    worker.postMessage({ platformId, username, mode, limit })
    return () => worker.terminate()
  }, [platformId, username, mode, limit, attempt])

  const { status } = analysis
  const complete = status === 'complete' && analysis.analyzed > 0
  const error = status === 'error' ? analysis.message : analysis.engineError

  return (
    <section className="panel fingerprint-panel live-fingerprint" aria-labelledby="live-fingerprint-heading">
      <div className="section-heading">
        <div>
          <h2 id="live-fingerprint-heading">Skill fingerprint</h2>
          <p className="fingerprint-scope">
            {username} · {mode}
            {complete && ` · ${formatCount(analysis.analyzed)} games analyzed`}
            {complete && analysis.skipped > 0 && ` · ${formatCount(analysis.skipped)} unreadable`}
          </p>
          {complete && (
            <p className="fingerprint-scope">
              Each spoke summarizes your grades on qualifying decisions in these games.
            </p>
          )}
        </div>
      </div>
      <div role="status">
        {status === 'fetching' && <p className="search-pending">Fetching recent rated games…</p>}
        {status === 'preparing' && <p className="search-pending">Replaying games and checking opening lines…</p>}
        {status === 'grading-opening' && <p className="search-pending">Stockfish is grading opening decisions…</p>}
        {status === 'analyzing' && (
          <p className="search-pending">
            Stockfish evaluated {formatCount(analysis.evaluated)} of {formatCount(analysis.analyzed)} games
            {analysis.skipped > 0 && ` · ${formatCount(analysis.skipped)} unreadable`}
          </p>
        )}
        {status === 'empty' && <p className="search-pending">No completed rated {mode.toLowerCase()} games found.</p>}
        {status === 'complete' && !complete && <p className="search-pending">The imported games could not be read.</p>}
      </div>
      {error && (
        <div>
          <p className="search-error" role="alert">
            {analysis.engineError ? `${error} Partial results are available below.` : error}
          </p>
          <button
            className="button button-outline live-retry"
            onClick={() => {
              setAnalysis({ status: 'fetching' })
              setAttempt(attempt => attempt + 1)
            }}
          >
            Retry analysis
          </button>
        </div>
      )}
      {complete && <Fingerprint skills={observedSkills(analysis)} />}
    </section>
  )
}
