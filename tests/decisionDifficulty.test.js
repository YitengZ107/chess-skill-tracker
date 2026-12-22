import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { combineGames, decisionDifficulty, recordDecision } from '../src/decisionDifficulty.js'
import { analyzeEngineSkills } from '../src/engineSkills.js'
import { observedSkill } from '../src/skills.js'

function line(moves, centipawns, expectation) {
  return { moves, centipawns, expectation, depth: 12 }
}

test('one immediate capture has less influence than a combination, independent of the result', () => {
  const fen = '4k1r1/8/8/3N4/8/8/8/K7 w - - 0 12'
  const fork = line(['d5f6', 'e8f8', 'f6g8', 'f8g8'], 190, 0.81)
  const alternative = line(['a1a2'], -115, 0.25)
  const complex = decisionDifficulty(fen, [{ ...fork, move: {} }, alternative], { multiMove: true })
  const simple = decisionDifficulty(fen, [{ ...fork, move: { captured: 'r' } }, alternative], { multiMove: false })
  assert.equal(simple.weight, 1)
  assert.equal(simple.calculationPlies, 0)
  assert.ok(complex.weight > simple.weight)
  assert.ok(complex.calculationPlies >= 3)
  const total = { weightedPoints: 0, weight: 0, opportunities: 0, games: 5 }
  for (let i = 0; i < 4; i++) recordDecision(total, 100, simple.weight)
  recordDecision(total, 0, complex.weight)
  const { score } = observedSkill({ id: 'defense' }, total)
  assert.equal(score, Math.floor(400 / (4 + complex.weight)))
  assert.ok(score < 80)
})

test('a long game can supply at most half a spoke, and two games are insufficient', () => {
  const long = { weightedPoints: 4000, weight: 40, opportunities: 30 }
  const miss = { weightedPoints: 0, weight: 2, opportunities: 1 }
  const empty = { weightedPoints: 0, weight: 0, opportunities: 0 }
  const axis = { id: 'endgames' }
  const sparse = combineGames([long, miss, empty])
  assert.equal(observedSkill(axis, sparse).status, 'Limited evidence')
  const combined = combineGames([long, miss, miss, empty])
  assert.equal(combined.opportunities, 32)
  assert.equal(combined.games, 3)
  assert.equal(observedSkill(axis, combined).score, 50)
  const perfect = { weightedPoints: 200, weight: 2, opportunities: 1 }
  assert.equal(observedSkill(axis, combineGames([long, perfect, perfect])).score, 100)
})

test('calculation can assess a precise exchange sequence without a winning tactic', async () => {
  const board = new Chess()
  board.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6')
  const moves = ['Bxc6', 'dxc6', 'Nxe5'].map(move => board.move(move))
  const lines = [
    line(['b5c6', 'd7c6', 'f3e5', 'd8d4'], 22, 0.51),
    line(['b5e2'], -104, 0.29),
  ]
  const result = await analyzeEngineSkills([{ color: 'w', moves }], async fen =>
    fen === moves[0].before ? lines : [])
  assert.equal(result.calculation.opportunities, 1)
  assert.equal(result.calculation.weightedPoints / result.calculation.weight, 100)
  assert.equal(result.tactics.opportunities, 0)
})

test('length alone cannot trigger calculation or double count a quiet line', () => {
  const board = new Chess()
  const quiet = line(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'], 80, 0.64)
  const second = line(['d2d4'], -30, 0.45)
  assert.equal(decisionDifficulty(board.fen(), [quiet, second]).calculationPlies, 0)
  assert.equal(decisionDifficulty(board.fen(), [quiet, { ...quiet }]).weight, 1)
})

test('a missed continuation lowers both the tactical combination and its calculation grade once', async () => {
  const board = new Chess('4k1r1/8/8/3N4/8/8/8/K7 w - - 0 12')
  const moves = ['Nf6+', 'Kf8', 'Nh7+'].map(san => board.move(san))
  const result = await analyzeEngineSkills([{ color: 'w', moves }], async fen =>
    fen === moves[0].before
      ? [line(['d5f6', 'e8f8', 'f6g8', 'f8g8'], 190, 0.81), line(['a1a2'], -115, 0.25)]
      : [line(['f6g8', 'f8g8'], 195, 0.79), line(['f6h7'], -15, 0.48)])
  for (const id of ['tactics', 'calculation']) {
    assert.equal(result[id].opportunities, 1)
    assert.equal(result[id].weightedPoints / result[id].weight, 20)
  }
})
