import { positionKey } from './gameAnalysis.js'

const analysisNodes = 12_000
const verificationNodes = 24_000
const minimumDepth = 5
const firstGradedMove = 4

function gradeOpeningChoice(best, played) {
  const centipawnLoss = best.centipawns != null && played.centipawns != null
    ? best.centipawns - played.centipawns
    : 0
  const expectationLoss = best.expectation - played.expectation

  if (centipawnLoss <= 25 && expectationLoss <= 0.035) return 100
  if (played.expectation >= 0.75 || (centipawnLoss <= 80 && expectationLoss <= 0.12)) return 60
  if (played.expectation >= 0.42 || (centipawnLoss <= 160 && expectationLoss <= 0.25)) return 20
  return 0
}

async function openingGrade(move, bookMoves, evaluate, nodes) {
  const searchMoves = [...new Set([...bookMoves, move.lan])]
  const lines = await evaluate(move.before, { nodes, lines: 2, searchMoves })
  const comparable = lines.filter(line => line.depth >= minimumDepth)
  const best = comparable.find(line => bookMoves.has(line.moves[0]))
  if (!best) return null

  let played = comparable.find(line => line.moves[0] === move.lan)
  if (!played) {
    const [line] = await evaluate(move.before, { nodes, move: move.lan })
    if (line?.moves[0] !== move.lan || line.depth < minimumDepth) return null
    played = line
  }
  return gradeOpeningChoice(best, played)
}

export async function analyzeOpeningTheory(games, book, evaluate) {
  const totals = { points: 0, opportunities: 0 }
  const grades = new Map()

  for (const game of games) {
    const seen = new Set()
    for (const move of game.moves) {
      const position = positionKey(move.before)
      const bookMoves = book.get(position)
      if (!bookMoves?.size) break

      const inBook = bookMoves.has(move.lan)
      const playerMove = move.color === game.color
      const meaningfulBranch = bookMoves.size > 1 &&
        Number(move.before.split(' ').at(-1)) >= firstGradedMove &&
        !seen.has(position)

      if (playerMove && (!inBook || meaningfulBranch)) {
        const key = `${move.before} ${move.lan}`
        if (!grades.has(key)) {
          let grade = await openingGrade(move, bookMoves, evaluate, analysisNodes)
          if (grade != null && grade < 100) {
            grade = await openingGrade(move, bookMoves, evaluate, verificationNodes)
          }
          grades.set(key, grade)
        }
        const grade = grades.get(key)
        if (grade != null && (inBook || grade < 100)) {
          totals.opportunities += 1
          totals.points += grade
        }
        seen.add(position)
      }

      // A later transposition cannot restart the theory score for this game.
      if (!inBook) break
    }
  }
  return totals
}
