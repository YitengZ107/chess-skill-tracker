import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Crosshair,
  ExternalLink,
  FlaskConical,
  Focus,
  Gamepad2,
  LayoutDashboard,
  Lightbulb,
  ListFilter,
  Menu,
  Search,
  Shield,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Waypoints,
  X,
  Zap,
} from 'lucide-react'
import {
  createProfile,
  filterGames,
  MODES,
  PERIODS,
  SAMPLE_HANDLE,
  validateHandle,
} from './data.js'
import { Fingerprint, Playstyle, RatingChart } from './Charts.jsx'
import { LiveFingerprint } from './LiveFingerprint.jsx'
import { fetchChessComPlayer, fetchLichessPlayer } from './playerApi.js'

const navigation = [
  { id: 'overview', label: 'Player overview', icon: LayoutDashboard },
  { id: 'tactics', label: 'Tactical profile', icon: Crosshair },
  { id: 'games', label: 'Match history', icon: Swords },
  { id: 'roadmap', label: 'Build roadmap', icon: Waypoints },
]

const playerPlatforms = {
  chesscom: {
    label: 'Chess.com',
    lookup: fetchChessComPlayer,
    profileBase: 'https://www.chess.com/member/',
  },
  lichess: {
    label: 'Lichess',
    lookup: fetchLichessPlayer,
    profileBase: 'https://lichess.org/@/',
  },
}

function initialValue(key, fallback, valid) {
  const value = new URLSearchParams(window.location.search).get(key)
  return value && (!valid || valid.includes(value)) ? value : fallback
}

function playerFromUrl() {
  const platformId = initialValue('platform', null, Object.keys(playerPlatforms))
  const username = initialValue('player', '')
  return platformId && /^[a-z0-9_-]{1,40}$/i.test(username) ? { platformId, username } : null
}

function TimeControlTabs({ mode, onSelect }) {
  return (
    <div className="mode-tabs" role="group" aria-label="Time control">
      {MODES.map(item => {
        const Icon = { Rapid: Clock3, Blitz: Zap, Bullet: Target }[item]
        return (
          <button
            key={item}
            className={mode === item ? 'selected' : ''}
            aria-pressed={mode === item}
            onClick={() => onSelect(item)}
          >
            <Icon size={13} /> {item}
          </button>
        )
      })}
    </div>
  )
}

function Modal({ title, eyebrow, children, onClose }) {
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
        const elements = [
          ...dialog.current.querySelectorAll(
            'button:not([disabled]), a[href], input, select, [tabindex="0"]',
          ),
        ]
        const first = elements[0],
          last = elements.at(-1)
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKey)
      previousFocus?.focus()
    }
  }, [onClose])
  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialog}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div>
            <span className="eyebrow">{eyebrow}</span>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}

function StatCard({ label, icon: Icon, children, footnote, accent = false }) {
  return (
    <section className={`stat-card ${accent ? 'accent-card' : ''}`}>
      <div className="stat-label">
        {label}
        <Icon size={17} />
      </div>
      {children}
      <div className="stat-footnote">{footnote}</div>
    </section>
  )
}

function TacticCards({ profile, detailed = false, onSelect }) {
  return (
    <div className={`tactic-grid ${detailed ? 'tactic-grid-detailed' : ''}`}>
      {profile.tactics.map(tactic => (
        <button
          key={tactic.id}
          className="tactic-card"
          onClick={() => onSelect(tactic)}
          aria-label={`Review ${tactic.name}, ${tactic.score} percent found`}
        >
          <div className="tactic-card-top">
            <span className={`motif-icon ${tactic.color}`}>
              {tactic.symbol}
            </span>
            <ArrowUpRight size={15} />
          </div>
          <div className="tactic-score">
            <span>{tactic.name}</span>
            <strong>
              {tactic.score}
              <small>%</small>
            </strong>
          </div>
          <div className={`progress-track ${tactic.color}`}>
            <span style={{ width: `${tactic.score}%` }} />
          </div>
          <div className="tactic-counts">
            <span>{tactic.found} found</span>
            <span>{tactic.missed} missed</span>
          </div>
          {detailed && <p>{tactic.description}</p>}
        </button>
      ))}
    </div>
  )
}

function Games({ onSelect, full = false, mode = 'Rapid' }) {
  const [filter, setFilter] = useState('All')
  const games = filterGames(filter).map(game => ({
    ...game,
    time: mode === 'Rapid' ? game.time : mode === 'Blitz' ? '3 + 2' : '1 + 0',
  }))
  return (
    <section className="panel games-panel" id="recent-games">
      <div className="section-heading">
        <div>
          <span className="eyebrow">THE LATEST ON THE BOARD</span>
          <h2>
            {full ? 'Match history' : 'Recent games'}
            <span className="count-tag">6</span>
          </h2>
        </div>
        <label className="select-wrap compact-select">
          <ListFilter size={14} />
          <span className="sr-only">Filter games by result</span>
          <select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="All">All results</option>
            <option value="Win">Wins</option>
            <option value="Loss">Losses</option>
            <option value="Draw">Draws</option>
          </select>
          <ChevronDown size={13} />
        </label>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>RESULT</th>
              <th>OPPONENT</th>
              <th>OPENING</th>
              <th>ACCURACY</th>
              <th>RATING</th>
              <th>
                <span className="sr-only">Review game</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {games.slice(0, full ? 6 : 4).map(game => (
              <tr key={game.id}>
                <td>
                  <span
                    className={`result result-${game.result.toLowerCase()}`}
                  >
                    {game.result === 'Win'
                      ? 'W'
                      : game.result === 'Loss'
                        ? 'L'
                        : 'D'}
                  </span>
                  <span className="game-date">{game.date}</span>
                </td>
                <td>
                  <strong>{game.opponent}</strong>
                  <span className="opponent-rating">
                    {game.rating.toLocaleString()} <span>· {game.time}</span>
                  </span>
                </td>
                <td className="opening-cell">
                  {game.opening}
                  <span className="opponent-rating">{game.moves} moves</span>
                </td>
                <td>
                  <span className={game.accuracy > 87 ? 'lime-text' : ''}>
                    {game.accuracy.toFixed(1)}
                    <span className="muted">%</span>
                  </span>
                </td>
                <td
                  className={
                    game.result === 'Win'
                      ? 'lime-text'
                      : game.result === 'Loss'
                        ? 'peach-text'
                        : 'muted'
                  }
                >
                  {game.delta}
                </td>
                <td>
                  <button
                    className="game-review"
                    onClick={() => onSelect(game)}
                    aria-label={`Review sample game against ${game.opponent}`}
                  >
                    <span>Review</span>
                    <ArrowUpRight size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel-footnote">
        <FlaskConical size={12} /> Illustrative match history. These games have
        not been imported from a real account.
      </div>
    </section>
  )
}

function Roadmap() {
  const stages = [
    {
      stage: '01',
      state: 'Built',
      title: 'The profile experience',
      description:
        'Public player lookup with sample tactical profiles and match history.',
      points: [
        'React + Vite interface',
        'Chess.com and Lichess player lookup',
        'Time controls & result filters',
      ],
      current: true,
    },
    {
      stage: '02',
      state: 'Next up',
      title: 'Real games, real insights',
      description:
        'Connect the profile to a Node.js API and turn imported games into ' +
        'reproducible analysis.',
      points: [
        'Chess.com public game import',
        'PGN storage & background jobs',
        'Stockfish analysis & motif events',
      ],
    },
    {
      stage: '03',
      state: 'On the horizon',
      title: 'Your competitive identity',
      description:
        'Build comparisons and calibrated insights once enough real evidence ' +
        'is available.',
      points: [
        'Rating-bracket benchmarks',
        'Estimated strength & archetypes',
        'Scouting and training',
      ],
    },
  ]
  return (
    <div className="roadmap-content">
      <div className="roadmap-intro">
        <span className="eyebrow lime-text">SMALL FIRST. SHARP ALWAYS.</span>
        <h2>
          A profile today.
          <br />A deeper game tomorrow.
        </h2>
        <p>
          The original vision, built one useful layer at a time. This release
          establishes the interface before connecting the analysis pipeline.
        </p>
      </div>
      <div className="roadmap-grid">
        {stages.map(stage => (
          <section
            key={stage.stage}
            className={
              'panel roadmap-card ' + (stage.current ? 'current-stage' : '')
            }
          >
            <div className="roadmap-top">
              <span className="stage-number">{stage.stage}</span>
              <span className={`status-tag ${stage.current ? 'complete' : ''}`}>
                {stage.current && <Check size={12} />} {stage.state}
              </span>
            </div>
            <h3>{stage.title}</h3>
            <p>{stage.description}</p>
            <ul>
              {stage.points.map(point => (
                <li key={point}>
                  {stage.current ? (
                    <Check size={14} />
                  ) : (
                    <div className="hollow-dot" />
                  )}
                  {point}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="principle-note">
        <Shield size={21} />
        <div>
          <strong>Evidence before estimates.</strong>
          <p>
            Calculation depth will be an inference, and predicted Elo needs
            calibration against real player data. Sample scores in this release
            demonstrate the layout.
          </p>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [handle] = useState(() => {
    const candidate = initialValue('player', SAMPLE_HANDLE)
    return validateHandle(candidate) ? SAMPLE_HANDLE : candidate
  })
  const [query, setQuery] = useState('')
  const [platformId, setPlatformId] = useState('chesscom')
  const [lookup, setLookup] = useState({ status: 'idle' })
  const [livePlayer] = useState(playerFromUrl)
  const [mode, setMode] = useState(() => initialValue('mode', 'Rapid', MODES))
  const [sampleSize, setSampleSize] = useState(() =>
    Number(initialValue('period', '30', PERIODS.map(String))),
  )
  const navigationItems = livePlayer
    ? navigation.filter(({ id }) => id === 'overview' || id === 'roadmap')
    : navigation
  const [view, setView] = useState(() => initialValue('view', 'overview', navigationItems.map(item => item.id)))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [modal, setModal] = useState(null)
  const searchRef = useRef(null)
  const activeLookup = useRef(null)
  const closeModal = useCallback(() => setModal(null), [])
  const platform = playerPlatforms[platformId]
  const profile = useMemo(
    () => createProfile(handle, mode, sampleSize),
    [handle, mode, sampleSize],
  )
  const pageTitle = navigationItems.find(item => item.id === view).label
  const liveOverview = view === 'overview' && livePlayer

  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('player', livePlayer?.username ?? handle)
    if (livePlayer) url.searchParams.set('platform', livePlayer.platformId)
    url.searchParams.set('mode', mode)
    url.searchParams.set('period', String(sampleSize))
    url.searchParams.set('view', view)
    window.history.replaceState(null, '', url)
    document.title = `${livePlayer?.username ?? handle} · ${pageTitle} — Knightly`
  }, [handle, livePlayer, mode, sampleSize, view, pageTitle])
  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(''), 4500)
    return () => clearTimeout(timeout)
  }, [toast])
  useEffect(() => () => activeLookup.current?.abort(), [])

  function navigate(next) {
    setView(next)
    setMobileOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  async function search(event) {
    event.preventDefault()
    if (activeLookup.current) return

    const username = query.trim()
    if (!/^[a-z0-9_-]+$/i.test(username)) {
      setLookup({
        status: 'error',
        invalid: true,
        message: username
          ? 'Use letters, numbers, underscores, or hyphens.'
          : 'Enter a player username.',
      })
      searchRef.current?.focus()
      return
    }

    const controller = new AbortController()
    activeLookup.current = controller
    setLookup({ status: 'loading', username, platformId })
    try {
      const player = await platform.lookup(username, controller.signal)
      if (!controller.signal.aborted) {
        setLookup({
          status: 'success',
          username: player.username,
          platformId,
        })
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setLookup({ status: 'error', message: error.message })
      }
    } finally {
      if (activeLookup.current === controller) activeLookup.current = null
    }
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setToast('Profile preview link copied.')
    } catch {
      setModal({ type: 'share' })
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to dashboard
      </a>
      {mobileOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`sidebar ${mobileOpen ? 'is-open' : ''}`}
        aria-label="Main navigation"
      >
        <a className="brand" href="/?player=SakuraChess">
          <img src="/favicon.svg" alt="" />
          <span>
            knightly<span className="brand-period">.</span>
          </span>
        </a>
        <span className="sidebar-label">YOUR WORKSPACE</span>
        <nav>
          {navigationItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${view === id ? 'active' : ''}`}
              onClick={() => navigate(id)}
              aria-current={view === id ? 'page' : undefined}
            >
              <Icon size={18} />
              <span>{label}</span>
              {view === id && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-promo">
          <div className="promo-icon">
            <Sparkles size={21} />
          </div>
          <h3>Every move tells a story.</h3>
          <p>Get to know the player behind the rating.</p>
          <button onClick={() => setModal({ type: 'scoring' })}>
            How it works <ArrowUpRight size={14} />
          </button>
        </div>
        <div className="sidebar-bottom">
          <div className="demo-avatar">K</div>
          <div>
            <strong>{livePlayer ? 'Player workspace' : 'Demo workspace'}</strong>
            <span>{livePlayer ? 'Public game analysis' : 'Interface preview · v0.1'}</span>
          </div>
          <span className="online-dot" />
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen}
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb">
              WORKSPACE <span>/</span>{' '}
              <strong>
                {view === 'roadmap' ? 'THE ROAD AHEAD' : 'PLAYER INTELLIGENCE'}
              </strong>
            </span>
          </div>
          <div className="topbar-right">
            <span className="demo-indicator">
              <span className="online-dot" /> {livePlayer ? 'Public game analysis' : 'Interface preview'}
            </span>
            <button
              className="icon-button"
              aria-label="About the skill scores"
              onClick={() => setModal({ type: 'scoring' })}
            >
              <CircleHelp size={18} />
            </button>
            <span className="topbar-avatar">K</span>
          </div>
        </header>
        <main id="main-content" tabIndex="-1">
          <div className="page-heading">
            <div>
              <span className="eyebrow">YOUR CHESS, IN FOCUS.</span>
              <h1>
                {liveOverview ? livePlayer.username : pageTitle}
                {!liveOverview && <span className="heading-period">.</span>}
              </h1>
              <p>
                {liveOverview
                  ? `Public profile on ${playerPlatforms[livePlayer.platformId].label}`
                  : view === 'overview'
                  ? 'Go beyond your rating. Understand your game.'
                  : view === 'tactics'
                    ? 'The patterns you see. The opportunities you miss.'
                    : view === 'games'
                      ? 'Every result has a story. Find the turning points.'
                      : 'The first move is just the beginning.'}
              </p>
            </div>
            {view !== 'roadmap' && (
              <label className="select-wrap">
                <Clock3 size={15} />
                <span className="sr-only">Game window</span>
                <select
                  value={sampleSize}
                  onChange={e => setSampleSize(Number(e.target.value))}
                >
                  {PERIODS.map(period => (
                    <option key={period} value={period}>
                      Last {period} games
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </label>
            )}
          </div>

          {view !== 'roadmap' && !livePlayer && (
            <>
              <form
                className="player-search"
                role="search"
                aria-label="Find a chess player"
                onSubmit={search}
                noValidate
              >
                <Search size={19} aria-hidden="true" />
                <label className="sr-only" htmlFor="player-search">
                  Player username
                </label>
                <input
                  ref={searchRef}
                  id="player-search"
                  value={query}
                  onChange={e => {
                    setQuery(e.target.value)
                    if (lookup.invalid) setLookup({ status: 'idle' })
                  }}
                  placeholder="Enter a player username"
                  maxLength={40}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck="false"
                  aria-invalid={lookup.invalid || undefined}
                  aria-describedby={
                    lookup.status === 'error' ? 'search-error' : undefined
                  }
                />
                <label className="search-platform">
                  <span className="sr-only">Chess platform</span>
                  <select
                    value={platformId}
                    onChange={e => setPlatformId(e.target.value)}
                  >
                    {Object.entries(playerPlatforms).map(([id, option]) => (
                      <option key={id} value={id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} aria-hidden="true" />
                </label>
                <button
                  type="submit"
                  className="search-button"
                  disabled={lookup.status === 'loading'}
                >
                  {lookup.status === 'loading' ? 'Searching…' : 'Find player'}
                </button>
              </form>
              {lookup.status === 'error' && (
                <p id="search-error" className="search-error" role="alert">
                  {lookup.message}
                </p>
              )}
              <div role="status">
                {lookup.status === 'loading' && (
                  <p className="search-pending">
                    Looking up {lookup.username} on {playerPlatforms[lookup.platformId].label}…
                  </p>
                )}
                {lookup.status === 'success' && (
                  <div className="search-result">
                    <Check size={18} aria-hidden="true" />
                    <div className="search-result-player">
                      <strong>{lookup.username}</strong>
                      <span>Public profile on {playerPlatforms[lookup.platformId].label}</span>
                    </div>
                    <a
                      href={`/?${new URLSearchParams({
                        platform: lookup.platformId,
                        player: lookup.username,
                        mode,
                        period: String(sampleSize),
                      })}`}
                    >
                      View profile
                    </a>
                  </div>
                )}
              </div>
            </>
          )}
          {liveOverview && (
            <>
              <div className="live-profile-controls">
                <TimeControlTabs mode={mode} onSelect={setMode} />
                <div className="live-profile-links">
                  <a className="button button-outline" href="/#player-search">
                    Find another player
                  </a>
                  <a
                    className="button button-outline"
                    href={playerPlatforms[livePlayer.platformId].profileBase + encodeURIComponent(livePlayer.username)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on {playerPlatforms[livePlayer.platformId].label}
                  </a>
                </div>
              </div>
              <LiveFingerprint
                key={`${livePlayer.platformId}-${livePlayer.username}-${sampleSize}`}
                onScoring={() => setModal({ type: 'scoring' })}
                platformId={livePlayer.platformId}
                username={livePlayer.username}
                mode={mode}
                limit={sampleSize}
              />
            </>
          )}
          {view !== 'roadmap' && !livePlayer && (
            <>
              <div className="sample-disclosure">
                <FlaskConical size={13} />
                <span>
                  Dashboard scores and games are based on sample data.
                </span>
                <button onClick={() => navigate('roadmap')}>
                  See the roadmap <ArrowUpRight size={12} />
                </button>
              </div>

              <section className="profile-banner">
                <div className="profile-identity">
                  <div className="player-avatar" aria-hidden="true">
                    <span>♞</span>
                    <span className="avatar-dot" />
                  </div>
                  <div className="player-name">
                    <div className="player-meta">
                      <span className="platform-dot" />
                      {' CHESS.COM '}
                      <span>·</span>
                      {' SAMPLE PROFILE'}
                    </div>
                    <h2>{handle}</h2>
                    <span className="archetype">
                      <Zap size={12} /> Aggressive tactician
                    </span>
                  </div>
                </div>
                <div className="profile-actions">
                  <button
                    className="button button-outline share-button"
                    onClick={copyLink}
                  >
                    <Copy size={14} /> Copy sample link
                  </button>
                  <TimeControlTabs mode={mode} onSelect={setMode} />
                </div>
              </section>
            </>
          )}

          {view === 'overview' && !livePlayer && (
            <>
              <div className="stats-grid">
                <StatCard
                  label="Knightly score"
                  icon={Sparkles}
                  accent
                  footnote={
                    <>
                      <span className="score-grade">A</span> Tactical profile ·
                      sample index
                    </>
                  }
                >
                  <div className="stat-value">
                    {profile.skillScore}
                    <span>/ 1000</span>
                  </div>
                  <div className="stat-meter">
                    <span style={{ width: `${profile.skillScore / 10}%` }} />
                  </div>
                </StatCard>
                <StatCard
                  label={`${mode} rating`}
                  icon={Trophy}
                  footnote={
                    <>
                      <span className="positive-change">
                        <TrendingUp size={13} /> +76
                      </span>
                      <span>over this sample period</span>
                    </>
                  }
                >
                  <div className="stat-value">
                    {profile.rating.toLocaleString()}
                  </div>
                  <div className="stat-subvalue">
                    Estimated strength{' '}
                    <strong>
                      {profile.estimatedStrength.toLocaleString()}
                    </strong>
                    <span className="illustrative">illustrative</span>
                  </div>
                </StatCard>
                <StatCard
                  label="Win rate"
                  icon={Gamepad2}
                  footnote={
                    <span>
                      <b className="lime-text">{profile.wins}W</b>
                      <span className="stat-divider">/</span>
                      {profile.draws}D<span className="stat-divider">/</span>
                      <b className="peach-text">{profile.losses}L</b>
                    </span>
                  }
                >
                  <div className="stat-value">
                    {profile.winRate}
                    <span>%</span>
                  </div>
                  <div className="result-bar">
                    <span
                      style={{ width: `${(profile.wins / sampleSize) * 100}%` }}
                    />
                    <span
                      style={{
                        width: `${(profile.draws / sampleSize) * 100}%`,
                      }}
                    />
                    <span
                      style={{
                        width: `${(profile.losses / sampleSize) * 100}%`,
                      }}
                    />
                  </div>
                </StatCard>
                <StatCard
                  label="Average accuracy"
                  icon={Focus}
                  footnote={
                    <>
                      <span className="positive-change">
                        <ArrowUpRight size={13} /> 4.2%
                      </span>
                      <span>vs. previous sample</span>
                    </>
                  }
                >
                  <div className="stat-value">
                    {profile.accuracy}
                    <span>%</span>
                  </div>
                  <div className="mini-bars" aria-hidden="true">
                    {[35, 52, 43, 66, 57, 75, 62, 78, 68, 86, 81, 97].map(
                      (height, index) => (
                        <i key={index} style={{ height: `${height}%` }} />
                      ),
                    )}
                  </div>
                </StatCard>
              </div>

              <div className="dashboard-grid">
                <section className="panel fingerprint-panel" aria-labelledby="skill-fingerprint-heading">
                  <div className="section-heading">
                    <div>
                      <h2 id="skill-fingerprint-heading">Skill fingerprint</h2>
                      <p className="fingerprint-scope">
                        {profile.sampleSize.toLocaleString()} sample games · {profile.mode}
                      </p>
                    </div>
                    <button
                      className="icon-button"
                      onClick={() => setModal({ type: 'scoring' })}
                      aria-label="About the skill fingerprint"
                    >
                      <CircleHelp size={16} />
                    </button>
                  </div>
                  <Fingerprint skills={profile.skills} />
                </section>
                <Playstyle style={profile.style} sample />
                <section className="panel rating-panel">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">THE BIG PICTURE</span>
                      <h2>Small gains. Better chess.</h2>
                    </div>
                    <span className="chart-key">
                      <i />
                      {mode} rating
                    </span>
                  </div>
                  <div className="chart-headline">
                    <strong>{profile.rating.toLocaleString()}</strong>
                    <span className="positive-change">
                      <TrendingUp size={13} /> 76 pts
                    </span>
                    <span className="muted tiny">in this sample</span>
                  </div>
                  <RatingChart profile={profile} />
                </section>
              </div>

              <div className="analysis-grid">
                <section className="tactics-section">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">KNOW YOUR PATTERNS</span>
                      <h2>Your tactical toolkit</h2>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => navigate('tactics')}
                    >
                      Full breakdown <ArrowUpRight size={14} />
                    </button>
                  </div>
                  <TacticCards
                    profile={profile}
                    onSelect={tactic => setModal({ type: 'tactic', tactic })}
                  />
                  <div className="insight-note">
                    <span className="insight-icon">
                      <Lightbulb size={19} />
                    </span>
                    <div>
                      <strong>
                        A sharp eye for forks. A blind spot for skewers.
                      </strong>
                      <p>
                        Your sample profile spots {profile.tactics[0].score}% of
                        forks, but misses {100 - profile.tactics[2].score}% of
                        skewers. That’s a useful place to focus.
                      </p>
                    </div>
                  </div>
                </section>
              </div>
              <Games
                mode={mode}
                onSelect={game => setModal({ type: 'game', game })}
              />
            </>
          )}

          {view === 'tactics' && (
            <>
              <div className="section-heading extra-space">
                <div>
                  <span className="eyebrow">
                    OPPORTUNITIES, NOT JUST MISTAKES
                  </span>
                  <h2>The anatomy of your tactics</h2>
                  <p className="section-description">
                    Found versus missed opportunities in the sample game window.
                  </p>
                </div>
                <span className="soft-tag">{sampleSize} sample games</span>
              </div>
              <TacticCards
                profile={profile}
                detailed
                onSelect={tactic => setModal({ type: 'tactic', tactic })}
              />
              <div className="tactics-feature-grid">
                <section className="panel calculation-panel">
                  <span className="eyebrow">A DEEPER LOOK</span>
                  <h2>How far ahead do you see?</h2>
                  <p>
                    Estimated calculation depth will measure decisions in
                    forcing lines. It cannot tell us what a player was thinking.
                  </p>
                  {[
                    ['1-ply opportunities', 96],
                    ['2-ply opportunities', 88],
                    ['3-ply opportunities', 74],
                    ['4+ ply opportunities', 52],
                  ].map(([label, score]) => (
                    <div className="depth-row" key={label}>
                      <span>{label}</span>
                      <div className="progress-track">
                        <span style={{ width: `${score}%` }} />
                      </div>
                      <strong>{score}%</strong>
                    </div>
                  ))}
                  <span className="muted tiny">
                    Illustrative breakdown · analysis pipeline not yet connected
                  </span>
                </section>
              </div>
            </>
          )}
          {view === 'games' && (
            <Games
              mode={mode}
              onSelect={game => setModal({ type: 'game', game })}
              full
            />
          )}
          {view === 'roadmap' && <Roadmap />}
          <footer className="page-footer">
            <span>
              <img src="/favicon.svg" alt="" /> knightly
              <span className="lime-text">.</span>{' '}
              <span>Your next move forward.</span>
            </span>
            <button onClick={() => setModal({ type: 'scoring' })}>
              Built on curiosity. Grounded in evidence.{' '}
              <ArrowUpRight size={13} />
            </button>
          </footer>
        </main>
      </div>

      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          <span>{toast}</span>
          <button
            onClick={() => setToast('')}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {modal?.type === 'scoring' && (
        <Modal
          title="The story behind the scores."
          eyebrow="A LITTLE CONTEXT"
          onClose={closeModal}
        >
          <div className="modal-copy">
            <div className="modal-callout">
              <FlaskConical size={20} />
              <p>
                <strong>Player search analyzes public games.</strong> The
                sample profile uses generated example data.
              </p>
            </div>
            <p>
              Knightly is an independent project with no Chess.com affiliation.
            </p>
            <h3>How the live scores work</h3>
            <p>
              Stockfish runs in your browser. Knightly checks what the position
              called for before your move, then compares your choice with the
              strongest line it found. One move can count once toward each
              skill it tests.
            </p>
            <p>
              The best moves and close equivalents earn 100 points. A weaker
              move that still wins or keeps most of your chances earns 60.
              A major concession earns 20, and a clear miss earns 0.
              Each spoke needs at least five decisions across three games.
              No single game can supply more than half the weight. Tactics
              also requires two multi-move combinations.
            </p>
            <p>
              Tactical Execution estimates how you would perform on an even
              mix of easy, intermediate, hard and expert tactics. Difficulty
              depends on how long the combination takes, which alternatives
              work and what a deeper search reveals. A level you never faced
              adds uncertainty and carries no misses.
            </p>
            <p>
              A perfect tactical score requires full credit throughout and
              follow-through on five expert combinations across at least
              three games. The other skills use difficulty-weighted averages.
              These estimates have no rating or percentile equivalent.
            </p>
            <p>
              Calculation estimates performance in sharp sequences. Your
              moves can show how you handled the replies you faced, but
              they cannot tell us how far you thought ahead. Playstyle tracks
              choices separately and never changes your grades.
            </p>
            <button
              className="button button-primary"
              onClick={() => {
                closeModal()
                navigate('roadmap')
              }}
            >
              Explore the build roadmap <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {modal?.type === 'tactic' && (
        <Modal
          title={modal.tactic.name}
          eyebrow="TACTICAL BREAKDOWN · SAMPLE DATA"
          onClose={closeModal}
        >
          <div className="modal-copy">
            <p>{modal.tactic.description}</p>
            <div className="motif-summary">
              <div>
                <span>Opportunities</span>
                <strong>{modal.tactic.opportunities}</strong>
              </div>
              <div>
                <span>Found</span>
                <strong className="lime-text">{modal.tactic.found}</strong>
              </div>
              <div>
                <span>Missed</span>
                <strong className="peach-text">{modal.tactic.missed}</strong>
              </div>
            </div>
            <div className="progress-track large-progress">
              <span style={{ width: `${modal.tactic.score}%` }} />
            </div>
            <p className="muted">
              Recognition rate: {modal.tactic.found} ÷{' '}
              {modal.tactic.opportunities} = {modal.tactic.score}%. This sample
              demonstrates the breakdown that imported games will populate.
            </p>
            <div className="modal-callout">
              <Lightbulb size={20} />
              <p>
                Position-by-position examples for this motif will appear here
                once the analysis pipeline is connected.
              </p>
            </div>
          </div>
        </Modal>
      )}
      {modal?.type === 'game' && (
        <Modal
          title={`vs. ${modal.game.opponent}`}
          eyebrow="SAMPLE GAME REVIEW"
          onClose={closeModal}
        >
          <div className="modal-copy">
            <div className="game-modal-summary">
              <span
                className={`result result-${modal.game.result.toLowerCase()}`}
              >
                {modal.game.result}
              </span>
              <span>
                {modal.game.opening} · {modal.game.moves} moves
              </span>
            </div>
            <div className="review-metrics">
              <div>
                <span>Accuracy</span>
                <strong>{modal.game.accuracy}%</strong>
              </div>
              <div>
                <span>Rating change</span>
                <strong>{modal.game.delta}</strong>
              </div>
            </div>
            <h3>The turning point</h3>
            <p>{modal.game.note}</p>
          </div>
        </Modal>
      )}
      {modal?.type === 'share' && (
        <Modal
          title="Your profile preview link"
          eyebrow="COPY AND EXPLORE"
          onClose={closeModal}
        >
          <div className="modal-copy">
            <p>
              Copy this link to reopen the same sample player and view. The
              hosted preview follows its existing access permissions.
            </p>
            <label className="sr-only" htmlFor="share-url">
              Profile preview URL
            </label>
            <input
              className="share-url"
              id="share-url"
              readOnly
              value={window.location.href}
              onFocus={event => event.target.select()}
            />
          </div>
        </Modal>
      )}
    </div>
  )
}
