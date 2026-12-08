import { CalendarDays, Clock3, Target } from 'lucide-react'

const SAMPLE_WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const SAMPLE_DAYS: Array<{ day: number; state: 'done' | 'active' | 'none' }> = [
  { day: 1, state: 'done' },
  { day: 2, state: 'done' },
  { day: 3, state: 'done' },
  { day: 4, state: 'done' },
  { day: 5, state: 'done' },
  { day: 6, state: 'none' },
  { day: 7, state: 'none' },
  { day: 8, state: 'done' },
  { day: 9, state: 'done' },
  { day: 10, state: 'active' },
  { day: 11, state: 'none' },
  { day: 12, state: 'none' },
  { day: 13, state: 'none' },
  { day: 14, state: 'none' },
]

export function WelcomeProductPreview() {
  return (
    <aside
      className="welcome-preview"
      aria-label="Illustrative TimeInamo workspace preview using sample values"
    >
      <div className="welcome-preview__frame">
        <div className="welcome-preview__topbar">
          <span className="welcome-preview__tag">Illustrative preview</span>
          <span className="welcome-preview__meta">Sample workspace data</span>
        </div>

        <div className="welcome-preview__timer">
          <div className="welcome-preview__timer-head">
            <span>
              <Clock3 aria-hidden="true" /> Current workday
            </span>
            <span className="welcome-preview__pill">Active</span>
          </div>
          <p className="welcome-preview__clock" aria-hidden="true">
            06:42:15
          </p>
          <p className="welcome-preview__sub">Time In 8:00 AM · 30m unpaid break</p>
        </div>

        <div className="welcome-preview__lower">
          <div className="welcome-preview__calendar">
            <div className="welcome-preview__mini-head">
              <CalendarDays aria-hidden="true" />
              <span>Attendance calendar</span>
            </div>
            <div className="welcome-preview__weekdays" aria-hidden="true">
              {SAMPLE_WEEKDAYS.map((day, index) => (
                <span key={`${day}-${index}`}>{day}</span>
              ))}
            </div>
            <div className="welcome-preview__days" aria-hidden="true">
              {SAMPLE_DAYS.map((cell) => (
                <span
                  key={cell.day}
                  className={`welcome-preview__day welcome-preview__day--${cell.state}`}
                >
                  {cell.day}
                </span>
              ))}
            </div>
          </div>

          <div className="welcome-preview__progress">
            <div className="welcome-preview__mini-head">
              <Target aria-hidden="true" />
              <span>OJT progress</span>
            </div>
            <p className="welcome-preview__hours">264h / 400h</p>
            <div className="welcome-preview__bar" aria-hidden="true">
              <span style={{ width: '66%' }} />
            </div>
            <p className="welcome-preview__sub">66% complete · 136h remaining</p>
          </div>
        </div>
      </div>
    </aside>
  )
}
