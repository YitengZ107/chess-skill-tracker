import { Chess } from 'chess.js'
import { evaluatePlayed, gradeDecision, usableLine, verificationNodes } from './decisionGrade.js'

const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity }
const straight = [[0, 1], [0, -1], [1, 0], [-1, 0]]
const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const materialHorizon = 8

function forkTargets(board, move) {
  const targets = board.board().flat().filter(piece => piece &&
    piece.color !== move.color && values[piece.type] >= 3 &&
    board.attackers(piece.square, move.color).includes(move.to))
  return targets.length >= 2 ? targets.map(piece => piece.square) : []
}

function skewerTargets(board, move) {
  const directions = { b: diagonal, r: straight, q: [...straight, ...diagonal] }[move.piece] ?? []
  const file = move.to.charCodeAt(0)
  const rank = Number(move.to[1])
  const targets = []

  for (const [fileStep, rankStep] of directions) {
    let front
    for (let distance = 1; distance < 8; distance++) {
      const nextFile = file + distance * fileStep
      const nextRank = rank + distance * rankStep
      if (nextFile < 97 || nextFile > 104 || nextRank < 1 || nextRank > 8) break

      const square = `${String.fromCharCode(nextFile)}${nextRank}`
      const piece = board.get(square)
      if (!piece) continue
      if (piece.color === move.color) break
      if (front) {
        if (values[front] > values[piece.type]) targets.push(square)
        break
      }
      front = piece.type
    }
  }
  return targets
}

export function inspectMaterialLine(fen, variation) {
  const board = new Chess(fen)
  const side = board.turn()
  const motifs = new Set()
  let threat
  let balance = 0
  let settledGain = 0
  let conversionPlies = 0

  for (const [ply, uci] of variation.slice(0, materialHorizon).entries()) {
    const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    const material = (values[move.captured] ?? 0) + (move.promotion ? values[move.promotion] - 1 : 0)
    balance += move.color === side ? material : -material

    if (move.color === side) {
      if (move.captured && threat?.from === move.from) {
        if (threat.forks.includes(move.to)) motifs.add('fork')
        if (threat.skewers.includes(move.to)) motifs.add('skewer')
      }
      threat = { from: move.to, forks: forkTargets(board, move), skewers: skewerTargets(board, move) }
    } else {
      settledGain = balance
      if (balance >= 2) conversionPlies ||= ply + 1
      else conversionPlies = 0
    }
  }

  return { gain: settledGain, motifs: [...motifs], conversionPlies }
}

export function tacticalOpportunity(fen, lines) {
  const [best, ...alternatives] = lines
  if (!best) return null
  if (best.mate === 1) return { multiMove: false, conversionPlies: 1, motifs: ['mateInOne'] }
  if (best.mate > 0) {
    return { multiMove: best.mate > 1, conversionPlies: 2 * best.mate - 1, motifs: ['forcedMate'] }
  }

  const meaningfulDifference = alternatives.some(line => best.expectation - line.expectation >= 0.08 ||
    (best.expectation < 0.98 && best.centipawns != null && line.centipawns != null &&
      best.centipawns - line.centipawns >= 110))
  if (!meaningfulDifference) return null

  const material = inspectMaterialLine(fen, best.moves)
  if (material.gain < 2) return null
  return {
    conversionPlies: material.conversionPlies,
    multiMove: material.conversionPlies > 2,
    motifs: material.motifs.length ? material.motifs : ['winningCapture'],
  }
}

export async function gradeFollowThrough(game, index, sequence, evaluate) {
  let points = sequence.points
  let lastPly = index
  const continuation = sequence.continuation ?? []

  for (let offset = 1; offset < continuation.length; offset++) {
    const actual = game.moves[index + offset]
    if (!actual) break
    if (actual.lan === continuation[offset]) {
      lastPly = index + offset
      continue
    }
    if (actual.color === game.color) {
      const lines = (await evaluate(actual.before, { nodes: verificationNodes, lines: 2 }))
        .filter(line => usableLine(line, verificationNodes))
      if (lines.length) {
        const played = await evaluatePlayed(actual, lines, evaluate)
        if (played) {
          points = Math.min(points, gradeDecision(lines[0], played))
          lastPly = index + offset
        }
      }
    }
    break
  }

  return { points, lastPly }
}
