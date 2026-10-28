// How many cards go in a row, chosen from how many cards there are, so the last row is never one lonely card:
// 1 card = 1, 2 = 2, 3 = 3, 4 = 2 + 2, 5 = 3 + 2, 6 = 3 + 3, 7 = 4 + 3 ... The screen width only sets the most that fit.

/** The number of columns (1..max) that wastes the fewest places in the last row; a tie takes more columns. */
export function balancedColumns(count, max) {
  if (count <= 1 || max <= 1) return 1
  if (count <= max) return count
  let best = 2
  let bestWaste = Infinity
  for (let cols = 2; cols <= max; cols += 1) {
    const waste = (cols - (count % cols)) % cols
    if (waste <= bestWaste) {
      best = cols
      bestWaste = waste
    }
  }
  return best
}

/** Props for a `.course-grid` or `.course-row`: the columns per width as CSS variables, and the count for the single-card rule. */
export function gridProps(count) {
  return {
    'data-count': count,
    style: { '--cols-md': balancedColumns(count, 2), '--cols-lg': balancedColumns(count, 3), '--cols-xl': balancedColumns(count, 4) },
  }
}
