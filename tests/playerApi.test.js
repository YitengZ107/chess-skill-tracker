import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchChessComPlayer, fetchLichessPlayer } from '../src/playerApi.js'

test('lookup uses each platform’s public profile URL', async t => {
  const player = { username: 'PlayerOne' }
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(player),
  )

  assert.deepEqual(await fetchChessComPlayer('  PlayerOne  '), player)
  assert.deepEqual(await fetchLichessPlayer('PlayerOne'), player)
  assert.deepEqual(
    fetch.mock.calls.map(call => call.arguments[0]),
    [
      'https://api.chess.com/pub/player/playerone',
      'https://lichess.org/api/user/playerone',
    ],
  )
})

test('lookup reports HTTP errors before reading the profile body', async t => {
  const responses = [404, 429, 503].map(status =>
    new Response('Service response', { status }),
  )
  t.mock.method(globalThis, 'fetch', async () => responses.shift())

  await assert.rejects(fetchChessComPlayer('missing'), /No public profile/)
  await assert.rejects(fetchLichessPlayer('player'), /too many requests/)
  await assert.rejects(fetchChessComPlayer('player'), /503/)
  assert.equal(responses.length, 0)
})

test('lookup rejects malformed and unreachable profile responses', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({}),
  )
  await assert.rejects(fetchLichessPlayer('player'), /unreadable profile/)

  fetch.mock.mockImplementation(async () => {
    throw new TypeError('Network error')
  })
  await assert.rejects(
    fetchChessComPlayer('player'),
    /Couldn’t reach Chess.com/,
  )
})
