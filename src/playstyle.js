import { Chess } from 'chess.js'
import { positionKey } from './gameAnalysis.js'
import { STYLE_AXES } from './styleAxes.js'

export { STYLE_AXES }

const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity }
const minimumChoices = 5
const forcing = move => Boolean(move.captured || move.promotion || move.san.endsWith('+'))

function measurePace(clock, ply, record) {
  if (!clock || ply < 10) return
  const { initial, increment, remaining } = clock
  if (!Number.isFinite(initial) || initial <= 0 || !Number.isFinite(increment) || increment < 0) return
  const before = remaining[ply - 2]
  const after = remaining[ply]
  if (!Number.isFinite(before) || !Number.isFinite(after) || before < initial / 10 || after < 0) return
  const spent = before + increment - after
  if (spent >= 0) record('pace', spent > initial / 40 + increment)
}

function classifyOptions(board, legal, previous, replyBoard) {
  const side = board.turn()
  const opponent = side === 'w' ? 'b' : 'w'
  const threatened = new Set()
  if (previous) {
    for (const piece of board.board().flat()) {
      if (piece?.color !== side || piece.type === 'k' || values[piece.type] <= values[previous.piece]) continue
      if (board.attackers(piece.square, opponent).includes(previous.to)) threatened.add(piece.square)
    }
  }

  const options = []
  for (const move of legal) {
    if (previous?.captured && move.to === previous.to && move.captured) continue
    const cost = values[move.piece]
    const gain = values[move.captured] ?? 0
    const defended = board.isAttacked(move.to, opponent)
    // Exclude obvious giveaways from both sides of a comparison. This is a
    // local safety screen, not a judgment about the player's intentions.
    if (defended && gain < cost && move.piece !== 'k' && !move.promotion) {
      const protectedByAnother = board.attackers(move.to, side).some(square => square !== move.from)
      if (!protectedByAnother || board.attackers(move.to, opponent)
        .some(square => values[board.get(square).type] < cost - gain)) continue
    }

    let canRecapture = false
    if (move.captured && defended && gain === cost) {
      replyBoard.load(move.after)
      canRecapture = replyBoard.moves({ verbose: true }).some(reply => reply.to === move.to)
    }
    const isForcing = forcing(move)
    const labels = { forcing: isForcing }
    if (!isForcing && move.piece !== 'k' && move.piece !== 'p') {
      labels.pressure = side === 'w' ? Number(move.to[1]) >= 5 : Number(move.to[1]) <= 4
    }
    if (move.piece === 'p' && move.captured === 'p' && /[de]/.test(move.from + move.to)) {
      labels.center = true
    } else if (move.piece !== 'p' && move.captured !== 'p') {
      labels.center = false
    }
    if (move.captured !== 'p' && canRecapture) labels.trades = true
    else if (!move.captured || move.captured === 'p') labels.trades = false
    labels.material = !(gain > cost || (gain > 0 && (!defended || (gain === cost && !canRecapture))))
    if (threatened.size) {
      if (threatened.has(move.from) || move.to === previous.to) labels.initiative = false
      else if (isForcing) labels.initiative = true
    }
    options.push({ move, labels })
  }
  return options
}

export function analyzePlaystyle(games, onGame) {
  const samples = []
  const board = new Chess()
  const replyBoard = new Chess()
  for (const [index, { color, moves, clock }] of games.entries()) {
    const totals = Object.fromEntries(STYLE_AXES.map(({ id }) => [id, { right: 0, opportunities: 0 }]))
    function record(id, right) {
      totals[id].opportunities++
      totals[id].right += Number(right)
    }
    const seen = new Set()
    for (const [ply, move] of moves.entries()) {
      if (move.color !== color) continue
      const key = positionKey(move.before)
      if (seen.has(key)) continue
      seen.add(key)
      board.load(move.before)
      const legal = board.moves({ verbose: true })
      if (legal.length < 2) continue
      measurePace(clock, ply, record)
      if (board.isCheck() || legal.some(candidate => candidate.san.endsWith('#'))) continue

      const options = classifyOptions(board, legal, moves[ply - 1], replyBoard)
      const played = options.find(option => option.move.lan === move.lan)
      if (!played) continue
      for (const [id, right] of Object.entries(played.labels)) {
        if (options.some(option => option.labels[id] === !right)) record(id, right)
      }
    }
    samples.push(totals)
    onGame?.(totals, index)
  }
  return summarizePlaystyle(samples)
}

export function summarizePlaystyle(samples) {
  return Object.fromEntries(STYLE_AXES.map(({ id }) => {
    const right = samples.reduce((sum, sample) => sum + sample[id].right, 0)
    const opportunities = samples.reduce((sum, sample) => sum + sample[id].opportunities, 0)
    const value = opportunities >= minimumChoices ? Math.round(100 * right / opportunities) : null
    return [id, { value, opportunities }]
  }))
}
