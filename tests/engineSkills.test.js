import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { analyzeEngineSkills } from '../src/engineSkills.js'
import { isPawnBreak } from '../src/positionalSkills.js'
import { analyzeGames } from '../src/gameAnalysis.js'
import { SKILL_AXES } from '../src/skills.js'

const line = (move, expectation, centipawns, reply) => ({
  moves: reply ? [move, reply] : [move],
  depth: 10,
  expectation,
  centipawns,
})

function position(pgn) {
  const board = new Chess()
  board.loadPgn(pgn)
  return board.fen().replace(/\d+$/, '12')
}

function game(fen, played) {
  const board = new Chess(fen)
  const move = board.move(played)
  return { color: move.color, moves: [move] }
}

test('recognizes a pawn break from pawn contact, including an en passant capture', () => {
  const board = new Chess(position('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6'))
  const moves = board.moves({ verbose: true })
  assert.ok(isPawnBreak(board, moves.find(move => move.san === 'c4')))
  assert.ok(!isPawnBreak(board, moves.find(move => move.san === 'a3')))

  const enPassant = new Chess(position('1. e4 a6 2. e5 d5'))
  const capture = enPassant.moves({ verbose: true }).find(move => move.san === 'exd6')
  assert.ok(isPawnBreak(enPassant, capture))
})

test('one rook trade can test defense and endgame technique, with one shared search', async () => {
  const fen = '3rk3/6pp/8/3R4/8/8/PPP5/6K1 w - - 0 12'
  const budgets = []
  const result = await analyzeEngineSkills([game(fen, 'Rxd8+'), game(fen, 'Rc5')], async (_, { nodes }) => {
    budgets.push(nodes)
    return [line('d5d8', 0.94, 280, 'e8d8'), line('d5c5', 0.80, 147)]
  })

  assert.deepEqual(budgets, [6000, 24_000, 6000, 24_000])
  assert.deepEqual(Object.keys(result), SKILL_AXES.map(axis => axis.id))
  assert.equal(result.defense.opportunities, 2)
  assert.equal(result.defense.weightedPoints / result.defense.weight, 80)
  assert.deepEqual(result.defense, result.endgames)
  assert.equal(result.conversion.opportunities, 0)
  assert.ok(!('simplification' in result || 'opening' in result))
})

test('missing a structural pawn break earns partial credit even when the player chose a knight move', async () => {
  const fen = position('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6')
  const progress = []
  const result = await analyzeEngineSkills([game(fen, 'Nc3')], async () => [
    line('c2c4', 0.52, 35), line('b1c3', 0.49, -12),
  ], count => progress.push(count))
  assert.equal(result.pawns.opportunities, 1)
  assert.equal(result.pawns.weightedPoints / result.pawns.weight, 60)
  assert.deepEqual(progress, [1])
})

test('a missed chance to build a king attack is graded independently of a tactical finish', async () => {
  const fen = 'r2q1rk1/5ppp/8/8/8/3B4/5PPP/R2Q2K1 w - - 0 14'
  const result = await analyzeEngineSkills([game(fen, 'Qe2')], async () => [
    line('d1h5', 0.63, 90), line('d1e2', 0.49, -10),
  ])
  assert.equal(result.attack.opportunities, 1)
  assert.equal(result.attack.weightedPoints / result.attack.weight, 20)
  assert.equal(result.tactics.opportunities, 0)
})

test('conversion requires a lead after the preceding player move and a consequential choice', async () => {
  const board = new Chess('8/8/8/4k3/8/4K3/4P3/8 w - - 0 12')
  const moves = ['Kd3', 'Kd5', 'Kc3'].map(san => board.move(san))
  const playing = [{ color: 'w', moves }]
  const results = []
  for (const previous of [0.50, 0.94]) {
    const score = await analyzeEngineSkills(playing, async fen => fen === moves[0].before
      ? [line('e3d3', previous, previous > 0.75 ? 210 : 0), line('e3f3', 0.48, -15)]
      : [line('d3e3', 0.92, 205), line('d3c3', 0.50, 0)])
    results.push(score.conversion)
  }
  assert.equal(results[0].opportunities, 0)
  assert.equal(results[1].opportunities, 1)
  assert.equal(results[1].weightedPoints / results[1].weight, 20)
})

test('verification can overturn a quick top move and reclassify the position', async () => {
  const fen = position('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6')
  const result = await analyzeEngineSkills([game(fen, 'c4')], async (_, { nodes, move }) => {
    if (nodes === 6000) return [line('c2c4', 0.55, 40), line('b1c3', 0.50, 0)]
    assert.equal(nodes, 24_000)
    if (move) {
      assert.equal(move, 'c2c4')
      return [line('c2c4', 0.34, -110)]
    }
    return [line('b1c3', 0.55, 40), line('b1d2', 0.51, 10)]
  })
  assert.deepEqual(result.pawns, { weightedPoints: 0, weight: 0, opportunities: 0, games: 0 })
  assert.equal(result.positional.opportunities, 1)
  assert.equal(result.positional.weightedPoints / result.positional.weight, 20)
})

test('a shallow, missing or mismatched played line contributes no grade or opportunity', async () => {
  const fen = position('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6')
  for (const fallback of [[], [{ ...line('a2a3', 0.21, -140), depth: 4 }], [line('a2a4', 0.21, -140)]]) {
    const result = await analyzeEngineSkills([game(fen, 'a3')], async (_, { move }) =>
      move ? fallback : [line('c2c4', 0.55, 40), line('b1c3', 0.50, 0)])
    assert.deepEqual(result.pawns, { weightedPoints: 0, weight: 0, opportunities: 0, games: 0 })
  }
})

test('an immediate mate can also count toward endgame technique', async () => {
  const fen = '7k/8/5KQ1/8/8/8/8/8 w - - 0 12'
  const pgn = `[SetUp "1"]\n[FEN "${fen}"]\n\n12. Qg7#`
  const positions = []
  analyzeGames([{ color: 'w', pgn }], undefined, game => positions.push(game))
  const engine = await analyzeEngineSkills(positions, async () => [
    line('g6g7', 1, 1000), line('g6g3', 0.9, 211),
  ])

  const { bands, score, ...performance } = engine.tactics
  assert.equal(bands.easy.points, 100)
  assert.ok(score < 100)
  assert.deepEqual(performance, {
    weightedPoints: 100, weight: 1, opportunities: 1, games: 1, multiMove: 0, motifs: { mateInOne: 1 },
  })
  assert.deepEqual(engine.endgames, { weightedPoints: 100, weight: 1, opportunities: 1, games: 1 })
  assert.equal(engine.attack.opportunities, 0)
  assert.equal(engine.calculation.opportunities, 0)
})
