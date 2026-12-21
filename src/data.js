export const SAMPLE_HANDLE = 'SakuraChess'
export const MODES = ['Rapid', 'Blitz', 'Bullet']
export const PERIODS = [30, 100, 300]

export function validateHandle(value) {
  const handle = value.trim()
  if (!/^[a-zA-Z0-9_-]{3,25}$/.test(handle)) {
    return 'Use 3–25 letters, numbers, underscores, or hyphens.'
  }
  return ''
}

function hashHandle(handle) {
  return [...handle.toLowerCase()].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 7)
}

const motifTemplates = [
  { id: 'forks', name: 'Forks', symbol: '♞', rate: 88, color: 'lime', description: 'One piece. Two threats. Your sharpest tactical weapon.' },
  { id: 'pins', name: 'Pins', symbol: '♝', rate: 79, color: 'blue', description: 'Pressure on a piece that cannot move without a cost.' },
  { id: 'skewers', name: 'Skewers', symbol: '♜', rate: 54, color: 'peach', description: 'Force the valuable piece away to win what sits behind it.' },
  { id: 'mate1', name: 'Mate in 1', symbol: '♛', rate: 94, color: 'lime', description: 'Recognizing the move that ends the game immediately.' },
  { id: 'mate2', name: 'Mate in 2', symbol: '♚', rate: 72, color: 'lavender', description: 'Find the first check and see the finish through.' },
  { id: 'hanging', name: 'Hanging pieces', symbol: '♟', rate: 68, color: 'peach', description: 'Spotting undefended pieces before the moment passes.' },
]

export const SKILL_AXES = [
  {
    id: 'tactics',
    name: 'Tactical Execution',
    axisLabel: 'Tactics',
    description: 'Measures how well you spot forcing opportunities. Live analysis checks whether you find mate in one when it’s available.',
  },
  {
    id: 'opening',
    name: 'Opening Theory',
    axisLabel: 'Opening',
    description: 'Grades meaningful choices in known lines and ends when either player leaves the opening reference.',
  },
  {
    id: 'defense',
    name: 'Defensive Resourcefulness',
    axisLabel: 'Defense',
    description: 'Checks whether you keep the position playable when your king or a piece is under a direct threat.',
  },
  {
    id: 'maneuvering',
    name: 'Piece Maneuvering',
    axisLabel: 'Pieces',
    description: 'Compares your move with the engine’s strongest continuations when improving or repositioning a piece is the best plan.',
  },
  {
    id: 'pawnBreaks',
    name: 'Pawn Break Timing',
    axisLabel: 'Pawns',
    description: 'Compares starting a pawn exchange with holding the tension, then checks how well your choice preserves the position.',
  },
  {
    id: 'simplification',
    name: 'Simplification',
    axisLabel: 'Trades',
    description: 'Checks the quality of your choice when an even piece trade and keeping pieces on the board are both options.',
  },
  {
    id: 'endgames',
    name: 'Endgame Technique',
    axisLabel: 'Endgame',
    description: 'Checks whether your moves preserve an engine-estimated win or draw in positions with little material.',
  },
]

const sampleSkills = {
  opening: { baseOpportunities: 72, rate: 86 },
  defense: { baseOpportunities: 19, rate: 67 },
  maneuvering: { baseOpportunities: 34, rate: 80 },
  pawnBreaks: { baseOpportunities: 18, rate: 64 },
  simplification: { baseOpportunities: 15, rate: 72 },
  endgames: { baseOpportunities: 12, rate: 78 },
}

function createSampleSkills(tactics, sampleSize, rateAdjustment) {
  const tacticalOpportunities = tactics.reduce((total, tactic) => total + tactic.opportunities, 0)
  const tacticsFound = tactics.reduce((total, tactic) => total + tactic.found, 0)
  return SKILL_AXES.map(axis => {
    if (axis.id === 'tactics') {
      return {
        ...axis,
        opportunities: tacticalOpportunities,
        successful: tacticsFound,
        score: Math.round(100 * tacticsFound / tacticalOpportunities),
      }
    }
    const { baseOpportunities, rate } = sampleSkills[axis.id]
    const opportunities = Math.round(baseOpportunities * sampleSize / 30)
    const successful = Math.round(opportunities * (rate + rateAdjustment) / 100)
    return {
      ...axis, opportunities, successful,
      score: Math.round(100 * successful / opportunities),
    }
  })
}

export function createProfile(handle = SAMPLE_HANDLE, mode = 'Rapid', sampleSize = 30) {
  const error = validateHandle(handle)
  if (error) throw new Error(error)
  if (!MODES.includes(mode)) throw new Error('Unknown time control')
  if (!PERIODS.includes(sampleSize)) throw new Error('Unknown sample size')
  handle = handle.trim()
  const seed = hashHandle(handle)
  const isDefault = handle.toLowerCase() === SAMPLE_HANDLE.toLowerCase()
  const adjustment = (isDefault ? 0 : (seed % 260) - 130) + { Rapid: 0, Blitz: -116, Bullet: -248 }[mode]
  const rating = 1842 + adjustment
  const wins = Math.round(sampleSize * (mode === 'Rapid' ? 0.633 : mode === 'Blitz' ? 0.56 : 0.53))
  const draws = Math.round(sampleSize * 0.133)
  const losses = sampleSize - wins - draws
  const rateAdjustment = (isDefault ? 0 : (seed % 11) - 5) + (mode === 'Rapid' ? 0 : -3)
  const tactics = motifTemplates.map((template, index) => {
    const opportunities = Math.round((21 + index * 4) * sampleSize / 30)
    const rate = Math.max(20, Math.min(98, template.rate + rateAdjustment))
    const found = Math.round(opportunities * rate / 100)
    return { ...template, opportunities, found, missed: opportunities - found, score: Math.round(found / opportunities * 100) }
  })
  const skillScore = Math.round(tactics.reduce((total, motif) => total + motif.score, 0) / tactics.length * 10)
  const trend = [0, 8, 4, 21, 15, 26, 36, 29, 44, 39, 57, 50, 64, 61, 76].map(value => rating - 76 + value)
  return {
    handle, mode, sampleSize, rating, wins, draws, losses, tactics, skillScore,
    winRate: Math.round(wins / sampleSize * 100),
    accuracy: mode === 'Rapid' ? 84.6 : mode === 'Blitz' ? 80.2 : 75.8,
    estimatedStrength: rating + 68,
    trend,
    skills: createSampleSkills(tactics, sampleSize, rateAdjustment),
  }
}

export const SAMPLE_GAMES = [
  { id: 1, opponent: 'QuietKnight', rating: 1819, result: 'Win', opening: 'Italian Game', accuracy: 91.2, delta: '+8', moves: 38, time: '10 + 0', date: 'Oct 28', motif: 'Fork', note: 'You found a knight fork and converted the material advantage.' },
  { id: 2, opponent: 'EndgameAtlas', rating: 1904, result: 'Loss', opening: 'Sicilian Defense', accuracy: 72.8, delta: '−7', moves: 46, time: '10 + 0', date: 'Oct 28', motif: 'Skewer', note: 'A missed skewer gave away an otherwise balanced position.' },
  { id: 3, opponent: 'RookAndRoll', rating: 1772, result: 'Win', opening: "Queen’s Gambit", accuracy: 88.5, delta: '+7', moves: 32, time: '15 + 10', date: 'Oct 27', motif: 'Mate in 2', note: 'A forcing sequence finished an attack on the exposed king.' },
  { id: 4, opponent: 'PawnTheory', rating: 1856, result: 'Draw', opening: 'Ruy Lopez', accuracy: 86.4, delta: '+0', moves: 54, time: '10 + 0', date: 'Oct 27', motif: 'Pin', note: 'A well-timed pin kept the position balanced through the middlegame.' },
  { id: 5, opponent: 'TempoThief', rating: 1826, result: 'Win', opening: 'Caro–Kann Defense', accuracy: 89.1, delta: '+8', moves: 41, time: '10 + 0', date: 'Oct 26', motif: 'Hanging piece', note: 'You punished an undefended piece and simplified into a winning ending.' },
  { id: 6, opponent: 'FileSeven', rating: 1883, result: 'Win', opening: 'English Opening', accuracy: 87.3, delta: '+9', moves: 36, time: '15 + 10', date: 'Oct 25', motif: 'Fork', note: 'A double attack created a decisive material advantage.' },
]

export function filterGames(result = 'All') {
  return SAMPLE_GAMES.filter(game => result === 'All' || game.result === result)
}

// A composed, legal sample position. White plays Nd6+, forking the king on e8 and queen on c8.
export const PUZZLE_FEN = '2q1k2r/pp3ppp/2p5/8/4N3/3P4/PPP2PPP/R4RK1 w k - 0 18'
export const PUZZLE_PIECES = { c8: 'q', e8: 'k', h8: 'r', a7: 'p', b7: 'p', f7: 'p', g7: 'p', h7: 'p', c6: 'p', e4: 'N', d3: 'P', a2: 'P', b2: 'P', c2: 'P', f2: 'P', g2: 'P', h2: 'P', a1: 'R', f1: 'R', g1: 'K' }
export const KNIGHT_TARGETS = ['d6', 'f6', 'c5', 'g5', 'c3', 'g3', 'd2', 'f2']

export function movePuzzleKnight(pieces, target) {
  if (target !== 'd6' || pieces.e4 !== 'N') return null
  const next = { ...pieces, d6: 'N' }
  delete next.e4
  return next
}
