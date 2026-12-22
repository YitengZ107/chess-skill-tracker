import { analyzeGames } from './gameAnalysis.js'
import { prepareEvidence, skillScores } from './analysisEvidence.js'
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

    const evidence = prepareEvidence(analyzedGames)
    totals.style = evidence.style
    function reportProgress(evaluated) {
      self.postMessage({ status: 'analyzing', evaluated, ...totals })
    }
    let engine
    try {
      reportProgress(0)
      engine = await createStockfish()
      const engineSkills = await evidence.run(engine.evaluate, reportProgress)
      const history = data.history ? { games: evidence.records, scores: skillScores(engineSkills) } : undefined
      self.postMessage({ status: 'complete', ...totals, ...engineSkills, history })
    } catch (error) {
      self.postMessage({ status: 'complete', ...totals, engineError: error.message })
    } finally {
      engine?.terminate()
    }
  } catch (error) {
    self.postMessage({ status: 'error', message: error.message })
  }
}
