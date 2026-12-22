import { positionKey } from './gameAnalysis.js'
import { evaluatePlayed, gradeDecision, usableLine, verificationNodes } from './decisionGrade.js'

const firstGradedMove = 4

async function openingGrade(move, bookMoves, evaluate) {
  const searchMoves = [...new Set([...bookMoves, move.lan])]
  const lines = await evaluate(move.before, { nodes: verificationNodes, lines: 2, searchMoves })
  const comparable = lines.filter(line => usableLine(line, verificationNodes))
  const best = comparable.find(line => bookMoves.has(line.moves[0]))
  if (!best) return null

  const played = await evaluatePlayed(move, comparable, evaluate)
  return played ? gradeDecision(best, played) : null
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
          grades.set(key, await openingGrade(move, bookMoves, evaluate))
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
