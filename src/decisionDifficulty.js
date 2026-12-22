import { Chess } from 'chess.js'
import { gradeDecision } from './decisionGrade.js'

// A long engine variation alone says little about the difficulty of the choice.
// Look for concrete play beyond the first move, including defensive sequences.
function forcingSequence(fen, moves) {
  if (moves.length < 3) return 0
  const board = new Chess(fen)
  let forcing = 0
  let lastForcing = 0
  for (const [i, uci] of moves.slice(0, 5).entries()) {
    const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    if (move.captured || move.promotion || /[+#]$/.test(move.san)) {
      forcing++
      lastForcing = i + 1
    }
  }
  if (forcing < 2 || lastForcing < 3) return 0
  return Math.min(moves.length, lastForcing % 2 ? lastForcing : lastForcing + 1)
}

// All inputs are available before the player's choice. Never weight by how
// badly the player missed, their rating, the result, or the engine's depth.
export function decisionDifficulty(fen, candidates, tactic, scoutBest) {
  const [best, second] = candidates
  if (!second || best.mate === 1) return { weight: 1, calculationPlies: 0 }
  const narrow = gradeDecision(best, second) < 100
  const highStakes = best.expectation - second.expectation >= 0.12 ||
    (best.centipawns != null && second.centipawns != null &&
      best.centipawns - second.centipawns >= 80) || (best.mate > 0 && narrow)
  const delayed = Boolean(tactic?.multiMove)
  const simpleCapture = tactic && !delayed && best.move.captured && !best.mate
  const calculationPlies = narrow && !simpleCapture && (highStakes || delayed)
    ? forcingSequence(fen, best.moves)
    : 0

  // A hanging piece can have an enormous evaluation gap and still be easy.
  if (simpleCapture) return { weight: 1, calculationPlies: 0 }
  const hidden = narrow && scoutBest && scoutBest !== best.moves[0]
  const tempting = narrow && second.expectation >= best.expectation - 0.18
  const weight = 1 + Number(highStakes) + Number(delayed || calculationPlies > 0) +
    Number(Boolean(hidden || tempting))
  return { weight, calculationPlies }
}

export function recordDecision(total, points, weight) {
  total.opportunities++
  total.weight += weight
  total.weightedPoints += points * weight
}

// Retain the relative difficulty of moves within each game. If one game
// outweighs all others combined, give it the same weight as the others.
export function combineGames(samples) {
  const evidence = samples.filter(sample => sample.weight > 0)
  const weight = evidence.reduce((sum, sample) => sum + sample.weight, 0)
  const total = { games: evidence.length, opportunities: 0, weight: 0, weightedPoints: 0 }
  for (const sample of evidence) {
    const contribution = evidence.length >= 3
      ? Math.min(sample.weight, weight - sample.weight)
      : sample.weight
    total.opportunities += sample.opportunities
    total.weight += contribution
    total.weightedPoints += sample.weightedPoints * contribution / sample.weight
  }
  return total
}
