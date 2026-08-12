/**
 * Charts — SVG-based BarChart, LineChart, PieChart.
 *
 * These are pure SVG renderers — no client-side interactivity is required for
 * the initial paint. Tooltips and hover highlight are wired through
 * useClientFunction so users can hover bars/points/slices to see values
 * without a server round-trip.
 */

import { useMemo, type WriterNode } from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { useCSS } from 'server-reactor-stdlib'
import type {
  BarChartProps,
  ChartSeries,
  LineChartProps,
  PieChartProps,
  PieChartSlice,
} from './streaming-types.js'

declare const __deps: Record<string, any>

const DEFAULT_SERIES_COLORS = [
  '#0ea5e9', '#f59e0b', '#22c55e', '#ef4444', '#8b5cf6',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
]

// ── BarChart ────────────────────────────────────────────────────────────

export function BarChart(props: BarChartProps): WriterNode {
  const {
    series,
    horizontal = false,
    stacked = false,
    width = '100%',
    height = 300,
    xAxis = {},
    yAxis = {},
    tooltips = true,
    legend = series.length > 1,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-chart{font-family:inherit;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:1rem;display:inline-block;max-width:100%}
    .stdui-stream-chart svg{display:block}
    .stdui-stream-chart-axis-label{font-size:11px;fill:#64748b}
    .stdui-stream-chart-axis-line{stroke:#e2e8f0;stroke-width:1}
    .stdui-stream-chart-grid-line{stroke:#f1f5f9;stroke-width:1;stroke-dasharray:2 2}
    .stdui-stream-chart-bar{transition:opacity .12s ease;cursor:${tooltips ? 'pointer' : 'default'}}
    .stdui-stream-chart-bar:hover{opacity:.75}
    .stdui-stream-chart-legend{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.5rem;font-size:.75rem;color:#475569}
    .stdui-stream-chart-legend-item{display:flex;align-items:center;gap:.3rem}
    .stdui-stream-chart-legend-dot{width:10px;height:10px;border-radius:2px;display:inline-block}
    .stdui-stream-chart-tooltip{position:fixed;background:#0f172a;color:#fff;padding:.3rem .5rem;border-radius:4px;font-size:.75rem;pointer-events:none;z-index:1000;opacity:0;transition:opacity .12s ease}
    .stdui-stream-chart-tooltip.visible{opacity:1}
  `, { global: true })

  const points = useMemo(() => {
    const labels = Array.from(new Set(series.flatMap(s => s.points.map(p => p.label))))
    return labels.map(label => ({
      label,
      values: series.map(s => {
        const p = s.points.find(pt => pt.label === label)
        return p ? p.value : 0
      }),
    }))
  }, [series])

  const maxVal = useMemo(() => {
    if (stacked) {
      return Math.max(1, ...points.map(p => p.values.reduce((sum, v) => sum + v, 0)))
    }
    return Math.max(1, ...points.flatMap(p => p.values))
  }, [points, stacked])

  const W = typeof width === 'number' ? width : 600
  const H = typeof height === 'number' ? height : 300
  const padding = { top: 20, right: 20, bottom: 40, left: 50 }
  const innerW = W - padding.left - padding.right
  const innerH = H - padding.top - padding.bottom
  const colors = series.map((s, i) => s.color || DEFAULT_SERIES_COLORS[i % DEFAULT_SERIES_COLORS.length])

  const handleBarHover = useClientFunction(function () {
    const evt = event as MouseEvent
    const bar = evt.currentTarget as HTMLElement
    const label = bar.getAttribute('data-label') || ''
    const seriesName = bar.getAttribute('data-series') || ''
    const value = bar.getAttribute('data-value') || ''
    const tooltipId = __deps.tooltipId
    let tooltip = document.getElementById(tooltipId)
    if (!tooltip) {
      tooltip = document.createElement('div')
      tooltip.id = tooltipId
      tooltip.className = __deps.tooltipClass
      document.body.appendChild(tooltip)
    }
    tooltip.textContent = seriesName + ' · ' + label + ' = ' + value
    tooltip.classList.add('visible')
    tooltip.style.left = (evt.clientX + 10) + 'px'
    tooltip.style.top = (evt.clientY - 28) + 'px'
  }, { tooltipId: `stdui-stream-chart-tooltip-bar-${Math.random().toString(36).slice(2, 8)}`, tooltipClass: classes['stdui-stream-chart-tooltip'] })

  const handleBarLeave = useClientFunction(function () {
    const tooltips = document.querySelectorAll('.' + __deps.tooltipClass)
    tooltips.forEach(t => t.classList.remove('visible'))
  }, { tooltipClass: classes['stdui-stream-chart-tooltip'] })

  const yTicks = 5
  const yTickValues = Array.from({ length: yTicks + 1 }, (_, i) => (maxVal * i) / yTicks)

  return (
    <div class={`${classes['stdui-stream-chart']} ${className || ''}`}>
      {style}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bar chart">
        {/* Grid + Y axis */}
        {yAxis.grid !== false && yTickValues.map((v, i) => {
          const y = padding.top + innerH - (v / maxVal) * innerH
          return <line class={classes['stdui-stream-chart-grid-line']} x1={padding.left} y1={y} x2={padding.left + innerW} y2={y} />
        })}
        {yAxis.labels !== false && yTickValues.map((v, i) => {
          const y = padding.top + innerH - (v / maxVal) * innerH
          return <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: padding.left - 6, y: y + 3, 'text-anchor': 'end' }}>{formatNumber(v)}</htmlele>
        })}
        {/* X axis line */}
        <line class={classes['stdui-stream-chart-axis-line']} x1={padding.left} y1={padding.top + innerH} x2={padding.left + innerW} y2={padding.top + innerH} />
        {/* Bars */}
        {points.map((p, i) => {
          const groupW = innerW / points.length
          const groupCenter = padding.left + i * groupW + groupW / 2
          if (stacked) {
            let cumulative = 0
            return (
              <g>
                {p.values.map((v, si) => {
                  const h = (v / maxVal) * innerH
                  const y = padding.top + innerH - (cumulative + h)
                  cumulative += h
                  return <rect
                    class={classes['stdui-stream-chart-bar']}
                    x={groupCenter - groupW / 4}
                    y={y}
                    width={groupW / 2}
                    height={Math.max(0, h)}
                    fill={colors[si]}
                    data-label={p.label}
                    data-series={series[si].name}
                    data-value={String(v)}
                    onMouseMove={handleBarHover}
                    onMouseLeave={handleBarLeave}
                  />
                })}
                {xAxis.labels !== false && (
                  <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: groupCenter, y: padding.top + innerH + 16, 'text-anchor': 'middle' }}>{p.label}</htmlele>
                )}
              </g>
            )
          }
          const barW = groupW / (series.length + 1)
          return (
            <g>
              {p.values.map((v, si) => {
                const h = (v / maxVal) * innerH
                const x = groupCenter - (series.length * barW) / 2 + si * barW
                const y = padding.top + innerH - h
                return <rect
                  class={classes['stdui-stream-chart-bar']}
                  x={x}
                  y={y}
                  width={barW * 0.9}
                  height={Math.max(0, h)}
                  fill={colors[si]}
                  data-label={p.label}
                  data-series={series[si].name}
                  data-value={String(v)}
                  onMouseMove={handleBarHover}
                  onMouseLeave={handleBarLeave}
                />
              })}
              {xAxis.labels !== false && (
                <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: groupCenter, y: padding.top + innerH + 16, 'text-anchor': 'middle' }}>{p.label}</htmlele>
              )}
            </g>
          )
        })}
        {yAxis.title && <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: -(padding.top + innerH / 2), y: 12, transform: 'rotate(-90)', 'text-anchor': 'middle' }}>{yAxis.title}</htmlele>}
        {xAxis.title && <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: padding.left + innerW / 2, y: H - 4, 'text-anchor': 'middle' }}>{xAxis.title}</htmlele>}
      </svg>
      {legend && (
        <div class={classes['stdui-stream-chart-legend']}>
          {series.map((s, i) => (
            <span class={classes['stdui-stream-chart-legend-item']}>
              <span class={classes['stdui-stream-chart-legend-dot']} style={{ background: colors[i] }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ── LineChart ───────────────────────────────────────────────────────────

export function LineChart(props: LineChartProps): WriterNode {
  const {
    series,
    smooth = true,
    showPoints = true,
    area = false,
    width = '100%',
    height = 300,
    xAxis = {},
    yAxis = {},
    tooltips = true,
    legend = series.length > 1,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-chart{font-family:inherit;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:1rem;display:inline-block;max-width:100%}
    .stdui-stream-chart svg{display:block}
    .stdui-stream-chart-axis-label{font-size:11px;fill:#64748b}
    .stdui-stream-chart-axis-line{stroke:#e2e8f0;stroke-width:1}
    .stdui-stream-chart-grid-line{stroke:#f1f5f9;stroke-width:1;stroke-dasharray:2 2}
    .stdui-stream-chart-line{fill:none;stroke-width:2;transition:opacity .12s ease}
    .stdui-stream-chart-area{opacity:.15}
    .stdui-stream-chart-point{cursor:${tooltips ? 'pointer' : 'default'};transition:r .12s ease}
    .stdui-stream-chart-point:hover{r:5}
    .stdui-stream-chart-legend{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.5rem;font-size:.75rem;color:#475569}
    .stdui-stream-chart-legend-item{display:flex;align-items:center;gap:.3rem}
    .stdui-stream-chart-legend-dot{width:10px;height:10px;border-radius:999px;display:inline-block}
    .stdui-stream-chart-tooltip{position:fixed;background:#0f172a;color:#fff;padding:.3rem .5rem;border-radius:4px;font-size:.75rem;pointer-events:none;z-index:1000;opacity:0;transition:opacity .12s ease}
    .stdui-stream-chart-tooltip.visible{opacity:1}
  `, { global: true })

  const labels = useMemo(() => {
    return Array.from(new Set(series.flatMap(s => s.points.map(p => p.label))))
  }, [series])

  const maxVal = useMemo(() => Math.max(1, ...series.flatMap(s => s.points.map(p => p.value))), [series])
  const colors = series.map((s, i) => s.color || DEFAULT_SERIES_COLORS[i % DEFAULT_SERIES_COLORS.length])

  const W = typeof width === 'number' ? width : 600
  const H = typeof height === 'number' ? height : 300
  const padding = { top: 20, right: 20, bottom: 40, left: 50 }
  const innerW = W - padding.left - padding.right
  const innerH = H - padding.top - padding.bottom

  const pointX = (i: number) => padding.left + (labels.length <= 1 ? innerW / 2 : (i / (labels.length - 1)) * innerW)
  const pointY = (v: number) => padding.top + innerH - (v / maxVal) * innerH

  const paths = useMemo(() => series.map(s => {
    const pts = labels.map((label, i) => {
      const p = s.points.find(pt => pt.label === label)
      return { x: pointX(i), y: pointY(p ? p.value : 0), value: p ? p.value : 0, label }
    })
    let d = ''
    if (smooth && pts.length > 1) {
      d = `M ${pts[0].x} ${pts[0].y}`
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1]
        const curr = pts[i]
        const cx1 = prev.x + (curr.x - prev.x) / 3
        const cy1 = prev.y
        const cx2 = curr.x - (curr.x - prev.x) / 3
        const cy2 = curr.y
        d += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${curr.x} ${curr.y}`
      }
    } else {
      d = pts.map(p => `${p.x} ${p.y}`).join(' ')
      d = pts.length ? `M ${d}` : ''
    }
    return { d, pts }
  }), [series, labels, smooth, maxVal])

  const handlePointHover = useClientFunction(function () {
    const evt = event as MouseEvent
    const point = evt.currentTarget as HTMLElement
    const label = point.getAttribute('data-label') || ''
    const seriesName = point.getAttribute('data-series') || ''
    const value = point.getAttribute('data-value') || ''
    const tooltipId = __deps.tooltipId
    let tooltip = document.getElementById(tooltipId)
    if (!tooltip) {
      tooltip = document.createElement('div')
      tooltip.id = tooltipId
      tooltip.className = __deps.tooltipClass
      document.body.appendChild(tooltip)
    }
    tooltip.textContent = seriesName + ' · ' + label + ' = ' + value
    tooltip.classList.add('visible')
    tooltip.style.left = (evt.clientX + 10) + 'px'
    tooltip.style.top = (evt.clientY - 28) + 'px'
  }, { tooltipId: `stdui-stream-chart-tooltip-line-${Math.random().toString(36).slice(2, 8)}`, tooltipClass: classes['stdui-stream-chart-tooltip'] })

  const handlePointLeave = useClientFunction(function () {
    const tooltips = document.querySelectorAll('.' + __deps.tooltipClass)
    tooltips.forEach(t => t.classList.remove('visible'))
  }, { tooltipClass: classes['stdui-stream-chart-tooltip'] })

  const yTicks = 5
  const yTickValues = Array.from({ length: yTicks + 1 }, (_, i) => (maxVal * i) / yTicks)

  return (
    <div class={`${classes['stdui-stream-chart']} ${className || ''}`}>
      {style}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Line chart">
        {/* Grid + Y axis */}
        {yAxis.grid !== false && yTickValues.map((v, i) => {
          const y = pointY(v)
          return <line class={classes['stdui-stream-chart-grid-line']} x1={padding.left} y1={y} x2={padding.left + innerW} y2={y} />
        })}
        {yAxis.labels !== false && yTickValues.map((v, i) => {
          const y = pointY(v)
          return <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: padding.left - 6, y: y + 3, 'text-anchor': 'end' }}>{formatNumber(v)}</htmlele>
        })}
        <line class={classes['stdui-stream-chart-axis-line']} x1={padding.left} y1={padding.top + innerH} x2={padding.left + innerW} y2={padding.top + innerH} />
        {/* Lines + areas + points */}
        {paths.map((path, si) => (
          <g>
            {area && (
              <path
                class={`${classes['stdui-stream-chart-line']} ${classes['stdui-stream-chart-area']}`}
                d={`${path.d} L ${path.pts[path.pts.length - 1].x} ${padding.top + innerH} L ${path.pts[0].x} ${padding.top + innerH} Z`}
                fill={colors[si]}
                stroke="none"
              />
            )}
            <path class={classes['stdui-stream-chart-line']} d={path.d} stroke={colors[si]} />
            {showPoints && path.pts.map((p, pi) => (
              <circle
                class={classes['stdui-stream-chart-point']}
                cx={p.x}
                cy={p.y}
                r={3}
                fill={colors[si]}
                data-label={p.label}
                data-series={series[si].name}
                data-value={String(p.value)}
                onMouseMove={handlePointHover}
                onMouseLeave={handlePointLeave}
              />
            ))}
          </g>
        ))}
        {/* X axis labels */}
        {xAxis.labels !== false && labels.map((label, i) => (
          <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: pointX(i), y: padding.top + innerH + 16, 'text-anchor': 'middle' }}>{label}</htmlele>
        ))}
        {yAxis.title && <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: -(padding.top + innerH / 2), y: 12, transform: 'rotate(-90)', 'text-anchor': 'middle' }}>{yAxis.title}</htmlele>}
        {xAxis.title && <htmlele tag="text" props={{ class: classes['stdui-stream-chart-axis-label'], x: padding.left + innerW / 2, y: H - 4, 'text-anchor': 'middle' }}>{xAxis.title}</htmlele>}
      </svg>
      {legend && (
        <div class={classes['stdui-stream-chart-legend']}>
          {series.map((s, i) => (
            <span class={classes['stdui-stream-chart-legend-item']}>
              <span class={classes['stdui-stream-chart-legend-dot']} style={{ background: colors[i] }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ── PieChart ────────────────────────────────────────────────────────────

export function PieChart(props: PieChartProps): WriterNode {
  const {
    slices,
    donut = false,
    innerRadius = 0.55,
    labels = true,
    legend = true,
    tooltips = true,
    width = '100%',
    height = 300,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-chart{font-family:inherit;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:1rem;display:inline-block;max-width:100%}
    .stdui-stream-chart svg{display:block}
    .stdui-stream-chart-slice{transition:opacity .12s ease,transform .12s ease;cursor:${tooltips ? 'pointer' : 'default'};transform-origin:center}
    .stdui-stream-chart-slice:hover{opacity:.85;transform:scale(1.03)}
    .stdui-stream-chart-slice-label{font-size:11px;fill:#0f172a;font-weight:600;pointer-events:none}
    .stdui-stream-chart-legend{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.5rem;font-size:.75rem;color:#475569}
    .stdui-stream-chart-legend-item{display:flex;align-items:center;gap:.3rem}
    .stdui-stream-chart-legend-dot{width:10px;height:10px;border-radius:2px;display:inline-block}
    .stdui-stream-chart-tooltip{position:fixed;background:#0f172a;color:#fff;padding:.3rem .5rem;border-radius:4px;font-size:.75rem;pointer-events:none;z-index:1000;opacity:0;transition:opacity .12s ease}
    .stdui-stream-chart-tooltip.visible{opacity:1}
  `, { global: true })

  const total = useMemo(() => slices.reduce((sum, s) => sum + Math.max(0, s.value), 0), [slices]) || 1
  const colors = slices.map((s, i) => s.color || DEFAULT_SERIES_COLORS[i % DEFAULT_SERIES_COLORS.length])

  const W = typeof width === 'number' ? width : 320
  const H = typeof height === 'number' ? height : 300
  const cx = W / 2
  const cy = H / 2
  const r = Math.min(W, H) / 2 - 20
  const rInner = donut ? r * innerRadius : 0

  const handleSliceHover = useClientFunction(function () {
    const evt = event as MouseEvent
    const slice = evt.currentTarget as HTMLElement
    const label = slice.getAttribute('data-label') || ''
    const value = slice.getAttribute('data-value') || ''
    const tooltipId = __deps.tooltipId
    let tooltip = document.getElementById(tooltipId)
    if (!tooltip) {
      tooltip = document.createElement('div')
      tooltip.id = tooltipId
      tooltip.className = __deps.tooltipClass
      document.body.appendChild(tooltip)
    }
    tooltip.textContent = label + ' = ' + value + ' (' + Math.round((Number(value) / Number(__deps.total)) * 100) + '%)'
    tooltip.classList.add('visible')
    tooltip.style.left = (evt.clientX + 10) + 'px'
    tooltip.style.top = (evt.clientY - 28) + 'px'
  }, { tooltipId: `stdui-stream-chart-tooltip-pie-${Math.random().toString(36).slice(2, 8)}`, tooltipClass: classes['stdui-stream-chart-tooltip'], total: String(total) })

  const handleSliceLeave = useClientFunction(function () {
    const tooltips = document.querySelectorAll('.' + __deps.tooltipClass)
    tooltips.forEach(t => t.classList.remove('visible'))
  }, { tooltipClass: classes['stdui-stream-chart-tooltip'] })

  let cumulativeAngle = -Math.PI / 2 // start at top
  const arcs = slices.map((s, i) => {
    const angle = (Math.max(0, s.value) / total) * 2 * Math.PI
    const startAngle = cumulativeAngle
    const endAngle = cumulativeAngle + angle
    cumulativeAngle = endAngle
    const x1 = cx + r * Math.cos(startAngle)
    const y1 = cy + r * Math.sin(startAngle)
    const x2 = cx + r * Math.cos(endAngle)
    const y2 = cy + r * Math.sin(endAngle)
    const x1i = cx + rInner * Math.cos(startAngle)
    const y1i = cy + rInner * Math.sin(startAngle)
    const x2i = cx + rInner * Math.cos(endAngle)
    const y2i = cy + rInner * Math.sin(endAngle)
    const largeArc = angle > Math.PI ? 1 : 0
    let d: string
    if (donut) {
      d = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${x2i} ${y2i} A ${rInner} ${rInner} 0 ${largeArc} 0 ${x1i} ${y1i} Z`
    } else {
      d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`
    }
    const midAngle = (startAngle + endAngle) / 2
    const labelR = donut ? (r + rInner) / 2 : r * 0.65
    const lx = cx + labelR * Math.cos(midAngle)
    const ly = cy + labelR * Math.sin(midAngle)
    const pct = Math.round((Math.max(0, s.value) / total) * 100)
    return { d, lx, ly, pct, color: colors[i], label: s.label, value: s.value }
  })

  return (
    <div class={`${classes['stdui-stream-chart']} ${className || ''}`}>
      {style}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Pie chart">
        {arcs.map((arc, i) => (
          <g>
            <path
              class={classes['stdui-stream-chart-slice']}
              d={arc.d}
              fill={arc.color}
              data-label={arc.label}
              data-value={String(arc.value)}
              onMouseMove={handleSliceHover}
              onMouseLeave={handleSliceLeave}
            />
            {labels && arc.pct >= 5 && (
              <htmlele tag="text" props={{ class: classes['stdui-stream-chart-slice-label'], x: arc.lx, y: arc.ly, 'text-anchor': 'middle', dy: '.35em' }}>
                {arc.pct}%
              </htmlele>
            )}
          </g>
        ))}
      </svg>
      {legend && (
        <div class={classes['stdui-stream-chart-legend']}>
          {slices.map((s, i) => (
            <span class={classes['stdui-stream-chart-legend-item']}>
              <span class={classes['stdui-stream-chart-legend-dot']} style={{ background: colors[i] }} />
              {s.label} ({String(s.value)})
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0'
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (Math.abs(n) >= 1_000) return (n / 1_000).toFixed(1) + 'k'
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}
