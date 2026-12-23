import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { analyzeGames } from '../src/gameAnalysis.js'
import { prepareEvidence, restoreAnalysis, skillScores } from '../src/analysisEvidence.js'
import { analysisVersion } from '../src/analysisHistory.js'
import { createStockfish } from '../src/stockfish.js'
import { examples } from '../tests/fixtures/games.js'

async function measure(worker) {
  const engine = await createStockfish(worker)
  try {
    const inputs = examples.map(([color, pgn], index) => ({
      color, pgn, metadata: { sourceId: 'fixture' + index, outcome: null,
        rating: 1500 - index, playedAt: 1700000000000 - index * 1000 },
    }))
    const games = []
    const start = performance.now()
    const totals = analyzeGames(inputs, undefined, game => games.push(game))
    const { style, run, records } = prepareEvidence(games)
    const result = { status: 'complete', ...totals, style, ...await run(engine.evaluate) }
    const elapsed = performance.now() - start
    const snapshot = {
      platformId: 'lichess', username: 'fixture', mode: 'Rapid', limit: 30,
      version: analysisVersion, skipped: totals.skipped, scores: skillScores(result), games: records,
    }
    const restored = restoreAnalysis(JSON.parse(JSON.stringify(snapshot)))
    assert.deepEqual(restored, result)
    // For storage load tests only. Repeat evidence with distinct IDs, never count
    // these copies as games processed by the engine.
    if (process.argv.includes('--storage-fixture')) {
      snapshot.limit = 300
      snapshot.games = Array.from({ length: 300 }, (_, i) =>
        ({ ...records[i % records.length], sourceId: 'load' + i }))
      snapshot.scores = skillScores(restoreAnalysis(snapshot))
      return console.log(JSON.stringify(snapshot))
    }
    if (process.argv.includes('--snapshot')) return console.log(JSON.stringify(snapshot))
    console.log(JSON.stringify({
      node: process.version, cpu: cpus()[0].model, version: snapshot.version,
      games: records.length, positions: records.reduce((n, g) => n + g.positions, 0),
      evaluations: records.reduce((n, g) => n + g.evaluations, 0),
      elapsedMs: Math.round(elapsed), meanMsPerGame: Math.round(elapsed / records.length),
    }))
  } finally {
    engine.terminate()
  }
}

// Keep a separate UCI process as a reference for the server's thread adapter.
const script = fileURLToPath(new URL('../public/stockfish/stockfish-19-lite-single.js', import.meta.url))
const child = spawn(process.execPath, [script], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })
const closed = once(child, 'close')
const worker = { postMessage: line => child.stdin.write(line + '\n'), terminate: () => child.kill() }
createInterface({ input: child.stdout }).on('line', data => worker.onmessage?.({ data }))
child.on('exit', () => worker.onerror?.())
try {
  await measure(worker)
} finally {
  worker.terminate()
  await closed
}
