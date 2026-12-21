async function fetchProfile(url, platform, signal) {
  const timeout = AbortSignal.timeout(10_000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  let response

  try {
    response = await fetch(url, { signal: requestSignal })
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted) {
      throw new Error(`${platform} took too long to respond. Try again.`)
    }
    throw new Error(`Couldn’t reach ${platform}. Try again.`)
  }

  if (response.status === 404 || response.status === 410) {
    throw new Error(`No public profile found on ${platform} for that username.`)
  }
  if (response.status === 429) {
    throw new Error(`${platform} received too many requests. Try again later.`)
  }
  if (!response.ok) {
    throw new Error(`Lookup failed on ${platform} (${response.status}).`)
  }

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
