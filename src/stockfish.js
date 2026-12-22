const enginePath = 'stockfish/stockfish-19-lite-single.js'

function readLine(line) {
  const fields = /^info depth (\d+).*? multipv (\d+) score (cp|mate) (-?\d+) wdl (\d+) (\d+) (\d+).*? pv (.+)$/.exec(line)
  if (!fields) return null
  const [, depth, rank, type, value, wins, draws, , continuation] = fields
  const moves = continuation.trim().split(/\s+/)
  const expectation = type === 'mate'
    ? Number(value) > 0 ? 1 : 0
    : (Number(wins) + Number(draws) / 2) / 1000
  return {
    depth: Number(depth),
    rank: Number(rank),
    expectation,
    centipawns: type === 'cp' ? Number(value) : null,
    mate: type === 'mate' ? Number(value) : null,
    moves,
  }
}

export async function createStockfish() {
  const worker = new Worker(`${import.meta.env.BASE_URL}${enginePath}`)
  let pending

  function finish(error) {
    const request = pending
    if (!request) return
    pending = null
    clearTimeout(request.timer)
    if (error) request.reject(error)
    else request.resolve()
  }

  function run(commands, done, receive = () => {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('Stockfish stopped responding.')), 15_000)
      pending = { resolve, reject, receive, done, timer }
      for (const command of commands) worker.postMessage(command)
    })
  }

  worker.onmessage = ({ data }) => {
    for (const line of String(data).split(/\r?\n/)) {
      pending?.receive(line)
      if (pending?.done(line)) finish()
    }
  }
  worker.onerror = () => finish(new Error('Stockfish could not start.'))

  try {
    await run(['uci'], line => line === 'uciok')
    await run([
      'setoption name Hash value 16',
      'setoption name UCI_ShowWDL value true',
      'isready',
    ], line => line === 'readyok')
  } catch (error) {
    worker.terminate()
    throw error
  }

  async function evaluate(fen, { nodes, lines = 1, move, searchMoves = [] } = {}) {
    const byDepth = new Map()
    const respond = line => {
      const result = readLine(line)
      if (!result) return
      if (!byDepth.has(result.depth)) byDepth.set(result.depth, new Map())
      byDepth.get(result.depth).set(result.rank, result)
    }
    const roots = move ? [move] : searchMoves
    await run([
      `setoption name MultiPV value ${lines}`,
      `position fen ${fen}`,
      `go nodes ${nodes}${roots.length ? ` searchmoves ${roots.join(' ')}` : ''}`,
    ], line => line.startsWith('bestmove '), respond)
    const depths = [...byDepth.values()]
    const complete = depths.findLast(results => results.size === lines) ?? depths.at(-1)
    return complete ? [...complete.values()].sort((a, b) => a.rank - b.rank) : []
  }

  return { evaluate, terminate: () => worker.terminate() }
}
