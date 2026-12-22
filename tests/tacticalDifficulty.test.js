import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { analyzeEngineSkills } from '../src/engineSkills.js'
import { summarizeTactics, tacticalLevel } from '../src/tacticalDifficulty.js'

const tactic = (level, points = 100) => ({ level, points, followed: true })
const singletons = (level, points, count) => Array.from({ length: count }, () => [tactic(level, points)])

test('the same grades on tougher challenges demonstrate more ability', () => {
  const scores = ['easy', 'intermediate', 'hard', 'expert'].map(level =>
    summarizeTactics(singletons(level, 60, 20)).score)
  assert.ok(scores.every((score, i) => i === 0 || score > scores[i - 1]))
  assert.ok(summarizeTactics(singletons('easy', 100, 300)).score < 100)
  assert.equal(summarizeTactics([]).score, null)
  assert.equal(summarizeTactics(singletons('hard', 0, 10)).score, 0)
})

test('missing levels contribute no losses and a single long game cannot dominate', () => {
  const perfect = singletons('intermediate', 100, 10)
  const sparse = summarizeTactics(perfect)
  assert.equal(sparse.bands.expert.weight, 0)
  assert.ok(sparse.score > summarizeTactics([...perfect, [tactic('expert', 0)]]).score)
  const long = Array.from({ length: 40 }, () => tactic('easy'))
  const games = [long, [tactic('hard', 20)], [tactic('expert', 60)]]
  const result = summarizeTactics(games)
  assert.ok(Math.abs(result.bands.easy.weight - 2) < 1e-9)
  assert.equal(result.score, summarizeTactics(games.toReversed()).score)
  assert.equal(result.score, summarizeTactics([long.slice(0, 2), ...games.slice(1)]).score)
})

test('different mixes of challenges give similar estimates at matched performance by level', () => {
  // The same player earns about 90%, 68%, 32%, 10% across the four levels.
  const mix = (easy, expert) => [
    ...singletons('easy', 100, 9 * easy), ...singletons('easy', 0, easy),
    ...singletons('intermediate', 100, 17), ...singletons('intermediate', 0, 8),
    ...singletons('hard', 100, 8), ...singletons('hard', 0, 17),
    ...singletons('expert', 100, expert), ...singletons('expert', 0, 9 * expert),
  ]
  const easyHeavy = summarizeTactics(mix(10, 1)).score
  const hardHeavy = summarizeTactics(mix(1, 10)).score
  assert.ok(Math.abs(easyHeavy - hardHeavy) <= 2)
})

test('a tempting move refuted on verification raises the difficulty of a precise line', () => {
  const win = { moves: ['g3h3', 'g4h2', 'f3f2', 'g5g1', 'f2c2'], mate: 3, expectation: 1, move: { san: 'Qh3+' } }
  const rival = { moves: ['f3f2'], centipawns: 0, expectation: 0.5 }
  const line = { conversionPlies: 5 }
  assert.equal(tacticalLevel(line, [win, rival], [win, rival]), 'hard')
  const decoy = { ...win, moves: rival.moves }
  assert.equal(tacticalLevel(line, [win, decoy], [win, rival]), 'expert')
  assert.equal(tacticalLevel(line, [rival, win], [win, rival]), 'expert')
  assert.equal(tacticalLevel(line, [decoy, win], [win, decoy]), 'intermediate')
  const truncated = { ...win, moves: win.moves.slice(0, 1) }
  assert.equal(tacticalLevel(line, [win, rival], [truncated, rival]), 'easy')
})

test('unrelated pawn pickups and quiet promotions are not expert tactics', () => {
  const lines = [
    ['8/8/p3k2p/1P2p1p1/1P3rP1/2K1R2P/P7/8 b - - 0 52',
      ['a6b5', 'a2a3', 'e6d5', 'e3d3', 'd5e4', 'a3a4', 'b5a4', 'b4b5']],
    ['r7/5k2/5p2/8/p7/2K5/6r1/8 b - - 1 48',
      ['a4a3', 'c3d4', 'a3a2', 'd4c5', 'a2a1q', 'c5c6']],
  ]
  for (const [before, moves] of lines) {
    const best = { moves, move: { before }, centipawns: 350, expectation: 1 }
    assert.equal(tacticalLevel({ conversionPlies: moves.length }, [best], [best]), null)
  }
})

test('a delayed two-rook finish counts once, in the phase where the first choice occurred', async () => {
  const board = new Chess('8/5k2/5p2/8/8/6r1/7r/K7 b - - 6 54')
  const moves = ['Rgg2', 'Kb1', 'Rg1#'].map(san => board.move(san))
  const events = []
  const result = await analyzeEngineSkills([{ color: 'b', moves }], async () => [
    { moves: ['g3g2'], depth: 10, mate: 2, expectation: 1 },
  ], undefined, decision => events.push(decision))
  assert.equal(result.tactics.opportunities, 1)
  assert.equal(result.tactics.bands.easy.points, 60)
  assert.deepEqual(events.filter(d => d.skill === 'tactics').map(d => [d.ply, d.phase]), [[0, 'endgame']])
})
