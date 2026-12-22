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
  const totals = {
    analyzed: 0,
    skipped: 0,
  }

  for (const game of games) {
    const moves = readMoves(gameBoard, game.pgn)
    if (moves?.some(move => move.color === game.color)) {
      totals.analyzed += 1
      const clock = game.clock ?? readPgnClock(gameBoard, moves)
      onAnalyzedGame({ color: game.color, moves, ...(clock && { clock }),
        ...(game.metadata && { metadata: game.metadata }) })
    } else {
      totals.skipped += 1
    }
    onProgress(totals.analyzed, totals.skipped)
  }
  return totals
}

function readPgnClock(board, moves) {
  const control = /^(\d+)(?:\+(\d+))?$/.exec(board.getHeaders().TimeControl)
  if (!control) return null
  // Match the comment to the position after its move. A missing clock annotation
  // must not shift the remaining timestamps onto the other player's moves.
  const times = new Map()
  for (const { fen, comment } of board.getComments()) {
    const stamp = /\[%clk\s+(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)\]/.exec(comment)
    if (stamp) times.set(fen, Number(stamp[1]) * 3600 + Number(stamp[2]) * 60 + Number(stamp[3]))
  }
  if (!times.size) return null
  return {
    initial: Number(control[1]),
    increment: Number(control[2] ?? 0),
    remaining: moves.map(move => times.get(move.after) ?? null),
  }
}

function readMoves(board, pgn) {
  try {
    board.loadPgn(pgn)
    return board.history({ verbose: true })
  } catch {
    return null
  }
}
