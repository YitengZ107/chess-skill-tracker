import test from 'node:test'
import assert from 'node:assert/strict'
import { createProfile, validateHandle, filterGames, SAMPLE_GAMES, PUZZLE_PIECES, movePuzzleKnight, MODES, PERIODS } from '../src/data.js'

test('sample summaries remain internally consistent across controls', () => {
  for (const mode of MODES) for (const period of PERIODS) {
    const profile = createProfile('QuietKnight', mode, period)
    assert.equal(profile.wins + profile.draws + profile.losses, period)
    assert.equal(profile.winRate, Math.round(profile.wins / period * 100))
    assert.equal(profile.trend.at(-1), profile.rating)
    for (const tactic of profile.tactics) {
      assert.equal(tactic.found + tactic.missed, tactic.opportunities)
      assert.equal(tactic.score, Math.round(tactic.found / tactic.opportunities * 100))
      assert.ok(tactic.score >= 0 && tactic.score <= 100)
    }
  }
})

test('profiles are repeatable and handles are normalized for sample identity', () => {
  assert.deepEqual(createProfile('QuietKnight'), createProfile('QuietKnight'))
  assert.equal(createProfile(' sakurachess ').rating, createProfile('SakuraChess').rating)
  assert.notEqual(createProfile('QuietKnight').rating, createProfile('EndgameAtlas').rating)
})

test('invalid inputs never generate misleading sample summaries', () => {
  for (const handle of ['', 'ab', '<script>', 'two words', 'x'.repeat(26)]) {
    assert.ok(validateHandle(handle))
    assert.throws(() => createProfile(handle))
  }
  assert.throws(() => createProfile('SakuraChess', 'Unknown'))
  assert.throws(() => createProfile('SakuraChess', 'Rapid', 999))
})

test('game result filters partition the sample match history', () => {
  const results = ['Win', 'Draw', 'Loss'].flatMap(filterGames)
  assert.equal(results.length, SAMPLE_GAMES.length)
  assert.equal(new Set(results.map(game => game.id)).size, SAMPLE_GAMES.length)
  for (const result of ['Win', 'Draw', 'Loss']) assert.ok(filterGames(result).every(game => game.result === result))
})

test('tactic completion preserves the original position and moves exactly one knight', () => {
  const original = { ...PUZZLE_PIECES }
  assert.equal(movePuzzleKnight(PUZZLE_PIECES, 'c5'), null)
  const solved = movePuzzleKnight(PUZZLE_PIECES, 'd6')
  assert.equal(solved.d6, 'N')
  assert.equal(solved.e4, undefined)
  assert.equal(Object.keys(solved).length, Object.keys(original).length)
  assert.deepEqual(PUZZLE_PIECES, original)
  assert.equal(movePuzzleKnight(solved, 'd6'), null)
})
