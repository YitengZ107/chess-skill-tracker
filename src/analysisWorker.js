import { analyzeGames, createOpeningBook } from './gameAnalysis.js'
import { analyzeEngineSkills } from './engineSkills.js'
import { analyzeOpeningTheory } from './openingTheory.js'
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
    const { default: catalogue } = await import('./opening-lines.json')
    const openingBook = createOpeningBook(catalogue.lines)
    const analyzedGames = []
    const totals = analyzeGames(games, undefined, game => analyzedGames.push(game))
    if (!analyzedGames.length) {
      self.postMessage({ status: 'complete', ...totals })
      return
    }

    function reportProgress(evaluated) {
      self.postMessage({ status: 'analyzing', evaluated, ...totals })
    }
    let engine
    try {
      self.postMessage({ status: 'grading-opening' })
      engine = await createStockfish()
      totals.opening = await analyzeOpeningTheory(analyzedGames, openingBook, engine.evaluate)
      reportProgress(0)
      const engineSkills = await analyzeEngineSkills(analyzedGames, engine.evaluate, reportProgress)
      self.postMessage({ status: 'complete', ...totals, ...engineSkills })
    } catch (error) {
      self.postMessage({ status: 'complete', ...totals, engineError: error.message })
    } finally {
      engine?.terminate()
    }
  } catch (error) {
    self.postMessage({ status: 'error', message: error.message })
  }
}
