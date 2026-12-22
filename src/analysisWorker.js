import { analyzeGames } from './gameAnalysis.js'
import { analyzeEngineSkills } from './engineSkills.js'
import { analyzePlaystyle } from './playstyle.js'
import { fetchRecentGames } from './playerApi.js'
import { createStockfish } from './stockfish.js'

self.onmessage = async ({ data }) => {
  try {
    const games = await fetchRecentGames(data)
    if (!games.length) {
      self.postMessage({ status: 'empty' })
      return
    }

    self.postMessage({ status: 'preparing' })
    const analyzedGames = []
    const totals = analyzeGames(games, undefined, game => analyzedGames.push(game))
    if (!analyzedGames.length) {
      self.postMessage({ status: 'complete', ...totals })
      return
    }

    totals.style = analyzePlaystyle(analyzedGames)
    function reportProgress(evaluated) {
      self.postMessage({ status: 'analyzing', evaluated, ...totals })
    }
    let engine
    try {
      reportProgress(0)
      engine = await createStockfish()
      // Retain phase context for analysis without storing any raw positions or
      // dividing a small game window into three independent player scores.
      const phases = { opening: {}, middlegame: {}, endgame: {} }
      const engineSkills = await analyzeEngineSkills(analyzedGames, engine.evaluate, reportProgress,
        ({ phase, skill, points }) => {
          const aggregate = phases[phase][skill] ??= { opportunities: 0, points: 0 }
          aggregate.opportunities++
          aggregate.points += points
        })
      self.postMessage({ status: 'complete', ...totals, ...engineSkills, phases })
    } catch (error) {
      self.postMessage({ status: 'complete', ...totals, engineError: error.message })
    } finally {
      engine?.terminate()
    }
  } catch (error) {
    self.postMessage({ status: 'error', message: error.message })
  }
}
