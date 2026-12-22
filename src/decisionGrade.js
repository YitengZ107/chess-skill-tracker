export const verificationNodes = 24_000

// Both lines must start in the same position, from the player's perspective.
export function gradeDecision(best, played) {
  if (played.mate < 0) return 0
  if (played.mate > 0) return best.mate > 0 && played.mate > best.mate ? 60 : 100

  // Mate scores have no centipawn equivalent. A non-mating line can only earn partial credit.
  const centipawnLoss = best.mate > 0 ? Infinity : best.centipawns - played.centipawns
  // Stockfish reports WDL per thousand, with a draw worth half a point.
  const loss = Math.round(2000 * (best.expectation - played.expectation)) / 2000
  if (centipawnLoss <= 25 && loss <= 0.035) return 100
  if (played.expectation >= 0.75 || (centipawnLoss <= 80 && loss <= 0.12)) return 60
  if (played.expectation >= 0.42 || (centipawnLoss <= 160 && loss <= 0.25)) return 20
  return 0
}

export function usableLine(line, nodes) {
  return line?.depth >= (nodes === verificationNodes ? 6 : 5) &&
    Boolean(line.moves?.[0]) && Number.isFinite(line.expectation) &&
    (Number.isFinite(line.centipawns) || Boolean(line.mate))
}

export async function evaluatePlayed(move, candidates, evaluate, nodes = verificationNodes) {
  const candidate = candidates.find(line => line.moves[0] === move.lan)
  if (candidate) return candidate
  const [line] = await evaluate(move.before, { nodes, move: move.lan })
  return usableLine(line, nodes) && line.moves[0] === move.lan ? line : null
}
