import { useLayoutEffect, useMemo, useState } from 'react'
import { CircleHelp, RefreshCw } from 'lucide-react'
import { Fingerprint, Playstyle } from './Charts.jsx'
import { observedSkill, SKILL_AXES } from './skills.js'
import { analysisKey } from './analysisCache.js'
import { createAnalysisSession } from './analysisSession.js'

function formatCount(value) {
  return value.toLocaleString()
}

export function LiveFingerprint({ platformId, username, mode, limit, onScoring }) {
  const [panels, setPanels] = useState({})
  const [session] = useState(() => createAnalysisSession(
    (key, panel) => setPanels(current => ({ ...current, [key]: panel })),
    () => new Worker(new URL('./analysisWorker.js', import.meta.url), { type: 'module' }),
  ))
  const request = useMemo(() => ({ platformId, username, mode, limit }), [platformId, username, mode, limit])

  useLayoutEffect(() => session.dispose, [session])
  useLayoutEffect(() => { session.load(request) }, [session, request])

  const { saved, update } = panels[analysisKey(request)] ?? {}
  const status = update?.status
  const busy = ['fetching', 'preparing', 'analyzing'].includes(status)
  const error = status === 'error' ? update.message : update?.engineError
  const analysis = saved?.result
  const style = analysis?.style ?? update?.style
  const refresh = () => session.load(request, { refresh: true, previous: saved })

  return (
    <div className="live-analysis">
      <section className="panel fingerprint-panel live-fingerprint" aria-labelledby="live-fingerprint-heading">
        <div className="section-heading">
          <div>
            <h2 id="live-fingerprint-heading">Skill fingerprint</h2>
            <p className="fingerprint-scope">
              {username} · {mode}
              {analysis && ` · ${formatCount(analysis.analyzed)} games analyzed`}
              {analysis?.skipped > 0 && ` · ${formatCount(analysis.skipped)} unreadable`}
              {saved && (
                <time dateTime={new Date(saved.savedAt).toISOString()}>
                  {' · Updated '}{new Date(saved.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </time>
              )}
            </p>
            {analysis && (
              <p className="fingerprint-scope">
                One radar covers the opening, middlegame and endgame. Each spoke reflects the decisions that tested that skill.
              </p>
            )}
          </div>
          <div className="analysis-actions">
            {saved && (
              <button className="button button-outline" onClick={refresh} disabled={busy}>
                <RefreshCw size={13} aria-hidden="true" /> {busy ? 'Refreshing…' : 'Refresh'}
              </button>
            )}
            <button className="icon-button" onClick={onScoring} aria-label="How skill scores work">
              <CircleHelp size={17} />
            </button>
          </div>
        </div>
        <div role="status">
          {status === 'fetching' && <p className="search-pending">Fetching recent rated games…</p>}
          {status === 'preparing' && <p className="search-pending">Replaying games and measuring playstyle…</p>}
          {status === 'analyzing' && (
            <>
              <p className="search-pending">
                {formatCount(update.evaluated)} of {formatCount(update.analyzed)} games analyzed
                {update.skipped > 0 && ` · ${formatCount(update.skipped)} unreadable`}
              </p>
              <progress aria-label="Stockfish analysis" value={update.evaluated} max={update.analyzed} />
            </>
          )}
          {status === 'empty' && <p className="search-pending">No completed rated {mode.toLowerCase()} games found.</p>}
          {status === 'complete' && !error && <p className="search-pending">The imported games could not be read.</p>}
          {saved && update && !busy && <p className="search-pending">Showing the previous analysis.</p>}
        </div>
        {error && (
          <div>
            <p className="search-error" role="alert">
              {!saved && update.engineError ? `${error} Playstyle is available below.` : error}
            </p>
            {!saved && <button className="button button-outline live-retry" onClick={refresh}>Retry analysis</button>}
          </div>
        )}
        {analysis && <Fingerprint skills={SKILL_AXES.map(axis => observedSkill(axis, analysis[axis.id]))} />}
      </section>
      {style && <Playstyle key={mode} style={style} />}
    </div>
  )
}
