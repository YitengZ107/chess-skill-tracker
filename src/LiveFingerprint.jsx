import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { CircleHelp, History, RefreshCw } from 'lucide-react'
import { Fingerprint, Playstyle } from './Charts.jsx'
import { observedSkill, SKILL_AXES } from './skills.js'
import { analysisKey } from './analysisCache.js'
import { createAnalysisSession } from './analysisSession.js'
import { createHistory } from './analysisHistory.js'
import { HistoryPicker } from './HistoryPicker.jsx'

const history = createHistory(import.meta.env.VITE_HISTORY_API)

function formatCount(value) {
  return value.toLocaleString()
}

export function LiveFingerprint({ platformId, username, mode, limit, onScoring }) {
  const [panels, setPanels] = useState({})
  const [showHistory, setShowHistory] = useState(false)
  const [past, setPast] = useState(null)
  const selectPast = useCallback(entry => {
    setPast(entry)
    setShowHistory(false)
  }, [])
  const [session] = useState(() => createAnalysisSession(
    (key, panel) => setPanels(current => ({ ...current, [key]: panel })),
    () => new Worker(new URL('./analysisWorker.js', import.meta.url), { type: 'module' }),
    undefined, history,
  ))
  const request = useMemo(() => ({ platformId, username, mode, limit }), [platformId, username, mode, limit])

  useLayoutEffect(() => session.dispose, [session])
  useLayoutEffect(() => {
    selectPast(null)
    session.load(request)
  }, [session, request, selectPast])

  const { saved: current, update, syncing, syncFailed } = panels[analysisKey(request)] ?? {}
  const saved = past ?? current
  const status = update?.status
  const busy = ['fetching', 'preparing', 'analyzing'].includes(status)
  const error = status === 'error' ? update.message : update?.engineError
  const analysis = saved?.result
  const style = analysis?.style ?? update?.style
  const refresh = () => {
    selectPast(null)
    session.load(request, { refresh: true, previous: current })
  }

  return (
    <div className="live-analysis">
      <section className="panel fingerprint-panel live-fingerprint" aria-labelledby="live-fingerprint-heading">
        <div className="section-heading">
          <div>
            <h2 id="live-fingerprint-heading">Skill fingerprint</h2>
            <p className="fingerprint-scope">
              {mode}
              {analysis && ` · ${formatCount(analysis.analyzed)} games analyzed`}
              {analysis?.skipped > 0 && ` · ${formatCount(analysis.skipped)} unreadable`}
              {saved && (
                <time dateTime={new Date(saved.savedAt).toISOString()}>
                  {past || new Date(saved.savedAt).toDateString() !== new Date().toDateString()
                    ? ' · Saved ' + new Date(saved.savedAt).toLocaleString()
                    : ' · Updated ' + new Date(saved.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </time>
              )}
            </p>
          </div>
          <div className="analysis-actions">
            {history && (
              <button className="button button-outline" aria-expanded={showHistory}
                onClick={() => setShowHistory(open => !open)}>
                <History size={13} aria-hidden="true" /> History
              </button>
            )}
            {past ? (
              <button className="button button-outline" onClick={() => selectPast(null)}>Back to latest</button>
            ) : saved && (
              <button className="button button-outline" onClick={refresh} disabled={busy}>
                <RefreshCw size={13} aria-hidden="true" /> {busy ? 'Refreshing…' : 'Refresh'}
              </button>
            )}
            <button className="icon-button" onClick={onScoring} aria-label="How skill scores work">
              <CircleHelp size={17} />
            </button>
          </div>
        </div>
        {showHistory && (syncing
          ? <p className="search-pending" role="status">Saving the latest analysis…</p>
          : <HistoryPicker history={history} request={request} onSelect={selectPast} />)}
        {syncFailed && <p className="search-pending" role="status">Couldn’t save the latest analysis to history. The local result is still available.</p>}
        <div role="status">
          {past && <p className="search-pending">Viewing a previous analysis.</p>}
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
          {current && !past && update && !busy && <p className="search-pending">Showing the previous analysis.</p>}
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
