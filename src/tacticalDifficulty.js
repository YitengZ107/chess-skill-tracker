import { Chess } from 'chess.js'
import { gradeDecision } from './decisionGrade.js'

// Provisional difficulty offsets, equally spaced on a log-odds scale. They
// describe the challenges in this model, not ratings of human players.
const offsets = { easy: -2.25, intermediate: -0.75, hard: 0.75, expert: 2.25 }
const levels = Object.keys(offsets)

// Use only the two unrestricted searches from the position BEFORE the move.
// A root change between two equally good continuations is not a hidden tactic.
export function tacticalLevel(tactic, scout, verified, elementaryMate = false) {
  const [best, ...alternatives] = verified
  if (best.mate === 1 || elementaryMate) return 'easy'
  if (!best.mate && !hasTacticalPayoff(best, tactic.conversionPlies)) return null
  const unique = alternatives.length > 0 && alternatives.every(line => gradeDecision(best, line) < 100)
  const precise = unique && alternatives.every(line => gradeDecision(best, line) <= 20)
  const hidden = unique && scout.length > 0 && scout[0].moves[0] !== best.moves[0]
  const deceptive = alternatives.some(line => {
    const shallow = scout.find(candidate => candidate.moves[0] === line.moves[0])
    return shallow && gradeDecision(scout[0], shallow) === 100 && gradeDecision(best, line) <= 20
  })

  // Depth is measured to the actual payoff, never the engine's search depth.
  // A short or cut-off variation cannot demonstrate a long combination.
  const moves = Math.ceil(Math.min(tactic.conversionPlies, best.moves.length) / 2)
  if (moves <= 1) return precise && (hidden || deceptive) ? 'intermediate' : 'easy'
  if (!unique) return 'intermediate'
  if (precise && moves >= 3 && (moves >= 4 || hidden || deceptive)) return 'expert'
  const quietStart = !best.move.captured && !/[+#]$/.test(best.move.san)
  if (moves >= 3 || hidden || deceptive || (precise && quietStart)) return 'hard'
  return 'intermediate'
}

// Two unrelated pawn pickups or an uncontested promotion can meet the raw
// material threshold without ever testing a tactic. Look only up to the gain.
function hasTacticalPayoff(best, plies) {
  const board = new Chess(best.move.before)
  const player = board.turn()
  for (const uci of best.moves.slice(0, plies - 1)) {
    const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    if (move.color === player && (/[+#]$/.test(move.san) || (move.captured && move.captured !== 'p'))) return true
  }
  return false
}

const expectedCredit = (ability, level) => 1 / (1 + Math.exp(offsets[level] - ability))

// Fit one ability to the observed fractional grades. The weak regularizer
// prevents tiny samples of perfect or missed choices from going to infinity.
function estimate(bands) {
  let low = -16
  let high = 16
  for (let i = 0; i < 48; i++) {
    const ability = (low + high) / 2
    let difference = ability / 4
    for (const level of levels) {
      const { weight, credit } = bands[level]
      difference += weight * expectedCredit(ability, level) - credit
    }
    if (difference > 0) high = ability
    else low = ability
  }
  // Everyone is evaluated against the same mix. An absent level supplies
  // zero observations to the fit, never synthetic failed decisions.
  const ability = (low + high) / 2
  const mean = levels.reduce((sum, level) => sum + expectedCredit(ability, level), 0) / levels.length
  return Math.min(99, Math.floor(100 * mean + 1e-9))
}

export function summarizeTactics(games) {
  const bands = Object.fromEntries(levels.map(level => [level, {
    opportunities: 0, points: 0, games: 0, weight: 0, credit: 0,
  }]))
  const count = games.reduce((sum, game) => sum + game.length, 0)
  let points = 0
  let expertFinishes = 0
  let expertGames = 0
  for (const decisions of games) {
    if (!decisions.length) continue
    // Equal influence per decision before the per-game cap. The other skill
    // weights would count the difficulty of a tactic a second time.
    const influence = count === decisions.length ? 1 : Math.min(1, (count - decisions.length) / decisions.length)
    const seen = new Set()
    let finishedExpertLine = false
    for (const decision of decisions) {
      const band = bands[decision.level]
      band.opportunities++
      band.points += decision.points
      band.weight += influence
      band.credit += influence * decision.points / 100
      points += decision.points
      seen.add(decision.level)
      if (decision.level === 'expert' && decision.points === 100 && decision.followed) {
        expertFinishes++
        finishedExpertLine = true
      }
    }
    if (finishedExpertLine) expertGames++
    for (const level of seen) bands[level].games++
  }

  let score = null
  if (count > 0) {
    const perfect = points === 100 * count && expertFinishes >= 5 && expertGames >= 3
    score = perfect ? 100 : points === 0 ? 0 : estimate(bands)
  }
  return { bands, score }
}
