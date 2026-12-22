import test from 'node:test'
import assert from 'node:assert/strict'
import { gradeDecision } from '../src/decisionGrade.js'
import { observedSkill, SKILL_AXES } from '../src/data.js'

const line = (centipawns, expectation) => ({ centipawns, expectation, mate: null })
const mate = distance => ({ centipawns: null, expectation: distance > 0 ? 1 : 0, mate: distance })

test('full credit needs both a close evaluation and a close expected score', () => {
  const best = line(35, 0.54)
  assert.equal(gradeDecision(best, best), 100)
  assert.equal(gradeDecision(best, line(10, 0.505)), 100)
  assert.equal(gradeDecision(best, line(9, 0.505)), 60)
  assert.equal(gradeDecision(best, line(10, 0.5045)), 60)
  assert.equal(gradeDecision(line(550, 1), line(260, 1)), 60)
})

test('weaker wins, conceded draws, and losses earn different grades', () => {
  const best = line(300, 0.97)
  assert.equal(gradeDecision(best, line(125, 0.75)), 60)
  assert.equal(gradeDecision(best, line(0, 0.5)), 20)
  assert.equal(gradeDecision(best, line(-220, 0.05)), 0)
  assert.equal(gradeDecision(best, mate(-3)), 0)
})

test('defensive alternatives earn partial credit relative to what was possible', () => {
  const best = line(-50, 0.40)
  assert.equal(gradeDecision(best, line(-90, 0.35)), 60)
  assert.equal(gradeDecision(best, line(-155, 0.19)), 20)
  assert.equal(gradeDecision(best, line(-250, 0.02)), 0)
})

test('forced mates use distance before outcome, even when WDL is identical', () => {
  assert.equal(gradeDecision(mate(2), mate(2)), 100)
  assert.equal(gradeDecision(mate(2), mate(3)), 60)
  assert.equal(gradeDecision(mate(2), line(500, 1)), 60)
  assert.equal(gradeDecision(mate(2), line(0, 0.5)), 20)
  assert.equal(gradeDecision(mate(2), mate(-1)), 0)
  assert.equal(gradeDecision(line(500, 1), mate(3)), 100)
})

test('every live axis requires evidence, and only tactics uses the difficulty estimate', () => {
  for (const axis of SKILL_AXES) {
    const short = observedSkill(axis, { weightedPoints: 800, weight: 8, opportunities: 4, games: 4, multiMove: 2 })
    assert.equal(short.score, null)
    assert.equal(short.status, 'Limited evidence')
    assert.equal(observedSkill(axis, undefined).score, null)
    const sample = { opportunities: 100, weight: 100, games: 12, multiMove: 2 }
    if (axis.id === 'tactics') {
      assert.equal(observedSkill(axis, { ...sample, weightedPoints: 10_000 }).score, null)
      assert.equal(observedSkill(axis, { ...sample, weightedPoints: 10_000, score: 73 }).score, 73)
      continue
    }
    assert.equal(observedSkill(axis, { ...sample, weightedPoints: 10_000 }).score, 100)
    assert.equal(observedSkill(axis, { ...sample, weightedPoints: 9960 }).score, 99)
    assert.equal(observedSkill(axis, { ...sample, weightedPoints: 0 }).score, 0)
  }
})
