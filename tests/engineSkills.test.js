import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { analyzeEngineSkills, isPawnBreak } from '../src/engineSkills.js'
import { analyzeGames, createOpeningBook } from '../src/gameAnalysis.js'
import { analyzeOpeningTheory } from '../src/openingTheory.js'

const line = (move, expectation, reply) => ({
  moves: reply ? [move, reply] : [move],
  depth: 10,
  expectation,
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

test('scores relevant decisions across all five Stockfish skills', async () => {
  const fixtures = [
    {
      fen: position('1. e4 e5 2. Nc3 Bb4 3. Nd5 Bxd2+'),
      played: 'Qxd2',
      candidates: [line('d1d2', 0.51), line('c1d2', 0.43)],
    },
    {
      fen: position(''),
      played: 'Nc3',
      candidates: [line('g1f3', 0.52), line('b1c3', 0.49), line('e2e4', 0.46)],
    },
    {
      fen: position('1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6'),
      played: 'Nc3',
      candidates: [line('c2c4', 0.52), line('b1c3', 0.49)],
    },
    {
      fen: 'r2q2kr/ppp2ppp/n4n2/8/3Q4/2N2N2/PPP2PPP/R5KR w - - 0 12',
      played: 'Nd5',
      candidates: [line('d4d8', 0.61, 'a8d8'), line('d4e3', 0.57)],
      constrained: line('c3d5', 0.31),
    },
    {
      fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 12',
      played: 'Kd3',
      candidates: [line('e3f3', 0.89), line('e3d3', 0.50)],
    },
  ]
  const games = fixtures.map(({ fen, played }) => game(fen, played))
  const evaluated = []
  const restrictedMoves = []
  const result = await analyzeEngineSkills(games, async (fen, { move }) => {
    const fixture = fixtures.find(entry => entry.fen === fen)
    if (!move) return fixture.candidates
    restrictedMoves.push(move)
    return [fixture.constrained]
  }, count => evaluated.push(count))

  assert.deepEqual(result, {
    defense: { successful: 1, opportunities: 1 },
    maneuvering: { successful: 1, opportunities: 2 },
    pawnBreaks: { successful: 1, opportunities: 1 },
    simplification: { successful: 0, opportunities: 1 },
    endgames: { successful: 0, opportunities: 1 },
  })
  assert.deepEqual(restrictedMoves, ['c3d5'])
  assert.deepEqual(evaluated, [1, 2, 3, 4, 5])
})

test('one rook-trade decision can inform defense, simplification, and endgame technique', async () => {
  const fen = '3rk3/6pp/8/3R4/8/8/PPP5/6K1 w - - 0 12'
  const trade = game(fen, 'Rxd8+')
  const keepPieces = game(fen, 'Rc5')
  let evaluations = 0
  const result = await analyzeEngineSkills([trade, keepPieces], async () => {
    evaluations += 1
    return [line('d5d8', 0.86, 'e8d8'), line('d5c5', 0.72)]
  })

  assert.equal(evaluations, 2)
  assert.deepEqual(result, {
    defense: { successful: 1, opportunities: 2 },
    maneuvering: { successful: 0, opportunities: 0 },
    pawnBreaks: { successful: 0, opportunities: 0 },
    simplification: { successful: 1, opportunities: 2 },
    endgames: { successful: 2, opportunities: 2 },
  })
})

test('a book continuation can also count toward pawn break timing', async () => {
  const prefix = '1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 Bd6'
  const pgn = `${prefix} 5. c4`
  const book = createOpeningBook([pgn, `${prefix} 5. Nc3`])
  const replayed = []
  const positions = []
  analyzeGames([{ color: 'w', pgn }], undefined, game => {
    replayed.push(game)
    positions.push({ color: game.color, moves: [game.moves.at(-1)] })
  })
  const opening = await analyzeOpeningTheory(replayed, book, async () => [
    line('c2c4', 0.52), line('b1c3', 0.46),
  ])
  const engine = await analyzeEngineSkills(positions, async () => [
    line('c2c4', 0.52), line('b1c3', 0.46),
  ])

  assert.deepEqual(opening, { points: 100, opportunities: 1 })
  assert.deepEqual(engine.pawnBreaks, { successful: 1, opportunities: 1 })
  assert.deepEqual(engine.maneuvering, { successful: 0, opportunities: 0 })
})

test('an immediate mate can also count toward endgame technique', async () => {
  const fen = '7k/8/5KQ1/8/8/8/8/8 w - - 0 12'
  const pgn = `[SetUp "1"]\n[FEN "${fen}"]\n\n12. Qg7#`
  const positions = []
  const base = analyzeGames([{ color: 'w', pgn }], undefined, game => positions.push(game))
  const engine = await analyzeEngineSkills(positions, async () => [
    line('g6g7', 1), line('g6g3', 0.9),
  ])

  assert.deepEqual(base.tactics, { successful: 1, opportunities: 1 })
  assert.deepEqual(engine.endgames, { successful: 1, opportunities: 1 })
})
