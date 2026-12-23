import { Worker } from 'node:worker_threads'
import { createInterface } from 'node:readline'
import { fetchRecentGames } from '../src/playerApi.js'
import { analyzeGames } from '../src/gameAnalysis.js'
import { prepareEvidence, skillScores } from '../src/analysisEvidence.js'
import { analysisVersion } from '../src/analysisHistory.js'
import { createStockfish } from '../src/stockfish.js'

const input = createInterface({ input: process.stdin })
const lines = input[Symbol.asyncIterator]()
// If the Celery process disappears, do not keep searching.
process.stdin.on('end', () => process.exit(1))
const send = event => process.stdout.write(JSON.stringify(event) + '\n')

async function checkpoint(event) {
  send(event)
  if ((await lines.next()).value !== 'continue') throw new Error('Stopped')
}

class ImportFailure extends Error {
  constructor(message, transient = false, cooldown = 0) {
    super(message)
    this.transient = transient
    this.cooldown = cooldown
  }
}

// Only playerApi constructs URLs, using validated handles and fixed provider
// hosts. Keep the worker's retry policy separate from browser archive retries.
async function download(url, accept = 'application/json') {
  try {
    const response = await fetch(url, {
      redirect: 'error', signal: AbortSignal.timeout(45_000),
      headers: { Accept: accept, 'User-Agent': 'ChessTracker/0.2' },
    })
    if (!response.ok) {
      const status = response.status
      const header = response.headers.get('Retry-After') ?? ''
      const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1000)
      const cooldown = Math.max(status === 429 ? 60 : 0, Number.isFinite(seconds) ? seconds : 0)
      const transient = status === 429 || status === 408 || status >= 500
      throw new ImportFailure(transient ? 'Game provider temporarily unavailable.'
        : 'Game history is unavailable for this player.', transient, Math.min(cooldown, 86400))
    }
    const chunks = []
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > 64 * 1024 * 1024) throw new ImportFailure('Game archive exceeds the server limit.')
      chunks.push(chunk)
    }
    return new Response(Buffer.concat(chunks))
  } catch (error) {
    if (error instanceof ImportFailure) throw error
    throw new ImportFailure('Could not reach the game provider.', true)
  }
}

async function analyze(profile) {
  const inputs = await fetchRecentGames(profile, download)
  await checkpoint({ type: 'imported' })
  if (!inputs.length) return send({ type: 'empty' })
  const games = []
  const { skipped } = analyzeGames(inputs, undefined, game => games.push(game))
  if (!games.length || games.some(game => !game.metadata?.sourceId)) {
    throw new ImportFailure('The provider returned unreadable games or missing game IDs.')
  }
  const progress = evaluated => checkpoint({ type: 'progress', evaluated, total: games.length, skipped })
  await progress(0)
  const thread = new Worker(new URL('./stockfish-thread.cjs', import.meta.url), {
    resourceLimits: { maxOldGenerationSizeMb: 128 },
  })
  const adapter = { postMessage: line => thread.postMessage(line), terminate: () => thread.terminate() }
  thread.on('message', data => adapter.onmessage?.({ data }))
  thread.on('error', () => adapter.onerror?.())
  thread.on('exit', () => adapter.onerror?.())
  try {
    const engine = await createStockfish(adapter)
    const evidence = prepareEvidence(games)
    const skills = await evidence.run(engine.evaluate, progress)
    send({ type: 'result', version: analysisVersion, skipped, games: evidence.records, scores: skillScores(skills) })
  } finally {
    await thread.terminate()
  }
}

try {
  const profile = JSON.parse((await lines.next()).value)
  await analyze(profile)
} catch (error) {
  if (error instanceof ImportFailure) {
    send({ type: 'error', message: error.message, transient: error.transient, cooldown: error.cooldown })
  } else {
    send({ type: 'error', message: 'The analysis engine could not finish.', transient: false, cooldown: 0 })
  }
} finally {
  input.close()
  process.stdin.unref?.()
}
