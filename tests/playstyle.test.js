import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { analyzePlaystyle, STYLE_AXES } from '../src/playstyle.js'

function position(fen, ...san) {
  const board = new Chess(fen)
  const moves = san.map(move => board.move(move))
  return { color: moves.at(-1).color, moves }
}

const repeat = (game, count = 5) => Array(count).fill(game)

test('playstyle describes choices independently from skill and withholds sparse results', () => {
  assert.equal(STYLE_AXES.length, 7)
  const result = analyzePlaystyle(repeat(position(undefined, 'd4', 'e5', 'dxe5'), 4))
  for (const { id } of STYLE_AXES) assert.equal(result[id].value, null)
  assert.equal(result.center.opportunities, 4)
  assert.equal(result.pace.opportunities, 0)
})

test('quiet piece placement is measured relative to the player, including Black', () => {
  const white = '7k/8/8/8/8/2N5/8/K7 w - - 0 1'
  const black = '7k/8/2n5/8/8/8/8/K7 b - - 0 1'
  const style = analyzePlaystyle([
    ...repeat(position(white, 'Nd5'), 2),
    ...repeat(position(white, 'Ne4'), 1),
    ...repeat(position(black, 'Nd4'), 2),
  ])
  assert.deepEqual(style.pressure, { value: 80, opportunities: 5 })
  assert.equal(style.forcing.opportunities, 0)
})

test('central captures and quiet development are distinct choices, with no extra credit for forced recaptures', () => {
  const style = analyzePlaystyle([
    ...repeat(position(undefined, 'd4', 'e5', 'dxe5'), 3),
    ...repeat(position(undefined, 'd4', 'e5', 'Nf3'), 2),
  ])
  assert.deepEqual(style.center, { value: 60, opportunities: 5 })
  assert.deepEqual(style.forcing, { value: 60, opportunities: 5 })
  const recapture = position(undefined, 'e4', 'd5', 'exd5', 'Qxd5')
  assert.equal(analyzePlaystyle([recapture]).forcing.opportunities, 0)
})

test('only a legally recapturable equal-value piece counts as an offered trade', () => {
  const fen = '3rk3/6pp/8/3R4/8/8/PPP5/6K1 w - - 0 12'
  const style = analyzePlaystyle([...repeat(position(fen, 'Rxd8+'), 2), ...repeat(position(fen, 'Rc5'), 3)])
  assert.deepEqual(style.trades, { value: 40, opportunities: 5 })
  const looseRook = position('3r3k/6pp/8/3R4/8/8/PPP5/6K1 w - - 0 12', 'Rxd8+')
  assert.equal(analyzePlaystyle([looseRook]).trades.opportunities, 0)
})

test('an immediate material gain can be taken or declined, and giveaways are excluded', () => {
  const fen = '7k/8/8/3q4/4P3/8/8/K7 w - - 0 1'
  const style = analyzePlaystyle([...repeat(position(fen, 'exd5'), 4), position(fen, 'Kb1')])
  assert.deepEqual(style.material, { value: 20, opportunities: 5 })
  const hanging = position(undefined, 'e4', 'e5', 'Qh5', 'Nc6', 'Qxe5+')
  const last = { color: 'w', moves: hanging.moves.slice(-2) }
  assert.equal(analyzePlaystyle([last]).forcing.opportunities, 0)
})

test('counterchecks are distinct from moving a threatened piece away', () => {
  const fen = '7k/8/4p3/8/3N4/8/8/R3K3 b - - 0 12'
  const style = analyzePlaystyle([...repeat(position(fen, 'e5', 'Ra8+'), 4), position(fen, 'e5', 'Nf3')])
  assert.deepEqual(style.initiative, { value: 80, opportunities: 5 })
})

test('pace uses adjacent clocks from the same player, excludes time trouble and handles increments', () => {
  const game = position(undefined, 'd4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'Be7', 'Bf4', 'O-O', 'e3')
  const clocked = (before, after) => ({
    ...game,
    clock: { initial: 120, increment: 2, remaining: [...Array(8), before, 70, after] },
  })
  const style = analyzePlaystyle([
    ...repeat(clocked(90, 87), 3),
    ...repeat(clocked(90, 86), 2),
    clocked(7, 3), clocked(90, 93), clocked(null, 85), clocked(90, null), game,
  ])
  assert.deepEqual(style.pace, { value: 40, opportunities: 5 })
})
