import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chess.js'
import { isPawnBreak, positionalSkills } from '../src/positionalSkills.js'

function candidates(board, ...moves) {
  const legal = board.moves({ verbose: true })
  return moves.map((lan, index) => {
    const move = legal.find(move => move.lan === lan)
    assert.ok(move, `Expected legal move ${lan}`)
    return { move, moves: [lan], expectation: 0.52 - index * 0.02, centipawns: 30 - index * 20 }
  })
}

const pressure = 'r2q1rk1/5ppp/8/8/8/3B4/5PPP/R2Q2K1 w - - 0 14'

test('coordinating queen and bishop against the king qualifies before a check or capture', () => {
  const board = new Chess(pressure)
  const buildup = candidates(board, 'd1h5', 'd1e2')
  assert.ok(positionalSkills(board, buildup, {}).includes('attack'))
  assert.equal(board.fen(), pressure)
  assert.deepEqual(board.history(), [])
  const capture = candidates(board, 'd3h7', 'd1h5')
  assert.ok(!positionalSkills(board, capture, {}).includes('attack'))
  assert.ok(!positionalSkills(board, [{ ...buildup[0], mate: 3 }, buildup[1]], {}).includes('attack'))
  assert.ok(!positionalSkills(board, buildup, { endgame: true }).includes('attack'))
})

test('an isolated queen sortie is insufficient, and the king zone works for either color', () => {
  const alone = new Chess(pressure.replace('3B4', '8'))
  assert.ok(!positionalSkills(alone, candidates(alone, 'd1h5', 'd1e2'), {}).includes('attack'))
  const black = new Chess('r2q2k1/5ppp/3b4/8/8/8/5PPP/R2Q1RK1 b - - 0 14')
  assert.ok(positionalSkills(black, candidates(black, 'd8h4', 'd8e7'), {}).includes('attack'))
})

test('quiet centralization tests positional play outside early development and direct threats', () => {
  const board = new Chess('r2q1rk1/5ppp/8/8/8/2N5/5PPP/R2Q2K1 w - - 0 14')
  const plans = candidates(board, 'c3d5', 'c3b1')
  assert.deepEqual(positionalSkills(board, plans, {}), ['positional'])
  assert.deepEqual(positionalSkills(board, plans, { underThreat: true }), [])
  assert.deepEqual(positionalSkills(board, plans, { endgame: true }), [])
  assert.deepEqual(positionalSkills(board, candidates(board, 'c3b1', 'c3d5'), {}), [])
  const initial = new Chess()
  assert.deepEqual(positionalSkills(initial, candidates(initial, 'g1f3', 'e2e4'), {}), [])
})

test('a missed break qualifies even if the player chose a piece move, as can holding tension', () => {
  const board = new Chess()
  board.loadPgn('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6')
  const plans = candidates(board, 'c2c4', 'b1c3')
  assert.ok(isPawnBreak(board, plans[0].move))
  assert.deepEqual(positionalSkills(board, plans, {}), ['pawns'])
  const hold = candidates(board, 'b1c3', 'c2c4')
  assert.deepEqual(positionalSkills(board, hold, {}), ['pawns'])
  hold[1].centipawns = -90
  assert.deepEqual(positionalSkills(board, hold, {}), [])
})

test('pawn play includes supporting a chain, pushing a passer and choosing a promotion', () => {
  const board = new Chess()
  board.loadPgn('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6 5. O-O')
  assert.deepEqual(positionalSkills(board, candidates(board, 'c7c6', 'a7a6'), {}), ['pawns'])
  assert.deepEqual(positionalSkills(board, candidates(board, 'a7a6', 'b8c6'), {}), [])

  const passer = new Chess('7k/8/8/2P5/8/8/4p3/7K w - - 0 34')
  assert.deepEqual(positionalSkills(passer, candidates(passer, 'c5c6', 'h1g2'), { endgame: true }), ['pawns'])
  const blocked = new Chess('7k/1p6/8/8/2P5/8/4p3/7K w - - 0 34')
  assert.deepEqual(positionalSkills(blocked, candidates(blocked, 'c4c5', 'h1g2'), { endgame: true }), [])
  const promotion = new Chess('7k/P7/8/8/8/8/8/7K w - - 0 34')
  assert.deepEqual(positionalSkills(promotion, candidates(promotion, 'a7a8q', 'h1g2'), { endgame: true }), ['pawns'])
})
