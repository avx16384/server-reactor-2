/**
 * Date & Time pickers — server-rendered interactive pickers.
 *
 * DatePicker shows a calendar popup. Month navigation is query-backed via
 * __rc.patch() so the same Partial island re-renders with the new visible
 * month. Day selection uses the sidecar mechanism (useAction) when an
 * onChange handler is provided.
 *
 * TimePicker uses up/down buttons. Hour and minute increments go through the
 * sidecar (useAction). The two numeric buttons also patch the query params
 * so the visible value persists across refreshes.
 */

import {
  useAction,
  useIsland,
  useSimpleRequest,
  useTriggerQueryPatch,
  type WriterNode,
} from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { DatePickerProps, TimePickerProps } from './types.js'

type DatePickerBodyProps = DatePickerProps & { __partialPath: string }
type TimePickerBodyProps = TimePickerProps & { __partialPath: string }

// ── Date helpers ──────────────────────────────────────────────────────

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function parseIsoDate(value?: string): { y: number; m: number; d: number } | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

function parseYearMonth(value?: string): { y: number; m: number } | null {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})/.exec(value)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]) }
}

/** Returns the day-of-week (Mon=0..Sun=6) for the given date. */
function weekdayMon0(y: number, m: number, d: number): number {
  // JS Date uses Sun=0..Sat=6. Convert to Mon=0..Sun=6.
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return (w + 6) % 7
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`
}

// ── DatePicker ─────────────────────────────────────────────────────────

/**
 * DatePicker — calendar popup with month navigation.
 *
 * The visible month is query-backed (`<name>_month` = YYYY-MM). Day selection
 * patches the value query param (`<name>`) and triggers an optional onChange
 * sidecar handler. Both patches go through __rc.patch() so the calendar
 * Partial island refreshes without a full page reload.
 */
export function DatePicker(props: DatePickerProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/datepicker/${encodeURIComponent(props.name)}`
  useIsland(partialPath, {
    render: () => <DatePickerBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <DatePickerBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function DatePickerBody(props: DatePickerBodyProps): WriterNode {
  const { name, label, disabled, className } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const valueParam = props.queryParam || name
  const monthParam = props.monthParam || `${name}_month`
  const pp = `, '${props.__partialPath}'`

  // Resolve visible month: query > value > today
  const today = new Date()
  const todayYM = { y: today.getUTCFullYear(), m: today.getUTCMonth() + 1 }
  const fromQuery = parseYearMonth(query[monthParam] as string)
  const fromValue = parseIsoDate(props.value)
  const initialYM = fromQuery || (fromValue ? { y: fromValue.y, m: fromValue.m } : todayYM)
  let visibleY = initialYM.y
  let visibleM = initialYM.m
  // Clamp month into 1..12, rolling the year as needed.
  while (visibleM < 1) { visibleM += 12; visibleY -= 1 }
  while (visibleM > 12) { visibleM -= 12; visibleY += 1 }

  // Selected date: query > prop
  const selectedFromQuery = query[valueParam] as string | undefined
  const selectedValue = selectedFromQuery || props.value || ''

  // Sidecar handler for selection — server-side onChange + query patch.
  // The day cells invoke __rc('h_d', iso, partialPath) below; the runtime
  // resolves h_d to this handler via the useAction() registration.
  const selectHandler = useAction((iso: any) => {
    const value = String(iso || '')
    patchQuery({ [valueParam]: value })
    if (props.onChange) return props.onChange(value)
  })

  // Previous / next visible month targets (purely query-driven).
  const prevM = visibleM === 1 ? 12 : visibleM - 1
  const prevY = visibleM === 1 ? visibleY - 1 : visibleY
  const nextM = visibleM === 12 ? 1 : visibleM + 1
  const nextY = visibleM === 12 ? visibleY + 1 : visibleY
  const prevMonthScript = `__rc.patch({${JSON.stringify(monthParam)}: ${JSON.stringify(`${prevY}-${pad2(prevM)}`)}}${pp})`
  const nextMonthScript = `__rc.patch({${JSON.stringify(monthParam)}: ${JSON.stringify(`${nextY}-${pad2(nextM)}`)}}${pp})`

  // Build the calendar grid (Mon-first; pad to 6×7 cells).
  const firstWeekday = weekdayMon0(visibleY, visibleM, 1)
  const totalDays = daysInMonth(visibleY, visibleM)
  const cells: Array<{ d: number | null; iso: string | null }> = []
  for (let i = 0; i < firstWeekday; i++) cells.push({ d: null, iso: null })
  for (let d = 1; d <= totalDays; d++) {
    cells.push({ d, iso: toIsoDate(visibleY, visibleM, d) })
  }
  while (cells.length % 7 !== 0) cells.push({ d: null, iso: null })

  const minIso = props.min
  const maxIso = props.max
  function isOutOfRange(iso: string | null): boolean {
    if (!iso) return true
    if (minIso && iso < minIso) return true
    if (maxIso && iso > maxIso) return true
    return false
  }

  // The select handler is rendered as `__rc('h_d', iso, partialPath)` on each
  // day cell. The runtime allocates the handler id when useAction() is called;
  // we attach a hidden anchor with data-sidecar-handler so the JSX runtime can
  // emit the proper handler id without the click handler living on every cell.
  return (
    <div class={`stdui-datepicker ${className || ''}`}>
      {label && <label for={name} class="stdui-label">{label}</label>}
      <input
        type="text"
        name={name}
        id={name}
        value={selectedValue}
        readonly={!!props.onChange}
        disabled={disabled}
        class="stdui-input stdui-datepicker-input"
        placeholder="YYYY-MM-DD"
      />
      <div class="stdui-datepicker-popup" role="dialog" aria-label="Pick a date">
        <div class="stdui-datepicker-header">
          <button
            type="button"
            class="stdui-datepicker-nav"
            aria-label="Previous month"
            onclick={prevMonthScript}
          >‹</button>
          <span class="stdui-datepicker-month">{MONTH_NAMES[visibleM - 1]} {visibleY}</span>
          <button
            type="button"
            class="stdui-datepicker-nav"
            aria-label="Next month"
            onclick={nextMonthScript}
          >›</button>
        </div>
        <table class="stdui-datepicker-table" role="grid">
          <thead>
            <tr>{WEEKDAY_LABELS.map(d => <th scope="col">{d}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: cells.length / 7 }).map((_, weekIdx) => (
              <tr>
                {cells.slice(weekIdx * 7, weekIdx * 7 + 7).map((cell) => {
                  if (cell.d === null || cell.iso === null) {
                    return <td class="stdui-datepicker-empty" />
                  }
                  const isSelected = selectedValue === cell.iso
                  const outOfRange = isOutOfRange(cell.iso)
                  // Day selection goes through the sidecar handler so the
                  // server-side onChange fires before the partial refresh.
                  return (
                    <td
                      class={`stdui-datepicker-day${isSelected ? ' stdui-datepicker-day-selected' : ''}${outOfRange ? ' stdui-datepicker-day-disabled' : ''}`}
                      role="gridcell"
                      onClick={outOfRange ? undefined : () => selectHandler(cell.iso)}
                    >
                      {cell.d}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── TimePicker ─────────────────────────────────────────────────────────

function parseTime(value?: string): { h: number; m: number } | null {
  if (!value) return null
  const m = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!m) return null
  return { h: Math.min(23, Math.max(0, Number(m[1]))), m: Math.min(59, Math.max(0, Number(m[2]))) }
}

function padTime(h: number, m: number): string {
  return `${pad2(h)}:${pad2(m)}`
}

/**
 * TimePicker — hour:minute selector with up/down buttons.
 *
 * Increments go through the sidecar (useAction) when onChange is provided,
 * and patch the query param (`<name>`) so the visible value persists.
 */
export function TimePicker(props: TimePickerProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/timepicker/${encodeURIComponent(props.name)}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <TimePickerBody {...props} __partialPath={partialPath} /> })
  }
  const el = <TimePickerBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function TimePickerBody(props: TimePickerBodyProps): WriterNode {
  const { name, label, disabled, className, step = 1, minHour = 0, maxHour = 23 } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const valueParam = name

  const fromQuery = query[valueParam] as string | undefined
  const parsed = parseTime(fromQuery || props.value)
  const h = parsed ? parsed.h : 0
  const m = parsed ? parsed.m : 0

  const changeHandler = useAction((next: any) => {
    const value = String(next || '')
    patchQuery({ [valueParam]: value })
    if (props.onChange) return props.onChange(value)
  })

  function bumpHour(delta: number): void {
    let next = h + delta
    if (next < minHour) next = minHour
    if (next > maxHour) next = maxHour
    changeHandler(padTime(next, m))
  }
  function bumpMinute(delta: number): void {
    let next = m + delta * step
    while (next >= 60) next -= 60
    while (next < 0) next += 60
    changeHandler(padTime(h, next))
  }

  const hourDecDisabled = !!disabled || h <= minHour
  const hourIncDisabled = !!disabled || h >= maxHour

  return (
    <div class={`stdui-field ${className || ''}`}>
      {label && <label for={name} class="stdui-label">{label}</label>}
      <div class="stdui-timepicker">
        <div class="stdui-timepicker-col">
          <button
            type="button"
            class="stdui-timepicker-btn"
            disabled={hourIncDisabled}
            aria-label="Increase hour"
            onClick={() => bumpHour(1)}
          >▲</button>
          <input
            type="text"
            name={`${name}_h`}
            class="stdui-timepicker-input"
            value={pad2(h)}
            readonly
            disabled={disabled}
            aria-label="Hour"
          />
          <button
            type="button"
            class="stdui-timepicker-btn"
            disabled={hourDecDisabled}
            aria-label="Decrease hour"
            onClick={() => bumpHour(-1)}
          >▼</button>
        </div>
        <span class="stdui-timepicker-sep">:</span>
        <div class="stdui-timepicker-col">
          <button
            type="button"
            class="stdui-timepicker-btn"
            disabled={disabled}
            aria-label="Increase minute"
            onClick={() => bumpMinute(1)}
          >▲</button>
          <input
            type="text"
            name={`${name}_m`}
            class="stdui-timepicker-input"
            value={pad2(m)}
            readonly
            disabled={disabled}
            aria-label="Minute"
          />
          <button
            type="button"
            class="stdui-timepicker-btn"
            disabled={disabled}
            aria-label="Decrease minute"
            onClick={() => bumpMinute(-1)}
          >▼</button>
        </div>
        <input type="hidden" name={name} value={padTime(h, m)} />
      </div>
    </div>
  )
}
