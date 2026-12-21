import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { createOpeningBook } from '../src/gameAnalysis.js'
import { analyzeOpeningTheory } from '../src/openingTheory.js'

const prefix = '1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6'
const book = createOpeningBook([`${prefix} 5. c4`, `${prefix} 5. Nc3`])

function game(pgn, color = 'w') {
  const board = new Chess()
  board.loadPgn(pgn)
  return { color, moves: board.history({ verbose: true }) }
}

function line(move, centipawns, expectation) {
  return { moves: [move], depth: 10, centipawns, expectation }
}

test('equivalent book moves score full credit and routine early moves are skipped', async () => {
  let evaluations = 0
  const result = await analyzeOpeningTheory([game(`${prefix} 5. Nc3`)], book, async (_, options) => {
    evaluations += 1
    assert.deepEqual(options.searchMoves, ['c2c4', 'b1c3'])
    return [line('c2c4', 33, 0.52), line('b1c3', 19, 0.50)]
  })
  assert.equal(evaluations, 1)
  assert.deepEqual(result, { points: 100, opportunities: 1 })
})

test('the opponent leaving theory ends grading even if the game later transposes back', async () => {
  const reference = createOpeningBook([
    '1. Nf3 d5 2. g3 c5 3. Bg2 Nc6 4. O-O',
    '1. Nf3 d5 2. g3 c5 3. Bg2 Nc6 4. d3',
  ])
  const result = await analyzeOpeningTheory([
    game('1. Nf3 c5 2. g3 d5 3. Bg2 Nc6 4. O-O'),
  ], reference, async () => assert.fail('Theory ended on the opponent’s first move.'))

  assert.deepEqual(result, { points: 0, opportunities: 0 })
})

test('a sound departure is neutral and closes the opening window', async () => {
  let evaluations = 0
  const result = await analyzeOpeningTheory([game(`${prefix} 5. a3 O-O 6. c4`)], book, async () => {
    evaluations += 1
    return [line('c2c4', 28, 0.52), line('a2a3', 21, 0.51)]
  })
  assert.equal(evaluations, 1)
  assert.deepEqual(result, { points: 0, opportunities: 0 })
})

test('a confirmed inferior departure earns one final grade', async () => {
  const budgets = []
  const result = await analyzeOpeningTheory([game(`${prefix} 5. a3 O-O 6. c4`)], book, async (_, { nodes, move }) => {
    budgets.push({ nodes, move })
    return move
      ? [line('a2a3', -27, 0.47)]
      : [line('c2c4', 40, 0.53), line('b1c3', 28, 0.52)]
  })
  assert.deepEqual(budgets, [
    { nodes: 12_000, move: undefined }, { nodes: 12_000, move: 'a2a3' },
    { nodes: 24_000, move: undefined }, { nodes: 24_000, move: 'a2a3' },
  ])
  assert.deepEqual(result, { points: 60, opportunities: 1 })
})

test('an apparent loss that disappears on verification stays neutral', async () => {
  const result = await analyzeOpeningTheory([game(`${prefix} 5. a3`)], book, async (_, { nodes }) => [
    line('c2c4', 35, 0.52),
    nodes === 12_000 ? line('a2a3', -75, 0.41) : line('a2a3', 18, 0.50),
  ])
  assert.deepEqual(result, { points: 0, opportunities: 0 })
})
