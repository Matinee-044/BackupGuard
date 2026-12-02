import { useState } from 'react'
import {
  CalendarClock,
  Clock3,
  CalendarDays,
  CheckCircle2,
  PauseCircle,
  Settings2,
  Plus,
  Pencil,
  Play,
  Pause,
  Trash2,
  X,
  Server,
} from 'lucide-react'

const STORAGE_KEY = 'backupGuard.schedules'
const allowedDays = [4, 0]
const sourceOptions = [
  'All Sources',
  'INET Server',
  'HQ Server 1',
  'HQ Server 2',
  'Cloud Backup',
]
const dayLabels = {
  0: 'Sunday',
  4: 'Thursday',
}

function createDefaultSchedules() {
  return [
    {
      id: 'default-thursday',
      dayOfWeek: 4,
      time: '23:00',
      source: 'All Sources',
      status: 'Active',
    },
    {
      id: 'default-sunday',
      dayOfWeek: 0,
      time: '23:00',
      source: 'All Sources',
      status: 'Active',
    },
  ]
}

function isValidSchedule(schedule) {
  return (
    schedule &&
    (typeof schedule.id === 'string' || typeof schedule.id === 'number') &&
    allowedDays.includes(Number(schedule.dayOfWeek)) &&
    typeof schedule.time === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.time) &&
    sourceOptions.includes(schedule.source) &&
    ['Active', 'Paused'].includes(schedule.status)
  )
}

function loadSchedules() {
  try {
    const storedSchedules = window.localStorage.getItem(STORAGE_KEY)

    if (storedSchedules === null) {
      return { schedules: createDefaultSchedules(), error: '' }
    }

    const schedules = JSON.parse(storedSchedules)

    if (!Array.isArray(schedules) || !schedules.every(isValidSchedule)) {
      throw new Error('Stored schedule configuration has an invalid format.')
    }

    return {
      schedules: schedules.map((schedule) => ({
        ...schedule,
        dayOfWeek: Number(schedule.dayOfWeek),
      })),
      error: '',
    }
  } catch (error) {
    console.error('Unable to load schedule configuration.', error)
    return {
      schedules: createDefaultSchedules(),
      error: 'Saved schedules could not be loaded. You can configure them again.',
    }
  }
}

function createEmptyForm() {
  return {
    dayOfWeek: '4',
    time: '23:00',
    source: 'All Sources',
  }
}

function getNextRun(schedule, now = new Date()) {
  if (schedule.status !== 'Active') {
    return null
  }

  const [hours, minutes] = schedule.time.split(':').map(Number)
  const nextRun = new Date(now)
  nextRun.setHours(hours, minutes, 0, 0)

  const daysUntilScheduledDay =
    (schedule.dayOfWeek - nextRun.getDay() + 7) % 7
  nextRun.setDate(nextRun.getDate() + daysUntilScheduledDay)

  if (nextRun <= now) {
    nextRun.setDate(nextRun.getDate() + 7)
  }

  return nextRun
}

function formatNextRun(date) {
  if (!date) {
    return 'Paused'
  }

  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function BackupSchedule() {
  const [scheduleState, setScheduleState] = useState(loadSchedules)
  const [form, setForm] = useState(createEmptyForm)
  const [editingId, setEditingId] = useState(null)
  const [deleteCandidateId, setDeleteCandidateId] = useState(null)
  const [message, setMessage] = useState('')
  const [validationError, setValidationError] = useState('')

  const { schedules } = scheduleState
  const activeCount = schedules.filter(
    (schedule) => schedule.status === 'Active'
  ).length
  const now = new Date()
  const deleteCandidate = schedules.find(
    (schedule) => schedule.id === deleteCandidateId
  )

  function persistSchedules(updatedSchedules, successMessage) {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(updatedSchedules)
      )
    } catch (error) {
      console.error('Unable to save schedule configuration.', error)
      setScheduleState((previous) => ({
        ...previous,
        error: 'Schedules could not be saved in this browser.',
      }))
      setMessage('')
      return false
    }

    setScheduleState({ schedules: updatedSchedules, error: '' })
    setMessage(successMessage)
    return true
  }

  function resetForm() {
    setForm(createEmptyForm())
    setEditingId(null)
    setValidationError('')
  }

  function handleSubmit(event) {
    event.preventDefault()

    const dayOfWeek = Number(form.dayOfWeek)

    if (!allowedDays.includes(dayOfWeek)) {
      setValidationError('Choose Thursday or Sunday for the weekly schedule.')
      return
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) {
      setValidationError('Choose a valid scan time.')
      return
    }

    if (!sourceOptions.includes(form.source)) {
      setValidationError('Choose a valid backup source.')
      return
    }

    const updatedSchedule = {
      id: editingId ?? `schedule-${Date.now()}`,
      dayOfWeek,
      time: form.time,
      source: form.source,
      status:
        schedules.find((schedule) => schedule.id === editingId)?.status ??
        'Active',
    }
    const updatedSchedules = editingId
      ? schedules.map((schedule) =>
          schedule.id === editingId ? updatedSchedule : schedule
        )
      : [...schedules, updatedSchedule]
    const successMessage = editingId
      ? 'Schedule updated in this browser only.'
      : 'Schedule added in this browser only.'

    if (persistSchedules(updatedSchedules, successMessage)) {
      resetForm()
      setDeleteCandidateId(null)
    }
  }

  function startEditing(schedule) {
    setForm({
      dayOfWeek: String(schedule.dayOfWeek),
      time: schedule.time,
      source: schedule.source,
    })
    setEditingId(schedule.id)
    setValidationError('')
    setMessage('')
    setDeleteCandidateId(null)
  }

  function toggleSchedule(schedule) {
    const updatedSchedules = schedules.map((current) =>
      current.id === schedule.id
        ? {
            ...current,
            status: current.status === 'Active' ? 'Paused' : 'Active',
          }
        : current
    )
    const nextStatus =
      schedule.status === 'Active' ? 'Paused' : 'Active'

    persistSchedules(
      updatedSchedules,
      `Schedule ${nextStatus.toLowerCase()} in this browser only.`
    )
  }

  function confirmDelete() {
    if (!deleteCandidate) {
      return
    }

    const updatedSchedules = schedules.filter(
      (schedule) => schedule.id !== deleteCandidate.id
    )

    if (
      persistSchedules(
        updatedSchedules,
        'Schedule deleted from this browser.'
      )
    ) {
      if (editingId === deleteCandidate.id) {
        resetForm()
      }
      setDeleteCandidateId(null)
    }
  }

  return (
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup Schedule</h1>
          <p>
            Configure the company&apos;s weekly backup verification schedule.
          </p>
        </div>

        <div className="schedule-page-label">
          <CalendarClock size={17} />
          <span>Schedule Management</span>
        </div>
      </div>

      <section className="schedule-summary">
        <div className="schedule-summary-card">
          <div className="schedule-summary-icon blue">
            <CalendarDays size={21} />
          </div>
          <div>
            <span>Total Schedules</span>
            <strong>{schedules.length}</strong>
          </div>
        </div>

        <div className="schedule-summary-card">
          <div className="schedule-summary-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Active Schedules</span>
            <strong>{activeCount}</strong>
          </div>
        </div>

        <div className="schedule-summary-card">
          <div className="schedule-summary-icon orange">
            <PauseCircle size={21} />
          </div>
          <div>
            <span>Paused Schedules</span>
            <strong>{schedules.length - activeCount}</strong>
          </div>
        </div>
      </section>

      <section className="dashboard-panel schedule-settings-panel">
        <div className="panel-heading">
          <div>
            <h2>Weekly Backup Check</h2>
            <p>Set the check day, start time, and backup source.</p>
          </div>

          <div className="auto-scan-toggle schedule-frontend-label">
            <Settings2 size={17} />
            <span>Frontend configuration only</span>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="schedule-form-grid">
            <div className="schedule-field">
              <label htmlFor="schedule-day">Check Day</label>
              <select
                id="schedule-day"
                value={form.dayOfWeek}
                onChange={(event) => {
                  setForm((previous) => ({
                    ...previous,
                    dayOfWeek: event.target.value,
                  }))
                  setValidationError('')
                }}
              >
                <option value="4">Thursday</option>
                <option value="0">Sunday</option>
              </select>
            </div>

            <div className="schedule-field">
              <label htmlFor="schedule-time">Start Time</label>
              <div className="schedule-input-icon">
                <Clock3 size={17} />
                <input
                  id="schedule-time"
                  type="time"
                  value={form.time}
                  onChange={(event) => {
                    setForm((previous) => ({
                      ...previous,
                      time: event.target.value,
                    }))
                    setValidationError('')
                  }}
                  required
                />
              </div>
            </div>

            <div className="schedule-field">
              <label htmlFor="schedule-source">Backup Source</label>
              <select
                id="schedule-source"
                value={form.source}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    source: event.target.value,
                  }))
                }
              >
                {sourceOptions.map((source) => (
                  <option key={source}>{source}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="schedule-form-footer">
            <p>
              <Settings2 size={15} />
              Settings are saved in this browser only.
            </p>

            <div className="schedule-form-actions">
              {editingId !== null && (
                <button
                  type="button"
                  className="schedule-cancel-button"
                  onClick={resetForm}
                >
                  <X size={15} />
                  Cancel Edit
                </button>
              )}
              <button type="submit" className="schedule-add-button">
                {editingId !== null ? (
                  <Pencil size={16} />
                ) : (
                  <Plus size={17} />
                )}
                {editingId !== null ? 'Save Changes' : 'Add Schedule'}
              </button>
            </div>
          </div>
        </form>

        {validationError && (
          <div className="schedule-error-message" role="alert">
            {validationError}
          </div>
        )}

        {message && (
          <div className="schedule-success-message" role="status">
            <CheckCircle2 size={16} />
            {message}
          </div>
        )}

        {scheduleState.error && (
          <div className="schedule-error-message" role="alert">
            {scheduleState.error}
          </div>
        )}
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h2>Scheduled Tasks</h2>
            <p>Review and manage the saved weekly checks.</p>
          </div>

          <span className="schedule-record-count">
            {schedules.length} Schedules
          </span>
        </div>

        {deleteCandidate && (
          <div className="schedule-delete-confirmation" role="alert">
            <span>
              Delete the {dayLabels[deleteCandidate.dayOfWeek]} schedule?
            </span>
            <button
              type="button"
              className="schedule-delete-confirm-button"
              onClick={confirmDelete}
            >
              Confirm Delete
            </button>
            <button
              type="button"
              className="schedule-cancel-button"
              onClick={() => setDeleteCandidateId(null)}
            >
              Cancel
            </button>
          </div>
        )}

        <div className="table-wrapper">
          <table className="backup-table schedule-table">
            <thead>
              <tr>
                <th>Check Day</th>
                <th>Frequency</th>
                <th>Time</th>
                <th>Backup Source</th>
                <th>Status</th>
                <th>Next Scheduled Run</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {schedules.length > 0 ? (
                schedules.map((schedule) => (
                  <tr key={schedule.id}>
                    <td>
                      <div className="schedule-name-cell">
                        <div className="schedule-task-icon">
                          <CalendarDays size={17} />
                        </div>
                        <strong>{dayLabels[schedule.dayOfWeek]}</strong>
                      </div>
                    </td>
                    <td>Weekly</td>
                    <td>{schedule.time}</td>
                    <td>{schedule.source}</td>
                    <td>
                      <span
                        className={`schedule-status ${schedule.status.toLowerCase()}`}
                      >
                        <span />
                        {schedule.status}
                      </span>
                    </td>
                    <td className="schedule-next-run">
                      {formatNextRun(getNextRun(schedule, now))}
                    </td>
                    <td>
                      <div className="schedule-row-actions">
                        <button
                          type="button"
                          className="schedule-action-button"
                          onClick={() => startEditing(schedule)}
                        >
                          <Pencil size={14} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="schedule-action-button"
                          onClick={() => toggleSchedule(schedule)}
                        >
                          {schedule.status === 'Active' ? (
                            <Pause size={14} />
                          ) : (
                            <Play size={14} />
                          )}
                          {schedule.status === 'Active' ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="schedule-action-button schedule-delete-button"
                          onClick={() => {
                            setDeleteCandidateId(schedule.id)
                            setMessage('')
                          }}
                        >
                          <Trash2 size={14} />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7">
                    <div className="schedule-empty-state">
                      <CalendarDays size={28} />
                      <strong>No schedules configured</strong>
                      <p>
                        Add a Thursday or Sunday schedule to define the next
                        weekly check.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="schedule-info">
        <Server size={19} />
        <div>
          <strong>Backend Scheduler Not Connected</strong>
          <p>
            Schedule settings are stored in this browser only. Next run times
            are calculated from the selected day and time; no Scanner is
            started, and no scan results are created.
          </p>
        </div>
      </div>
    </div>
  )
}

export default BackupSchedule
