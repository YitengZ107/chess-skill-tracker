// Explicit test entry point, excluded from worker images. Only the network
// boundary is replaced. Replay, Stockfish, progress and scoring run normally.
import { setTimeout as pause } from 'node:timers/promises'
import { lichess, examples } from './games.js'

globalThis.fetch = async (url, options) => {
  if (options.redirect !== 'error' || options.headers.Authorization) throw new Error('Unsafe request')
  const { pathname, host } = new URL(url)
  if (host === 'api.chess.com') {
    if (pathname.endsWith('/archives')) return Response.json({ archives: ['/2026/01'] })
    return Response.json({ games: examples.map(([color, pgn], i) => ({
      url: 'https://www.chess.com/game/live/' + (100 + i),
      rated: true, rules: 'chess', time_class: 'rapid', pgn, end_time: 1700000000 - i,
      [color === 'w' ? 'white' : 'black']: { username: 'fixture', rating: 1500 - i },
    })) })
  }
  if (host !== 'lichess.org') throw new Error('Unexpected provider')
  if (pathname.endsWith('/empty')) return new Response('')
  if (pathname.endsWith('/missing')) return new Response('', { status: 404 })
  if (pathname.endsWith('/limited')) return new Response('', { status: 429, headers: { 'Retry-After': '75' } })
  if (pathname.endsWith('/fixture')) {
    await pause(400)
    return new Response(lichess)
  }
  throw new Error('Unexpected profile')
}

await import('../../scripts/server-analysis.js')
