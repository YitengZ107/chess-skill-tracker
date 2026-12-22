import { Chess, SQUARES } from 'chess.js'

const opponent = side => side === 'w' ? 'b' : 'w'
const relativeRank = (square, side) => side === 'w' ? Number(square[1]) : 9 - Number(square[1])
const fileDistance = (a, b) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0))

function pawnContact(board, move, color) {
  const rank = Number(move.to[1]) + (move.color === 'w' ? 1 : -1)
  return [-1, 1].some(offset => {
    const file = move.to.charCodeAt(0) + offset
    if (file < 97 || file > 104) return false
    const piece = board.get(String.fromCharCode(file) + rank)
    return piece?.type === 'p' && piece.color === color
  })
}

export function isPawnBreak(board, move) {
  if (move.piece !== 'p' || move.promotion) return false
  if (move.captured) return move.captured === 'p'
  return pawnContact(board, move, opponent(move.color))
}

function changesPawnStructure(board, move) {
  if (move.piece !== 'p') return false
  if (move.promotion || isPawnBreak(board, move)) return true
  if (move.captured) return false

  const rank = relativeRank(move.to, move.color)
  if (rank >= 3 && pawnContact(board, move, move.color)) return true
  if (rank < 4) return false
  const enemyPawns = board.findPiece({ type: 'p', color: opponent(move.color) })
  // Locking opposing pawns or advancing a passer can matter even without an exchange.
  return enemyPawns.some(square => square[0] === move.to[0] && relativeRank(square, move.color) === rank + 1) ||
    !enemyPawns.some(square => fileDistance(square, move.to) <= 1 && relativeRank(square, move.color) > rank)
}

function buildsAttack(board, after, side) {
  const [king] = board.findPiece({ type: 'k', color: opponent(side) })
  const ring = SQUARES.filter(square => square !== king &&
    fileDistance(square, king) <= 1 && Math.abs(square[1] - king[1]) <= 1)
  function pressure(position) {
    const units = new Set()
    let contacts = 0
    for (const square of ring) {
      for (const attacker of position.attackers(square, side)) {
        if (position.get(attacker).type === 'k') continue
        units.add(attacker)
        contacts++
      }
    }
    return { units: units.size, contacts }
  }

  const next = pressure(after)
  if (next.units < 2) return false
  const previous = pressure(board)
  return next.units >= previous.units && next.contacts > previous.contacts
}

function improvesPosition(board, after, move) {
  // Count accessible squares for the moving piece and uncontested squares in
  // the extended centre that the opponent controls. These are mobility proxies.
  function activity(position, origin) {
    let reach = 0
    let enemySpace = 0
    for (const square of SQUARES) {
      const control = position.attackers(square, move.color)
      const occupant = position.get(square)
      if (occupant?.color !== move.color && control.includes(origin)) reach++
      if (!occupant && !control.length && /^[c-f][3-6]$/.test(square) &&
          position.isAttacked(square, opponent(move.color))) enemySpace++
    }
    return { reach, enemySpace }
  }

  const before = activity(board, move.from)
  const next = activity(after, move.to)
  const centralKnight = move.piece === 'n' && /^[de][45]$/.test(move.to) && !/^[de][45]$/.test(move.from)
  return centralKnight || next.reach >= before.reach + 2 || next.enemySpace <= before.enemySpace - 2
}

export function positionalSkills(board, candidates, { endgame, underThreat }) {
  const best = candidates[0]
  if (candidates.length < 2 || best.mate || best.expectation < 0.12) return []
  const skills = []
  const { move } = best
  const turn = board.moveNumber()
  // The best move can also be to hold the tension. Only consider credible
  // alternatives, so an unsound pawn lunge cannot create a scoring event.
  if ((turn >= 4 || endgame) && candidates.some(line =>
    !line.mate && best.expectation - line.expectation <= 0.12 &&
    best.centipawns - line.centipawns <= 80 && changesPawnStructure(board, line.move))) {
    skills.push('pawns')
  }

  if (endgame || turn < 6 || board.isCheck() || move.piece === 'k' ||
      move.captured || move.promotion || /[+#]$/.test(move.san)) return skills

  const after = new Chess(move.after)
  if (buildsAttack(board, after, move.color)) skills.push('attack')
  if (turn >= 8 && !underThreat && move.piece !== 'p' && improvesPosition(board, after, move)) {
    skills.push('positional')
  }
  return skills
}
