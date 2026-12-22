import { analyzeEngineSkills, summarizeEngine } from './engineSkills.js'
import { analyzePlaystyle, summarizePlaystyle } from './playstyle.js'
import { observedSkill, SKILL_AXES } from './skills.js'

function emptyPhases() {
  return { opening: {}, middlegame: {}, endgame: {} }
}

function addPhase(phases, phase, skill, points, opportunities = 1) {
  const counts = phases[phase][skill] ??= { opportunities: 0, points: 0 }
  counts.points += points
  counts.opportunities += opportunities
}

function summarizePhases(records) {
  const totals = emptyPhases()
  for (const { phases } of records) {
    for (const [phase, skills] of Object.entries(phases)) {
      for (const [skill, { points, opportunities }] of Object.entries(skills)) {
        addPhase(totals, phase, skill, points, opportunities)
      }
    }
  }
  return totals
}

// Keep the worker's raw moves, FENs and clocks out of the history contract.
export function prepareEvidence(games) {
  const records = games.map(({ metadata, color }) => ({ ...metadata, color, phases: emptyPhases() }))
  const style = analyzePlaystyle(games, (counts, index) => { records[index].style = counts })

  async function run(evaluate, onProgress) {
    let calls = 0
    const positions = new Set()
    function search(fen, options) {
      calls++
      positions.add(fen)
      return evaluate(fen, options)
    }
    const skills = await analyzeEngineSkills(games, search, onProgress,
      ({ game, phase, skill, points }) => addPhase(records[game].phases, phase, skill, points),
      (sample, index) => {
        Object.assign(records[index], sample, { evaluations: calls, positions: positions.size })
        calls = 0
        positions.clear()
      })
    return { ...skills, phases: summarizePhases(records) }
  }
  return { records, style, run }
}

export function skillScores(result) {
  return Object.fromEntries(SKILL_AXES.map(axis => [axis.id, observedSkill(axis, result[axis.id]).score]))
}

// Reuse the live reducers, including caps and tactical fitting. No engine is needed.
export function restoreAnalysis({ games, skipped }) {
  return {
    status: 'complete', analyzed: games.length, skipped,
    style: summarizePlaystyle(games.map(game => game.style)),
    ...summarizeEngine(games),
    phases: summarizePhases(games),
  }
}
