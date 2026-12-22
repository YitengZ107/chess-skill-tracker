import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chess.js'
import { gamePhase } from '../src/gamePhase.js'

function phase(board, previous) {
  return gamePhase(board, board.board().flat().filter(Boolean), previous)
}

test('a decision is tagged before development changes the phase, for either side', () => {
  const board = new Chess()
  board.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Nc3')
  const before = board.fen()
  assert.equal(board.turn(), 'b')
  assert.equal(phase(board), 'opening')
  assert.equal(board.fen(), before)
  board.move('Bc5')
  assert.equal(phase(board, 'opening'), 'middlegame')
  board.move('Nb1')
  assert.equal(phase(board, 'middlegame'), 'middlegame')
})

test('undeveloped pieces cannot extend the opening past full move twelve', () => {
  const start = new Chess().fen().split(' ')[0]
  assert.equal(phase(new Chess(`${start} b KQkq - 0 12`)), 'opening')
  assert.equal(phase(new Chess(`${start} w KQkq - 0 13`)), 'middlegame')
})

test('material and development take precedence over a setup FEN starting at move one', () => {
  const nine = new Chess('r3k2r/pppppppp/8/8/8/2N5/PPPPPPPP/R3K2R b - - 0 1')
  const eight = new Chess('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b - - 0 1')
  assert.equal(phase(nine), 'middlegame')
  assert.equal(phase(eight, 'middlegame'), 'endgame')
  assert.equal(phase(new Chess('2b1k1n1/8/8/8/8/8/8/1N1QKB2 w - - 0 1')), 'endgame')
})

test('a promotion does not restart the middlegame', () => {
  const board = new Chess('4k2r/P7/8/8/8/8/8/R2QK3 w - - 0 40')
  const previous = phase(board)
  assert.equal(previous, 'endgame')
  board.move('a8=Q+')
  assert.equal(phase(board, previous), 'endgame')
})
