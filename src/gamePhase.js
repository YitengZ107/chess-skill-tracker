const materialUnits = { p: 0, n: 1, b: 1, r: 2, q: 4, k: 0 }
const homeMinor = { b: 'n', c: 'b', f: 'b', g: 'n' }

export function lowMaterial(pieces) {
  return pieces.reduce((total, piece) => total + materialUnits[piece.type], 0) <= 8
}

// Classify the position before the decision. A retreat or promotion later in
// the game should not send an established phase back to an earlier one.
export function gamePhase(board, pieces, previousPhase) {
  if (previousPhase === 'endgame' || lowMaterial(pieces)) return 'endgame'
  if (previousPhase === 'middlegame' || board.moveNumber() > 12) return 'middlegame'
  let undeveloped = 0
  for (const { type, color, square } of pieces) {
    const homeRank = color === 'w' ? '1' : '8'
    if (square[1] === homeRank && homeMinor[square[0]] === type) undeveloped++
  }
  return undeveloped < 3 ? 'middlegame' : 'opening'
}
