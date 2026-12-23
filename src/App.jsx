import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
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
  Search,
  Shield,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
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

const profileViews = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'tactics', label: 'Tactics', icon: Crosshair },
  { id: 'games', label: 'Games', icon: Swords },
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
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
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
          <h2>
            {full ? 'Match history' : 'Recent games'}
            <span className="count-tag">{Math.min(full ? 6 : 4, games.length)}</span>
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
                  <span className={game.accuracy > 87 ? 'accent-text' : ''}>
                    {game.accuracy.toFixed(1)}
                    <span className="muted">%</span>
                  </span>
                </td>
                <td
                  className={
                    game.result === 'Win'
                      ? 'accent-text'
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
        <FlaskConical size={12} /> Sample games
      </div>
    </section>
  )
}

function Roadmap() {
  const stages = [
    {
      stage: '01',
      state: 'Built',
      title: 'Player profiles',
      description: 'Analyze public games from Chess.com and Lichess.',
      points: [
        'Stockfish skill analysis',
        'Playstyle and time controls',
        'Saved results in this browser',
      ],
      current: true,
    },
    {
      stage: '02',
        state: 'Built',
        title: 'Background analysis',
        description: 'On sites with server analysis enabled, close the tab and come back to your results.',
      points: [
          'Live progress and cancellation',
          'Saved analysis history',
          'Recovery after interruptions',
      ],
        current: true,
    },
    {
      stage: '03',
        state: 'Next up',
        title: 'Faster refreshes',
        description: 'Reuse earlier analysis when the same games appear in your latest window.',
      points: [
          'Check for new games',
          'Reuse compatible evaluations',
          'Recalculate the full profile',
      ],
    },
  ]
  return (
    <div className="roadmap-content">
      <div className="roadmap-intro">
        <h1>Roadmap</h1>
          <p>Later releases will add rating comparisons, game review, personalized training and accounts.</p>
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
          <strong>Rating estimates are examples in the sample profile.</strong>
        </div>
      </div>
    </div>
  )
}

function PlayerSearch({ initialPlatform, mode, sampleSize }) {
  const [query, setQuery] = useState('')
  const [platformId, setPlatformId] = useState(initialPlatform)
  const [lookup, setLookup] = useState({ status: 'idle' })
  const searchRef = useRef(null)
  const activeLookup = useRef(null)
  const platform = playerPlatforms[platformId]

  useEffect(() => () => activeLookup.current?.abort(), [])

  function resetLookup() {
    activeLookup.current?.abort()
    activeLookup.current = null
    setLookup({ status: 'idle' })
  }

  async function search(event) {
    event.preventDefault()
    if (activeLookup.current) return

    const username = query.trim()
    if (!/^[a-z0-9_-]+$/i.test(username)) {
      setLookup({
        status: 'error',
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

  return (
    <div className="player-lookup">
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
            resetLookup()
          }}
          placeholder="Username"
          maxLength={40}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck="false"
          aria-invalid={lookup.status === 'error' || undefined}
          aria-describedby={
            lookup.status === 'error' ? 'search-error' : undefined
          }
        />
        <label className="search-platform">
          <span className="sr-only">Chess platform</span>
          <select
            value={platformId}
            onChange={e => {
              setPlatformId(e.target.value)
              resetLookup()
            }}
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
          aria-label={lookup.status === 'loading' ? 'Searching' : 'Find player'}
        >
          {lookup.status === 'loading' ? 'Searching…' : <>Find<span> player</span></>}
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
              <span>{playerPlatforms[lookup.platformId].label}</span>
            </div>
            <a
              href={`/?${new URLSearchParams({
                platform: lookup.platformId,
                player: lookup.username,
                mode,
                period: String(sampleSize),
              })}`}
            >
              View profile <ArrowRight size={15} />
            </a>
          </div>
        )}
      </div>
    </div>
  )
}

export default function App() {
  const [handle] = useState(() => {
    const candidate = initialValue('player', SAMPLE_HANDLE)
    return validateHandle(candidate) ? SAMPLE_HANDLE : candidate
  })
  const [livePlayer] = useState(playerFromUrl)
  const [mode, setMode] = useState(() => initialValue('mode', 'Rapid', MODES))
  const [sampleSize, setSampleSize] = useState(() =>
    Number(initialValue('period', '30', PERIODS.map(String))),
  )
  const [view, setView] = useState(() => initialValue('view', 'overview',
    livePlayer ? ['overview', 'roadmap'] : [...profileViews.map(item => item.id), 'roadmap']))
  const [toast, setToast] = useState('')
  const [modal, setModal] = useState(null)
  const closeModal = useCallback(() => setModal(null), [])
  const profile = useMemo(
    () => createProfile(handle, mode, sampleSize),
    [handle, mode, sampleSize],
  )
  const pageTitle = view === 'roadmap' ? 'Roadmap' : profileViews.find(item => item.id === view).label

  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('player', livePlayer?.username ?? handle)
    if (livePlayer) url.searchParams.set('platform', livePlayer.platformId)
    url.searchParams.set('mode', mode)
    url.searchParams.set('period', String(sampleSize))
    url.searchParams.set('view', view)
    window.history.replaceState(null, '', url)
    document.title = `${livePlayer?.username ?? handle} · ${pageTitle} — ChessTracker`
  }, [handle, livePlayer, mode, sampleSize, view, pageTitle])
  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(''), 4500)
    return () => clearTimeout(timeout)
  }, [toast])

  function navigate(next) {
    setView(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setToast('Sample link copied.')
    } catch {
      setModal({ type: 'share' })
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to profile
      </a>
      <div className="main-shell">
        <header className="site-header">
          <div className="header-inner">
            <a className="brand" href="/" title="Open sample profile">
              <img src="/queen.svg" alt="" width="34" height="34" />
              ChessTracker
            </a>
            <PlayerSearch initialPlatform={livePlayer?.platformId ?? 'chesscom'} mode={mode} sampleSize={sampleSize} />
          </div>
        </header>
        <main id="main-content" tabIndex="-1">
          {view === 'roadmap' ? (
            <button className="text-button" onClick={() => navigate('overview')}>
              <ChevronLeft size={16} /> Back to profile
            </button>
          ) : (
            <>
              <div className="profile-banner">
                <div className="profile-identity">
                  <div className="player-avatar" aria-hidden="true" />
                  <div className="player-name">
                    <div className="profile-title">
                      <h1>{livePlayer?.username ?? handle}</h1>
                      {!livePlayer && (
                        <span className="sample-badge"><FlaskConical size={13} /> Sample profile</span>
                      )}
                    </div>
                    <div className="player-meta">
                      {livePlayer ? (
                        <a
                          href={playerPlatforms[livePlayer.platformId].profileBase + encodeURIComponent(livePlayer.username)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {playerPlatforms[livePlayer.platformId].label} <ExternalLink size={13} />
                        </a>
                      ) : (
                        <>
                          Chess.com <span aria-hidden="true">·</span> <span>Aggressive tactician</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="profile-actions">
                  <TimeControlTabs mode={mode} onSelect={setMode} />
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
                </div>
              </div>
              {!livePlayer && (
                <div className="profile-toolbar">
                  <nav className="profile-tabs" aria-label="Sample profile">
                    {profileViews.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        aria-current={view === id ? 'page' : undefined}
                        onClick={() => navigate(id)}
                      >
                        <Icon size={16} /> {label}
                      </button>
                    ))}
                  </nav>
                  <button className="share-button" onClick={copyLink} aria-label="Copy sample link" title="Copy sample link">
                    <Copy size={15} /> <span>Copy link</span>
                  </button>
                </div>
              )}
            </>
          )}

          {livePlayer && view === 'overview' && (
            <LiveFingerprint
              key={`${livePlayer.platformId}-${livePlayer.username}-${sampleSize}`}
              onScoring={() => setModal({ type: 'scoring' })}
              platformId={livePlayer.platformId}
              username={livePlayer.username}
              mode={mode}
              limit={sampleSize}
            />
          )}

          {view === 'overview' && !livePlayer && (
            <>
              <div className="stats-grid">
                <StatCard
                  label="ChessTracker score"
                  icon={Sparkles}
                  accent
                  footnote={
                    <>
                      <span className="score-grade">A</span> Tactical index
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
                      <span>in {sampleSize} games</span>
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
                  </div>
                </StatCard>
                <StatCard
                  label="Win rate"
                  icon={Gamepad2}
                  footnote={
                    <span>
                      <b className="accent-text">{profile.wins}W</b>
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
                      <span>vs. prior {sampleSize}</span>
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
                    <h2>Rating history</h2>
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
                  </div>
                  <RatingChart profile={profile} />
                </section>
              </div>

              <div className="analysis-grid">
                <section className="tactics-section">
                  <div className="section-heading">
                    <h2>Tactics</h2>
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
                      <strong>Found {profile.tactics[0].score}% of forks and {profile.tactics[2].score}% of skewers.</strong>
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
                <h2>Tactical breakdown</h2>
                <span className="soft-tag">{sampleSize} sample games</span>
              </div>
              <TacticCards
                profile={profile}
                detailed
                onSelect={tactic => setModal({ type: 'tactic', tactic })}
              />
              <div className="tactics-feature-grid">
                <section className="panel calculation-panel">
                  <h2>Calculation depth</h2>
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
                    Sample calculation scores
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
          title="How scores work"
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
              ChessTracker is independent of Chess.com and Lichess.
            </p>
            <h3>How the live scores work</h3>
            <p>
              Stockfish evaluates each game. ChessTracker checks what the position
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
              Roadmap <ArrowRight size={16} />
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
                <strong className="accent-text">{modal.tactic.found}</strong>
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
          title="Copy sample link"
          onClose={closeModal}
        >
          <div className="modal-copy">
            <p>
              This link opens the current sample profile and view.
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
