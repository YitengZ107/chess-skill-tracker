const temporaryStatuses = new Set([502, 503, 504])
const archiveRetryDelays = [750, 1500]

function retryDelay(response, fallback) {
  const header = response.headers.get('Retry-After')
  if (!header) return fallback
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
  return Number.isFinite(delay) ? Math.max(fallback, delay) : fallback
}

async function requestPublic(url, platform, { signal, accept, gameHistory = false, transport } = {}) {
  if (transport) return transport(url, accept)
  const host = globalThis.location?.hostname
  const remote = new URL(url)
  const platformPath = platform === 'Chess.com' ? 'chesscom' : 'lichess'
  const endpoint = host === 'localhost' || host === '127.0.0.1'
    ? `/api/${platformPath}${remote.pathname}${remote.search}`
    : url
  let response
  const delays = gameHistory && platform === 'Chess.com' ? archiveRetryDelays : []

  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(gameHistory ? 45_000 : 10_000)
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
    try {
      response = await fetch(endpoint, {
        signal: requestSignal,
        ...(accept && { headers: { Accept: accept } }),
      })
    } catch (error) {
      if (signal?.aborted) throw error
      if (timeout.aborted) {
        throw new Error(`${platform} took too long to respond. Try again.`)
      }
      throw new Error(`Couldn’t reach ${platform}. Try again.`)
    }

    if (!temporaryStatuses.has(response.status) || attempt >= delays.length) break
    const delay = retryDelay(response, delays[attempt])
    if (delay > 5000) break
    await response.body?.cancel().catch(() => {})
    await new Promise(resolve => setTimeout(resolve, delay))
  }

  if (response.status === 404 || response.status === 410) {
    throw new Error(gameHistory
      ? `Game history is unavailable on ${platform}.`
      : `No public profile found on ${platform} for that username.`)
  }
  if (response.status === 429) {
    throw new Error(`${platform} received too many requests. Try again later.`)
  }
  if (gameHistory && temporaryStatuses.has(response.status)) {
    throw new Error(`${platform}’s game archive is temporarily unavailable (${response.status}). Try again shortly.`)
  }
  if (!response.ok) {
    throw new Error(`${gameHistory ? 'Game import' : 'Lookup'} failed on ${platform} (${response.status}).`)
  }
  return response
}

async function fetchProfile(url, platform, signal) {
  const response = await requestPublic(url, platform, { signal })
  const player = await response.json().catch(() => null)
  if (typeof player?.username !== 'string' || !player.username.trim()) {
    throw new Error(`${platform} returned an unreadable profile. Try again.`)
  }
  return player
}

export function fetchChessComPlayer(username, signal) {
  const handle = encodeURIComponent(username.trim().toLowerCase())
  return fetchProfile(
    `https://api.chess.com/pub/player/${handle}`,
    'Chess.com',
    signal,
  )
}

export function fetchLichessPlayer(username, signal) {
  const handle = encodeURIComponent(username.trim().toLowerCase())
  return fetchProfile(
    `https://lichess.org/api/user/${handle}`,
    'Lichess',
    signal,
  )
}

async function readChessComArchive(url, transport) {
  const response = await requestPublic(url, 'Chess.com', { gameHistory: true, transport })
  return response.json().catch(() => {
    throw new Error('Chess.com returned an unreadable game archive.')
  })
}

const drawResults = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

function chessComMetadata(game, color) {
  const side = color === 'w' ? game.white : game.black
  const opponent = color === 'w' ? game.black : game.white
  const outcome = side.result === 'win' ? 'win' : opponent?.result === 'win' ? 'loss'
    : drawResults.has(side.result) ? 'draw' : null
  return {
    sourceId: /\/game\/live\/(\d+)/.exec(game.url)?.[1] ?? game.uuid,
    rating: side.rating ?? null,
    playedAt: game.end_time ? game.end_time * 1000 : null,
    outcome,
  }
}

async function fetchChessComGames(username, speed, limit, transport) {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(username)}/games`
  const { archives } = await readChessComArchive(`${base}/archives`, transport)
  if (!Array.isArray(archives)) throw new Error('Chess.com returned an unreadable archive list.')

  // Reconstruct URLs from the month, so the request stays on the public API host.
  const months = [...new Set(archives.map(url => String(url).match(/\/(\d{4}\/\d{2})$/)?.[1]).filter(Boolean))]
    .sort().reverse()
  const games = new Map()
  for (const month of months) {
    const archive = await readChessComArchive(`${base}/${month}`, transport)
    if (!Array.isArray(archive.games)) throw new Error('Chess.com returned an unreadable game archive.')

    const recentGames = archive.games.toSorted((first, second) => second.end_time - first.end_time)
    for (const game of recentGames) {
      if (!game.rated || game.rules !== 'chess' || game.time_class !== speed || !game.pgn) continue
      const color = game.white?.username?.toLowerCase() === username ? 'w'
        : game.black?.username?.toLowerCase() === username ? 'b' : null
      if (!color || !game.url) continue
      const metadata = chessComMetadata(game, color)
      const key = metadata.sourceId ?? game.url
      if (games.has(key)) continue
      games.set(key, { color, pgn: game.pgn, ...(metadata.sourceId && { metadata }) })
      if (games.size === limit) return [...games.values()]
    }
  }
  return [...games.values()]
}

async function fetchLichessGames(username, speed, limit, transport) {
  const params = new URLSearchParams({
    max: String(limit),
    perfType: speed,
    rated: 'true',
    finished: 'true',
    ongoing: 'false',
    clocks: 'true',
  })
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?${params}`
  const response = await requestPublic(url, 'Lichess', {
    accept: 'application/x-ndjson',
    transport,
    gameHistory: true,
  })
  let games
  try {
    const body = await response.text()
    games = body.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line))
  } catch {
    throw new Error('Lichess returned an unreadable game export.')
  }

  const seen = new Set()
  return games.flatMap(game => {
    if (!game.rated || game.variant !== 'standard' || game.speed !== speed || !game.moves) return []
    const color = game.players?.white?.user?.id === username ? 'w'
      : game.players?.black?.user?.id === username ? 'b' : null
    if (!color || (game.id && seen.has(game.id))) return []
    const record = { color, pgn: game.moves }
    if (game.id) {
      seen.add(game.id)
      const side = color === 'w' ? 'white' : 'black'
      record.metadata = {
        sourceId: game.id,
        rating: game.players[side].rating ?? null,
        playedAt: game.lastMoveAt ?? null,
        outcome: game.winner ? (game.winner === side ? 'win' : 'loss')
          : ['draw', 'stalemate'].includes(game.status) ? 'draw' : null,
      }
    }
    if (game.clock && Array.isArray(game.clocks)) {
      // Lichess gives the time control in seconds and each post-move clock in centiseconds.
      record.clock = {
        initial: game.clock.initial,
        increment: game.clock.increment,
        remaining: game.clocks.map(value => Number.isFinite(value) && value >= 0 ? value / 100 : null),
      }
    }
    return [record]
  }).slice(0, limit)
}

export function fetchRecentGames({ platformId, username, mode, limit }, transport) {
  const handle = username.trim().toLowerCase()
  const speed = mode.toLowerCase()
  return platformId === 'lichess'
    ? fetchLichessGames(handle, speed, limit, transport)
    : fetchChessComGames(handle, speed, limit, transport)
}
