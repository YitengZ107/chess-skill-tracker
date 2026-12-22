import { Chess } from 'chess.js'
import { evaluatePlayed, gradeDecision, usableLine, verificationNodes } from './decisionGrade.js'
import { combineGames, decisionDifficulty, recordDecision } from './decisionDifficulty.js'
import { positionalSkills } from './positionalSkills.js'
import { SKILL_AXES } from './skills.js'
import { gradeFollowThrough, tacticalOpportunity } from './tacticalSkills.js'

const piecePhase = { p: 0, n: 1, b: 1, r: 2, q: 4, k: 0 }
const pieceValue = { p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity }
const decisionNodes = 6000
const clearAdvantage = 0.75

function hasDirectThreat(board, pieces, side) {
  if (board.isCheck()) return true

  const opponent = side === 'w' ? 'b' : 'w'
  return pieces.some(piece => {
    if (piece.color !== side || piece.type === 'p' || piece.type === 'k') return false
    const attackers = board.attackers(piece.square, opponent)
    return attackers.length > 0 && (
      attackers.some(square => pieceValue[board.get(square).type] < pieceValue[piece.type]) ||
      board.attackers(piece.square, side).length === 0
    )
  })
}

function classify(board, candidates, context, scoutBest) {
  const best = candidates[0]
  if (!best) return null
  const tactic = tacticalOpportunity(context.fen, candidates)
  const { weight, calculationPlies } = decisionDifficulty(context.fen, candidates, tactic, scoutBest)
  const skills = []
  const competitive = candidates.length >= 2 && best.expectation >= 0.12
  const advantage = best.expectation >= clearAdvantage
  if (competitive) {
    if (context.underThreat) skills.push('defense')
    if (context.endgame && best.expectation >= 0.42) skills.push('endgames')
    if (context.hadAdvantage && advantage && !best.mate &&
        candidates.some(line => gradeDecision(best, line) < 100)) {
      skills.push('conversion')
    }
    skills.push(...positionalSkills(board, candidates, context))
  }

  // Establish whether the lead actually survived this move, even when entering
  // a winning position for the first time doesn't itself earn conversion credit.
  const tactics = context.checkTactics ? tactic : null
  const calculation = context.checkCalculation && competitive ? calculationPlies : 0
  if (!skills.length && !tactics && !calculation && !advantage) return null
  return { candidates, skills, tactics, calculation, weight }
}

async function assessPosition(board, legal, playedMove, context, evaluate) {
  const fen = playedMove.before
  const movesByUci = new Map(legal.map(move => [move.lan, move]))
  const mate = legal.find(move => move.san.endsWith('#'))
  const playedMate = playedMove.san.endsWith('#')

  async function search(nodes, scoutBest) {
    const lines = await evaluate(fen, { nodes, lines: Math.min(3, legal.length) })
    const candidates = lines.flatMap(line => {
      if (!usableLine(line, nodes)) return []
      const move = movesByUci.get(line.moves[0])
      return move && move !== mate ? [{ ...line, move }] : []
    })
    // Legal checkmates are exact even if the engine returned a short variation.
    if (mate) candidates.unshift({ move: mate, moves: [mate.lan], mate: 1, expectation: 1 })
    return classify(board, candidates, context, scoutBest)
  }

  const scout = await search(decisionNodes)
  if (!scout) return null
  const result = await search(verificationNodes, scout.candidates[0].moves[0])
  if (!result) return null

  const played = playedMate
    ? { moves: [playedMove.lan], mate: 1, expectation: 1 }
    : await evaluatePlayed(playedMove, result.candidates, evaluate)
  if (!played) return null
  const points = gradeDecision(result.candidates[0], played)
  return { ...result, points, played }
}

export async function analyzeEngineSkills(games, evaluate, onProgress = () => {}) {
  const samples = []
  const tacticalEvidence = { multiMove: 0, motifs: {} }
  const board = new Chess()

  for (const [index, game] of games.entries()) {
    const totals = Object.fromEntries(SKILL_AXES.map(({ id }) =>
      [id, { weightedPoints: 0, weight: 0, opportunities: 0 }]))
    const seen = new Set()
    let tacticsThrough = -1
    let calculationThrough = -1
    let hadAdvantage = false
    for (const [ply, playedMove] of game.moves.entries()) {
      if (playedMove.color !== game.color) continue
      const fen = playedMove.before
      const key = fen.split(' ', 4).join(' ')
      const previousLead = hadAdvantage
      hadAdvantage = false
      if (seen.has(key)) continue
      seen.add(key)

      board.load(fen)
      const legal = board.moves({ verbose: true })
      if (legal.length < 2) continue

      const pieces = board.board().flat().filter(Boolean)
      const context = {
        fen,
        endgame: pieces.reduce((total, piece) => total + piecePhase[piece.type], 0) <= 8,
        underThreat: hasDirectThreat(board, pieces, game.color),
        checkTactics: ply > tacticsThrough,
        checkCalculation: ply > calculationThrough,
        hadAdvantage: previousLead,
      }
      const decision = await assessPosition(board, legal, playedMove, context, evaluate)
      if (!decision) continue
      const { skills, tactics, calculation, points, played, weight } = decision
      hadAdvantage = played.expectation >= clearAdvantage
      for (const skill of skills) recordDecision(totals[skill], points, weight)

      // Follow the actual opponent replies. A deviation ends this combination
      // and opens a new decision instead of penalizing a changed position.
      if (tactics || calculation) {
        const tacticalPlies = tactics?.conversionPlies ?? 0
        const horizon = Math.max(tacticalPlies, calculation)
        const continuation = points === 100 ? played.moves.slice(0, horizon) : []
        const grade = await gradeFollowThrough(game, ply, { points, continuation }, evaluate)
        function recordSequence(total, plies) {
          const end = ply + plies - 1
          recordDecision(total, grade.lastPly <= end ? grade.points : points, weight)
          return Math.min(end, grade.lastPly)
        }
        if (tactics) {
          tacticsThrough = recordSequence(totals.tactics, tacticalPlies)
          tacticalEvidence.multiMove += Number(tactics.multiMove)
          const motifs = tacticalEvidence.motifs
          for (const motif of tactics.motifs) motifs[motif] = (motifs[motif] ?? 0) + 1
        }
        if (calculation) calculationThrough = recordSequence(totals.calculation, calculation)
      }
    }
    samples.push(totals)
    onProgress(index + 1)
  }
  const result = Object.fromEntries(SKILL_AXES.map(({ id }) =>
    [id, combineGames(samples.map(sample => sample[id]))]))
  Object.assign(result.tactics, tacticalEvidence)
  return result
}
