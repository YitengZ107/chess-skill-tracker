import { useEffect, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { Fingerprint, Playstyle } from './Charts.jsx'
import { observedSkill, SKILL_AXES } from './skills.js'

function formatCount(value) {
  return value.toLocaleString()
}

export function LiveFingerprint({ platformId, username, mode, limit, onScoring }) {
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
    <div className="live-analysis">
      <section className="panel fingerprint-panel live-fingerprint" aria-labelledby="live-fingerprint-heading">
        <div className="section-heading">
          <div>
            <h2 id="live-fingerprint-heading">Skill fingerprint</h2>
            <p className="fingerprint-scope">
              {username} · {mode}
              {complete && ` · ${formatCount(analysis.analyzed)} games analyzed`}
              {complete && analysis.skipped > 0 && ` · ${formatCount(analysis.skipped)} unreadable`}
            </p>
            {complete && !error && (
              <p className="fingerprint-scope">
                One radar covers the opening, middlegame and endgame. Each spoke reflects the decisions that tested that skill.
              </p>
            )}
          </div>
          <button className="icon-button" onClick={onScoring} aria-label="How skill scores work">
            <CircleHelp size={17} />
          </button>
        </div>
        <div role="status">
          {status === 'fetching' && <p className="search-pending">Fetching recent rated games…</p>}
          {status === 'preparing' && <p className="search-pending">Replaying games and measuring playstyle…</p>}
          {status === 'analyzing' && (
            <>
              <p className="search-pending">
                {formatCount(analysis.evaluated)} of {formatCount(analysis.analyzed)} games analyzed
                {analysis.skipped > 0 && ` · ${formatCount(analysis.skipped)} unreadable`}
              </p>
              <progress aria-label="Stockfish analysis" value={analysis.evaluated} max={analysis.analyzed} />
            </>
          )}
          {status === 'empty' && <p className="search-pending">No completed rated {mode.toLowerCase()} games found.</p>}
          {status === 'complete' && !complete && <p className="search-pending">The imported games could not be read.</p>}
        </div>
        {error && (
          <div>
            <p className="search-error" role="alert">
              {analysis.engineError ? `${error} Playstyle is available below.` : error}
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
        {complete && !error && <Fingerprint skills={SKILL_AXES.map(axis => observedSkill(axis, analysis[axis.id]))} />}
      </section>
      {analysis.style && <Playstyle style={analysis.style} />}
    </div>
  )
}
