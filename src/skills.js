export const SKILL_AXES = [
  {
    id: 'tactics', name: 'Tactical Execution', axisLabel: 'Tactics',
    description: 'Grades how well you spot and finish forcing wins such as forks, skewers, winning captures and mating sequences.',
  },
  {
    id: 'calculation', name: 'Calculation', axisLabel: 'Calculation',
    description: 'Grades precise choices in sharp lines and checks your follow-through when the opponent plays the expected replies.',
  },
  {
    id: 'positional', name: 'Positional Understanding', axisLabel: 'Position',
    description: 'Compares quiet moves that improve piece activity, control the center or restrict opposing pieces.',
  },
  {
    id: 'defense', name: 'Defensive Resourcefulness', axisLabel: 'Defense',
    description: 'Compares your response with the strongest defense when your king or a piece comes under direct threat.',
  },
  {
    id: 'attack', name: 'Attacking Ability', axisLabel: 'Attack',
    description: 'Grades chances to bring pieces together and build pressure around the opposing king before the finish.',
  },
  {
    id: 'pawns', name: 'Pawn Play', axisLabel: 'Pawns',
    description: 'Grades structural choices such as challenging a pawn chain, holding tension or advancing a passed pawn.',
  },
  {
    id: 'conversion', name: 'Conversion', axisLabel: 'Conversion',
    description: 'Checks how well you handle critical choices once you already have a clear advantage.',
  },
  {
    id: 'endgames', name: 'Endgame Technique', axisLabel: 'Endgame',
    description: 'Compares your moves with the strongest ways to win or hold a draw when little material remains.',
  },
]

export function observedSkill(axis, counts) {
  if (!counts) return { ...axis, score: null }
  const limited = counts.opportunities < 5 || (counts.games ?? 0) < 3 ||
    (axis.id === 'tactics' && (counts.multiMove ?? 0) < 2)
  return {
    ...axis,
    score: limited || !counts.weight ? null : Math.floor(counts.weightedPoints / counts.weight),
    status: limited ? 'Limited evidence' : undefined,
  }
}
