// Each scale describes the share of comparable choices at its right-hand end.
// Neither end earns skill points.
export const STYLE_AXES = [
  {
    id: 'pressure', left: 'Own half', right: 'Opponent’s half',
    description: 'Where you place your knights, bishops, rooks and queen when you can make a quiet move on either side of the board.',
  },
  {
    id: 'forcing', left: 'Quiet moves', right: 'Forcing moves',
    description: 'How often you choose a check or capture when a quiet move is also available.',
  },
  {
    id: 'center', left: 'Holds tension', right: 'Opens center',
    description: 'How often you make a pawn exchange involving the d- or e-file when you can leave the pawns in place.',
  },
  {
    id: 'trades', left: 'Keeps pieces', right: 'Offers trades',
    description: 'How often you initiate an equal-value piece trade when the opponent can recapture.',
  },
  {
    id: 'material', left: 'Takes material', right: 'Passes it up',
    description: 'How often you pass up an immediate material gain. A missed capture and a deliberate choice can look alike.',
  },
  {
    id: 'pace', left: 'Quick moves', right: 'Longer thinks',
    description: 'How often you use more than a fortieth of the starting clock plus the increment, after move five and outside time pressure.',
  },
  {
    id: 'initiative', left: 'Meets threat', right: 'Counters',
    description: 'When a cheaper piece attacks yours, do you move it or take the attacker, or answer with a check or another capture?',
  },
]
