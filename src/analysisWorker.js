import { analyzeGames, createOpeningBook } from './gameAnalysis.js'
import { fetchRecentGames } from './playerApi.js'

self.onmessage = async ({ data }) => {
  try {
    const games = await fetchRecentGames(data)
    if (!games.length) {
      self.postMessage({ status: 'empty' })
      return
    }

    function reportProgress(analyzed, skipped) {
      self.postMessage({ status: 'analyzing', analyzed, skipped, imported: games.length })
    }
    reportProgress(0, 0)
    const { default: catalogue } = await import('./opening-lines.json')
    const openingBook = createOpeningBook(catalogue.lines)
    const result = analyzeGames(games, openingBook, reportProgress)
    self.postMessage({ status: 'complete', ...result })
  } catch (error) {
    self.postMessage({ status: 'error', message: error.message })
  }
}
