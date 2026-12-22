import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { observedSkill, SKILL_AXES } from '../src/data.js'
import { analyzeEngineSkills } from '../src/engineSkills.js'
import { summarizeTactics } from '../src/tacticalDifficulty.js'
import {
  gradeFollowThrough,
  inspectMaterialLine,
} from '../src/tacticalSkills.js'

const forkFen = '4k1r1/8/8/3N4/8/8/8/K7 w - - 0 12'
const fork = ['d5f6', 'e8f8', 'f6g8', 'f8g8']

function line(moves, expectation, { mate = null, centipawns = null } = {}) {
  return { moves, expectation, depth: 12, mate, centipawns }
}

async function analyzeTactic(played, evaluate, expectedLevel) {
  const game = { color: played.color, moves: [played] }
  const result = await analyzeEngineSkills([game], evaluate)
  const { bands, score, ...performance } = result.tactics
  assert.equal(bands[expectedLevel].opportunities, 1)
  assert.ok(Number.isFinite(score))
  return performance
}

test('identifies a material-winning fork and a skewer after the reply', () => {
  const skewerFen = '4k1r1/8/8/8/8/8/K7/1R6 w - - 0 12'
  assert.deepEqual(inspectMaterialLine(forkFen, fork), {
    gain: 2, motifs: ['fork'], conversionPlies: 4,
  })
  assert.deepEqual(
    inspectMaterialLine(skewerFen, ['b1b8', 'e8e7', 'b8g8', 'e7e6']),
    { gain: 5, motifs: ['skewer'], conversionPlies: 4 },
  )
})

test('a winning fallback gets partial credit when a stronger mate is available', async () => {
  const board = new Chess('7k/8/5KQ1/8/8/8/8/8 w - - 0 12')
  const played = board.move('Qg3')
  const result = await analyzeTactic(played, async () => [
    line(['g6g3'], 0.95, { mate: 3 }),
  ], 'easy')
  assert.deepEqual(result, { weightedPoints: 60, weight: 1, opportunities: 1, games: 1, multiMove: 0, motifs: { mateInOne: 1 } })
})

test('a verified material tactic is graded from the position before the player moves', async () => {
  const board = new Chess(forkFen)
  const played = board.move('Ka2')
  const candidates = [
    line(fork, 0.78, { centipawns: 185 }),
    line(['a1a2'], 0.32, { centipawns: -105 }),
  ]
  const result = await analyzeTactic(played, async () => candidates, 'intermediate')
  assert.deepEqual(result, { weightedPoints: 0, weight: 3, opportunities: 1, games: 1, multiMove: 1, motifs: { fork: 1 } })
})

test('a longer mate is confirmed with a deeper search and gets full credit when played', async () => {
  const board = new Chess('7k/8/5K2/4Q3/8/8/8/8 w - - 0 12')
  const played = board.move('Kf7+')
  const mateInTwo = ['f6f7', 'h8h7', 'e5g7']
  const budgets = []
  const candidates = [
    line(mateInTwo, 1, { mate: 2 }),
    line(['e5e4'], 0.92, { centipawns: 260 }),
  ]
  const result = await analyzeTactic(played, async (_, { nodes }) => {
    budgets.push(nodes)
    return candidates
  }, 'easy')
  assert.deepEqual(budgets, [6000, 24_000])
  assert.deepEqual(result, { weightedPoints: 400, weight: 4, opportunities: 1, games: 1, multiMove: 0, motifs: { forcedMate: 1 } })
})

test('missing the follow-through reduces the grade for the same combination', async () => {
  const board = new Chess(forkFen)
  const moves = ['Nf6+', 'Kf8', 'Nh7+'].map(san => board.move(san))
  const grade = await gradeFollowThrough({ color: 'w', moves }, 0, {
    points: 100, continuation: fork,
  }, async fen => {
    assert.equal(fen, moves[2].before)
    return [
      line(['f6g8'], 0.79, { centipawns: 195 }),
      line(['f6h7'], 0.48, { centipawns: -15 }),
    ]
  })
  assert.deepEqual(grade, { points: 20, lastPly: 2 })
})

test('perfect results on mate in one alone cannot max out the live tactical score', () => {
  const axis = SKILL_AXES.find(skill => skill.id === 'tactics')
  const smallSample = observedSkill(axis, { weightedPoints: 300, weight: 3, opportunities: 3, games: 3, multiMove: 0 })
  const repeatedBasics = observedSkill(axis, { weightedPoints: 800, weight: 8, opportunities: 8, games: 5, multiMove: 0 })
  assert.equal(smallSample.score, null)
  assert.equal(repeatedBasics.score, null)
  assert.equal(smallSample.status, 'Limited evidence')
  assert.equal(repeatedBasics.status, 'Limited evidence')
})

test('only demonstrated expert play with full credit reaches the tactical outer ring', () => {
  const axis = SKILL_AXES.find(skill => skill.id === 'tactics')
  const expert = { level: 'expert', followed: true, points: 100 }
  const sample = { weight: 5, opportunities: 5, games: 3, multiMove: 5 }
  const score = last => observedSkill(axis, {
    ...sample,
    ...summarizeTactics([[expert, expert], [expert, expert], [last]]),
  }).score
  assert.equal(score(expert), 100)
  assert.ok(score({ ...expert, followed: false }) < 100)
  assert.ok(score({ ...expert, points: 60 }) < 100)
  assert.ok(score({ ...expert, level: 'intermediate' }) < 100)
})
