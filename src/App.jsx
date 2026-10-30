import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Copy, Crosshair, ExternalLink, FlaskConical, Focus, Gamepad2, LayoutDashboard, Lightbulb, ListFilter, Menu, RotateCcw, Search, Shield, Sparkles, Swords, Target, TrendingUp, Trophy, Waypoints, X, Zap } from 'lucide-react'
import { createProfile, filterGames, KNIGHT_TARGETS, MODES, movePuzzleKnight, PERIODS, PUZZLE_PIECES, SAMPLE_HANDLE, validateHandle } from './data.js'
import { Fingerprint, RatingChart } from './Charts.jsx'

const navigation = [
  { id: 'overview', label: 'Player overview', icon: LayoutDashboard },
  { id: 'tactics', label: 'Tactical profile', icon: Crosshair },
  { id: 'games', label: 'Match history', icon: Swords },
  { id: 'roadmap', label: 'Build roadmap', icon: Waypoints },
]

function initialValue(key, fallback, valid) {
  const value = new URLSearchParams(window.location.search).get(key)
  return value && (!valid || valid.includes(value)) ? value : fallback
}

function Modal({ title, eyebrow, children, onClose, wide = false }) {
  const titleId = useId()
  const dialog = useRef(null)
  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.querySelector('button')?.focus()
    const onKey = event => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'Tab') {
        const elements = [...dialog.current.querySelectorAll('button:not([disabled]), a[href], input, select, [tabindex="0"]')]
        const first = elements[0], last = elements.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', onKey); previousFocus?.focus() }
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialog} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header"><div><span className="eyebrow">{eyebrow}</span><h2 id={titleId}>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={20}/></button></header>
      {children}
    </section>
  </div>
}

const pieceGlyphs = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' }
const pieceNames = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

function ChessBoard({ pieces = PUZZLE_PIECES, selected = null, solved = false, onSquare }) {
  return <div className="chessboard" role="group" aria-label="Sample tactic. White to move. Find a knight fork.">
    {Array.from({ length: 64 }, (_, i) => {
      const rank = 8 - Math.floor(i / 8), fileIndex = i % 8, file = 'abcdefgh'[fileIndex], square = file + rank
      const piece = pieces[square], isWhite = piece && piece === piece.toUpperCase()
      const isTarget = selected === 'e4' && KNIGHT_TARGETS.includes(square)
      const label = `${square}${piece ? `, ${isWhite ? 'White' : 'Black'} ${pieceNames[piece.toLowerCase()]}` : ', empty'}`
      return <button key={square} className={`square ${(Math.floor(i / 8) + fileIndex) % 2 ? 'dark' : 'light'} ${selected === square ? 'selected' : ''} ${solved && square === 'd6' ? 'solved-square' : ''}`} onClick={() => onSquare?.(square)} aria-label={label} aria-pressed={selected === square} disabled={!onSquare}>
        {fileIndex === 0 && <span className="rank-coordinate" aria-hidden="true">{rank}</span>}
        {rank === 1 && <span className="file-coordinate" aria-hidden="true">{file}</span>}
        {piece && <span aria-hidden="true" className={`piece ${isWhite ? 'white-piece' : 'black-piece'}`}>{pieceGlyphs[piece.toLowerCase()]}</span>}
        {isTarget && !piece && <span className="move-dot" aria-hidden="true"/>}
      </button>
    })}
  </div>
}

function Puzzle({ expanded = false }) {
  const [pieces, setPieces] = useState({ ...PUZZLE_PIECES })
  const [selected, setSelected] = useState(null)
  const [solved, setSolved] = useState(false)
  const [message, setMessage] = useState('White to move. Find the fork.')
  const [revealed, setRevealed] = useState(false)
  function solve(reveal = false) {
    setPieces(movePuzzleKnight(PUZZLE_PIECES, 'd6'))
    setSolved(true); setSelected(null); setRevealed(reveal)
    setMessage(reveal ? 'The move is Nd6+.' : 'Nice find. Nd6+ is a royal fork!')
  }
  function selectSquare(square) {
    if (solved) return
    if (square === 'e4') { setSelected(selected ? null : 'e4'); setMessage('Where can the knight check the king and attack the queen?'); return }
    if (selected && square === 'd6') { solve(); return }
    if (selected && KNIGHT_TARGETS.includes(square)) setMessage('Look for a check that also attacks the queen.')
    else { setSelected(null); setMessage('Start with the white knight on e4.') }
  }
  function reset() { setPieces({ ...PUZZLE_PIECES }); setSelected(null); setSolved(false); setRevealed(false); setMessage('White to move. Find the fork.') }
  return <div className={`puzzle ${expanded ? 'expanded-puzzle' : ''}`}>
    <div className="board-topline"><span><span className="white-dot"/> White to move</span><span className="soft-tag">Fork · Sample puzzle</span></div>
    <ChessBoard pieces={pieces} selected={selected} solved={solved} onSquare={selectSquare}/>
    <p className={`puzzle-message ${solved ? 'success-text' : ''}`} role="status">{solved && <CheckCheck size={15}/>} {message}</p>
    {solved && <p className="puzzle-explanation">The knight on d6 attacks the king on e8 and queen on c8. After the king moves, Nxc8 wins the queen.</p>}
    <div className="puzzle-actions"><button className={solved ? 'text-button' : 'button button-muted'} onClick={solved ? reset : () => solve(true)}>{solved ? <><RotateCcw size={14}/> Try again</> : <><Lightbulb size={14}/> Reveal move</>}</button>{!solved && <span className="muted tiny">Select e4, then your move</span>}{solved && <span className="tiny muted">{revealed ? 'Solution revealed' : 'Tactic completed'}</span>}</div>
  </div>
}

function StatCard({ label, icon: Icon, children, footnote, accent = false }) {
  return <section className={`stat-card ${accent ? 'accent-card' : ''}`}><div className="stat-label">{label}<Icon size={17}/></div>{children}<div className="stat-footnote">{footnote}</div></section>
}

function TacticCards({ profile, detailed = false, onSelect }) {
  return <div className={`tactic-grid ${detailed ? 'tactic-grid-detailed' : ''}`}>{profile.tactics.map(tactic => <button key={tactic.id} className="tactic-card" onClick={() => onSelect(tactic)} aria-label={`Review ${tactic.name}, ${tactic.score} percent found`}>
    <div className="tactic-card-top"><span className={`motif-icon ${tactic.color}`}>{tactic.symbol}</span><ArrowUpRight size={15}/></div>
    <div className="tactic-score"><span>{tactic.name}</span><strong>{tactic.score}<small>%</small></strong></div>
    <div className={`progress-track ${tactic.color}`}><span style={{ width: `${tactic.score}%` }}/></div>
    <div className="tactic-counts"><span>{tactic.found} found</span><span>{tactic.missed} missed</span></div>
    {detailed && <p>{tactic.description}</p>}
  </button>)}</div>
}

function Games({ onSelect, full = false, mode = 'Rapid' }) {
  const [filter, setFilter] = useState('All')
  const games = filterGames(filter).map(game => ({ ...game, time: mode === 'Rapid' ? game.time : mode === 'Blitz' ? '3 + 2' : '1 + 0' }))
  return <section className="panel games-panel" id="recent-games">
    <div className="section-heading"><div><span className="eyebrow">THE LATEST ON THE BOARD</span><h2>{full ? 'Match history' : 'Recent games'}<span className="count-tag">6</span></h2></div><label className="select-wrap compact-select"><ListFilter size={14}/><span className="sr-only">Filter games by result</span><select value={filter} onChange={e => setFilter(e.target.value)}><option value="All">All results</option><option value="Win">Wins</option><option value="Loss">Losses</option><option value="Draw">Draws</option></select><ChevronDown size={13}/></label></div>
    <div className="table-scroll"><table><thead><tr><th>RESULT</th><th>OPPONENT</th><th>OPENING</th><th>ACCURACY</th><th>RATING</th><th><span className="sr-only">Review game</span></th></tr></thead><tbody>{games.slice(0, full ? 6 : 4).map(game => <tr key={game.id}>
      <td><span className={`result result-${game.result.toLowerCase()}`}>{game.result === 'Win' ? 'W' : game.result === 'Loss' ? 'L' : 'D'}</span><span className="game-date">{game.date}</span></td>
      <td><strong>{game.opponent}</strong><span className="opponent-rating">{game.rating.toLocaleString()} <span>· {game.time}</span></span></td>
      <td className="opening-cell">{game.opening}<span className="opponent-rating">{game.moves} moves</span></td>
      <td><span className={game.accuracy > 87 ? 'lime-text' : ''}>{game.accuracy.toFixed(1)}<span className="muted">%</span></span></td>
      <td className={game.result === 'Win' ? 'lime-text' : game.result === 'Loss' ? 'peach-text' : 'muted'}>{game.delta}</td>
      <td><button className="game-review" onClick={() => onSelect(game)} aria-label={`Review sample game against ${game.opponent}`}><span>Review</span><ArrowUpRight size={14}/></button></td>
    </tr>)}</tbody></table></div>
    <div className="panel-footnote"><FlaskConical size={12}/> Illustrative match history. These games have not been imported from a real account.</div>
  </section>
}

function Roadmap() {
  const stages = [
    { stage: '01', state: 'Built', title: 'The profile experience', description: 'Responsive player profiles, tactical fingerprints, match history, and a playable sample tactic.', points: ['React + Vite interface', 'Searchable sample profiles', 'Time controls & result filters'], current: true },
    { stage: '02', state: 'Next up', title: 'Real games, real insights', description: 'Connect the profile to a Node.js API and turn imported games into reproducible analysis.', points: ['Chess.com public game import', 'PGN storage & background jobs', 'Stockfish analysis & motif events'] },
    { stage: '03', state: 'On the horizon', title: 'Your competitive identity', description: 'Build comparisons and calibrated insights once enough real evidence is available.', points: ['Rating-bracket benchmarks', 'Estimated strength & archetypes', 'Scouting, training & Lichess support'] },
  ]
  return <div className="roadmap-content"><div className="roadmap-intro"><span className="eyebrow lime-text">SMALL FIRST. SHARP ALWAYS.</span><h2>A profile today.<br/>A deeper game tomorrow.</h2><p>The original vision, built one useful layer at a time. This release establishes the interface before connecting the analysis pipeline.</p></div><div className="roadmap-grid">{stages.map(stage => <section key={stage.stage} className={`panel roadmap-card ${stage.current ? 'current-stage' : ''}`}><div className="roadmap-top"><span className="stage-number">{stage.stage}</span><span className={`status-tag ${stage.current ? 'complete' : ''}`}>{stage.current && <Check size={12}/>} {stage.state}</span></div><h3>{stage.title}</h3><p>{stage.description}</p><ul>{stage.points.map(point => <li key={point}>{stage.current ? <Check size={14}/> : <div className="hollow-dot"/>}{point}</li>)}</ul></section>)}</div><div className="principle-note"><Shield size={21}/><div><strong>Evidence before estimates.</strong><p>Calculation depth will be an inference, and predicted Elo needs calibration against real player data. Sample scores in this release demonstrate the layout.</p></div></div></div>
}

export default function App() {
  const [handle, setHandle] = useState(() => { const candidate = initialValue('player', SAMPLE_HANDLE); return validateHandle(candidate) ? SAMPLE_HANDLE : candidate })
  const [query, setQuery] = useState(handle)
  const [mode, setMode] = useState(() => initialValue('mode', 'Rapid', MODES))
  const [sampleSize, setSampleSize] = useState(() => Number(initialValue('period', '30', PERIODS.map(String))))
  const [view, setView] = useState(() => initialValue('view', 'overview', navigation.map(item => item.id)))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [modal, setModal] = useState(null)
  const searchRef = useRef(null)
  const closeModal = useCallback(() => setModal(null), [])
  const profile = useMemo(() => createProfile(handle, mode, sampleSize), [handle, mode, sampleSize])
  const pageTitle = navigation.find(item => item.id === view).label

  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('player', handle); url.searchParams.set('mode', mode); url.searchParams.set('period', String(sampleSize)); url.searchParams.set('view', view)
    window.history.replaceState(null, '', url)
    document.title = `${handle} · ${pageTitle} — Knightly`
  }, [handle, mode, sampleSize, view, pageTitle])
  useEffect(() => { if (!toast) return; const timeout = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timeout) }, [toast])
  function navigate(next) { setView(next); setMobileOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  function search(event) {
    event.preventDefault(); const validation = validateHandle(query); setError(validation)
    if (validation) { searchRef.current?.focus(); return }
    setHandle(query.trim()); setToast(`Sample profile for ${query.trim()}. Live game import is coming next.`)
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(window.location.href); setToast('Profile preview link copied.') }
    catch { setModal({ type: 'share' }) }
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to dashboard</a>
    {mobileOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
    <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Main navigation">
      <a className="brand" href="?player=SakuraChess"><img src="/favicon.svg" alt=""/><span>knightly<span className="brand-period">.</span></span></a>
      <span className="sidebar-label">YOUR WORKSPACE</span>
      <nav>{navigation.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${view === id ? 'active' : ''}`} onClick={() => navigate(id)} aria-current={view === id ? 'page' : undefined}><Icon size={18}/><span>{label}</span>{view === id && <span className="nav-active-dot"/>}</button>)}</nav>
      <div className="sidebar-promo"><div className="promo-icon"><Sparkles size={21}/></div><h3>Every move tells a story.</h3><p>Get to know the player behind the rating.</p><button onClick={() => setModal({ type: 'scoring' })}>How it works <ArrowUpRight size={14}/></button></div>
      <div className="sidebar-bottom"><div className="demo-avatar">K</div><div><strong>Demo workspace</strong><span>Interface preview · v0.1</span></div><span className="online-dot"/></div>
    </aside>

    <div className="main-shell">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle navigation" aria-expanded={mobileOpen}><Menu size={21}/></button><span className="breadcrumb">WORKSPACE <span>/</span> <strong>{view === 'roadmap' ? 'THE ROAD AHEAD' : 'PLAYER INTELLIGENCE'}</strong></span></div><div className="topbar-right"><span className="demo-indicator"><span className="online-dot"/> Interface preview</span><button className="icon-button" aria-label="About the sample scores" onClick={() => setModal({ type: 'scoring' })}><CircleHelp size={18}/></button><span className="topbar-avatar">K</span></div></header>
      <main id="main-content" tabIndex="-1">
        <div className="page-heading"><div><span className="eyebrow">YOUR CHESS, IN FOCUS.</span><h1>{pageTitle}<span className="heading-period">.</span></h1><p>{view === 'overview' ? 'Go beyond your rating. Understand your game.' : view === 'tactics' ? 'The patterns you see. The opportunities you miss.' : view === 'games' ? 'Every result has a story. Find the turning points.' : 'The first move is just the beginning.'}</p></div>{view !== 'roadmap' && <label className="select-wrap"><Clock3 size={15}/><span className="sr-only">Sample game window</span><select value={sampleSize} onChange={e => setSampleSize(Number(e.target.value))}>{PERIODS.map(period => <option key={period} value={period}>Last {period} games</option>)}</select><ChevronDown size={14}/></label>}</div>

        {view !== 'roadmap' && <>
          <form className="player-search" onSubmit={search} noValidate><Search size={19}/><label className="sr-only" htmlFor="player-search">Sample player username</label><input ref={searchRef} id="player-search" value={query} onChange={e => { setQuery(e.target.value); if (error) setError('') }} placeholder="Explore a Chess.com player…" maxLength={40} autoComplete="off" spellCheck="false" aria-invalid={!!error} aria-describedby={error ? 'search-error' : 'sample-disclosure'}/><span className="search-source">Chess.com</span><button type="submit" className="search-button">Explore profile <ArrowRight size={16}/></button></form>
          {error && <p id="search-error" className="form-error" role="alert">{error}</p>}
          <div id="sample-disclosure" className="sample-disclosure"><FlaskConical size={13}/><span>You’re exploring sample data. Real account import is the next step.</span><button onClick={() => navigate('roadmap')}>See the roadmap <ArrowUpRight size={12}/></button></div>

          <section className="profile-banner"><div className="profile-identity"><div className="player-avatar" aria-hidden="true"><span>♞</span><span className="avatar-dot"/></div><div className="player-name"><div className="player-meta"><span className="platform-dot"/> CHESS.COM <span>·</span> SAMPLE PROFILE</div><h2>{handle}</h2><span className="archetype"><Zap size={12}/> Aggressive tactician</span></div></div><div className="profile-actions"><button className="button button-outline share-button" onClick={copyLink}><Copy size={14}/> Copy profile link</button><div className="mode-tabs" role="group" aria-label="Time control">{MODES.map(item => <button key={item} className={mode === item ? 'selected' : ''} aria-pressed={mode === item} onClick={() => setMode(item)}>{item === 'Rapid' ? <Clock3 size={13}/> : item === 'Blitz' ? <Zap size={13}/> : <Target size={13}/>} {item}</button>)}</div></div></section>
        </>}

        {view === 'overview' && <>
          <div className="stats-grid">
            <StatCard label="Knightly score" icon={Sparkles} accent footnote={<><span className="score-grade">A</span> Tactical profile · sample index</>}><div className="stat-value">{profile.skillScore}<span>/ 1000</span></div><div className="stat-meter"><span style={{ width: `${profile.skillScore / 10}%` }}/></div></StatCard>
            <StatCard label={`${mode} rating`} icon={Trophy} footnote={<><span className="positive-change"><TrendingUp size={13}/> +76</span><span>over this sample period</span></>}><div className="stat-value">{profile.rating.toLocaleString()}</div><div className="stat-subvalue">Estimated strength <strong>{profile.estimatedStrength.toLocaleString()}</strong><span className="illustrative">illustrative</span></div></StatCard>
            <StatCard label="Win rate" icon={Gamepad2} footnote={<span><b className="lime-text">{profile.wins}W</b><span className="stat-divider">/</span>{profile.draws}D<span className="stat-divider">/</span><b className="peach-text">{profile.losses}L</b></span>}><div className="stat-value">{profile.winRate}<span>%</span></div><div className="result-bar"><span style={{ width: `${profile.wins / sampleSize * 100}%` }}/><span style={{ width: `${profile.draws / sampleSize * 100}%` }}/><span style={{ width: `${profile.losses / sampleSize * 100}%` }}/></div></StatCard>
            <StatCard label="Average accuracy" icon={Focus} footnote={<><span className="positive-change"><ArrowUpRight size={13}/> 4.2%</span><span>vs. previous sample</span></>}><div className="stat-value">{profile.accuracy}<span>%</span></div><div className="mini-bars" aria-hidden="true">{[35, 52, 43, 66, 57, 75, 62, 78, 68, 86, 81, 97].map((height, index) => <i key={index} style={{ height: `${height}%` }}/>)}</div></StatCard>
          </div>

          <div className="dashboard-grid"><section className="panel rating-panel"><div className="section-heading"><div><span className="eyebrow">THE BIG PICTURE</span><h2>Small gains. Better chess.</h2></div><span className="chart-key"><i/>{mode} rating</span></div><div className="chart-headline"><strong>{profile.rating.toLocaleString()}</strong><span className="positive-change"><TrendingUp size={13}/> 76 pts</span><span className="muted tiny">in this sample</span></div><RatingChart profile={profile}/></section><section className="panel fingerprint-panel"><div className="section-heading"><div><span className="eyebrow">YOUR PLAYING DNA</span><h2>Skill fingerprint</h2></div><button className="icon-button" onClick={() => setModal({ type: 'scoring' })} aria-label="About the skill fingerprint"><CircleHelp size={16}/></button></div><Fingerprint profile={profile}/><div className="fingerprint-legend"><span><i/>Your sample profile</span><span><i/>Example benchmark</span></div></section></div>

          <div className="analysis-grid"><section className="tactics-section"><div className="section-heading"><div><span className="eyebrow">KNOW YOUR PATTERNS</span><h2>Your tactical toolkit</h2></div><button className="text-button" onClick={() => navigate('tactics')}>Full breakdown <ArrowUpRight size={14}/></button></div><TacticCards profile={profile} onSelect={tactic => setModal({ type: 'tactic', tactic })}/><div className="insight-note"><span className="insight-icon"><Lightbulb size={19}/></span><div><strong>A sharp eye for forks. A blind spot for skewers.</strong><p>Your sample profile spots {profile.tactics[0].score}% of forks, but misses {100 - profile.tactics[2].score}% of skewers. That’s a useful place to focus.</p></div></div></section><section className="panel spotlight-panel"><div className="section-heading"><div><span className="eyebrow">ONE POSITION. ONE OPPORTUNITY.</span><h2>Tactic spotlight</h2></div><span className="spotlight-spark"><Sparkles size={18}/></span></div><Puzzle/></section></div>
          <Games mode={mode} onSelect={game => setModal({ type: 'game', game })}/>
        </>}

        {view === 'tactics' && <><div className="section-heading extra-space"><div><span className="eyebrow">OPPORTUNITIES, NOT JUST MISTAKES</span><h2>The anatomy of your tactics</h2><p className="section-description">Found versus missed opportunities in the sample game window.</p></div><span className="soft-tag">{sampleSize} sample games</span></div><TacticCards profile={profile} detailed onSelect={tactic => setModal({ type: 'tactic', tactic })}/><div className="tactics-feature-grid"><section className="panel calculation-panel"><span className="eyebrow">A DEEPER LOOK</span><h2>How far ahead do you see?</h2><p>Estimated calculation depth will measure decisions in forcing lines. It cannot tell us what a player was thinking.</p>{[['1-ply opportunities', 96], ['2-ply opportunities', 88], ['3-ply opportunities', 74], ['4+ ply opportunities', 52]].map(([label, score]) => <div className="depth-row" key={label}><span>{label}</span><div className="progress-track"><span style={{ width: `${score}%` }}/></div><strong>{score}%</strong></div>)}<span className="muted tiny">Illustrative breakdown · analysis pipeline not yet connected</span></section><section className="panel spotlight-panel"><div className="section-heading"><div><span className="eyebrow">PUT IT INTO PRACTICE</span><h2>Find the royal fork</h2></div><Crosshair size={19}/></div><Puzzle key={handle + mode}/></section></div></>}
        {view === 'games' && <Games mode={mode} onSelect={game => setModal({ type: 'game', game })} full/>}
        {view === 'roadmap' && <Roadmap/>}
        <footer className="page-footer"><span><img src="/favicon.svg" alt=""/> knightly<span className="lime-text">.</span> <span>Your next move forward.</span></span><button onClick={() => setModal({ type: 'scoring' })}>Built on curiosity. Grounded in evidence. <ArrowUpRight size={13}/></button></footer>
      </main>
    </div>

    {toast && <div className="toast" role="status"><Check size={16}/><span>{toast}</span><button onClick={() => setToast('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
    {modal?.type === 'scoring' && <Modal title="The story behind the scores." eyebrow="A LITTLE CONTEXT" onClose={closeModal}><div className="modal-copy"><div className="modal-callout"><FlaskConical size={20}/><p><strong>This is an interface prototype.</strong> Profiles, ratings, benchmarks, and match history are illustrative sample data. Searching a username creates a sample profile; it does not access that account.</p></div><h3>What the finished product will measure</h3><p>Imported games will be analyzed with Stockfish to identify tactical opportunities, decisions, and evaluation changes. A profile will explain its scores using the actual positions behind them.</p><h3>How we’ll keep it honest</h3><p>Calculation depth will be an estimate. Predicted strength and percentiles will only become real features after calibration against sufficient player data.</p><button className="button button-primary" onClick={() => { closeModal(); navigate('roadmap') }}>Explore the build roadmap <ArrowRight size={16}/></button></div></Modal>}
    {modal?.type === 'tactic' && <Modal title={modal.tactic.name} eyebrow="TACTICAL BREAKDOWN · SAMPLE DATA" onClose={closeModal}><div className="modal-copy"><p>{modal.tactic.description}</p><div className="motif-summary"><div><span>Opportunities</span><strong>{modal.tactic.opportunities}</strong></div><div><span>Found</span><strong className="lime-text">{modal.tactic.found}</strong></div><div><span>Missed</span><strong className="peach-text">{modal.tactic.missed}</strong></div></div><div className="progress-track large-progress"><span style={{ width: `${modal.tactic.score}%` }}/></div><p className="muted">Recognition rate: {modal.tactic.found} ÷ {modal.tactic.opportunities} = {modal.tactic.score}%. This sample demonstrates the breakdown that imported games will populate.</p>{modal.tactic.id === 'forks' ? <Puzzle expanded/> : <div className="modal-callout"><Lightbulb size={20}/><p>Position-by-position examples for this motif will appear here once the analysis pipeline is connected. Try the composed knight fork in the overview today.</p></div>}</div></Modal>}
    {modal?.type === 'game' && <Modal title={`vs. ${modal.game.opponent}`} eyebrow="SAMPLE GAME REVIEW" wide onClose={closeModal}><div className="game-modal-body"><div><div className="game-modal-summary"><span className={`result result-${modal.game.result.toLowerCase()}`}>{modal.game.result}</span><span>{modal.game.opening} · {modal.game.moves} moves</span></div><div className="review-metrics"><div><span>Accuracy</span><strong>{modal.game.accuracy}%</strong></div><div><span>Rating change</span><strong>{modal.game.delta}</strong></div></div><h3>The turning point</h3><p>{modal.game.note}</p><div className="modal-callout"><FlaskConical size={18}/><p>The board is a separate composed example of a knight fork. Real game replay and engine lines are planned for the analysis phase.</p></div></div><Puzzle expanded/></div></Modal>}
    {modal?.type === 'share' && <Modal title="Your profile preview link" eyebrow="COPY AND EXPLORE" onClose={closeModal}><div className="modal-copy"><p>Copy this link to reopen the same sample player and view. The hosted preview follows its existing access permissions.</p><label className="sr-only" htmlFor="share-url">Profile preview URL</label><input className="share-url" id="share-url" readOnly value={window.location.href} onFocus={event => event.target.select()}/></div></Modal>}
  </div>
}
