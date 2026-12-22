import assert from 'node:assert/strict'
import test from 'node:test'
import { createHistory, analysisVersion } from '../src/analysisHistory.js'
import { analyzeGames } from '../src/gameAnalysis.js'
import { prepareEvidence, restoreAnalysis, skillScores } from '../src/analysisEvidence.js'
import { fetchRecentGames } from '../src/playerApi.js'

const profile = { platformId: 'lichess', username: 'PlayerOne', mode: 'Rapid', limit: 30 }

test('import retains IDs, skips bad PGNs without shifting metadata, and deduplicates Lichess games', async t => {
  const game = { rated: true, variant: 'standard', speed: 'rapid', lastMoveAt: 1679000000000,
    players: { black: { user: { id: 'playerone' }, rating: 1450 } }, winner: 'white', moves: 'e4 e5' }
  const records = [
    { ...game, id: 'bad', moves: 'unreadable' },
    { ...game, id: 'GoodId01' }, { ...game, id: 'GoodId01' },
  ]
  t.mock.method(globalThis, 'fetch', async () => new Response(records.map(r => JSON.stringify(r)).join('\n')))
  const games = await fetchRecentGames(profile)
  const replayed = []
  assert.deepEqual(analyzeGames(games, undefined, game => replayed.push(game)), { analyzed: 1, skipped: 1 })
  assert.deepEqual(replayed[0].metadata, {
    sourceId: 'GoodId01', rating: 1450, outcome: 'loss', playedAt: game.lastMoveAt,
  })
})

test('Chess.com records rating, player result and millisecond time with a stable ID', async t => {
  const game = {
    url: 'https://www.chess.com/game/live/123456789', end_time: 1700000000, pgn: '1. e4 e5',
    rated: true, rules: 'chess', time_class: 'rapid',
    white: { username: 'PlayerOne', rating: 1450, result: 'repetition' },
  }
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.endsWith('/archives')
    ? { archives: ['https://api.chess.com/pub/player/playerone/games/2026/02'] }
    : { games: [game, { ...game, url: game.url + '?ref=duplicate' }] }))
  const games = await fetchRecentGames({ ...profile, platformId: 'chesscom' })
  assert.deepEqual(games.map(g => g.metadata), [
    { sourceId: '123456789', rating: 1450, outcome: 'draw', playedAt: 1700000000000 },
  ])
})

test('history request round trip uses a persistent key and rehydrates the same scores and phases', async t => {
  const fen = '7k/8/5KQ1/8/8/8/8/8 w - - 0 12'
  const games = []
  const inputs = Array.from({ length: 5 }, (_, i) => ({
    color: 'w', pgn: `[SetUp "1"]\n[FEN "${fen}"]\n\n12. Qg7#`,
    metadata: { sourceId: 'fixture' + i, outcome: 'win', rating: null, playedAt: null },
  }))
  analyzeGames(inputs, undefined, game => games.push(game))
  const evidence = prepareEvidence(games)
  const engine = await evidence.run(async () => [
    { moves: ['g6g7'], depth: 10, expectation: 1, centipawns: 1000 },
    { moves: ['g6g3'], depth: 10, expectation: 0.9, centipawns: 211 },
  ])
  const result = { status: 'complete', analyzed: 5, skipped: 1, style: evidence.style, ...engine }
  const body = { games: evidence.records, scores: skillScores(result) }
  assert.equal(body.scores.endgames, 100)
  assert.equal(body.scores.tactics, null)
  assert.equal(body.games[0].positions, 1)
  assert.equal(body.games[0].evaluations, 2)
  assert.deepEqual(restoreAnalysis({ ...body, skipped: 1 }), result)

  const storage = new Map()
  const getStorage = () => ({ getItem: name => storage.get(name), setItem: (name, value) => storage.set(name, value) })
  const connect = () => createHistory('/api/v1/', getStorage)
  const requests = []
  let snapshot
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options })
    if (options.body) {
      snapshot = { ...JSON.parse(options.body), savedAt: '2026-01-01T00:00:00Z', id: 1 }
      return Response.json({ id: 1 })
    }
    return Response.json(url.endsWith('/1') ? snapshot : { items: [{ id: 1 }] })
  })
  await connect().save(profile, 1, body)
  await connect().list(profile, undefined, 4)
  assert.equal(snapshot.version, analysisVersion)
  assert.deepEqual((await connect().load(profile, 1)).result, result)
  assert.match(requests[1].url, /before=4/)
  const header = requests[0].options.headers.Authorization
  assert.match(header, /^Bearer [a-f0-9]{64}$/)
  assert.ok(requests.every(({ url, options }) => !url.includes(header.slice(7)) && options.headers.Authorization === header))
  assert.doesNotMatch(requests[0].options.body, /Qg7|"(fen|pgn|clock|moves)":/i)
  assert.ok(!requests[0].options.body.includes(fen))
  await assert.rejects(connect().load({ ...profile, mode: 'Blitz' }, 1), /Incompatible/)
  snapshot.version = 'old'
  await assert.rejects(connect().load(profile, 1), /Incompatible/)
})

test('history is opt-in and denied storage does not upload unaddressable records', async t => {
  assert.equal(createHistory(''), null)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 1 }))
  const denied = createHistory('/api/v1', () => { throw new Error('denied') })
  await assert.rejects(denied.save(profile, 0, {}), /denied/)
  assert.equal(fetch.mock.calls.length, 0)
})
