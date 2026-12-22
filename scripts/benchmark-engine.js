import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFile, mkdtemp, rmdir, unlink } from 'node:fs/promises'
import { tmpdir, cpus } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { analyzeGames } from '../src/gameAnalysis.js'
import { prepareEvidence, restoreAnalysis, skillScores } from '../src/analysisEvidence.js'
import { analysisVersion } from '../src/analysisHistory.js'
import { createStockfish } from '../src/stockfish.js'

// Fixed short inputs exercise the real browser engine without hitting either provider.
const examples = [
  ['b', '1. f3 e5 2. g4 Qh4#'],
  ['w', '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#'],
  ['w', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5'],
  ['w', '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#'],
  ['b', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5'],
  ['w', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#'],
]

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

// The distributed UCI script uses CommonJS. Run a temporary copy outside the ESM package.
const dir = await mkdtemp(join(tmpdir(), 'tracker-engine-'))
const script = join(dir, 'engine.cjs')
const wasm = join(dir, 'engine.wasm')
const asset = extension => new URL('../public/stockfish/stockfish-19-lite-single.' + extension, import.meta.url)
try {
  await copyFile(asset('js'), script)
  await copyFile(asset('wasm'), wasm)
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
} finally {
  for (const file of [script, wasm]) await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error })
  await rmdir(dir)
}
