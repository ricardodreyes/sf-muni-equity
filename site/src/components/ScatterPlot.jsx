import { useMemo, useState } from 'react'
import { routes } from '../data/routes'
import { linearFit, withoutCableCars } from '../data/incomeGap'

const CABLE_CARS = [
  { id: 'SF:PH', label: 'Powell-Hyde' },
  { id: 'SF:PM', label: 'Powell-Mason' },
  { id: 'SF:CA', label: 'California St' },
].map(c => ({ ...c, route: routes.find(r => r.route_id === c.id) }))

const MARGIN = { top: 20, right: 30, bottom: 50, left: 60 }
const QUARTILE_COLORS = {
  1: '#ef4444',
  2: '#f59e0b',
  3: '#3b82f6',
  4: '#22c55e',
}

export default function ScatterPlot({ width = 600, height = 400 }) {
  const [hovered, setHovered] = useState(null)

  const { xScale, yScale, xTicks, yTicks, fits } = useMemo(() => {
    const incomes = routes.map(r => r.weighted_median_income)
    const delays = routes.map(r => r.avg_delay_min)

    const xMin = Math.min(...incomes) * 0.9
    const xMax = Math.max(...incomes) * 1.05
    const yMin = Math.min(0, ...delays) * 1.3
    const yMax = Math.max(...delays) * 1.15

    const innerW = width - MARGIN.left - MARGIN.right
    const innerH = height - MARGIN.top - MARGIN.bottom

    const xScale = (v) => MARGIN.left + ((v - xMin) / (xMax - xMin)) * innerW
    const yScale = (v) => MARGIN.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH

    const xTicks = [40000, 60000, 80000, 100000, 120000, 140000, 160000, 180000, 200000, 220000]
      .filter(t => t >= xMin && t <= xMax)
    const yTicks = [0, 4, 8, 12, 16].filter(t => t <= yMax)

    const fits = [
      { key: 'all', label: 'all routes', dash: '6 4', stroke: 'var(--muted)', ...linearFit(routes) },
      { key: 'nocc', label: 'without cable cars', dash: undefined, stroke: 'var(--accent)', ...linearFit(withoutCableCars) },
    ].map(f => ({
      ...f,
      x1: xScale(xMin), y1: yScale(f.slope * xMin + f.intercept),
      x2: xScale(xMax), y2: yScale(f.slope * xMax + f.intercept),
    }))

    return { xScale, yScale, xTicks, yTicks, fits }
  }, [width, height])

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        style={{ maxHeight: height }}
      >
        {/* Grid lines */}
        {yTicks.map(t => (
          <line
            key={`yg-${t}`}
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={yScale(t)}
            y2={yScale(t)}
            stroke="var(--border)"
            strokeWidth={0.5}
          />
        ))}

        {fits.map(f => (
          <line
            key={f.key}
            x1={f.x1} y1={f.y1} x2={f.x2} y2={f.y2}
            stroke={f.stroke}
            strokeWidth={1.5}
            strokeDasharray={f.dash}
          />
        ))}

        {CABLE_CARS.map(({ id, label, route }) => (
          <text
            key={id}
            x={xScale(route.weighted_median_income) + 9}
            y={yScale(route.avg_delay_min) + 4}
            fill="var(--ink)"
            className="text-[11px]"
          >
            {label}
          </text>
        ))}

        {/* Data points */}
        {routes.map((route) => {
          const cx = xScale(route.weighted_median_income)
          const cy = yScale(route.avg_delay_min)
          const isHovered = hovered === route.route_id
          const color = QUARTILE_COLORS[route.income_quartile]

          return (
            <g key={route.route_id}>
              <circle
                cx={cx}
                cy={cy}
                r={isHovered ? 7 : route.equity_route ? 5.5 : 4}
                fill={color}
                fillOpacity={isHovered ? 1 : 0.75}
                stroke={isHovered ? '#fff' : route.equity_route ? '#fff' : 'none'}
                strokeWidth={isHovered ? 2 : route.equity_route ? 1.5 : 0}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setHovered(route.route_id)}
                onMouseLeave={() => setHovered(null)}
              />
            </g>
          )
        })}

        {/* X axis */}
        <line
          x1={MARGIN.left}
          x2={width - MARGIN.right}
          y1={height - MARGIN.bottom}
          y2={height - MARGIN.bottom}
          stroke="var(--border)"
          strokeWidth={1}
        />
        {xTicks.map(t => (
          <g key={`xt-${t}`}>
            <line
              x1={xScale(t)}
              x2={xScale(t)}
              y1={height - MARGIN.bottom}
              y2={height - MARGIN.bottom + 5}
              stroke="var(--muted)"
            />
            <text
              x={xScale(t)}
              y={height - MARGIN.bottom + 18}
              textAnchor="middle"
              fill="var(--muted)"
              className="text-[10px]"
            >
              ${(t / 1000).toFixed(0)}k
            </text>
          </g>
        ))}
        <text
          x={width / 2}
          y={height - 6}
          textAnchor="middle"
          fill="var(--muted)"
          className="text-[11px] font-medium"
        >
          Weighted Median Household Income
        </text>

        {/* Y axis */}
        <line
          x1={MARGIN.left}
          x2={MARGIN.left}
          y1={MARGIN.top}
          y2={height - MARGIN.bottom}
          stroke="var(--border)"
          strokeWidth={1}
        />
        {yTicks.map(t => (
          <g key={`yt-${t}`}>
            <line
              x1={MARGIN.left - 5}
              x2={MARGIN.left}
              y1={yScale(t)}
              y2={yScale(t)}
              stroke="var(--muted)"
            />
            <text
              x={MARGIN.left - 10}
              y={yScale(t) + 3}
              textAnchor="end"
              fill="var(--muted)"
              className="text-[10px]"
            >
              {t}
            </text>
          </g>
        ))}
        <text
          x={-height / 2 + MARGIN.top}
          y={14}
          textAnchor="middle"
          transform={`rotate(-90)`}
          fill="var(--muted)"
          className="text-[11px] font-medium"
        >
          Avg Delay (minutes)
        </text>

      </svg>

      {/* Tooltip */}
      {hovered && (() => {
        const route = routes.find(r => r.route_id === hovered)
        if (!route) return null
        const cx = xScale(route.weighted_median_income)
        const cy = yScale(route.avg_delay_min)
        const pctW = (cx / width) * 100
        const pctH = (cy / height) * 100

        return (
          <div
            className="absolute pointer-events-none bg-[var(--surface)] border border-[var(--border)] shadow-lg px-3 py-2 text-[11px] z-20"
            style={{
              borderRadius: '3px',
              left: `${pctW}%`,
              top: `${pctH}%`,
              transform: `translate(${pctW > 70 ? '-105%' : '10px'}, -50%)`,
            }}
          >
            <div className="font-bold text-[var(--ink)]">{route.route_name}</div>
            <div className="text-[var(--muted)] mt-0.5 tabular-nums">
              Delay: {route.avg_delay_min} min &middot; Income: ${(route.weighted_median_income / 1000).toFixed(0)}k
            </div>
            <div className="text-[var(--muted)]/80 mt-0.5 tabular-nums">
              {route.pct_on_time}% on-time &middot; Q{route.income_quartile}
              {route.equity_route ? ' · Equity route' : ''}
            </div>
          </div>
        )
      })()}

      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 mt-3 text-[12px] text-[var(--muted)]">
        {fits.map(f => (
          <span key={f.key} className="flex items-center gap-1.5 tabular-nums">
            <svg width="22" height="4" aria-hidden="true">
              <line x1="0" y1="2" x2="22" y2="2" stroke={f.stroke} strokeWidth="2" strokeDasharray={f.dash} />
            </svg>
            {f.label}, r = {f.r.toFixed(2)}
          </span>
        ))}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mt-3 text-[10px] text-[var(--muted)]">
        {[
          { q: 1, label: 'Q1 (Lowest)' },
          { q: 2, label: 'Q2' },
          { q: 3, label: 'Q3' },
          { q: 4, label: 'Q4 (Highest)' },
        ].map(({ q, label }) => (
          <span key={q} className="flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ background: QUARTILE_COLORS[q] }}
            />
            {label}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full inline-block bg-[var(--muted)]/60 ring-1 ring-[var(--ink)]/40" />
          Equity route
        </span>
      </div>
    </div>
  )
}
