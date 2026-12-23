// Fixed short inputs exercise the real browser engine without hitting either provider.
export const examples = [
  ['b', '1. f3 e5 2. g4 Qh4#'],
  ['w', '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#'],
  ['w', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5'],
  ['w', '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#'],
  ['b', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5'],
  ['w', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#'],
]

export const lichess = examples.map(([color, moves], i) => ({
  id: 'fixture' + i, rated: true, variant: 'standard', speed: 'rapid', moves,
  players: { [color === 'w' ? 'white' : 'black']: { user: { id: 'fixture' }, rating: 1500 - i } },
  lastMoveAt: 1700000000000 - i * 1000,
})).map(game => JSON.stringify(game)).join('\n')
