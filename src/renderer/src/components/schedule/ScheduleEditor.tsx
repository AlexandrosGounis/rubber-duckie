import { formatSchedulePreview, todayDateString } from '../../../../shared/schedule'
import type { ScheduleData } from '../../../../shared/schedule'

const DAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' }
]

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)

interface ScheduleEditorProps {
  value: ScheduleData
  onChange: (s: ScheduleData) => void
}

export function ScheduleEditor({ value, onChange }: ScheduleEditorProps): React.JSX.Element {
  const setMode = (mode: 'once' | 'recurring'): void => onChange({ ...value, mode })
  const setHour = (hour: number): void => onChange({ ...value, hour })
  const setMinute = (minute: number): void => onChange({ ...value, minute })
  const setPeriod = (period: 'AM' | 'PM'): void => onChange({ ...value, period })
  const setDate = (date: string): void => onChange({ ...value, date })
  const toggleDay = (day: number): void => {
    const days = value.days.includes(day)
      ? value.days.filter((d) => d !== day)
      : [...value.days, day]
    onChange({ ...value, days })
  }

  const displayMinute = MINUTES.reduce((prev, curr) =>
    Math.abs(curr - value.minute) < Math.abs(prev - value.minute) ? curr : prev
  )

  return (
    <div className="agent-schedule">
      <div className="schedule-mode-toggle">
        <button
          type="button"
          className={`schedule-mode-btn${value.mode === 'once' ? ' selected' : ''}`}
          onClick={() => setMode('once')}
        >
          Once
        </button>
        <button
          type="button"
          className={`schedule-mode-btn${value.mode === 'recurring' ? ' selected' : ''}`}
          onClick={() => setMode('recurring')}
        >
          Recurring
        </button>
      </div>

      <div className="schedule-time-picker">
        <select
          className="time-select"
          value={value.hour}
          onChange={(e) => setHour(Number(e.target.value))}
        >
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="time-colon">:</span>
        <select
          className="time-select"
          value={displayMinute}
          onChange={(e) => setMinute(Number(e.target.value))}
        >
          {MINUTES.map((m) => (
            <option key={m} value={m}>
              {String(m).padStart(2, '0')}
            </option>
          ))}
        </select>
        <select
          className="time-select"
          value={value.period}
          onChange={(e) => setPeriod(e.target.value as 'AM' | 'PM')}
        >
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>

      {value.mode === 'once' ? (
        <div className="schedule-date-row">
          <label className="schedule-date-label">Date</label>
          <input
            type="date"
            className="schedule-date-input"
            value={value.date}
            min={todayDateString()}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      ) : (
        <div className="schedule-days">
          {DAYS.map((d) => (
            <button
              key={d.value}
              type="button"
              className={`schedule-day${value.days.includes(d.value) ? ' selected' : ''}`}
              onClick={() => toggleDay(d.value)}
            >
              {d.label}
            </button>
          ))}
        </div>
      )}

      <div className="schedule-preview">{formatSchedulePreview(value)}</div>
    </div>
  )
}
