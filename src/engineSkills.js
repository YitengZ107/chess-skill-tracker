import { Chess } from 'chess.js'
import { evaluatePlayed, gradeDecision, usableLine, verificationNodes } from './decisionGrade.js'
import { combineGames, decisionDifficulty, recordDecision } from './decisionDifficulty.js'
import { gamePhase, lowMaterial } from './gamePhase.js'
import { positionalSkills } from './positionalSkills.js'
import { SKILL_AXES } from './skills.js'
import { gradeFollowThrough, tacticalOpportunity } from './tacticalSkills.js'
import { summarizeTactics, tacticalLevel } from './tacticalDifficulty.js'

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
  const elementaryMate = context.bareKing && result.candidates[0].mate > 0
  const level = result.tactics && tacticalLevel(result.tactics, scout.candidates, result.candidates, elementaryMate)
  if (!level) result.tactics = null

  const played = playedMate
    ? { moves: [playedMove.lan], mate: 1, expectation: 1 }
    : await evaluatePlayed(playedMove, result.candidates, evaluate)
  if (!played) return null
  const points = gradeDecision(result.candidates[0], played)
  return { ...result, points, played, level, elementaryMate }
}

export async function analyzeEngineSkills(games, evaluate, onProgress = () => {}, onDecision, onGame) {
  const samples = []
  const board = new Chess()

  for (const [index, game] of games.entries()) {
    const tacticalEvidence = { multiMove: 0, motifs: {} }
    const totals = Object.fromEntries(SKILL_AXES.map(({ id }) =>
      [id, { weightedPoints: 0, weight: 0, opportunities: 0 }]))
    const gameTactics = []
    let phase
    const seen = new Set()
    let tacticsThrough = -1
    let calculationThrough = -1
    let hadAdvantage = false
    for (const [ply, playedMove] of game.moves.entries()) {
      const fen = playedMove.before
      board.load(fen)
      const pieces = board.board().flat().filter(Boolean)
      phase = gamePhase(board, pieces, phase)
      if (playedMove.color !== game.color) continue
      const key = fen.split(' ', 4).join(' ')
      const previousLead = hadAdvantage
      hadAdvantage = false
      if (seen.has(key)) continue
      seen.add(key)

      const legal = board.moves({ verbose: true })
      if (legal.length < 2) continue

      const context = {
        fen,
        endgame: lowMaterial(pieces),
        bareKing: pieces.every(piece => piece.color === game.color || piece.type === 'k') &&
          pieces.some(piece => piece.type === 'q' || piece.type === 'r'),
        underThreat: hasDirectThreat(board, pieces, game.color),
        checkTactics: ply > tacticsThrough,
        checkCalculation: ply > calculationThrough,
        hadAdvantage: previousLead,
      }
      const decision = await assessPosition(board, legal, playedMove, context, evaluate)
      if (!decision) continue
      const { skills, tactics, calculation, points, played, weight, level } = decision
      hadAdvantage = played.expectation >= clearAdvantage
      function record(skill, grade) {
        recordDecision(totals[skill], grade, weight)
        onDecision?.({ game: index, ply, fen, phase, skill, points: grade,
          ...(skill === 'tactics' && { level, line: decision.candidates[0].moves }) })
      }
      for (const skill of skills) record(skill, points)

      // Follow the actual opponent replies. A deviation ends this combination
      // and opens a new decision instead of penalizing a changed position.
      if (tactics || calculation) {
        const tacticalPlies = tactics?.conversionPlies ?? 0
        const horizon = Math.max(tacticalPlies, calculation)
        const continuation = points === 100 ? played.moves.slice(0, horizon) : []
        const grade = await gradeFollowThrough(game, ply, { points, continuation }, evaluate)
        function recordSequence(skill, plies) {
          const end = ply + plies - 1
          const earned = grade.lastPly <= end ? grade.points : points
          record(skill, earned)
          if (skill === 'tactics') {
            gameTactics.push({ level, points: earned, followed: grade.lastPly >= ply + 4 })
          }
          return Math.min(end, grade.lastPly)
        }
        if (tactics) {
          tacticsThrough = recordSequence('tactics', tacticalPlies)
          // One queen/rook vs bare king finish can offer mate again every
          // turn. It is one elementary task, even if the player delays it.
          if (decision.elementaryMate) tacticsThrough = game.moves.length
          tacticalEvidence.multiMove += Number(tactics.multiMove && !decision.elementaryMate)
          const motifs = tacticalEvidence.motifs
          for (const motif of tactics.motifs) motifs[motif] = (motifs[motif] ?? 0) + 1
        }
        if (calculation) calculationThrough = recordSequence('calculation', calculation)
      }
    }
    const sample = { skills: totals, tactics: gameTactics, ...tacticalEvidence }
    samples.push(sample)
    onGame?.(sample, index)
    await onProgress(index + 1)
  }
  return summarizeEngine(samples)
}

export function summarizeEngine(samples) {
  const result = Object.fromEntries(SKILL_AXES.map(({ id }) =>
    [id, combineGames(samples.map(sample => sample.skills[id]))]))
  const motifs = {}
  let multiMove = 0
  for (const sample of samples) {
    multiMove += sample.multiMove
    for (const [motif, count] of Object.entries(sample.motifs)) {
      motifs[motif] = (motifs[motif] ?? 0) + count
    }
  }
  Object.assign(result.tactics, { multiMove, motifs }, summarizeTactics(samples.map(game => game.tactics)))
  return result
}
