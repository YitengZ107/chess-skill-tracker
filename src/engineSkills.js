import { Chess } from 'chess.js'

const piecePhase = { p: 0, n: 1, b: 1, r: 2, q: 4, k: 0 }
const pieceValue = { p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity }
const decisionNodes = 6000
const acceptableLoss = 0.09

export function isPawnBreak(board, move) {
  if (move.piece !== 'p' || move.promotion) return false
  if (move.captured) return move.captured === 'p'

  const file = move.to.charCodeAt(0)
  const rank = Number(move.to[1]) + (move.color === 'w' ? 1 : -1)
  return [-1, 1].some(offset => {
    const neighbor = file + offset
    if (neighbor < 97 || neighbor > 104) return false
    const pawn = board.get(`${String.fromCharCode(neighbor)}${rank}`)
    return pawn?.type === 'p' && pawn.color !== move.color
  })
}

function isEvenPieceCapture(move) {
  return Boolean(
    move.captured && move.captured !== 'p' &&
    pieceValue[move.captured] === pieceValue[move.piece],
  )
}

function isEvenTrade({ move, moves }) {
  return isEvenPieceCapture(move) && moves[1]?.slice(2, 4) === move.to
}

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

function decisionSkills(board, candidates, { endgame, underThreat, canManeuver }) {
  const best = candidates[0]
  // Include credible alternatives without treating speculative sacrifices as everyday choices.
  const plausible = candidates.filter(candidate => best.expectation - candidate.expectation <= 0.18)
  const skills = []

  if (endgame && best.expectation >= 0.42) skills.push('endgames')
  if (underThreat) skills.push('defense')
  if (plausible.some(isEvenTrade) && candidates.some(candidate => !isEvenTrade(candidate))) {
    skills.push('simplification')
  }
  if (plausible.some(({ move }) => isPawnBreak(board, move)) &&
      candidates.some(({ move }) => !isPawnBreak(board, move))) {
    skills.push('pawnBreaks')
  }
  if (canManeuver && best.move.piece !== 'p' && !best.move.captured && !/[+#]$/.test(best.move.san)) {
    skills.push('maneuvering')
  }
  return skills
}

function keepsChances(skill, best, played) {
  if (skill === 'endgames' && best >= 0.8) return played >= 0.7
  return best - played <= acceptableLoss && (skill !== 'endgames' || played >= 0.4)
}

export async function analyzeEngineSkills(games, evaluate, onProgress = () => {}) {
  const totals = {
    defense: { successful: 0, opportunities: 0 },
    maneuvering: { successful: 0, opportunities: 0 },
    pawnBreaks: { successful: 0, opportunities: 0 },
    simplification: { successful: 0, opportunities: 0 },
    endgames: { successful: 0, opportunities: 0 },
  }
  const board = new Chess()

  for (const [index, game] of games.entries()) {
    const seen = new Set()
    for (const playedMove of game.moves) {
      if (playedMove.color !== game.color) continue
      const fen = playedMove.before
      const key = fen.split(' ', 4).join(' ')
      if (seen.has(key)) continue
      seen.add(key)

      board.load(fen)
      const legal = board.moves({ verbose: true })
      if (legal.length < 2) continue

      // Early development alone is insufficient for maneuvering, but the other decisions
      // can arise in the opening or on a turn with a tactical opportunity.
      const pieces = board.board().flat().filter(Boolean)
      const endgame = pieces.reduce((total, piece) => total + piecePhase[piece.type], 0) <= 8
      const underThreat = hasDirectThreat(board, pieces, game.color)
      const canManeuver = board.moveNumber() >= 8 || endgame
      if (!canManeuver && !underThreat && !legal.some(isEvenPieceCapture) &&
          !legal.some(move => isPawnBreak(board, move))) continue

      const movesByUci = new Map(legal.map(move => [move.lan, move]))
      const lines = await evaluate(fen, { nodes: decisionNodes, lines: Math.min(3, legal.length) })
      const candidates = lines.flatMap(line => {
        const move = movesByUci.get(line.moves[0])
        return move && line.depth >= 5 ? [{ ...line, move }] : []
      })
      if (candidates.length < 2) continue

      const best = candidates[0].expectation
      if (best < 0.12) continue
      const skills = decisionSkills(board, candidates, { endgame, underThreat, canManeuver })
      if (!skills.length) continue

      let played = candidates.find(candidate => candidate.moves[0] === playedMove.lan)
      if (!played) {
        const [line] = await evaluate(fen, { nodes: decisionNodes, move: playedMove.lan })
        if (line?.moves[0] !== playedMove.lan) continue
        played = line
      }

      for (const skill of skills) {
        totals[skill].opportunities += 1
        if (keepsChances(skill, best, played.expectation)) totals[skill].successful += 1
      }
    }
    onProgress(index + 1)
  }
  return totals
}
