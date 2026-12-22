import { SKILL_AXES } from './skills.js'
import { STYLE_AXES } from './styleAxes.js'

// Bump the version when the engine, grading rules or stored result shape changes.
const storageKey = 'knightly:analysis:v1'
export const lifetime = 60 * 60 * 1000
const maxEntries = 24

export function analysisKey({ platformId, username, mode, limit }) {
  return JSON.stringify([platformId, username.trim().toLowerCase(), mode, limit])
}

function validResult(data) {
  if (data?.status !== 'complete' || data.engineError || !Number.isInteger(data.analyzed) ||
      data.analyzed < 1 || !Number.isInteger(data.skipped)) return false
  const validScore = n => n === null || (Number.isFinite(n) && n >= 0 && n <= 100)
  return SKILL_AXES.every(({ id }) => {
    const skill = data[id]
    return Number.isInteger(skill?.opportunities) && Number.isInteger(skill.games) &&
      Number.isFinite(skill.weight) && Number.isFinite(skill.weightedPoints)
  }) && validScore(data.tactics.score) && Number.isInteger(data.tactics.multiMove) &&
    STYLE_AXES.every(({ id }) => validScore(data.style?.[id]?.value))
}

export function createAnalysisCache(storage = () => window.localStorage, now = Date.now) {
  let memory = []
  let memoryOnly = false

  function entries() {
    const time = now()
    if (!memoryOnly) {
      try {
        const stored = JSON.parse(storage().getItem(storageKey) ?? '[]')
        if (Array.isArray(stored)) memory = stored
      } catch {
        // Private browsing and malformed storage must not block live analysis.
      }
    }
    return memory.filter(entry => typeof entry?.key === 'string' &&
      Number.isFinite(entry.savedAt) && entry.savedAt <= time &&
      time - entry.savedAt < lifetime && validResult(entry.result))
  }

  function read(key) {
    return entries().find(entry => entry.key === key)
  }

  function save(key, result, savedAt = now()) {
    if (!validResult(result)) return
    const entry = { key, savedAt, result }
    memory = [entry, ...entries().filter(item => item.key !== key)].slice(0, maxEntries)
    if (!memoryOnly) {
      try {
        storage().setItem(storageKey, JSON.stringify(memory))
      } catch {
        // Preserve the newer in-memory entries when persistent writes are denied.
        memoryOnly = true
      }
    }
    return entry
  }

  return { read, save }
}
