import { Chess } from 'chess.js'

export function positionKey(fen) {
  return fen.split(' ', 4).join(' ')
}

export function createOpeningBook(lines) {
  const board = new Chess()
  const book = new Map()
  for (const pgn of lines) {
    board.loadPgn(pgn)
    for (const move of board.history({ verbose: true })) {
      const key = positionKey(move.before)
      if (!book.has(key)) book.set(key, new Set())
      book.get(key).add(move.lan)
    }
  }
  return book
}

export function analyzeGames(games, onProgress = () => {}, onAnalyzedGame = () => {}) {
  const gameBoard = new Chess()
  const position = new Chess()
  const totals = {
    analyzed: 0,
    skipped: 0,
    tactics: { successful: 0, opportunities: 0 },
  }

  for (const game of games) {
    const moves = readMoves(gameBoard, game.pgn)
    if (moves?.some(move => move.color === game.color)) {
      moves.forEach(move => {
        if (move.color !== game.color) return

        const playedMate = move.san.endsWith('#')
        if (!playedMate) position.load(move.before)
        if (playedMate || position.moves().some(candidate => candidate.endsWith('#'))) {
          totals.tactics.opportunities += 1
          if (playedMate) totals.tactics.successful += 1
        }
      })
      totals.analyzed += 1
      onAnalyzedGame({ color: game.color, moves })
    } else {
      totals.skipped += 1
    }
    onProgress(totals.analyzed, totals.skipped)
  }
  return totals
}

function readMoves(board, pgn) {
  try {
    board.loadPgn(pgn)
    return board.history({ verbose: true })
  } catch {
    return null
  }
}
