import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Pause,
  Play,
  RefreshCw,
  Server,
  Settings2,
} from 'lucide-react'
import { getBackupStatus } from '../services/api'
import { useLanguage } from '../i18n/language-context'

const SCHEDULE_API = '/api/backup/schedules'
// Parse API timestamps consistently. Values without an explicit timezone
// are treated as UTC; values with Z or an offset keep their stated timezone.
function parseUtcTimestamp(value) {
  if (!value) return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  const text = String(value).trim()
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)
  const normalized = !hasTimezone && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(text)
    ? `${text.replace(' ', 'T')}Z`
    : text
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}


async function scheduleRequest(url = SCHEDULE_API, options = {}) {
  let response
  try {
    response = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    })
  } catch {
    throw new Error('Cannot connect to BackupGuard Backend.')
  }

  const result = await response.json().catch(() => ({}))
  if (!response.ok || !result.success) {
    throw new Error(result.message || 'Backup Schedule API request failed.')
  }
  return result
}

function formatTimestamp(value, formatDate) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return formatDate(date, {
    timeZone: 'Asia/Bangkok',
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

function BackupSchedule() {
  const { localizeTree, formatDate, formatNumber } = useLanguage()
  const [schedules, setSchedules] = useState([])
  const [lastDataScan, setLastDataScan] = useState({ status: 'loading' })
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [editTime, setEditTime] = useState('08:00')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const loadSchedules = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await scheduleRequest()
      setSchedules(Array.isArray(result.data) ? result.data : [])
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    loadSchedules()
    getBackupStatus()
      .then((result) => {
        if (!active) return
        if (!result.lastSuccessfulScanAt) {
          setLastDataScan({ status: 'empty' })
          return
        }
        const completedAt = new Date(result.lastSuccessfulScanAt)
        setLastDataScan(Number.isNaN(completedAt.getTime())
          ? { status: 'empty' }
          : { status: 'loaded', completedAt })
      })
      .catch((scanError) => {
        if (active) setLastDataScan({ status: 'error', message: scanError.message })
      })
    return () => { active = false }
  }, [loadSchedules])

  const activeCount = useMemo(
    () => schedules.filter((item) => item.status === 'Active').length,
    [schedules],
  )
  const pausedCount = schedules.length - activeCount

  async function saveTime(schedule) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(editTime)) {
      setError('Please choose a valid scan time.')
      return
    }
    setSavingId(schedule.id)
    setError('')
    setMessage('')
    try {
      await scheduleRequest(`${SCHEDULE_API}/${schedule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ time: editTime, source: 'All Sources' }),
      })
      setEditingId(null)
      setMessage(`${schedule.dayName} schedule updated successfully.`)
      await loadSchedules()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSavingId(null)
    }
  }

  async function toggleSchedule(schedule) {
    const nextStatus = schedule.status === 'Active' ? 'Paused' : 'Active'
    setSavingId(schedule.id)
    setError('')
    setMessage('')
    try {
      await scheduleRequest(`${SCHEDULE_API}/${schedule.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      })
      setMessage(`${schedule.dayName} schedule ${nextStatus.toLowerCase()}.`)
      await loadSchedules()
    } catch (toggleError) {
      setError(toggleError.message)
    } finally {
      setSavingId(null)
    }
  }

  return localizeTree(
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup Schedule</h1>
          <p>Manage automatic backup scans every day at 08:00 Thailand time.</p>
        </div>
        <div className="schedule-page-label"><CalendarClock size={17} /><span>Automatic Schedule</span></div>
      </div>

      <section className="schedule-summary">
        <div className="schedule-summary-card">
          <div className="schedule-summary-icon blue"><CalendarDays size={21} /></div>
          <div><span>Total Schedules</span><strong>{formatNumber(schedules.length)}</strong></div>
        </div>
        <div className="schedule-summary-card">
          <div className="schedule-summary-icon green"><CheckCircle2 size={21} /></div>
          <div><span>Active Schedules</span><strong>{formatNumber(activeCount)}</strong></div>
        </div>
        <div className="schedule-summary-card">
          <div className="schedule-summary-icon orange"><Clock3 size={21} /></div>
          <div><span>Paused Schedules</span><strong>{formatNumber(pausedCount)}</strong></div>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div><h2>Last Data Scan</h2><p>Most recent successful backup scan completion.</p></div>
          <Clock3 className="heading-icon" size={18} />
        </div>
        <div className="schedule-info" role="status">
          {lastDataScan.status === 'loading' && <><RefreshCw size={18} /><p>Loading scan history...</p></>}
          {lastDataScan.status === 'empty' && <><CalendarClock size={18} /><p>No successful scan history yet.</p></>}
          {lastDataScan.status === 'error' && <><Server size={18} /><p>Could not load scan history: {lastDataScan.message}</p></>}
          {lastDataScan.status === 'loaded' && <><CheckCircle2 size={18} /><div><strong>Last successful scan</strong><p>{formatTimestamp(lastDataScan.completedAt, formatDate)}</p></div></>}
        </div>
      </section>

      <section className="dashboard-panel schedule-settings-panel">
        <div className="panel-heading">
          <div><h2>Daily Automatic Backup Scan</h2><p>The backend starts the scan automatically, even when this page is closed.</p></div>
          <div className="auto-scan-toggle"><Settings2 size={17} /><span>Backend scheduler</span></div>
        </div>
        <div className="schedule-info">
          <CalendarDays size={19} />
          <div><strong>Every day at 08:00</strong><p>Timezone: Asia/Bangkok (UTC+7) · Backup Source: All Sources</p></div>
        </div>
        {error && <div className="schedule-error-message" role="alert">{error}</div>}
        {message && <div className="schedule-success-message" role="status"><CheckCircle2 size={16} />{message}</div>}
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div><h2>Scheduled Tasks</h2><p>Change the scan time or pause and resume the daily scan schedule.</p></div>
          <button type="button" className="schedule-action-button" onClick={loadSchedules} disabled={loading}><RefreshCw size={14} />Refresh</button>
        </div>
        {loading ? <div className="schedule-info"><RefreshCw size={18} /><p>Loading schedules from database...</p></div> : (
          <div className="table-wrapper">
            <table className="backup-table schedule-table">
              <thead><tr><th>Day</th><th>Frequency</th><th>Time (Thailand)</th><th>Backup Source</th><th>Status</th><th>Next Scheduled Run</th><th>Last Run</th><th>Action</th></tr></thead>
              <tbody>
                {schedules.map((schedule) => (
                  <tr key={schedule.id}>
                    <td><div className="schedule-name-cell"><div className="schedule-task-icon"><CalendarDays size={17} /></div><strong>{schedule.dayName}</strong></div></td>
                    <td>Daily schedule</td>
                    <td>{editingId === schedule.id ? <input aria-label={`Time for ${schedule.dayName}`} type="time" value={editTime} onChange={(event) => setEditTime(event.target.value)} /> : schedule.time}</td>
                    <td>{schedule.source}</td>
                    <td><span className={`schedule-status ${schedule.status.toLowerCase()}`}><span />{schedule.status}</span></td>
                    <td className="schedule-next-run">{schedule.status === 'Active' ? formatTimestamp(schedule.nextRunAt, formatDate) : 'Paused'}</td>
                    <td>{schedule.lastRunAt ? <>{formatTimestamp(schedule.lastRunAt, formatDate)}<br /><small>{schedule.lastRunStatus || '—'}</small></> : 'Not run yet'}</td>
                    <td><div className="schedule-row-actions">
                      {editingId === schedule.id ? <>
                        <button type="button" className="schedule-action-button" disabled={savingId === schedule.id} onClick={() => saveTime(schedule)}>Save</button>
                        <button type="button" className="schedule-action-button" onClick={() => setEditingId(null)}>Cancel</button>
                      </> : <>
                        <button type="button" className="schedule-action-button" disabled={savingId === schedule.id} onClick={() => { setEditingId(schedule.id); setEditTime(schedule.time) }}>Edit</button>
                        <button type="button" className="schedule-action-button" disabled={savingId === schedule.id} onClick={() => toggleSchedule(schedule)}>{schedule.status === 'Active' ? <><Pause size={14} />Pause</> : <><Play size={14} />Resume</>}</button>
                      </>}
                    </div></td>
                  </tr>
                ))}
                {!schedules.length && <tr><td colSpan="8"><div className="schedule-empty-state"><CalendarDays size={28} /><strong>No schedules found</strong><p>Check that the backend scheduler initialized successfully.</p></div></td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="schedule-info"><Server size={19} /><div><strong>Automatic scan is controlled by the backend</strong><p>Schedule settings are stored in PostgreSQL. Keep the BackupGuard backend process and the computer/server running at the scheduled times. If the backend is offline at the scheduled time, one catch-up scan is started after it comes back online. Keep the backend host powered on for the scheduled scan.</p></div></div>
    </div>
  )
}

export default BackupSchedule
