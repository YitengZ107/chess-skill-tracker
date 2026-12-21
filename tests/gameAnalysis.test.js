import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeGames, createOpeningBook } from '../src/gameAnalysis.js'
import { fetchRecentGames } from '../src/playerApi.js'

test('counts played and missed mates only on the selected player’s turns', () => {
  const games = [
    { color: 'b', pgn: '1. f3 e5 2. g4 Qh4#' },
    { color: 'b', pgn: '1. f3 e5 2. g4 Nc6' },
    { color: 'w', pgn: '1. f3 e5 2. g4 Qh4#' },
    { color: 'b', pgn: 'illegal notation' },
  ]
  const result = analyzeGames(games, new Map())
  assert.equal(result.analyzed, 3)
  assert.equal(result.skipped, 1)
  assert.deepEqual(result.tactics, { successful: 1, opportunities: 2 })
})

test('recognizes book continuations reached through a different move order', () => {
  const book = createOpeningBook(['1. Nf3 d5 2. g3 c5 3. Bg2'])
  const game = { color: 'w', pgn: '1. g3 d5 2. Nf3 c5 3. Bg2' }
  const result = analyzeGames([game], book)
  assert.deepEqual(result.opening, { successful: 1, opportunities: 2 })
})

test('imports the latest rated Chess.com games in the requested time control', async t => {
  const base = 'https://api.chess.com/pub/player/playerone/games'
  const game = (id, endTime, activeSide = 'black', fields = {}) => ({
    url: `https://www.chess.com/game/live/${id}`,
    pgn: id,
    rated: true,
    rules: 'chess',
    time_class: 'rapid',
    end_time: endTime,
    [activeSide]: { username: 'PlayerOne' },
    ...fields,
  })
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/archives')) {
      return Response.json({ archives: [`${base}/2026/01`, `${base}/2026/02`] })
    }
    return Response.json({
      games: url.endsWith('/02') ? [
        game('third', 2),
        game('first', 5, 'white'),
        game('wrong mode', 6, 'white', { time_class: 'blitz' }),
        game('unrated', 7, 'white', { rated: false }),
        game('second', 4),
        game('first', 5, 'white'),
      ] : [game('fourth', 1)],
    })
  })
  assert.deepEqual(await fetchRecentGames({
    platformId: 'chesscom', username: 'PlayerOne', mode: 'Rapid', limit: 4,
  }), [
    { color: 'w', pgn: 'first' },
    { color: 'b', pgn: 'second' },
    { color: 'b', pgn: 'third' },
    { color: 'b', pgn: 'fourth' },
  ])
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
    `${base}/archives`, `${base}/2026/02`, `${base}/2026/01`,
  ])
})

test('reads Lichess game exports and attributes moves to the player’s color', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({
      rated: true,
      variant: 'standard',
      speed: 'blitz',
      players: { black: { user: { id: 'playerone' } } },
      moves: 'f3 e5 g4 Qh4#',
    }) + '\n\n',
  ))
  assert.deepEqual(await fetchRecentGames({
    platformId: 'lichess', username: 'PlayerOne', mode: 'Blitz', limit: 30,
  }), [{ color: 'b', pgn: 'f3 e5 g4 Qh4#' }])
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(new URL(url).searchParams.get('perfType'), 'blitz')
  assert.equal(new URL(url).searchParams.get('ongoing'), 'false')
  assert.equal(options.headers.Accept, 'application/x-ndjson')
})

test('retries a temporarily unavailable Chess.com archive without restarting the import', async t => {
  const base = 'https://api.chess.com/pub/player/playerone/games'
  const recentMonth = `${base}/2026/02`
  const olderMonth = `${base}/2026/01`
  let olderRequests = 0
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/archives')) return Response.json({ archives: [olderMonth, recentMonth] })
    if (url === olderMonth && olderRequests++ === 0) {
      return new Response('Temporarily unavailable', { status: 503 })
    }
    return Response.json({ games: [{
      url: `https://www.chess.com/game/live/${url === recentMonth ? '2' : '1'}`,
      pgn: url === recentMonth ? '1. e4 e5' : '1. d4 d5',
      rated: true,
      rules: 'chess',
      time_class: 'rapid',
      white: { username: 'PlayerOne' },
    }] })
  })

  assert.deepEqual(await fetchRecentGames({
    platformId: 'chesscom', username: 'PlayerOne', mode: 'Rapid', limit: 2,
  }), [
    { color: 'w', pgn: '1. e4 e5' },
    { color: 'w', pgn: '1. d4 d5' },
  ])
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
    `${base}/archives`, recentMonth, olderMonth, olderMonth,
  ])
})

test('surfaces archive unavailability when Chess.com asks for a longer wait', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Temporarily unavailable', {
    status: 503,
    headers: { 'Retry-After': '60' },
  }))
  await assert.rejects(fetchRecentGames({
    platformId: 'chesscom', username: 'PlayerOne', mode: 'Rapid', limit: 30,
  }), /game archive is temporarily unavailable \(503\)/)
  assert.equal(fetch.mock.calls.length, 1)
})
