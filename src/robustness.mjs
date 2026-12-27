// Keep the fixed policy and drop one whole area at a time, never individual cells.
export function sensitivity(blocks, count) {
  const areas = Object.values(blocks)
  const i = count - 1
  const wins = areas.filter((b) => b.density[i] > b.random[i]).length
  const ties = areas.filter((b) => b.density[i] === b.random[i]).length
  const changes = areas.map((_, dropped) => {
    const subset = areas.filter((_, j) => j !== dropped)
    const sum = (key) => subset.reduce((total, b) => total + b[key][i], 0)
    return 100 * (sum('density') / sum('random') - 1)
  })
  return {
    wins,
    ties,
    losses: areas.length - wins - ties,
    low: Math.min(...changes),
    high: Math.max(...changes),
  }
}
