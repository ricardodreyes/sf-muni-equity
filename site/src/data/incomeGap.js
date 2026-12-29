import { routes } from './routes'

const mean = (rows, key) => rows.reduce((s, r) => s + r[key], 0) / rows.length

// Quartiles stay as assigned across all 68 routes, so dropping the cable cars
// doesn't move any other route into a different group.
function compare(rows) {
  const q1 = rows.filter(r => r.income_quartile === 1)
  const q4 = rows.filter(r => r.income_quartile === 4)
  const q1Delay = mean(q1, 'avg_delay_min')
  const q4Delay = mean(q4, 'avg_delay_min')
  const q1OnTime = mean(q1, 'pct_on_time')
  const q4OnTime = mean(q4, 'pct_on_time')
  return { q1Delay, q4Delay, delayGap: q1Delay - q4Delay, q1OnTime, q4OnTime, onTimeGap: q4OnTime - q1OnTime }
}

export function linearFit(rows) {
  const meanX = mean(rows, 'weighted_median_income')
  const meanY = mean(rows, 'avg_delay_min')
  let num = 0, denX = 0, denY = 0
  for (const row of rows) {
    const dx = row.weighted_median_income - meanX
    const dy = row.avg_delay_min - meanY
    num += dx * dy
    denX += dx * dx
    denY += dy * dy
  }
  const slope = num / denX
  return { r: num / Math.sqrt(denX * denY), slope, intercept: meanY - slope * meanX }
}

export const withoutCableCars = routes.filter(r => r.route_type !== 'cable_car')
export const gapAll = compare(routes)
export const gapWithoutCableCars = compare(withoutCableCars)
